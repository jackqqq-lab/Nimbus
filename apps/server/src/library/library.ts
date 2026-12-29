import { rm } from "node:fs/promises";
import { parse } from "node:path";
import { BadRequestException } from "@nestjs/common";
import type { LibraryAction, MapPoint, Memory, Storage } from "@nimbus/shared";
import { and, count, desc, eq, inArray, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { encodedVideoPath, previewPath, thumbnailPath } from "../assets/files.js";
import { filterAssets } from "../assets/filter.js";
import { config, storageRoot } from "../config.js";
import { db } from "../db/client.js";
import { diskOf } from "../storage/storage.js";
import { assetExif, assets, driveNodes, importedFiles } from "../db/schema.js";

const CHANGES: Record<
  Exclude<LibraryAction, "purge">,
  Partial<typeof assets.$inferInsert> | (() => { deletedAt: Date })
> = {
  favorite: { isFavorite: true },
  unfavorite: { isFavorite: false },
  archive: { isArchived: true },
  unarchive: { isArchived: false },
  trash: () => ({ deletedAt: new Date() }),
  restore: { deletedAt: null },
};

/** Video pasangan Live Photo selalu ikut fotonya. */
const withLiveVideos = (ownerId: string, ids: string[]) =>
  and(
    eq(assets.ownerId, ownerId),
    or(
      inArray(assets.id, ids),
      inArray(
        assets.id,
        db
          .select({ id: sql<string>`${assets.liveVideoId}` })
          .from(assets)
          .where(and(inArray(assets.id, ids), isNotNull(assets.liveVideoId))),
      ),
    ),
  );

export async function applyAction(ownerId: string, action: LibraryAction, ids: string[]): Promise<void> {
  if (action === "purge") return purge(and(withLiveVideos(ownerId, ids), isNotNull(assets.deletedAt)));
  const change = Object.hasOwn(CHANGES, action) ? CHANGES[action] : undefined;
  if (!change) throw new BadRequestException("Aksi tidak dikenal");
  await db
    .update(assets)
    .set(typeof change === "function" ? change() : change)
    .where(action === "favorite" ? and(withLiveVideos(ownerId, ids), eq(assets.isArchived, false)) : withLiveVideos(ownerId, ids));
}

/** Menghapus permanen. Datanya dulu, supaya tidak pernah ada foto di web yang filenya sudah hilang. */
async function purge(condition: SQL | undefined): Promise<void> {
  const removed = await db
    .delete(assets)
    .where(condition)
    .returning({ id: assets.id, path: assets.path, name: assets.originalName, source: assets.source });
  // Catatan "sudah diimpor" dilupakan juga, kalau tidak impor iCloud melewati file itu selamanya. Nama yang sama
  // dari folder lain ikut terlupa, dan itu aman: impornya cuma memeriksa ulang lewat checksum.
  const names = removed.filter((asset) => asset.source === "icloud").map((asset) => asset.name);
  if (names.length)
    await db.delete(importedFiles).where(inArray(sql`regexp_replace(${importedFiles.path}, '^.*[/\\\\]', '')`, names));
  for (const { id, path } of removed) {
    // Barisnya sudah hilang, jadi satu file yang terkunci (Windows) tidak boleh menghentikan sisanya.
    for (const file of [path, thumbnailPath(id), previewPath(id), encodedVideoPath(id)])
      await rm(file, { force: true }).catch((error) => console.error(`File tidak bisa dihapus, sisa di disk: ${file}`, error));
  }
}

export const emptyTrash = (ownerId: string) => purge(and(eq(assets.ownerId, ownerId), isNotNull(assets.deletedAt)));

export const purgeExpired = (before: Date) => purge(lt(assets.deletedAt, before));

export const deleteFailed = (ownerId: string) => purge(and(eq(assets.ownerId, ownerId), eq(assets.status, "failed")));

/** Foto di tanggal yang sama pada tahun-tahun sebelumnya. */
export async function memories(ownerId: string, today: string): Promise<Memory[]> {
  const date = sql<string>`to_char(${assets.takenLocal}, 'YYYY-MM-DD')`;
  return db
    .select({
      date,
      count: count(),
      coverId: sql<string>`(array_agg(${assets.id} order by ${assets.isFavorite} desc, ${assets.takenLocal}))[1]`,
    })
    .from(assets)
    .where(
      and(
        filterAssets(ownerId, {}),
        sql`to_char(${assets.takenLocal}, 'MM-DD') = ${today.slice(5)}`,
        lt(assets.takenLocal, `${today.slice(0, 4)}-01-01`),
      ),
    )
    .groupBy(date)
    .orderBy(desc(date));
}

export async function mapPoints(ownerId: string): Promise<MapPoint[]> {
  const rows = await db
    .select({ id: assets.id, latitude: assetExif.latitude, longitude: assetExif.longitude })
    .from(assets)
    .innerJoin(assetExif, eq(assetExif.assetId, assets.id))
    .where(and(filterAssets(ownerId, {}), isNotNull(assetExif.latitude), isNotNull(assetExif.longitude)))
    .orderBy(desc(assets.takenLocal));
  return rows as MapPoint[];
}

export async function cameras(ownerId: string): Promise<string[]> {
  const rows = await db
    .selectDistinct({ model: assetExif.model })
    .from(assetExif)
    .innerJoin(assets, eq(assets.id, assetExif.assetId))
    .where(and(eq(assets.ownerId, ownerId), isNotNull(assetExif.model)))
    .orderBy(assetExif.model);
  return rows.map((row) => row.model!);
}

export async function storage(ownerId: string): Promise<Storage> {
  const total = (column: typeof assets.size | typeof driveNodes.size, condition?: SQL) =>
    sql<number>`coalesce(sum(${column})${condition ? sql` filter (where ${condition})` : sql``}, 0)`.mapWith(Number);
  const live = isNull(assets.deletedAt);
  const [library] = await db
    .select({
      photos: total(assets.size, and(live, eq(assets.kind, "photo"))),
      videos: total(assets.size, and(live, eq(assets.kind, "video"))),
      trash: total(assets.size, isNotNull(assets.deletedAt)),
    })
    .from(assets)
    .where(eq(assets.ownerId, ownerId));
  const [drive] = await db
    .select({ drive: total(driveNodes.size) })
    .from(driveNodes)
    .where(eq(driveNodes.ownerId, ownerId));
  // Drive tempat data disimpan sekarang, bukan DATA_DIR, karena lokasinya bisa dipindah.
  const root = storageRoot();
  const disk = await diskOf(root);
  return { ...library!, ...drive!, diskFree: disk.free, diskTotal: disk.total, diskName: parse(root).root };
}
