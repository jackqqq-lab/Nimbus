import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const { kindFromName, moveThenRecord, moveWithoutOverwrite, safeFileName } = await import("./files.js");

test("file names can't escape the library folder", () => {
  assert.equal(safeFileName("../../etc/IMG_1.HEIC"), "IMG_1.HEIC");
  assert.equal(safeFileName("C:\\Windows\\IMG_1.HEIC"), "IMG_1.HEIC");
  assert.equal(safeFileName("a:b?.jpg"), "a_b_.jpg");
  assert.equal(safeFileName("CON.jpg"), "_CON.jpg");
  assert.equal(safeFileName("holiday photo é.jpg"), "holiday photo é.jpg");
});

test("file types are recognized regardless of letter case", () => {
  assert.equal(kindFromName("a.HEIC"), "photo");
  assert.equal(kindFromName("a.mov"), "video");
  assert.equal(kindFromName("a.exe"), null);
});

test("files with the same name don't overwrite each other", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  try {
    const moved: string[] = [];
    for (const content of ["one", "two"]) {
      const source = join(folder, `source-${content}`);
      await writeFile(source, content);
      moved.push(await moveWithoutOverwrite(source, join(folder, "target"), "IMG_1.HEIC"));
    }
    assert.deepEqual(moved.map((path) => basename(path)), ["IMG_1.HEIC", "IMG_1 (1).HEIC"]);
    assert.equal(await readFile(moved[0]!, "utf8"), "one");
    assert.equal(await readFile(moved[1]!, "utf8"), "two");
  } finally {
    await rm(folder, { recursive: true });
  }
});

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

test("when recording the new location fails, the file goes back and nothing is left behind", async () => {
  const root = await mkdtemp(join(tmpdir(), "nimbus-"));
  const source = join(root, "incoming.jpg");
  await writeFile(source, "photo");
  let attempted = "";
  await assert.rejects(
    moveThenRecord(source, join(root, "library"), "a.jpg", async (target) => {
      attempted = target;
      throw new Error("database is down");
    }),
    /database is down/,
  );
  assert.equal(await readFile(source, "utf8"), "photo");
  assert.equal(await exists(attempted), false);
});

test("when recording works, the file is in its new place", async () => {
  const root = await mkdtemp(join(tmpdir(), "nimbus-"));
  const source = join(root, "incoming.jpg");
  await writeFile(source, "photo");
  let recorded = "";
  const target = await moveThenRecord(source, join(root, "library"), "a.jpg", async (path) => {
    recorded = path;
  });
  assert.equal(recorded, target);
  assert.equal(await readFile(target, "utf8"), "photo");
  assert.equal(await exists(source), false);
});
