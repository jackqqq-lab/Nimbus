import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, faces, people, users } = await import("../db/schema.js");
const { PeopleController } = await import("./people.controller.js");
const { NotFoundException } = await import("@nestjs/common");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

test("a face thumbnail whose photo preview is gone answers 404, not a server error", { skip }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning();
  const [asset] = await db
    .insert(assets)
    .values({ ownerId: owner!.id, kind: "photo", status: "ready", path: "x", originalName: "x.jpg", checksum: owner!.id, size: 1, takenLocal: "2026-01-01 00:00:00" })
    .returning({ id: assets.id });
  const [person] = await db.insert(people).values({ ownerId: owner!.id }).returning({ id: people.id });
  const [face] = await db
    .insert(faces)
    .values({ assetId: asset!.id, personId: person!.id, x: 0.1, y: 0.1, width: 0.2, height: 0.2, score: 1, embedding: Buffer.alloc(4) })
    .returning({ id: faces.id });

  await assert.rejects(new PeopleController().face(owner as never, face!.id, {} as never), NotFoundException);
  await db.delete(users).where(eq(users.id, owner!.id));
});
