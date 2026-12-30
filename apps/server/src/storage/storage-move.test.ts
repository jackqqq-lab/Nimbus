import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { after, test } from "node:test";
import pg from "pg";

// This test moves a data folder and then deletes the old one, so it only runs on a test database and a temporary folder.
const work = await mkdtemp(join(tmpdir(), "nimbus-move-"));
const dataDir = join(work, "old-data");
process.env.DATA_DIR = dataDir;
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test";

// A move refuses to start while any photo is "processing", and other test files leave such rows in the shared test
// database. So this test gets a database of its own, created here and dropped afterwards.
const DATABASE = "nimbus_move_test";
const admin = new pg.Client({ database: "postgres" });
if (!skip) {
  await admin.connect();
  await admin.query(`drop database if exists "${DATABASE}" with (force)`);
  await admin.query(`create database "${DATABASE}"`);
  process.env.PGDATABASE = DATABASE;
  execFileSync(process.execPath, [fileURLToPath(new URL("../db/setup.js", import.meta.url))], { env: process.env, stdio: "ignore" });
}

const { db, pool } = await import("../db/client.js");
const { assets, importedFiles, users } = await import("../db/schema.js");
const { config, storageRoot } = await import("../config.js");
const { currentJob, deleteLeftover, startMove } = await import("./storage.js");
const { eq } = await import("drizzle-orm");

after(async () => {
  await pool.end();
  if (!skip) {
    await admin.query(`drop database if exists "${DATABASE}" with (force)`);
    await admin.end();
  }
});
const exists = (path: string) => stat(path).then(() => true, () => false);
const insideWork = (path: string) => {
  const rel = relative(work, path);
  return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
};

test("moving the data updates every record and file, and the old folders can then be deleted", { skip }, async () => {
  // Nothing below may ever touch a folder outside the temporary one, whatever the environment says.
  assert.ok(insideWork(config.dataDir) && insideWork(storageRoot()), `refusing to run: the data folder is ${config.dataDir}`);

  const [owner] = await db.insert(users).values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" }).returning({ id: users.id });
  const ownerId = owner!.id;
  const target = join(work, "new-data");
  const files = {
    library: join(config.libraryDir, "2026", "01", "ready.jpg"),
    // A photo that failed to process still has its original in the staging folder.
    staged: join(config.inboxDir, "failed-one.heic"),
    icloud: join(config.icloudDir, "IMG_0001.HEIC"),
  };
  try {
    for (const path of Object.values(files)) {
      await mkdir(join(path, ".."), { recursive: true });
      await writeFile(path, `contents of ${path}`);
    }
    const add = (name: string, path: string, status: "ready" | "failed") =>
      db.insert(assets).values({ ownerId, kind: "photo", status, path, originalName: name, checksum: `${ownerId}-${name}`, size: 1, takenLocal: "2026-01-01 00:00:00" });
    await add("ready.jpg", files.library, "ready");
    await add("failed-one.heic", files.staged, "failed");
    await db.insert(importedFiles).values({ path: files.icloud, size: 1 });

    await startMove(target);
    for (let waited = 0; currentJob()?.phase === "copying"; waited += 100) {
      assert.ok(waited < 30_000, "the move didn't finish");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.equal(currentJob()?.phase, "done", currentJob()?.error ?? "");
    assert.equal(storageRoot(), target);

    const moved = {
      library: join(target, "library", "2026", "01", "ready.jpg"),
      staged: join(target, "inbox", "manual", "failed-one.heic"),
      icloud: join(target, "inbox", "icloud", "IMG_0001.HEIC"),
    };
    const rows = await db.select({ path: assets.path }).from(assets).where(eq(assets.ownerId, ownerId));
    assert.deepEqual(rows.map((row) => row.path).sort(), [moved.library, moved.staged].sort(), "both photos point at the new folder, including the one in staging");
    assert.equal((await db.select().from(importedFiles).where(eq(importedFiles.path, moved.icloud))).length, 1);
    for (const [name, path] of Object.entries(moved)) assert.equal(await readFile(path, "utf8"), `contents of ${files[name as keyof typeof files]}`);

    // The old data stays until the owner says so; then it is gone and the new data is untouched.
    assert.equal(await exists(files.library), true);
    await deleteLeftover();
    for (const path of Object.values(files)) assert.equal(await exists(path), false);
    for (const path of Object.values(moved)) assert.equal(await exists(path), true);
    assert.equal((await db.select({ path: assets.path }).from(assets).where(eq(assets.ownerId, ownerId))).length, 2);
  } finally {
    await db.delete(users).where(eq(users.id, ownerId));
    await db.delete(importedFiles).where(eq(importedFiles.path, join(target, "inbox", "icloud", "IMG_0001.HEIC")));
  }
});
