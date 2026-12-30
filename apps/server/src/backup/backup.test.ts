import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, users } = await import("../db/schema.js");
const { BACKUP_DIR, checkBackupTarget, isDue, physicalDisk, runBackup, STAGING } = await import("./backup.js");
const { restoreCheck } = await import("./restore-check.js");
const { eq, inArray } = await import("drizzle-orm");

after(() => pool.end());

const idle = { running: false, startedAt: null, finishedAt: null, ok: null, error: null, files: 0, bytes: 0, copied: 0, failed: 0, verified: false, repaired: 0, progress: null };
const hours = (n: number) => new Date(Date.now() - n * 3_600_000).toISOString();

test("a backup is only due when a folder is chosen and the schedule or the owner says so", () => {
  const on = { path: "E:\\b", schedule: "daily" as const, requestedAt: null, verify: false };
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

test("a folder on another drive letter but the same physical disk is refused", async () => {
  const disk = async (path: string) => (path.startsWith("D:") || path.startsWith("E:") ? "disk 0" : "disk 1");
  await assert.rejects(checkBackupTarget("E:\\backup", "D:\\Nimbus-data", disk), /another disk.*same physical disk/);
  const real = async (path: string) => (path.startsWith("D:") ? "disk 0" : "disk 1");
  const folder = join(await mkdtemp(join(tmpdir(), "nimbus-")), "b");
  assert.equal(await checkBackupTarget(folder, "D:\\Nimbus-data", real), folder, "a folder on a different disk is accepted");
});

test("a disk that can't be identified doesn't block, and the real disks of this machine can be read", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "nimbus-")), "b");
  assert.equal(await checkBackupTarget(folder, "Z:\\data", async () => null), folder);
  const here = await physicalDisk(tmpdir());
  assert.ok(here === null || /^(disk|device) \d+$/.test(here), String(here));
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
      ownerId,
      strictTables: false, // other test files change this database at the same time
      inspect: async (restored) => {
        restoredAssets = Number((await restored.query("select count(*) from assets where owner_id = $1", [ownerId])).rows[0].count);
      },
    });
    assert.equal(report.files.live, 3);
    assert.equal(report.files.restored, 3);
    assert.deepEqual([report.files.missing, report.files.different], [[], []]);
    assert.deepEqual({ withFile: report.assets.withFile, without: report.assets.without }, { withFile: 2, without: [] });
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

const fakeDump = async (file: string) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, "dump");
};
const exists = (path: string) => stat(path).then(() => true, () => false);

