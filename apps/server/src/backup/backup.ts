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
/** Where the original of a photo that isn't "ready" yet lives. Files in the watch folder are deleted once they are here. */
export const STAGING = join("inbox", "manual");
/**
 * What can't be made again. Thumbnails, converted videos and iCloud downloads can, so they aren't copied.
 * The staging folder comes first: it is listed before `library`, so a file that moves between the two lists is in one of them.
 */
export const BACKED_UP_FOLDERS = [STAGING, "library", "drive", "drive-trash"];
/** A copy being written. It is renamed only after its checksum matches, so a cut-off copy is never taken for a good one. */
const PART = ".nimbus-part";
const DATABASES_KEPT = 7;
const HOUR = 60 * 60_000;

const SETTINGS_KEY = "backup";
const STATUS_KEY = "backup-status";
const NO_SETTINGS: BackupSettings = { path: null, schedule: "off", requestedAt: null, verify: false };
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
  verified: false,
  repaired: 0,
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

/**
 * Which physical disk a path is on, or null when that can't be told. On Windows two drive letters can be one disk
 * (D: and E: are often two partitions of one HDD), so the letter alone proves nothing.
 */
export async function physicalDisk(path: string): Promise<string | null> {
  const letter = /^([A-Za-z]):/.exec(path)?.[1];
  if (process.platform === "win32") {
    if (!letter) return null;
    try {
      const { stdout } = await promisify(execFile)("powershell", ["-NoProfile", "-NonInteractive", "-Command", `(Get-Partition -DriveLetter ${letter}).DiskNumber`], { windowsHide: true, timeout: 20_000 });
      return /^\d+$/.test(stdout.trim()) ? `disk ${stdout.trim()}` : null;
    } catch {
      return null;
    }
  }
  // shortcut: on Linux this only tells two file systems apart, not two partitions of one disk. Use lsblk if that matters.
  for (let folder = path; ; folder = dirname(folder)) {
    try {
      return `device ${(await stat(folder)).dev}`;
    } catch {
      if (dirname(folder) === folder) return null;
    }
  }
}

