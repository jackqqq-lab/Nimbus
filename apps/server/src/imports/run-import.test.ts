import assert from "node:assert/strict";
import { access, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const { isEditedCopy, removeSettled } = await import("./run-import.js");

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

test("file folder pantau dihapus setelah aman di library", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "nimbus-")), "a.jpg");
  await writeFile(path, "x");
  await removeSettled(path, null);
  assert.equal(await exists(path), false);
});

test("file folder pantau dibiarkan kalau fotonya masih di Sampah", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "nimbus-")), "a.jpg");
  await writeFile(path, "x");
  await removeSettled(path, new Date());
  assert.equal(await exists(path), true);
});

test("salinan hasil edit iCloud (-adjusted) dikenali, foto biasa tidak", () => {
  assert.equal(isEditedCopy("IMG_1741-adjusted.HEIC"), true);
  assert.equal(isEditedCopy("img_1741-ADJUSTED.jpg"), true);
  assert.equal(isEditedCopy("IMG_1741.HEIC"), false);
  assert.equal(isEditedCopy("IMG_1741_HEVC.MOV"), false);
  assert.equal(isEditedCopy("liburan-adjusted-bali.jpg"), false);
});
