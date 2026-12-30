import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, users } = await import("../db/schema.js");
const { BACKUP_DIR, checkBackupTarget, isDue, runBackup } = await import("./backup.js");
const { restoreCheck } = await import("./restore-check.js");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

const idle = { running: false, startedAt: null, finishedAt: null, ok: null, error: null, files: 0, bytes: 0, copied: 0, failed: 0, progress: null };
const hours = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();

test("a backup is only due when a folder is chosen and the schedule or the owner says so", () => {
  const on = { path: "E:\\b", schedule: "daily" as const, requestedAt: null };
  assert.equal(isDue({ ...on, path: null }, idle, new Date()), false, "no folder: backups are optional and never start");
  assert.equal(isDue({ ...on, schedule: "off" }, idle, new Date()), false);
  assert.equal(isDue(on, idle, new Date()), true, "never backed up yet");
  assert.equal(isDue(on, { ...idle, ok: true, startedAt: hours(2) }, new Date()), false);
  assert.equal(isDue(on, { ...idle, ok: true, startedAt: hours(25) }, new Date()), true);
  assert.equal(isDue({ ...on, schedule: "weekly" }, { ...idle, ok: true, startedAt: hours(25) }, new Date()), false);
  assert.equal(isDue(on, { ...idle, ok: false, startedAt: hours(3), finishedAt: hours(2) }, new Date()), true, "a failed backup is retried after an hour");
  assert.equal(isDue({ ...on, schedule: "off", requestedAt: new Date().toISOString() }, { ...idle, startedAt: hours(1), ok: true }, new Date()), true, "Back up now");
  assert.equal(isDue({ ...on, requestedAt: hours(3) }, { ...idle, startedAt: hours(1), ok: true }, new Date()), false, "a request that was already served");
  assert.equal(isDue(on, { ...idle, running: true }, new Date()), false);
});

test("the backup folder must be on another drive and outside the data folder", async () => {
  await assert.rejects(checkBackupTarget("relative\\path", "D:\\Nimbus-data"), /full path/);
  await assert.rejects(checkBackupTarget("D:\\Other", "D:\\Nimbus-data"), /another drive/);
  await assert.rejects(checkBackupTarget("D:\\Nimbus-data\\backup", "D:\\Nimbus-data"), /another drive/);
});

test("a backup can be restored into a separate database and folder, and every file matches", { skip }, async () => {
  const work = await mkdtemp(join(tmpdir(), "nimbus-"));
  const root = join(work, "live");
  const target = join(work, "backup-disk");
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;
  try {
    await mkdir(join(root, "library", "2026", "01"), { recursive: true });
    await mkdir(join(root, "drive", "docs"), { recursive: true });
    const names = ["a.jpg", "b.mov"];
    for (const name of names) {
      const path = join(root, "library", "2026", "01", name);
      await writeFile(path, `contents of ${name}`);
      await db.insert(assets).values({
        ownerId,
        kind: "photo",
        status: "ready",
        path,
        originalName: name,
        checksum: `${ownerId}-${name}`,
        size: 1,
        takenLocal: "2026-01-01 00:00:00",
      });
    }
    await writeFile(join(root, "drive", "docs", "note.txt"), "a drive file");

    const first = await runBackup(target, root);
    assert.deepEqual({ files: first.files, copied: first.copied, failed: first.failed }, { files: 3, copied: 3, failed: [] });
    const again = await runBackup(target, root);
    assert.equal(again.copied, 0, "a second run copies nothing new");
    assert.equal((await readdir(join(target, BACKUP_DIR, "db"))).length, 1, "one dump for today");

    let restoredAssets = 0;
    const report = await restoreCheck({
      backup: target,
      liveRoot: root,
      restoreDatabase: "nimbus_restore_check",
      restoreRoot: join(work, "nimbus-restore-check-1"),
      strictTables: false, // other test files change this database at the same time
      inspect: async (restored) => {
        restoredAssets = Number((await restored.query("select count(*) from assets where owner_id = $1", [ownerId])).rows[0].count);
      },
    });
    assert.equal(report.files.live, 3);
    assert.equal(report.files.restored, 3);
    assert.deepEqual([report.files.missing, report.files.different], [[], []]);
    assert.deepEqual({ inLibrary: report.assets.inLibrary, withFile: report.assets.withFile }, { inLibrary: 2, withFile: 2 });
    assert.equal(restoredAssets, 2, "the photos are in the restored database");
    assert.equal(report.ok, true);
    assert.equal(report.tables.find((table) => table.name === "assets")!.restored > 0, true);
  } finally {
    await db.delete(users).where(eq(users.id, ownerId));
    await rm(work, { recursive: true, force: true });
  }
});

test("a restore check refuses to touch the real database or folders", async () => {
  const base = { backup: "x", liveRoot: "x", restoreRoot: join(tmpdir(), "nimbus-restore-check-x") };
  await assert.rejects(restoreCheck({ ...base, restoreDatabase: "nimbus" }), /Refusing/);
  await assert.rejects(restoreCheck({ ...base, restoreDatabase: process.env.PGDATABASE ?? "nimbus_test" }), /Refusing/);
  await assert.rejects(restoreCheck({ ...base, restoreDatabase: "nimbus_restore_check", restoreRoot: "C:\\Nimbus-data" }), /Refusing/);
});
