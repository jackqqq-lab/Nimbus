import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const { kindFromName, moveWithoutOverwrite, safeFileName } = await import("./files.js");

test("nama file tidak bisa keluar dari folder library", () => {
  assert.equal(safeFileName("../../etc/IMG_1.HEIC"), "IMG_1.HEIC");
  assert.equal(safeFileName("C:\\Windows\\IMG_1.HEIC"), "IMG_1.HEIC");
  assert.equal(safeFileName("a:b?.jpg"), "a_b_.jpg");
  assert.equal(safeFileName("CON.jpg"), "_CON.jpg");
  assert.equal(safeFileName("foto liburan é.jpg"), "foto liburan é.jpg");
});

test("jenis file dikenali tanpa membedakan huruf besar", () => {
  assert.equal(kindFromName("a.HEIC"), "photo");
  assert.equal(kindFromName("a.mov"), "video");
  assert.equal(kindFromName("a.exe"), null);
});

test("file bernama sama tidak saling menimpa", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  try {
    const moved: string[] = [];
    for (const content of ["satu", "dua"]) {
      const source = join(folder, `sumber-${content}`);
      await writeFile(source, content);
      moved.push(await moveWithoutOverwrite(source, join(folder, "tujuan"), "IMG_1.HEIC"));
    }
    assert.deepEqual(moved.map((path) => basename(path)), ["IMG_1.HEIC", "IMG_1 (1).HEIC"]);
    assert.equal(await readFile(moved[0]!, "utf8"), "satu");
    assert.equal(await readFile(moved[1]!, "utf8"), "dua");
  } finally {
    await rm(folder, { recursive: true });
  }
});
