import { execFile } from "node:child_process";
import { mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { lt, notExists, eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { analyzePending } from "../ai/analyze.js";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { faces, people, sharedLinks, users } from "../db/schema.js";
import { deleteStaleUploads, purgeExpiredNodes } from "../drive/drive.js";
import { readIcloudSettings } from "../imports/icloud.js";
import { requestImport } from "../imports/imports.controller.js";
import { scanWatchFolder } from "../imports/run-import.js";
import { purgeExpired } from "../library/library.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TRASH_DAYS = 30;
const UPLOAD_DAYS = 7;
const BACKUPS_KEPT = 7;

async function backupDatabase(): Promise<void> {
  await mkdir(config.backupsDir, { recursive: true });
  const target = join(config.backupsDir, `nimbus-${new Date().toISOString().slice(0, 10)}.dump`);
  if (await stat(target).catch(() => null)) return;
  await promisify(execFile)(config.pgDump, ["--format=custom", `--file=${target}.part`], { windowsHide: true });
  await rename(`${target}.part`, target);
  const old = (await readdir(config.backupsDir))
    .filter((name) => /^nimbus-.*\.dump$/.test(name))
    .sort()
    .slice(0, -BACKUPS_KEPT);
  for (const name of old) await rm(join(config.backupsDir, name));
}

async function syncIcloud(boss: PgBoss): Promise<void> {
  const { enabled } = await readIcloudSettings();
  const [owner] = await db.select({ id: users.id }).from(users).limit(1);
  if (enabled && owner) await requestImport(boss, owner.id, "icloud");
}

async function cleanUp(): Promise<void> {
  const before = new Date(Date.now() - TRASH_DAYS * DAY);
  await purgeExpired(before);
  await purgeExpiredNodes(before);
  await deleteStaleUploads(new Date(Date.now() - UPLOAD_DAYS * DAY));
  await db.delete(people).where(notExists(db.select().from(faces).where(eq(faces.personId, people.id))));
  await db.delete(sharedLinks).where(lt(sharedLinks.expiresAt, new Date()));
}

/** Menjalankan tugas sekarang, lalu mengulangnya. Giliran berikutnya dihitung setelah tugas selesai. */
function repeat(name: string, every: number, task: () => Promise<void>): void {
  const run = async () => {
    try {
      await task();
    } catch (error) {
      console.error(`${name} gagal:`, error);
    }
    setTimeout(run, every);
  };
  void run();
}

export function startMaintenance(boss: PgBoss): void {
  repeat("Folder pantau", MINUTE, () => scanWatchFolder(boss));
  repeat("Analisis foto", MINUTE / 4, analyzePending);
  repeat("Sinkron iCloud", HOUR, () => syncIcloud(boss));
  repeat("Bersih-bersih", HOUR, cleanUp);
  repeat("Cadangan database", HOUR, backupDatabase);
}
