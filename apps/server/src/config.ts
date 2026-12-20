import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} belum diisi di file .env`);
  return value;
}

/** Installer PostgreSQL di Windows tidak menambahkan foldernya ke PATH. */
function findPgDump(): string {
  const root = "C:\\Program Files\\PostgreSQL";
  try {
    const newest = readdirSync(root).sort((a, b) => Number(b) - Number(a))[0];
    if (newest) return join(root, newest, "bin", "pg_dump.exe");
  } catch {
    // Bukan instalasi Windows biasa, jadi pakai yang ada di PATH.
  }
  return "pg_dump";
}

const dataDir = resolve(required("DATA_DIR"));

/** Pengaturan lokasi dari halaman Pengaturan. Dibaca server dan worker, jadi keduanya langsung mengikuti. */
export const storageFile = join(dataDir, "storage.json");

/** Folder lama yang masih ada setelah dipindah, menunggu dihapus pemilik. */
export type StorageFile = { root?: string; leftover?: string[] };

let cached: { at: number; value: StorageFile } = { at: 0, value: {} };
/** Dibaca ulang paling cepat tiap detik, karena jalur file dipakai di setiap permintaan thumbnail. */
export function readStorageFile(): StorageFile {
  if (Date.now() - cached.at < 1000) return cached.value;
  let value: StorageFile = {};
  try {
    value = JSON.parse(readFileSync(storageFile, "utf8")) as StorageFile;
  } catch {
    // Belum pernah dipindah: semuanya di DATA_DIR.
  }
  cached = { at: Date.now(), value };
  return value;
}

/** Folder induk foto asli, thumbnail, Drive, dan cadangan. Bawaannya DATA_DIR. */
export const storageRoot = (): string => readStorageFile().root ?? dataDir;

export const config = {
  port: Number(process.env.PORT) || 3000,
  webPort: Number(process.env.WEB_PORT) || 3001,
  sharePort: Number(process.env.SHARE_PORT) || 3100,
  shareUrl: (process.env.SHARE_URL || "http://localhost:3100").replace(/\/+$/, ""),
  icloudpd: process.env.ICLOUDPD || "icloudpd",
  pgDump: process.env.PG_DUMP || findPgDump(),
  dataDir,
  inboxDir: join(dataDir, "inbox", "manual"),
  icloudDir: join(dataDir, "inbox", "icloud"),
  watchDir: join(dataDir, "inbox", "otomatis"),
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
