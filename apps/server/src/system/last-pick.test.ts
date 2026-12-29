import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = await mkdtemp(join(tmpdir(), "nimbus-"));
const { lastPickDir, rememberPick } = await import("./last-pick.js");

test("tanpa pilihan sebelumnya, jendela dibuka di lokasi penyimpanan", async () => {
  assert.equal(await lastPickDir(), process.env.DATA_DIR);
});

test("folder yang dipilih diingat, juga setelah server dijalankan ulang", async () => {
  await rememberPick("folder", "D:\\Foto\\Liburan");
  assert.equal(await lastPickDir(), "D:\\Foto\\Liburan");
});

test("untuk file ZIP yang diingat adalah folder tempat file itu berada", async () => {
  await rememberPick("zip", "E:\\Unduhan\\takeout.zip");
  assert.equal(await lastPickDir(), "E:\\Unduhan");
});
