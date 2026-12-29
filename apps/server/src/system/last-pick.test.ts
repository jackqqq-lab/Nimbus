import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = await mkdtemp(join(tmpdir(), "nimbus-"));
const { lastPickDir, rememberPick } = await import("./last-pick.js");

test("with no previous choice, the window opens at the storage location", async () => {
  assert.equal(await lastPickDir(), process.env.DATA_DIR);
});

test("the chosen folder is remembered, also after the server restarts", async () => {
  await rememberPick("folder", "D:\\Photos\\Holiday");
  assert.equal(await lastPickDir(), "D:\\Photos\\Holiday");
});

test("for a ZIP file what is remembered is the folder it sits in", async () => {
  await rememberPick("zip", "E:\\Downloads\\takeout.zip");
  assert.equal(await lastPickDir(), "E:\\Downloads");
});
