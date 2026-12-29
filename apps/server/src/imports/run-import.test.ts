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
