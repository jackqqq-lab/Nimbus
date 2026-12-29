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
const { eq, inArray } = await import("drizzle-orm");

after(() => pool.end());

const exists = (path: string) => readFile(path).then(
  () => true,
  (error: NodeJS.ErrnoException) => error.code !== "ENOENT",
);

test("permanently deleting an iCloud photo removes its downloaded copy but keeps the import record, so it doesn't come back", { skip }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  // icloudpd uses a folder per date: the same name and a different size is another photo.
  await mkdir(join(folder, "a"));
  await mkdir(join(folder, "b"));
  const gone = join(folder, "a", "IMG_1.HEIC");
  const sameNameOtherSize = join(folder, "b", "IMG_1.HEIC");
  await writeFile(gone, "x");
  await writeFile(sameNameOtherSize, "xxx");
  await db.insert(importedFiles).values([
    { path: gone, size: 1 },
    { path: sameNameOtherSize, size: 3 },
  ]);
  await db.insert(assets).values({
    ownerId,
    kind: "photo",
    status: "ready",
    path: join(folder, "library.heic"),
    originalName: "IMG_1.HEIC",
    checksum: ownerId,
    size: 1,
    takenLocal: "2026-01-01 00:00:00",
    source: "icloud",
    deletedAt: new Date(),
  });

  await emptyTrash(ownerId);

  assert.equal(await exists(gone), false);
  assert.equal(await exists(sameNameOtherSize), true);
  const left = (await db.select().from(importedFiles)).map((row) => row.path);
  assert.equal(left.includes(gone), true);
  assert.equal(left.includes(sameNameOtherSize), true);
  await db.delete(importedFiles).where(inArray(importedFiles.path, [gone, sameNameOtherSize]));
  await db.delete(users).where(eq(users.id, ownerId));
});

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