test("a copy is written as a .part file and only renamed after the checksum matches; a failed copy leaves nothing behind", async () => {
  const work = await mkdtemp(join(tmpdir(), "nimbus-"));
  const [root, target] = [join(work, "live"), join(work, "disk")];
  const backup = join(target, BACKUP_DIR, "files");
  try {
    await mkdir(join(root, "library"), { recursive: true });
    await writeFile(join(root, "library", "a.jpg"), "photo a");
    await writeFile(join(root, "library", "b.jpg"), "photo b");
    // b.jpg can't be written because a folder sits where it must go, so the rename step fails.
    await mkdir(join(backup, "library", "b.jpg"), { recursive: true });
    // A copy that was cut off by a power failure in an earlier run.
    await writeFile(join(backup, "library", "c.jpg.nimbus-part"), "half");

    const result = await runBackup(target, root, undefined, fakeDump);
    assert.equal(result.failed.length, 1);
    assert.match(result.failed[0]!, /b\.jpg/);
    assert.equal(await readFile(join(backup, "library", "a.jpg"), "utf8"), "photo a");
    assert.deepEqual((await readdir(join(backup, "library"))).sort(), ["a.jpg", "b.jpg"], "no .part file is left, and the old half copy was removed");
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test("a backup file with the right size but wrong contents is found and copied again by a check, not by an ordinary run", async () => {
  const work = await mkdtemp(join(tmpdir(), "nimbus-"));
  const [root, target] = [join(work, "live"), join(work, "disk")];
  const copy = join(target, BACKUP_DIR, "files", "library", "a.jpg");
  try {
    await mkdir(join(root, "library"), { recursive: true });
    await writeFile(join(root, "library", "a.jpg"), "original contents");
    await writeFile(join(root, "library", "b.jpg"), "other photo!!!!!");
    await runBackup(target, root, undefined, fakeDump);
    await writeFile(copy, "damaged contents!"); // same length as the original
    assert.equal((await stat(copy)).size, (await stat(join(root, "library", "a.jpg"))).size);

    const ordinary = await runBackup(target, root, undefined, fakeDump);
    assert.equal(ordinary.repaired, 0);
    assert.equal(await readFile(copy, "utf8"), "damaged contents!", "an ordinary run trusts the size");

    const checked = await runBackup(target, root, undefined, fakeDump, { verify: true });
    assert.deepEqual({ repaired: checked.repaired, failed: checked.failed }, { repaired: 1, failed: [] });
    assert.equal(await readFile(copy, "utf8"), "original contents");
    const again = await runBackup(target, root, undefined, fakeDump, { verify: true });
    assert.equal(again.repaired, 0, "a good backup is left alone");
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test("files of photos that aren't ready yet are backed up too, and one that moves to the library meanwhile isn't a failure", async () => {
  const work = await mkdtemp(join(tmpdir(), "nimbus-"));
  const [root, target] = [join(work, "live"), join(work, "disk")];
  try {
    await mkdir(join(root, STAGING), { recursive: true });
    await writeFile(join(root, STAGING, "processing.heic"), "only copy of a photo from the watch folder");
    await writeFile(join(root, STAGING, "moving.heic"), "becomes a library photo during the backup");

    const result = await runBackup(target, root, undefined, async (file) => {
      await fakeDump(file);
      await rm(join(root, STAGING, "moving.heic")); // the worker finished it between listing and copying
    });
    assert.deepEqual(result.failed, []);
    assert.equal(await readFile(join(target, BACKUP_DIR, "files", STAGING, "processing.heic"), "utf8"), "only copy of a photo from the watch folder");
    assert.equal(await exists(join(target, BACKUP_DIR, "files", STAGING, "moving.heic")), false);
    assert.equal(result.files, 1);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
});

test("the restore check fails when a photo has no file, and covers photos that are still processing", { skip }, async () => {
  const work = await mkdtemp(join(tmpdir(), "nimbus-"));
  const root = join(work, "live");
  const [owner] = await db.insert(users).values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" }).returning({ id: users.id });
  const ownerId = owner!.id;
  const add = (name: string, path: string, status: "ready" | "processing") =>
    db.insert(assets).values({ ownerId, kind: "photo", status, path, originalName: name, checksum: `${ownerId}-${name}`, size: 1, takenLocal: "2026-01-01 00:00:00" });
  const check = (target: string, n: number) =>
    restoreCheck({ backup: target, liveRoot: root, restoreDatabase: "nimbus_restore_check", restoreRoot: join(work, `nimbus-restore-check-${n}`), strictTables: false, ownerId });
  try {
    await mkdir(join(root, STAGING), { recursive: true });
    await mkdir(join(root, "library", "2026", "01"), { recursive: true });
    await writeFile(join(root, STAGING, "new.heic"), "a photo still being processed");
    await writeFile(join(root, "library", "2026", "01", "old.jpg"), "a finished photo");
    await add("new.heic", join(root, STAGING, "new.heic"), "processing");
    await add("old.jpg", join(root, "library", "2026", "01", "old.jpg"), "ready");

    const good = join(work, "disk-1");
    await runBackup(good, root);
    const fine = await check(good, 1);
    assert.deepEqual({ ok: fine.ok, withFile: fine.assets.withFile, without: fine.assets.without }, { ok: true, withFile: 2, without: [] });

    // A row whose file was never there (deleted by hand, or a failed move), and one pointing outside every backed-up folder.
    const lost = join(root, "library", "2026", "01", "lost.jpg");
    const outside = join(work, "elsewhere", "far.jpg");
    await add("lost.jpg", lost, "ready");
    await add("far.jpg", outside, "ready");
    const bad = join(work, "disk-2");
    await runBackup(bad, root);
    const broken = await check(bad, 2);
    assert.equal(broken.ok, false);
    assert.deepEqual(broken.assets.without.sort(), [lost, outside].sort());
  } finally {
    await db.delete(users).where(eq(users.id, ownerId));
    await rm(work, { recursive: true, force: true });
  }
});

test("a backup cut off by a shutdown is tried again even when the schedule is Off, and a check stays a check", { skip }, async () => {
  const { backupState, markInterruptedBackup, requestBackup } = await import("./backup.js");
  const { settings } = await import("../db/schema.js");
  const keep = await db.select().from(settings).where(inArray(settings.key, ["backup", "backup-status"]));
  const put = (key: string, value: unknown) => db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  try {
    await put("backup", { path: join(tmpdir(), "somewhere-else"), schedule: "off", requestedAt: null, verify: false });
    await put("backup-status", { ...idle, ok: true, startedAt: hours(30), finishedAt: hours(30) });
    await requestBackup(true);
    // The worker started it, then died.
    const started = new Date().toISOString();
    await put("backup-status", { ...idle, running: true, startedAt: started, progress: { done: 1, total: 2 } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await markInterruptedBackup();

    const { settings: saved, status } = await backupState();
    assert.equal(status.running, false);
    assert.equal(status.ok, false);
    assert.equal(saved.verify, true, "the check is still a check");
    assert.equal(isDue(saved, { ...status, startedAt: started }, new Date()), true);

    // Nothing was running: nothing changes.
    const before = (await backupState()).settings.requestedAt;
    await markInterruptedBackup();
    assert.equal((await backupState()).settings.requestedAt, before);
  } finally {
    await db.delete(settings).where(inArray(settings.key, ["backup", "backup-status"]));
    if (keep.length) await db.insert(settings).values(keep);
  }
});
