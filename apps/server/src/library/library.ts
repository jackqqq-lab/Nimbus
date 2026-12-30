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
  if (!change) throw new BadRequestException("Unknown action");
  await db
    .update(assets)
    .set(typeof change === "function" ? change() : change)
    .where(action === "favorite" ? and(withLiveVideos(ownerId, ids), eq(assets.isArchived, false)) : withLiveVideos(ownerId, ids));
}

/** Permanent delete. The data first, so the web never shows a photo whose file is gone. */
async function purge(condition: SQL | undefined): Promise<void> {
  const removed = await db
    .delete(assets)
    .where(condition)
    .returning({ id: assets.id, path: assets.path, name: assets.originalName, size: assets.size, source: assets.source });
  // The "already imported" record stays on purpose, marked as purged: if icloudpd downloads the file again, the import
  // deletes it, so a deleted photo doesn't come back or sit on the disk. Only the downloaded copy is removed. icloudpd
  // uses a folder per date, so the same name can exist twice: the name and the size must both match.
  for (const { name, size } of removed.filter((asset) => asset.source === "icloud")) {
    const sources = await db
      .select({ path: importedFiles.path })
      .from(importedFiles)
      .where(and(eq(sql`regexp_replace(${importedFiles.path}, '^.*[/\\\\]', '')`, name), eq(importedFiles.size, size)));
    for (const { path } of sources) {
      await db.update(importedFiles).set({ purgedAt: new Date() }).where(eq(importedFiles.path, path));
      await rm(path, { force: true }).catch((error) => console.error(`File couldn't be deleted, left on disk: ${path}`, error));
    }
  }
  for (const { id, path } of removed) {
    // The row is already gone, so one locked file (Windows) must not stop the rest.
    for (const file of [path, thumbnailPath(id), previewPath(id), encodedVideoPath(id)])
      await rm(file, { force: true }).catch((error) => console.error(`File couldn't be deleted, left on disk: ${file}`, error));
  }
}

export const emptyTrash = (ownerId: string) => purge(and(eq(assets.ownerId, ownerId), isNotNull(assets.deletedAt)));

export const purgeExpired = (before: Date) => purge(lt(assets.deletedAt, before));

export const deleteFailed = (ownerId: string) => purge(and(eq(assets.ownerId, ownerId), eq(assets.status, "failed")));

/** Photos on the same date in earlier years. */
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
  // The drive where the data is stored now, not DATA_DIR, because the location can be moved.
  const root = storageRoot();
  const disk = await diskOf(root);
  return { ...library!, ...drive!, diskFree: disk.free, diskTotal: disk.total, diskName: parse(root).root };
}
