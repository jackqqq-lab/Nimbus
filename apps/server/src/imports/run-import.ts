import type { Dirent } from "node:fs";
import { mkdir, open, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { promisify } from "node:util";
import type { UploadResult } from "@nimbus/shared";
import { and, eq, isNull } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import yauzl from "yauzl";
import { kindFromName } from "../assets/files.js";
import { ingest, ingestLinked, type Incoming } from "../assets/ingest.js";
import { toLocalTime } from "../assets/local-time.js";
import { config, legacyWatchDir } from "../config.js";
import { db } from "../db/client.js";
import { assets, importedFiles, importRuns, users } from "../db/schema.js";
import { downloadFromIcloud, ImportError, readIcloudSettings } from "./icloud.js";
import { type PhotoDetails, readPhotoDetails } from "./photo-details.js";

const CANCEL_CHECK_MS = 1000;
const SCAN_WHILE_DOWNLOADING_MS = 60_000;
// A file in the watch folder is only picked up after it has finished copying.
const SETTLED_MS = 15_000;

type Run = typeof importRuns.$inferSelect;

class Counter {
  private readonly totals = { created: 0, duplicates: 0, failed: 0 };
  private savedAt = 0;
  constructor(
    private readonly runId: string,
    readonly signal: AbortSignal,
  ) {}

  async count(name: string, work: () => Promise<UploadResult>): Promise<boolean> {
    this.signal.throwIfAborted();
    let ok = true;
    try {
      this.totals[(await work()).duplicate ? "duplicates" : "created"]++;
    } catch (error) {
      console.error(`Failed to import ${name}:`, error);
      this.totals.failed++;
      ok = false;
    }
    if (Date.now() - this.savedAt > 1000) await this.save();
    return ok;
  }

  async save(): Promise<void> {
    this.savedAt = Date.now();
    await db.update(importRuns).set(this.totals).where(eq(importRuns.id, this.runId));
  }
}

async function* walk(folder: string): AsyncGenerator<string> {
  const entries: Dirent[] = await readdir(folder, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

const isCsv = (name: string) => extname(name).toLowerCase() === ".csv";
const isZip = (name: string) => extname(name).toLowerCase() === ".zip";
/** iCloud edits (crops, filters) are downloaded next to the original. The original is the one used, so the photo isn't duplicated and the Live Photo stays intact. */
export const isEditedCopy = (name: string) => /-adjusted\.[^.]+$/i.test(name);

async function forEachEntry(
  path: string,
  wanted: (name: string) => boolean,
  visit: (name: string, date: Date, open: () => Promise<Readable>) => Promise<unknown>,
) {
  const zip = await promisify<string, yauzl.Options, yauzl.ZipFile>(yauzl.open)(path, {
    lazyEntries: true,
    autoClose: false,
  });
  const openEntry = promisify<yauzl.Entry, Readable>(zip.openReadStream.bind(zip) as never);
  try {
    await new Promise<void>((resolve, reject) => {
      zip.on("error", reject);
      zip.on("end", resolve);
      zip.on("entry", (entry: yauzl.Entry) => {
        const name = basename(entry.fileName);
        // "._" files and __MACOSX are only macOS metadata, not photos.
        const skip = entry.fileName.endsWith("/") || name.startsWith("._") || !wanted(name);
        const done = skip ? Promise.resolve() : visit(name, entry.getLastModDate(), () => openEntry(entry));
        done.then(() => zip.readEntry(), reject);
      });
      zip.readEntry();
    });
  } finally {
    zip.close();
  }
}

/** A folder or ZIP on the laptop. The source is only read, never changed. */
async function importFolder(boss: PgBoss, run: Run, counter: Counter): Promise<void> {
  const source = run.path!;
  const info = await stat(source).catch(() => null);
  if (!info) throw new ImportError("That folder or file was not found.");

  const files: string[] = [];
  if (info.isDirectory()) for await (const path of walk(source)) files.push(path);
  else files.push(source);

  const details: PhotoDetails = new Map();
  for (const path of files) {
    if (isCsv(path)) readPhotoDetails(await readFile(path, "utf8"), details);
    if (isZip(path)) {
      await forEachEntry(path, isCsv, async (_name, _date, open) =>
        readPhotoDetails(await text(await open()), details),
      ).catch((error) => {
        console.error(`ZIP could not be read: ${path}`, error);
        throw new ImportError(`${basename(path)} can't be opened. Download the ZIP file again.`);
      });
    }
  }

  const incoming = (name: string, modified: Date) => {
    const known = details.get(name.toLowerCase());
    return {
      ownerId: run.ownerId,
      name,
      takenLocal: known?.takenLocal ?? toLocalTime(modified),
      isFavorite: known?.isFavorite,
      source: "folder",
    };
  };
  for (const path of files) {
    const name = basename(path);
    if (isZip(path)) {
      await forEachEntry(
        path,
        (entry) => kindFromName(entry) !== null,
        (entry, date, open) => counter.count(entry, async () => ingest(boss, incoming(entry, date), await open())),
      );
    } else if (kindFromName(name)) {
      await counter.count(name, async () =>
        ingestFile(boss, incoming(name, (await stat(path)).mtime), path),
      );
    }
  }
}

/**
 * Imports what icloudpd has downloaded. A file of a photo that was deleted permanently comes back when icloudpd
 * downloads it again (it only knows the iCloud side), so it is deleted here and never imported again.
 */
export async function scanIcloud(
  boss: PgBoss,
  ownerId: string,
  counter: { signal: AbortSignal; count: Counter["count"] },
  folder = config.icloudDir,
): Promise<void> {
  for await (const path of walk(folder)) {
    counter.signal.throwIfAborted();
    const name = basename(path);
    if (!kindFromName(name) || isEditedCopy(name)) continue;
    const { size, mtime } = await stat(path);
    const [known] = await db.select().from(importedFiles).where(eq(importedFiles.path, path));
    if (known?.purgedAt && known.size === size) {
      await rm(path, { force: true }).catch((error) => console.error(`File couldn't be deleted, left on disk: ${path}`, error));
      continue;
    }
    if (known?.size === size && !known.purgedAt) continue;
    const ok = await counter.count(name, () =>
      ingestLinked(boss, { ownerId, name, takenLocal: toLocalTime(mtime), source: "icloud" }, path),
    );
    if (ok)
      await db
        .insert(importedFiles)
        .values({ path, size })
        .onConflictDoUpdate({ target: importedFiles.path, set: { size, purgedAt: null } });
  }
}

/** Records made before `purged_at` existed: a record whose file is gone is a deleted photo. */
export async function markMissingAsPurged(): Promise<number> {
  if (!(await stat(config.icloudDir).catch(() => null))) return 0; // the disk may be missing, which says nothing about the files
  let marked = 0;
  for (const { path } of await db.select({ path: importedFiles.path }).from(importedFiles).where(isNull(importedFiles.purgedAt))) {
    if (await stat(path).catch(() => null)) continue;
    await db.update(importedFiles).set({ purgedAt: new Date() }).where(eq(importedFiles.path, path));
    marked++;
  }
  return marked;
}

async function importIcloud(boss: PgBoss, run: Run, counter: Counter): Promise<void> {
  const { username } = await readIcloudSettings();
  if (!username) throw new ImportError("The Apple email hasn't been filled in.");

  const scan = () => scanIcloud(boss, run.ownerId, counter);

  // The first download can take hours, so what has finished is imported while it goes.
  let outcome: { error?: unknown } | undefined;
  const download = downloadFromIcloud(username, counter.signal).then(
    () => (outcome = {}),
    (error: unknown) => (outcome = { error }),
  );
  while (!outcome) {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([download, new Promise((resolve) => (timer = setTimeout(resolve, SCAN_WHILE_DOWNLOADING_MS)))]);
    clearTimeout(timer);
    counter.signal.throwIfAborted();
    await scan();
  }
  await scan();
  if (outcome.error) throw outcome.error;
}

export async function runImport(boss: PgBoss, runId: string): Promise<void> {
  // An import cancelled before its turn doesn't run.
  const [run] = await db
    .update(importRuns)
    .set({ status: "running" })
    .where(and(eq(importRuns.id, runId), eq(importRuns.status, "queued")))
    .returning();
  if (!run) return;

  // The cancellation is written to the database by the API server, so it is read from there.
  const cancel = new AbortController();
  const watch = setInterval(async () => {
    const [current] = await db
      .select({ status: importRuns.status })
      .from(importRuns)
      .where(eq(importRuns.id, runId))
      .catch(() => []);
    if (current?.status === "cancelled") cancel.abort();
  }, CANCEL_CHECK_MS);

  const counter = new Counter(runId, cancel.signal);
  let error: string | null = null;
  try {
    await (run.source === "icloud" ? importIcloud : importFolder)(boss, run, counter);
  } catch (cause) {
    if (!(cause instanceof ImportError) && !cancel.signal.aborted) console.error("Import failed:", cause);
    error =
      cause instanceof ImportError
        ? cause.message
        : "The import stopped because of an error. Try again, files that were already imported will be skipped.";
  } finally {
    clearInterval(watch);
    // Whatever ended the import, a download that is still going (icloudpd) must stop with it.
    cancel.abort();
  }
  // A short database outage must not leave the import stuck on "running".
  await retry(async () => {
    await counter.save();
    await db
      .update(importRuns)
      .set({ status: error ? "failed" : "done", error, finishedAt: new Date() })
      .where(and(eq(importRuns.id, runId), eq(importRuns.status, "running")));
  });
}

/** Tries again after a pause, and gives up with the last error. */
export async function retry(work: () => Promise<void>, attempts = 6, waitMs = 5000): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.error(`Failed (attempt ${attempt} of ${attempts}), trying again:`, error);
      await new Promise((resolve) => setTimeout(resolve, waitMs));
    }
  }
}

