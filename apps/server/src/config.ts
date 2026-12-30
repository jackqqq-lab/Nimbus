import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set in the .env file`);
  return value;
}

/** The PostgreSQL installer on Windows doesn't add its folder to PATH. */
function findPgTool(name: string): string {
  const root = "C:\\Program Files\\PostgreSQL";
  try {
    const newest = readdirSync(root).sort((a, b) => Number(b) - Number(a))[0];
    if (newest) return join(root, newest, "bin", `${name}.exe`);
  } catch {
    // Not a regular Windows install, so use the one on PATH.
  }
  return name;
}

const dataDir = resolve(required("DATA_DIR"));

/** The location setting from the Settings page. Read by the server and the worker, so both follow it right away. */
export const storageFile = join(dataDir, "storage.json");

/** The old folders that still exist after a move, waiting to be deleted by the owner. */
export type StorageFile = { root?: string; leftover?: string[] };

let cached: { at: number; value: StorageFile } = { at: 0, value: {} };
/** Re-read at most once a second, because the file path is used on every thumbnail request. */
export function readStorageFile(): StorageFile {
  if (Date.now() - cached.at < 1000) return cached.value;
  let value: StorageFile = {};
  try {
    value = JSON.parse(readFileSync(storageFile, "utf8")) as StorageFile;
  } catch {
    // Never moved: everything is in DATA_DIR.
  }
  cached = { at: Date.now(), value };
  return value;
}

/** The parent folder of the original photos, thumbnails, Drive, and backups. Defaults to DATA_DIR. */
export const storageRoot = (): string => readStorageFile().root ?? dataDir;

/** The watch folder used to be named after its Indonesian word. */
export const legacyWatchDir = join(dataDir, "inbox", "otomatis");

export const config = {
  port: Number(process.env.PORT) || 3000,
  webPort: Number(process.env.WEB_PORT) || 3001,
  sharePort: Number(process.env.SHARE_PORT) || 3100,
  shareUrl: (process.env.SHARE_URL || "http://localhost:3100").replace(/\/+$/, ""),
  icloudpd: process.env.ICLOUDPD || "icloudpd",
  pgDump: process.env.PG_DUMP || findPgTool("pg_dump"),
  pgRestore: process.env.PG_RESTORE || findPgTool("pg_restore"),
  dataDir,
  // These two live next to the library: a hardlink only works within one drive, and without it every iCloud photo
  // would be stored twice (once downloaded, once in the library).
  get inboxDir() {
    return join(storageRoot(), "inbox", "manual");
  },
  get icloudDir() {
    return join(storageRoot(), "inbox", "icloud");
  },
  watchDir: join(dataDir, "inbox", "watch"),
  icloudSecretsDir: join(dataDir, "secrets", "icloud"),
  get driveDir() {
    return join(storageRoot(), "drive");
  },
  get driveTrashDir() {
    return join(storageRoot(), "drive-trash");
  },
  driveUploadsDir: join(dataDir, "inbox", "drive"),
  get backupsDir() {
    return join(storageRoot(), "backups", "db");
  },
  modelsDir: join(dataDir, "models"),
  get libraryDir() {
    return join(storageRoot(), "library");
  },
  get thumbsDir() {
    return join(storageRoot(), "thumbs");
  },
  get encodedVideoDir() {
    return join(storageRoot(), "encoded-video");
  },
};
