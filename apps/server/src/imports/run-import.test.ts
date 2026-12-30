import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const { adoptLegacyFolder, isEditedCopy, removeSettled } = await import("./run-import.js");

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

test("a watch-folder file is deleted once it is safe in the library", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "nimbus-")), "a.jpg");
  await writeFile(path, "x");
  await removeSettled(path, null);
  assert.equal(await exists(path), false);
});

test("a watch-folder file is left alone while its photo is still in the Trash", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "nimbus-")), "a.jpg");
  await writeFile(path, "x");
  await removeSettled(path, new Date());
  assert.equal(await exists(path), true);
});

test("files left in the old watch folder move to the new one, and an existing new folder is left alone", async () => {
  const root = await mkdtemp(join(tmpdir(), "nimbus-"));
  await mkdir(join(root, "old"));
  await writeFile(join(root, "old", "a.jpg"), "x");
  await adoptLegacyFolder(join(root, "old"), join(root, "new"));
  assert.equal(await exists(join(root, "new", "a.jpg")), true);
  assert.equal(await exists(join(root, "old")), false);
  await mkdir(join(root, "old2"));
  await writeFile(join(root, "old2", "b.jpg"), "x");
  await adoptLegacyFolder(join(root, "old2"), join(root, "new"));
  assert.equal(await exists(join(root, "old2", "b.jpg")), true);
});

test("an iCloud edited copy (-adjusted) is recognized, a regular photo isn't", () => {
  assert.equal(isEditedCopy("IMG_1741-adjusted.HEIC"), true);
  assert.equal(isEditedCopy("img_1741-ADJUSTED.jpg"), true);
  assert.equal(isEditedCopy("IMG_1741.HEIC"), false);
  assert.equal(isEditedCopy("IMG_1741_HEVC.MOV"), false);
  assert.equal(isEditedCopy("holiday-adjusted-bali.jpg"), false);
});

const { retry } = await import("./run-import.js");

test("retry tries again after a failure and gives up with the last error", async () => {
  let calls = 0;
  await retry(async () => {
    if (++calls < 3) throw new Error("database is down");
  }, 5, 1);
  assert.equal(calls, 3);

  calls = 0;
  await assert.rejects(
    retry(async () => {
      calls++;
      throw new Error("still down");
    }, 3, 1),
    /still down/,
  );
  assert.equal(calls, 3);
});

test("an iCloud file of a permanently deleted photo is deleted when it is downloaded again; other files are untouched", { skip: process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test" }, async () => {
  const { db, pool } = await import("../db/client.js");
  const { importedFiles } = await import("../db/schema.js");
  const { scanIcloud, markMissingAsPurged } = await import("./run-import.js");
  const { eq, inArray } = await import("drizzle-orm");
  const folder = await mkdtemp(join(tmpdir(), "nimbus-icloud-"));
  const file = (name: string, text: string) => writeFile(join(folder, name), text).then(() => join(folder, name));
  const purged = await file("PURGED.HEIC", "12345");
  const kept = await file("KEPT.HEIC", "12345");
  const changed = await file("CHANGED.HEIC", "123456789"); // same path as a purged record, but a different size: a new photo
  const fresh = await file("FRESH.HEIC", "1");
  const counted: string[] = [];
  const counter = { signal: new AbortController().signal, count: async (name: string) => (counted.push(name), true) };
  const paths = [purged, kept, changed, fresh, join(folder, "GONE.HEIC")];
  try {
    await db.insert(importedFiles).values([
      { path: purged, size: 5, purgedAt: new Date() },
      { path: kept, size: 5 },
      { path: changed, size: 5, purgedAt: new Date() },
      { path: join(folder, "GONE.HEIC"), size: 5 }, // a record from before purged_at existed, whose file is gone
    ]);
    await scanIcloud({} as never, "owner", counter as never, folder);
    assert.equal(await exists(purged), false, "the re-downloaded file is deleted");
    assert.equal(await exists(kept), true);
    assert.deepEqual(counted.sort(), ["CHANGED.HEIC", "FRESH.HEIC"], "only new files are imported, never the purged one");

    const [gone] = await db.select().from(importedFiles).where(eq(importedFiles.path, join(folder, "GONE.HEIC")));
    assert.equal(gone!.purgedAt, null);
    const { config } = await import("../config.js");
    await mkdir(config.icloudDir, { recursive: true });
    await markMissingAsPurged();
    const [after] = await db.select().from(importedFiles).where(eq(importedFiles.path, join(folder, "GONE.HEIC")));
    assert.notEqual(after!.purgedAt, null, "a record without a file counts as purged");
    const [still] = await db.select().from(importedFiles).where(eq(importedFiles.path, kept));
    assert.equal(still!.purgedAt, null, "a record with a file doesn't");
  } finally {
    await db.delete(importedFiles).where(inArray(importedFiles.path, paths));
    await pool.end();
  }
});