/** Keeps files the user left in the old folder: moves it over once, only if the new one doesn't exist yet. */
export const adoptLegacyFolder = (from: string, to: string) => rename(from, to).catch(() => undefined);

/** Everything placed in the watch folder is imported, then deleted from that folder once it is safe in the library. */
export async function scanWatchFolder(boss: PgBoss, settledMs = SETTLED_MS): Promise<void> {
  await adoptLegacyFolder(legacyWatchDir, config.watchDir);
  await mkdir(config.watchDir, { recursive: true });
  const [owner] = await db.select({ id: users.id }).from(users).limit(1);
  if (!owner) return;
  for await (const path of walk(config.watchDir)) {
    // One file that can't be read or deleted (locked by another program) must not stop the others.
    await importWatched(boss, owner.id, path, settledMs).catch((error) =>
      console.error(`Watch folder: ${path} was skipped and will be tried again:`, error),
    );
  }
}

/**
 * Opened first: a locked file then fails here, as an error that can be handled. A stream that fails to open on its
 * own emits "error" before anything listens to it, and that crashes the worker.
 */
async function ingestFile(boss: PgBoss, incoming: Incoming, path: string): Promise<UploadResult> {
  const file = await open(path);
  return ingest(boss, incoming, file.createReadStream()).finally(() => file.close().catch(() => undefined));
}

async function importWatched(boss: PgBoss, ownerId: string, path: string, settledMs: number): Promise<void> {
  const name = basename(path);
  const { mtime, ctime, size } = await stat(path);
  if (!kindFromName(name) || size === 0 || Date.now() - Math.max(mtime.getTime(), ctime.getTime()) < settledMs) return;
  const { id } = await ingestFile(boss, { ownerId, name, takenLocal: toLocalTime(mtime), source: "watch" }, path);
  const [asset] = await db.select({ deletedAt: assets.deletedAt }).from(assets).where(eq(assets.id, id));
  await removeSettled(path, asset?.deletedAt ?? null);
}

/** A photo still in the Trash isn't safe yet: if the Trash is emptied, this file is the only copy. */
export async function removeSettled(path: string, trashedAt: Date | null): Promise<void> {
  if (!trashedAt) await rm(path);
}