/** Returns the cleaned-up folder, or throws a message the owner can read. */
export async function checkBackupTarget(input: unknown, root = storageRoot(), disk: (path: string) => Promise<string | null> = physicalDisk): Promise<string> {
  if (typeof input !== "string" || !isAbsolute(input.trim())) throw new BadRequestException("Enter the full path, for example E:\\Nimbus backup");
  const target = resolve(input.trim());
  if (parse(target).root.toLowerCase() === parse(root).root.toLowerCase())
    throw new BadRequestException(`Choose a folder on another drive. Your data is on ${parse(root).root}, and a backup on the same drive doesn't survive that drive failing.`);
  if (inside(root, target) || inside(target, root)) throw new BadRequestException("The backup folder can't be inside your data folder, or the other way around.");
  const [targetDisk, rootDisk] = await Promise.all([disk(target), disk(root)]);
  if (targetDisk && targetDisk === rootDisk)
    throw new BadRequestException(`Choose a folder on another disk. ${parse(target).root} and ${parse(root).root} are on the same physical disk (${rootDisk}), so a backup there doesn't survive that disk failing.`);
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

export async function requestBackup(verify = false): Promise<void> {
  const [current, status] = await Promise.all([read(SETTINGS_KEY, NO_SETTINGS), read(STATUS_KEY, NO_STATUS)]);
  if (!current.path) throw new BadRequestException("Choose a backup folder first.");
  if (status.running) throw new ConflictException("A backup is already running.");
  await write(SETTINGS_KEY, { ...current, requestedAt: new Date().toISOString(), verify });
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

export type BackupResult = { files: number; bytes: number; copied: number; repaired: number; failed: string[] };

/** Copies to a `.part` file, compares checksums, and only then gives it its real name. */
export async function copyChecked(from: string, to: string): Promise<void> {
  const part = to + PART;
  await mkdir(dirname(to), { recursive: true });
  try {
    await copyFile(from, part);
    if ((await sha1(from)) !== (await sha1(part))) throw new Error("The copy doesn't match the original.");
    await rename(part, to);
  } catch (error) {
    await rm(part, { force: true }).catch(() => undefined);
    throw error;
  }
}

/**
 * Copies the database and every file that can't be made again. A file already in the backup with the same size is
 * skipped, so it is safe to repeat. Nothing is ever deleted from the backup. Every file copied in this run is read
 * back and compared by checksum.
 *
 * `verify` also reads every file that is already in the backup and compares it with the original, because the same
 * size doesn't prove the same contents. A file that differs is copied again.
 */
export async function runBackup(
  target: string,
  root: string,
  onProgress?: (done: number, total: number) => void,
  dump: (file: string) => Promise<void> = dumpDatabase,
  options: { verify?: boolean } = {},
): Promise<BackupResult> {
  const base = join(target, BACKUP_DIR);
  const filesDir = join(base, "files");
  const sources: { path: string; size: number; name: string }[] = [];
  for (const name of BACKED_UP_FOLDERS) sources.push(...(await listFiles(join(root, name))).map((file) => ({ ...file, name })));
  const key = (file: { path: string; name: string }) => join(file.name, file.path);
  const locate = (file: { path: string; name: string }) => ({ from: join(root, file.name, file.path), to: join(filesDir, key(file)) });

  const have = new Map<string, number>();
  for (const file of await listFiles(filesDir)) {
    if (file.path.endsWith(PART)) await rm(join(filesDir, file.path), { force: true });
    else have.set(file.path, file.size);
  }
  const ensureSpace = async (bytes: number) => {
    if (bytes > (await diskOf(target)).free) throw new Error("There isn't enough free space on the backup drive.");
  };
  const missing = sources.filter((file) => have.get(key(file)) !== file.size);
  await ensureSpace(missing.reduce((sum, file) => sum + file.size, 0));

  // Says where the files came from, so a restore on another machine knows which paths in the database to change.
  await mkdir(base, { recursive: true });
  await writeFile(join(base, "backup.json"), JSON.stringify({ version: 1, root, createdAt: new Date().toISOString() }, null, 2));
  // The database goes first: it is small, and it says what the files are.
  await dump(join(base, "db", `nimbus-${new Date().toISOString().slice(0, 10)}.dump`));
  const dumps = (await readdir(join(base, "db"))).filter((name) => /^nimbus-.*\.dump$/.test(name)).sort();
  for (const name of dumps.slice(0, -DATABASES_KEPT)) await rm(join(base, "db", name));

  const different: typeof sources = [];
  if (options.verify) {
    const same = sources.filter((file) => have.get(key(file)) === file.size);
    const total = same.reduce((sum, file) => sum + file.size, 0);
    let checked = 0;
    for (const file of same) {
      const { from, to } = locate(file);
      const equal = await Promise.all([sha1(from), sha1(to)]).then(([a, b]) => a === b, () => false);
      if (!equal) different.push(file);
      onProgress?.((checked += file.size), total);
    }
  }
  const toCopy = [...missing, ...different];
  const needed = toCopy.reduce((sum, file) => sum + file.size, 0);
  await ensureSpace(needed);

  const failed: string[] = [];
  const gone = new Set<string>();
  let done = 0;
  for (const file of toCopy) {
    const { from, to } = locate(file);
    try {
      await copyChecked(from, to);
    } catch (error) {
      // A staging file that became a library photo in the meantime is in `library`, which is listed after it.
      if (file.name === STAGING && (error as NodeJS.ErrnoException).code === "ENOENT") gone.add(key(file));
      else failed.push(`${key(file)}: ${error instanceof Error ? error.message : String(error)}`);
    }
    onProgress?.((done += file.size), needed);
  }
  const kept = sources.filter((file) => !gone.has(key(file)));
  const lost = new Set(failed.map((line) => line.slice(0, line.indexOf(": "))));
  return {
    files: kept.length - failed.length,
    bytes: kept.reduce((sum, file) => sum + file.size, 0),
    copied: missing.filter((file) => !gone.has(key(file)) && !lost.has(key(file))).length,
    repaired: different.filter((file) => !lost.has(key(file))).length,
    failed,
  };
}

/** Runs one backup and records how it went. Called by the worker, never by the API. */
export async function performBackup(target: string, verify = false): Promise<void> {
  const startedAt = new Date().toISOString();
  const status = (change: Partial<BackupStatus>) => write(STATUS_KEY, { ...NO_STATUS, ...change });
  await status({ running: true, startedAt, progress: { done: 0, total: 0 } });
  let savedAt = 0;
  try {
    // A folder saved before this rule, or after the disks changed, is checked again.
    await checkBackupTarget(target);
    const result = await runBackup(
      target,
      storageRoot(),
      (done, total) => {
        if (Date.now() - savedAt < 2000) return;
        savedAt = Date.now();
        void status({ running: true, startedAt, progress: { done, total } }).catch(() => undefined);
      },
      dumpDatabase,
      { verify },
    );
    await status({
      startedAt,
      finishedAt: new Date().toISOString(),
      ok: result.failed.length === 0,
      error: result.failed.length ? `${result.failed.length} files couldn't be copied. ${result.failed[0]}` : null,
      files: result.files,
      bytes: result.bytes,
      copied: result.copied,
      failed: result.failed.length,
      verified: verify,
      repaired: result.repaired,
    });
    // The check was done, so the next run is an ordinary one.
    if (verify) await write(SETTINGS_KEY, { ...(await read(SETTINGS_KEY, NO_SETTINGS)), verify: false });
  } catch (error) {
    console.error("Backup failed:", error);
    await status({ startedAt, finishedAt: new Date().toISOString(), ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function runDueBackup(now = new Date()): Promise<void> {
  const { settings: saved, status } = await backupState();
  if (saved.path && isDue(saved, status, now)) await performBackup(saved.path, saved.verify);
}

/**
 * A backup that was running when the worker died isn't running any more. It is asked for again, so a manual backup
 * (or a check) is finished even when the schedule is Off, and a scheduled one doesn't wait an hour.
 */
export async function markInterruptedBackup(): Promise<void> {
  const [status, saved] = await Promise.all([read(STATUS_KEY, NO_STATUS), read(SETTINGS_KEY, NO_SETTINGS)]);
  if (!status.running) return;
  await write(STATUS_KEY, { ...status, running: false, progress: null, ok: false, finishedAt: new Date().toISOString(), error: "Stopped because Nimbus was shut down. It will be tried again." });
  if (saved.path) await write(SETTINGS_KEY, { ...saved, requestedAt: new Date().toISOString() });
}
