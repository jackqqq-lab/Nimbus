import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, relative, resolve } from "node:path";
import { promisify } from "node:util";
import { BadRequestException, ConflictException } from "@nestjs/common";
import type { BackupSchedule, BackupSettings, BackupState, BackupStatus } from "@nimbus/shared";
import { eq } from "drizzle-orm";
import { config, storageRoot } from "../config.js";
import { db } from "../db/client.js";
import { settings } from "../db/schema.js";
import { diskOf, listFiles } from "../storage/storage.js";

/** Everything inside the chosen folder goes here, so the folder can be shared with other things. */
export const BACKUP_DIR = "Nimbus-backup";
/** What can't be made again. Thumbnails, converted videos and iCloud downloads can, so they aren't copied. */
export const BACKED_UP_FOLDERS = ["library", "drive", "drive-trash"];
const DATABASES_KEPT = 7;
const HOUR = 60 * 60_000;

const SETTINGS_KEY = "backup";
const STATUS_KEY = "backup-status";
const NO_SETTINGS: BackupSettings = { path: null, schedule: "off", requestedAt: null };
const NO_STATUS: BackupStatus = {
  running: false,
  startedAt: null,
  finishedAt: null,
  ok: null,
  error: null,
  files: 0,
  bytes: 0,
  copied: 0,
  failed: 0,
  progress: null,
};

async function read<T>(key: string, fallback: T): Promise<T> {
  const [row] = await db.select().from(settings).where(eq(settings.key, key));
  return { ...fallback, ...(row?.value as Partial<T> | undefined) };
}
const write = (key: string, value: unknown) =>
  db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });

export async function backupState(): Promise<BackupState> {
  const [saved, status] = await Promise.all([read(SETTINGS_KEY, NO_SETTINGS), read(STATUS_KEY, NO_STATUS)]);
  const disk = saved.path ? await diskOf(saved.path).catch(() => null) : null;
  return { settings: saved, status, disk };
}

const inside = (parent: string, child: string) => {
  const path = relative(parent, child);
  return path === "" || (!path.startsWith("..") && !isAbsolute(path));
};

/** Returns the cleaned-up folder, or throws a message the owner can read. */
export async function checkBackupTarget(input: unknown, root = storageRoot()): Promise<string> {
  if (typeof input !== "string" || !isAbsolute(input.trim())) throw new BadRequestException("Enter the full path, for example E:\\Nimbus backup");
  const target = resolve(input.trim());
  if (parse(target).root.toLowerCase() === parse(root).root.toLowerCase())
    throw new BadRequestException(`Choose a folder on another drive. Your data is on ${parse(root).root}, and a backup on the same drive doesn't survive that drive failing.`);
  if (inside(root, target) || inside(target, root)) throw new BadRequestException("The backup folder can't be inside your data folder, or the other way around.");
  try {
    await mkdir(target, { recursive: true });
    const probe = join(target, ".nimbus-write");
    await writeFile(probe, "");
    await rm(probe);
  } catch {
    throw new BadRequestException("Nimbus can't write to that folder.");
  }
  return target;
}

export async function saveBackupSettings(input: { path?: unknown; schedule?: unknown }): Promise<void> {
  const schedules: BackupSchedule[] = ["off", "daily", "weekly"];
  const schedule = schedules.find((value) => value === input.schedule);
  if (!schedule) throw new BadRequestException("Choose off, daily or weekly.");
  const empty = typeof input.path !== "string" || input.path.trim() === "";
  if (empty && schedule !== "off") throw new BadRequestException("Choose a backup folder first.");
  const current = await read(SETTINGS_KEY, NO_SETTINGS);
  // Turning backups off keeps the folder, so turning them on again doesn't mean choosing it again.
  const path = empty ? current.path : await checkBackupTarget(input.path);
  await write(SETTINGS_KEY, { ...current, path, schedule });
}

export async function requestBackup(): Promise<void> {
  const [current, status] = await Promise.all([read(SETTINGS_KEY, NO_SETTINGS), read(STATUS_KEY, NO_STATUS)]);
  if (!current.path) throw new BadRequestException("Choose a backup folder first.");
  if (status.running) throw new ConflictException("A backup is already running.");
  await write(SETTINGS_KEY, { ...current, requestedAt: new Date().toISOString() });
}

/** Due when the owner asked for one, or when the schedule says so. A failed backup is tried again after an hour. */
export function isDue(saved: BackupSettings, status: BackupStatus, now: Date): boolean {
  if (!saved.path || status.running) return false;
  if (saved.requestedAt && (!status.startedAt || saved.requestedAt > status.startedAt)) return true;
  if (saved.schedule === "off") return false;
  if (!status.startedAt) return true;
  if (status.ok === false) return now.getTime() - new Date(status.finishedAt ?? status.startedAt).getTime() >= HOUR;
  return now.getTime() - new Date(status.startedAt).getTime() >= (saved.schedule === "daily" ? 24 : 24 * 7) * HOUR;
}

