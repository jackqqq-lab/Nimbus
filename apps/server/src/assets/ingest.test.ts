import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, users } = await import("../db/schema.js");
const { ingest } = await import("./ingest.js");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

const boss = { send: async () => null } as never;
const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

async function seed(text: string, path: string) {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const [row] = await db
    .insert(assets)
    .values({
      ownerId: owner!.id,
      kind: "photo",
      status: "ready",
      path,
      originalName: "a.jpg",
      checksum: sha1(text),
      size: text.length,
      takenLocal: "2026-01-01 00:00:00",
    })
    .returning({ id: assets.id });
  return { ownerId: owner!.id, id: row!.id };
}

test("re-uploading a photo whose file is gone from disk reconnects the old row to the new file", { skip }, async () => {
  const { ownerId, id } = await seed("photo contents", join(tmpdir(), "nimbus-missing", "a.jpg"));

  const result = await ingest(boss, { ownerId, name: "a.jpg", takenLocal: "2026-01-01 00:00:00", source: "upload" }, Readable.from(["photo contents"]));

  assert.deepEqual(result, { id, duplicate: false });
  const [row] = await db.select().from(assets).where(eq(assets.id, id));
  assert.notEqual(row!.path, join(tmpdir(), "nimbus-missing", "a.jpg"));
  assert.equal(row!.status, "processing");
  await db.delete(users).where(eq(users.id, ownerId));
});

test("a photo whose file still exists is still treated as a duplicate", { skip }, async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  await writeFile(join(folder, "a.jpg"), "photo contents");
  const { ownerId, id } = await seed("photo contents", join(folder, "a.jpg"));

  const result = await ingest(boss, { ownerId, name: "a.jpg", takenLocal: "2026-01-01 00:00:00", source: "upload" }, Readable.from(["photo contents"]));

  assert.deepEqual(result, { id, duplicate: true });
  await db.delete(users).where(eq(users.id, ownerId));
});
