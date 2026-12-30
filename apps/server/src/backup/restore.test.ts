import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import pg from "pg";

// Restores into a new database ending in _test and a new folder inside a temporary one. Nothing real is touched.
const work = await mkdtemp(join(tmpdir(), "nimbus-restore-"));
process.env.DATA_DIR = join(work, "env-data");
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test";

const { db, pool } = await import("../db/client.js");
const { assets, users } = await import("../db/schema.js");
const { runBackup, sha1 } = await import("./backup.js");
const { restoreBackup } = await import("./restore.js");
const { eq } = await import("drizzle-orm");

const RESTORED = "nimbus_restoring_test";
const admin = new pg.Client({ database: "postgres" });
await admin.connect();
const dropRestored = () => admin.query(`drop database if exists "${RESTORED}" with (force)`);
after(async () => {
  await dropRestored();
  await admin.end();
  await pool.end();
  await rm(work, { recursive: true, force: true });
});

test("a backup restores into a new database and a data folder somewhere else, with the paths changed to match", { skip }, async () => {
  const [owner] = await db.insert(users).values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" }).returning({ id: users.id });
  const ownerId = owner!.id;
  const oldRoot = join(work, "old-machine", "Nimbus-data");
  const disk = join(work, "backup-disk");
  const newRoot = join(work, "new-machine", "D", "nimbus");
  try {
    await mkdir(join(oldRoot, "library", "2026", "01"), { recursive: true });
    await mkdir(join(oldRoot, "inbox", "manual"), { recursive: true });
    const originals = {
      ready: join(oldRoot, "library", "2026", "01", "ready.jpg"),
      staged: join(oldRoot, "inbox", "manual", "staged.heic"),
    };
    await writeFile(originals.ready, "a finished photo");
    await writeFile(originals.staged, "a photo that was still being processed");
    for (const [name, path] of Object.entries(originals))
      await db.insert(assets).values({ ownerId, kind: "photo", status: name === "ready" ? "ready" : "processing", path, originalName: name, checksum: `${ownerId}-${name}`, size: 1, takenLocal: "2026-01-01 00:00:00" });
    await runBackup(disk, oldRoot);

    // Refusals first: nothing may be overwritten.
    await mkdir(newRoot, { recursive: true });
    await writeFile(join(newRoot, "something.txt"), "already here");
    await assert.rejects(restoreBackup({ backup: disk, data: newRoot, database: RESTORED }), /isn't empty/);
    await rm(join(newRoot, "something.txt"));
    await assert.rejects(restoreBackup({ backup: disk, data: newRoot, database: process.env.PGDATABASE! }), /already has data/);
    await assert.rejects(restoreBackup({ backup: join(work, "nothing-here"), data: newRoot, database: RESTORED }), /no Nimbus backup/);
    await assert.rejects(restoreBackup({ backup: disk, data: join(disk, "Nimbus-backup", "inside"), database: RESTORED }), /separate/);

    const result = await restoreBackup({ backup: disk, data: newRoot, database: RESTORED });
    // Other test files leave their own rows in this shared database, so only the photos of this test are looked at.
    assert.deepEqual({ without: result.without.filter((path) => path.startsWith(work)), files: result.files }, { without: [], files: 2 });

    const restored = new pg.Client({ database: RESTORED });
    await restored.connect();
    try {
      const rows = (await restored.query("select original_name as name, path from assets where owner_id = $1 order by 1", [ownerId])).rows;
      assert.deepEqual(rows.map((row) => row.name), ["ready", "staged"]);
      assert.deepEqual(rows.map((row) => row.path), [join(newRoot, "library", "2026", "01", "ready.jpg"), join(newRoot, "inbox", "manual", "staged.heic")]);
      // The same bytes as the originals, by hash.
      for (const row of rows) assert.equal(await sha1(row.path), await sha1(originals[row.name as keyof typeof originals]));
    } finally {
      await restored.end();
    }
    assert.equal(await readFile(join(newRoot, "library", "2026", "01", "ready.jpg"), "utf8"), "a finished photo");
    // The data folder in .env differs from the new root, so Nimbus is told where to look.
    assert.equal(JSON.parse(await readFile(join(process.env.DATA_DIR!, "storage.json"), "utf8")).root, newRoot);
  } finally {
    await db.delete(assets).where(eq(assets.ownerId, ownerId));
    await db.delete(users).where(eq(users.id, ownerId));
  }
});
