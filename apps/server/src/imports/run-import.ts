import { createReadStream, type Dirent } from "node:fs";
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import type { Readable } from "node:stream";
import { text } from "node:stream/consumers";
import { promisify } from "node:util";
import type { UploadResult } from "@nimbus/shared";
import { and, eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import yauzl from "yauzl";
import { kindFromName } from "../assets/files.js";
import { ingest, ingestLinked } from "../assets/ingest.js";
import { toLocalTime } from "../assets/local-time.js";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { assets, importedFiles, importRuns, users } from "../db/schema.js";
import { downloadFromIcloud, ImportError, readIcloudSettings } from "./icloud.js";
import { type PhotoDetails, readPhotoDetails } from "./photo-details.js";

const CANCEL_CHECK_MS = 1000;
const SCAN_WHILE_DOWNLOADING_MS = 60_000;
// File di folder pantau baru diambil setelah selesai disalin.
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
      console.error(`Gagal mengimpor ${name}:`, error);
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
        // Berkas "._" dan __MACOSX hanya catatan macOS, bukan foto.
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

/** Folder atau ZIP di laptop. Sumbernya hanya dibaca, tidak pernah diubah. */
async function importFolder(boss: PgBoss, run: Run, counter: Counter): Promise<void> {
  const source = run.path!;
  const info = await stat(source).catch(() => null);
  if (!info) throw new ImportError("Folder atau file itu tidak ditemukan.");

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
        console.error(`ZIP tidak terbaca: ${path}`, error);
        throw new ImportError(`${basename(path)} tidak bisa dibuka. Unduh ulang file ZIP-nya.`);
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
        ingest(boss, incoming(name, (await stat(path)).mtime), createReadStream(path)),
      );
    }
  }
}

async function importIcloud(boss: PgBoss, run: Run, counter: Counter): Promise<void> {
  const { username } = await readIcloudSettings();
  if (!username) throw new ImportError("Email Apple belum diisi.");

  const scan = async () => {
    for await (const path of walk(config.icloudDir)) {
      counter.signal.throwIfAborted();
      const name = basename(path);
      if (!kindFromName(name)) continue;
      const { size, mtime } = await stat(path);
      const [known] = await db.select().from(importedFiles).where(eq(importedFiles.path, path));
      if (known?.size === size) continue;
      const ok = await counter.count(name, () =>
        ingestLinked(boss, { ownerId: run.ownerId, name, takenLocal: toLocalTime(mtime), source: "icloud" }, path),
      );
      if (ok)
        await db
          .insert(importedFiles)
          .values({ path, size })
          .onConflictDoUpdate({ target: importedFiles.path, set: { size } });
    }
  };

  // Unduhan pertama bisa berjam-jam, jadi yang sudah selesai dimasukkan sambil jalan.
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
  // Impor yang dibatalkan sebelum gilirannya tidak dijalankan.
  const [run] = await db
    .update(importRuns)
    .set({ status: "running" })
    .where(and(eq(importRuns.id, runId), eq(importRuns.status, "queued")))
    .returning();
  if (!run) return;

  // Pembatalan ditulis server API ke database, jadi dibaca dari sana.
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
    if (!(cause instanceof ImportError) && !cancel.signal.aborted) console.error("Impor gagal:", cause);
    error =
      cause instanceof ImportError
        ? cause.message
        : "Impor berhenti karena kesalahan. Coba ulang, file yang sudah masuk akan dilewati.";
  } finally {
    clearInterval(watch);
  }
  await counter.save();
  await db
    .update(importRuns)
    .set({ status: error ? "failed" : "done", error, finishedAt: new Date() })
    .where(and(eq(importRuns.id, runId), eq(importRuns.status, "running")));
}

/** Semua yang ditaruh di folder pantau diimpor, lalu dihapus dari folder itu setelah aman di library. */
export async function scanWatchFolder(boss: PgBoss): Promise<void> {
  await mkdir(config.watchDir, { recursive: true });
  const [owner] = await db.select({ id: users.id }).from(users).limit(1);
  if (!owner) return;
  for await (const path of walk(config.watchDir)) {
    const name = basename(path);
    const { mtime, ctime, size } = await stat(path);
    if (!kindFromName(name) || size === 0 || Date.now() - Math.max(mtime.getTime(), ctime.getTime()) < SETTLED_MS)
      continue;
    const { id } = await ingest(
      boss,
      { ownerId: owner.id, name, takenLocal: toLocalTime(mtime), source: "watch" },
      createReadStream(path),
    );
    const [asset] = await db.select({ deletedAt: assets.deletedAt }).from(assets).where(eq(assets.id, id));
    await removeSettled(path, asset?.deletedAt ?? null);
  }
}

/** Foto yang masih di Sampah belum aman: kalau Sampah dikosongkan, file ini satu-satunya salinannya. */
export async function removeSettled(path: string, trashedAt: Date | null): Promise<void> {
  if (!trashedAt) await rm(path);
}