export function sha1(path: string): Promise<string> {
  return new Promise((done, fail) => {
    const hash = createHash("sha1");
    createReadStream(path)
      .on("data", (chunk) => hash.update(chunk))
      .on("end", () => done(hash.digest("hex")))
      .on("error", fail);
  });
}

/** Writes a custom-format dump. The `.part` file means a dump that was cut off is never taken for a good one. */
export async function dumpDatabase(file: string): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await promisify(execFile)(config.pgDump, ["--format=custom", `--file=${file}.part`], { windowsHide: true });
  await rename(`${file}.part`, file);
}

export type BackupResult = { files: number; bytes: number; copied: number; failed: string[] };

/**
 * Copies the database and every file that can't be made again. A file already in the backup with the same size is
 * skipped, so it is safe to repeat. Nothing is ever deleted from the backup. Every file copied in this run is read
 * back and compared by checksum, and a copy that doesn't match is removed and counted as failed.
 */
export async function runBackup(
  target: string,
  root: string,
  onProgress?: (done: number, total: number) => void,
  dump: (file: string) => Promise<void> = dumpDatabase,
): Promise<BackupResult> {
  const base = join(target, BACKUP_DIR);
  const sources = (
    await Promise.all(BACKED_UP_FOLDERS.map(async (name) => (await listFiles(join(root, name))).map((file) => ({ ...file, name }))))
  ).flat();

  const missing = [];
  for (const file of sources) {
    const same = await stat(join(base, "files", file.name, file.path)).then((info) => info.size === file.size, () => false);
    if (!same) missing.push(file);
  }
  const needed = missing.reduce((sum, file) => sum + file.size, 0);
  if (needed > (await diskOf(target)).free) throw new Error("There isn't enough free space on the backup drive.");

  // The database goes first: it is small, and it says what the files are.
  await dump(join(base, "db", `nimbus-${new Date().toISOString().slice(0, 10)}.dump`));
  const dumps = (await readdir(join(base, "db"))).filter((name) => /^nimbus-.*\.dump$/.test(name)).sort();
  for (const name of dumps.slice(0, -DATABASES_KEPT)) await rm(join(base, "db", name));

  const failed: string[] = [];
  let done = 0;
  for (const file of missing) {
    const from = join(root, file.name, file.path);
    const to = join(base, "files", file.name, file.path);
    try {
      await mkdir(dirname(to), { recursive: true });
      await copyFile(from, to);
      if ((await sha1(from)) !== (await sha1(to))) {
        await rm(to, { force: true });
        throw new Error("The copy doesn't match the original.");
      }
    } catch (error) {
      await rm(to, { force: true }).catch(() => undefined);
      failed.push(`${join(file.name, file.path)}: ${error instanceof Error ? error.message : String(error)}`);
    }
    onProgress?.((done += file.size), needed);
  }
  return { files: sources.length - failed.length, bytes: sources.reduce((sum, file) => sum + file.size, 0), copied: missing.length - failed.length, failed };
}

/** Runs one backup and records how it went. Called by the worker, never by the API. */
export async function performBackup(target: string): Promise<void> {
  const startedAt = new Date().toISOString();
  const status = (change: Partial<BackupStatus>) => write(STATUS_KEY, { ...NO_STATUS, ...change });
  await status({ running: true, startedAt, progress: { done: 0, total: 0 } });
  let savedAt = 0;
  try {
    const result = await runBackup(target, storageRoot(), (done, total) => {
      if (Date.now() - savedAt < 2000) return;
      savedAt = Date.now();
      void status({ running: true, startedAt, progress: { done, total } }).catch(() => undefined);
    });
    await status({
      startedAt,
      finishedAt: new Date().toISOString(),
      ok: result.failed.length === 0,
      error: result.failed.length ? `${result.failed.length} files couldn't be copied. ${result.failed[0]}` : null,
      files: result.files,
      bytes: result.bytes,
      copied: result.copied,
      failed: result.failed.length,
    });
  } catch (error) {
    console.error("Backup failed:", error);
    await status({ startedAt, finishedAt: new Date().toISOString(), ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function runDueBackup(now = new Date()): Promise<void> {
  const { settings: saved, status } = await backupState();
  if (saved.path && isDue(saved, status, now)) await performBackup(saved.path);
}

/** A backup that was running when the worker died isn't running any more. */
export async function markInterruptedBackup(): Promise<void> {
  const status = await read(STATUS_KEY, NO_STATUS);
  if (status.running)
    await write(STATUS_KEY, { ...status, running: false, progress: null, ok: false, finishedAt: new Date().toISOString(), error: "Stopped because Nimbus was shut down. It will be tried again." });
}
