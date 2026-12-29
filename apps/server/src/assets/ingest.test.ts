import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// Tes ini menulis ke database sungguhan, jadi hanya jalan di database khusus tes.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test dan DATA_DIR sementara";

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

test("upload ulang foto yang filenya sudah hilang dari disk menyambungkan baris lama ke file baru", { skip }, async () => {
  const { ownerId, id } = await seed("isi foto", join(tmpdir(), "nimbus-hilang", "a.jpg"));

  const result = await ingest(boss, { ownerId, name: "a.jpg", takenLocal: "2026-01-01 00:00:00", source: "upload" }, Readable.from(["isi foto"]));

  assert.deepEqual(result, { id, duplicate: false });
  const [row] = await db.select().from(assets).where(eq(assets.id, id));
  assert.notEqual(row!.path, join(tmpdir(), "nimbus-hilang", "a.jpg"));
  assert.equal(row!.status, "processing");
  await db.delete(users).where(eq(users.id, ownerId));
});

test("foto yang filenya masih ada tetap dianggap duplikat", { skip }, async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  await writeFile(join(folder, "a.jpg"), "isi foto");
  const { ownerId, id } = await seed("isi foto", join(folder, "a.jpg"));

  const result = await ingest(boss, { ownerId, name: "a.jpg", takenLocal: "2026-01-01 00:00:00", source: "upload" }, Readable.from(["isi foto"]));

  assert.deepEqual(result, { id, duplicate: true });
  await db.delete(users).where(eq(users.id, ownerId));
});
