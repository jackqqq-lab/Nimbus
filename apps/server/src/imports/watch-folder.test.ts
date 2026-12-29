import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, users } = await import("../db/schema.js");
const { config } = await import("../config.js");
const { scanWatchFolder } = await import("./run-import.js");
const { eq, inArray } = await import("drizzle-orm");

after(() => pool.end());

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  );

/** Locks a file like another program on Windows: it can't be read or deleted while the lock is held. */
async function lock(path: string): Promise<() => void> {
  const child = spawn("powershell.exe", [
    "-NoProfile",
    "-Command",
    `$f = [IO.File]::Open('${path.replaceAll("'", "''")}', 'Open', 'Read', 'None'); 'ready'; Start-Sleep 120`,
  ]);
  await new Promise<void>((resolve, reject) => {
    child.stdout.once("data", () => resolve());
    child.once("error", reject);
  });
  return () => child.kill();
}

test(
  "a locked file in the watch folder doesn't stop the other files from being imported",
  { skip: skip || (process.platform !== "win32" && "file locking here is Windows-only") },
  async () => {
    const [owner] = await db
      .insert(users)
      .values({ email: `${randomUUID()}@tes`, passwordHash: "x" })
      .returning({ id: users.id });
    const content = randomUUID();
    const checksum = createHash("sha1").update(content).digest("hex");
    await mkdir(config.watchDir, { recursive: true });
    // Names sort so the locked file comes first.
    const locked = join(config.watchDir, `${randomUUID()}-a.jpg`);
    const fine = join(config.watchDir, `${randomUUID()}-b.jpg`);
    await writeFile(locked, randomUUID());
    await writeFile(fine, content);

    const unlock = await lock(locked);
    try {
      const boss = { send: async () => null } as never;
      await assert.doesNotReject(scanWatchFolder(boss, 0));
      assert.equal(await exists(locked), true, "the locked file is kept for the next scan");
      assert.equal(await exists(fine), false, "the other file was imported and removed from the folder");
      const rows = await db.select({ id: assets.id }).from(assets).where(eq(assets.checksum, checksum));
      assert.equal(rows.length, 1);
    } finally {
      unlock();
      const rows = await db.select({ path: assets.path }).from(assets).where(eq(assets.checksum, checksum));
      await db.delete(assets).where(inArray(assets.checksum, [checksum]));
      await Promise.all(rows.map((row) => rm(row.path, { force: true })));
      await db.delete(users).where(eq(users.id, owner!.id));
    }
  },
);
