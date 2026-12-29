import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, importedFiles, users } = await import("../db/schema.js");
const { emptyTrash } = await import("./library.js");
const { thumbnailPath } = await import("../assets/files.js");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

test("permanently deleting an iCloud photo also forgets its import record, so it can be imported again", { skip }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;
  const gone = `C:\\inbox\\icloud\\2025\\${ownerId}\\IMG_1.HEIC`;
  const kept = `C:\\inbox\\icloud\\2025\\${ownerId}\\IMG_2.HEIC`;
  await db.insert(importedFiles).values([
    { path: gone, size: 1 },
    { path: kept, size: 1 },
  ]);
  await db.insert(assets).values({
    ownerId,
    kind: "photo",
    status: "ready",
    path: "C:\\library\\IMG_1.HEIC",
    originalName: "IMG_1.HEIC",
    checksum: ownerId,
    size: 1,
    takenLocal: "2026-01-01 00:00:00",
    source: "icloud",
    deletedAt: new Date(),
  });

  await emptyTrash(ownerId);

  const left = (await db.select().from(importedFiles)).map((row) => row.path);
  assert.equal(left.includes(gone), false);
  assert.equal(left.includes(kept), true);
  await db.delete(importedFiles).where(eq(importedFiles.path, kept));
  await db.delete(users).where(eq(users.id, ownerId));
});

const exists = (path: string) => readFile(path).then(
  () => true,
  (error: NodeJS.ErrnoException) => error.code !== "ENOENT",
);

test("one file that can't be deleted doesn't stop the rest of a permanent delete", { skip }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));

  // A folder containing a file can't be deleted by a plain `rm`, so it fails the same way as a locked file.
  const stuck = join(folder, "locked.jpg");
  await mkdir(stuck);
  await writeFile(join(stuck, "isi"), "x");
  const fine = join(folder, "regular.jpg");
  await writeFile(fine, "x");

  const rows = [
    { path: stuck, checksum: `${ownerId}-1` },
    { path: fine, checksum: `${ownerId}-2` },
  ];
  const inserted = await db
    .insert(assets)
    .values(
      rows.map(({ path, checksum }) => ({
        ownerId,
        kind: "photo" as const,
        status: "ready" as const,
        path,
        originalName: "x.jpg",
        checksum,
        size: 1,
        takenLocal: "2026-01-01 00:00:00",
        deletedAt: new Date(),
      })),
    )
    .returning({ id: assets.id, path: assets.path });
  const stuckAsset = inserted.find((row) => row.path === stuck)!;
  await mkdir(join(thumbnailPath(stuckAsset.id), ".."), { recursive: true });
  await writeFile(thumbnailPath(stuckAsset.id), "x");

  await assert.doesNotReject(emptyTrash(ownerId));

  assert.equal(await exists(fine), false);
  assert.equal(await exists(thumbnailPath(stuckAsset.id)), false);
  await db.delete(users).where(eq(users.id, ownerId));
});
