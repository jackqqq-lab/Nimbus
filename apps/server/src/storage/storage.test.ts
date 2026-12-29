import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const { copyTree, listFiles } = await import("./storage.js");

test("copyTree copies all nested files and is safe to repeat", async () => {
  const base = await mkdtemp(join(tmpdir(), "nimbus-"));
  const from = join(base, "a");
  await mkdir(join(from, "2024", "05"), { recursive: true });
  await writeFile(join(from, "2024", "05", "x.jpg"), "satu");
  await writeFile(join(from, "y.mp4"), "dua dua");

  let bytes = 0;
  await copyTree(from, join(base, "b"), (n) => (bytes += n));
  assert.equal(bytes, 11);
  assert.equal(await readFile(join(base, "b", "2024", "05", "x.jpg"), "utf8"), "satu");

  await writeFile(join(from, "z.png"), "new");
  await copyTree(from, join(base, "b"));
  assert.equal((await listFiles(join(base, "b"))).length, 3);
});

test("a folder that doesn't exist counts as empty", async () => {
  assert.deepEqual(await listFiles(join(tmpdir(), "no-such-nimbus")), []);
});
