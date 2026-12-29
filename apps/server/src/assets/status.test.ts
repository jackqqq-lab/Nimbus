import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, users } = await import("../db/schema.js");
const { AssetsService } = await import("./assets.service.js");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

test("the status counts failed files, and how many of them came from the watch folder", { skip }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;
  const add = (source: string, status: "failed" | "ready" | "processing") =>
    db.insert(assets).values({
      ownerId,
      kind: "photo",
      status,
      path: `C:\\none\\${crypto.randomUUID()}.jpg`,
      originalName: "a.jpg",
      checksum: crypto.randomUUID(),
      size: 1,
      takenLocal: "2026-01-01 00:00:00",
      source,
    });
  await add("watch", "failed");
  await add("watch", "failed");
  await add("upload", "failed");
  await add("watch", "ready");
  await add("icloud", "processing");

  const status = await new AssetsService(null as never).status(ownerId);
  assert.deepEqual(status, { processing: 1, failed: 3, failedOnlyCopy: 2 });
  await db.delete(assets).where(eq(assets.ownerId, ownerId));
  await db.delete(users).where(eq(users.id, ownerId));
});
