import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();

// Tes ini menulis ke database sungguhan, jadi hanya jalan di database khusus tes: PGDATABASE=nimbus_test.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test dan DATA_DIR sementara";

const { db, pool } = await import("../db/client.js");
const { driveNodes, users } = await import("../db/schema.js");
const { config } = await import("../config.js");
const { createFolder, emptyDriveTrash, listTrash, purgeNode, trashNode } = await import("./drive.js");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

test("hapus permanen folder tidak ikut menghapus file lain yang sudah di Sampah", { skip }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;

  const { id: folderId } = await createFolder(ownerId, null, "album");
  const [file] = await db
    .insert(driveNodes)
    .values({ ownerId, parentId: folderId, name: "a.txt", isFolder: false, size: 1 })
    .returning({ id: driveNodes.id });
  await writeFile(join(config.driveDir, "album", "a.txt"), "x");

  await trashNode(ownerId, file!.id);
  await trashNode(ownerId, folderId);
  await purgeNode(ownerId, folderId);

  const left = await listTrash(ownerId);
  assert.deepEqual(
    left.map((node) => node.id),
    [file!.id],
  );
  await db.delete(users).where(eq(users.id, ownerId));
});

/** Mengunci file seperti program lain di Windows: tidak bisa dihapus selama kuncinya dipegang. */
async function lock(path: string): Promise<() => void> {
  const child = spawn("powershell.exe", [
    "-NoProfile",
    "-Command",
    `$f = [IO.File]::Open('${path.replaceAll("'", "''")}', 'Open', 'Read', 'None'); 'siap'; Start-Sleep 120`,
  ]);
  await new Promise<void>((resolve, reject) => {
    child.stdout.once("data", () => resolve());
    child.once("error", reject);
  });
  return () => child.kill();
}

test("file Drive yang terkunci tetap di Sampah, dan yang lain tetap terhapus", { skip: skip || (process.platform !== "win32" && "kunci file ini khusus Windows") }, async () => {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const ownerId = owner!.id;

  await mkdir(config.driveDir, { recursive: true });
  const added: string[] = [];
  for (const name of ["terkunci.txt", "biasa.txt"]) {
    const [row] = await db
      .insert(driveNodes)
      .values({ ownerId, parentId: null, name, isFolder: false, size: 1 })
      .returning({ id: driveNodes.id });
    await writeFile(join(config.driveDir, name), "x");
    await trashNode(ownerId, row!.id);
    added.push(row!.id);
  }
  const [stuckId, fineId] = added as [string, string];
  const unlock = await lock(join(config.driveTrashDir, stuckId));
  try {
    await assert.doesNotReject(emptyDriveTrash(ownerId));
    assert.deepEqual((await listTrash(ownerId)).map((node) => node.id), [stuckId]);
  } finally {
    unlock();
  }
  assert.ok(fineId);

  // Setelah kunci dilepas, pembersihan berikutnya bisa menyelesaikannya.
  await new Promise((done) => setTimeout(done, 500));
  await emptyDriveTrash(ownerId);
  assert.deepEqual(await listTrash(ownerId), []);
  await db.delete(users).where(eq(users.id, ownerId));
});
