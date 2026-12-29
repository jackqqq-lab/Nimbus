import { parse } from "node:path";
import type { Readable } from "node:stream";
import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { AssetDetail, ProcessingStatus, TimelineAsset, TimelineDay, UploadResult } from "@nimbus/shared";
import { and, count, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { db } from "../db/client.js";
import { assetExif, assets } from "../db/schema.js";
import { clearAssetQueue, enqueueAsset } from "../queue.js";
import { type Filter, filterAssets, timelineColumns } from "./filter.js";
import { ingest } from "./ingest.js";
import { linkManually, oppositeKind, secondsFrom, unlink } from "./live-photo.js";
import { toLocalTime } from "./local-time.js";
import { resolvePlace } from "./place.js";
import { originalFiles, type ZipFile } from "./zip.js";

export const QUEUE = "QUEUE";

@Injectable()
export class AssetsService {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  upload(ownerId: string, name: string, lastModified: Date, body: Readable): Promise<UploadResult> {
    return ingest(this.boss, { ownerId, name, takenLocal: toLocalTime(lastModified), source: "upload" }, body);
  }

  async days(ownerId: string, filter: Filter): Promise<TimelineDay[]> {
    const day = sql<string>`to_char(${assets.takenLocal}, 'YYYY-MM-DD')`;
    return db
      .select({
        day,
        count: count(),
        // The basis of the grid layout: each photo is as wide as its original ratio.
        ratios: sql<number[]>`array_agg(round(coalesce(${assets.width}::numeric / nullif(${assets.height}, 0), 1), 3)::float8 order by ${assets.takenLocal} desc, ${assets.id} desc)`,
      })
      .from(assets)
      .where(filterAssets(ownerId, filter))
      .groupBy(day)
      .orderBy(desc(day));
  }

  async month(ownerId: string, month: string, filter: Filter): Promise<TimelineAsset[]> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException("Invalid month");
    const start = `${month}-01`;
    return db
      .select(timelineColumns)
      .from(assets)
      .where(
        and(
          filterAssets(ownerId, filter),
          gte(assets.takenLocal, start),
          lt(assets.takenLocal, sql`${start}::timestamp + interval '1 month'`),
        ),
      )
      .orderBy(desc(assets.takenLocal), desc(assets.id));
  }

  async status(ownerId: string): Promise<ProcessingStatus> {
    const rows = await db
      .select({ status: assets.status, source: assets.source, count: count() })
      .from(assets)
      .where(eq(assets.ownerId, ownerId))
      .groupBy(assets.status, assets.source);
    const countOf = (status: string, source?: string) =>
      rows.filter((row) => row.status === status && (!source || row.source === source)).reduce((sum, row) => sum + row.count, 0);
    return { processing: countOf("processing"), failed: countOf("failed"), failedOnlyCopy: countOf("failed", "watch") };
  }

  /**
   * Forcibly stops processing: the queue is emptied and unfinished files are marked failed,
   * so they can be retried or deleted. A process already running in the worker finishes by itself,
   * and its result is kept if it succeeds.
   */
  async stopProcessing(ownerId: string): Promise<void> {
    await clearAssetQueue(this.boss);
    await db.update(assets).set({ status: "failed" }).where(and(eq(assets.ownerId, ownerId), eq(assets.status, "processing")));
  }

  async retryFailed(ownerId: string): Promise<void> {
    const failed = await db
      .update(assets)
      .set({ status: "processing" })
      .where(and(eq(assets.ownerId, ownerId), eq(assets.status, "failed")))
      .returning({ id: assets.id });
    for (const { id } of failed) await enqueueAsset(this.boss, id);
  }

  async detail(ownerId: string, id: string): Promise<AssetDetail> {
    const [row] = await db
      .select({
        ...timelineColumns,
        originalName: assets.originalName,
        size: assets.size,
        width: assets.width,
        height: assets.height,
        make: assetExif.make,
        model: assetExif.model,
        lens: assetExif.lens,
        iso: assetExif.iso,
        aperture: assetExif.aperture,
        exposure: assetExif.exposure,
        focalLength: assetExif.focalLength,
        latitude: assetExif.latitude,
        longitude: assetExif.longitude,
        place: assetExif.place,
      })
      .from(assets)
      .leftJoin(assetExif, eq(assetExif.assetId, assets.id))
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)));
    if (!row) throw new NotFoundException();
    if (row.place === null && row.latitude !== null && row.longitude !== null) resolvePlace(id, row.latitude, row.longitude);
    return row;
  }

  /** The photo or video closest in time that can still be made a pair. */
  async liveCandidates(ownerId: string, id: string): Promise<TimelineAsset[]> {
    const { kind, takenLocal: taken } = await this.findFile(ownerId, id);
    return db
      .select(timelineColumns)
      .from(assets)
      .where(and(filterAssets(ownerId, {}), eq(assets.kind, oppositeKind(kind)), isNull(assets.liveVideoId)))
      .orderBy(secondsFrom(taken))
      .limit(12);
  }

  async linkLive(ownerId: string, id: string, otherId: string): Promise<void> {
    if (!(await linkManually(ownerId, id, otherId))) {
      throw new BadRequestException("Choose one photo and one video that don't have a pair yet");
    }
  }

  async unlinkLive(ownerId: string, photoId: string): Promise<void> {
    if (!(await unlink(ownerId, photoId))) throw new NotFoundException();
  }

  /** The original photo and video, so they can be imported back to an iPhone as a Live Photo. */
  async livePair(ownerId: string, photoId: string): Promise<{ name: string; files: ZipFile[] }> {
    const photo = await this.findFile(ownerId, photoId);
    if (!photo.liveVideoId) throw new NotFoundException();
    return { name: `${parse(photo.originalName).name}.zip`, files: await originalFiles(ownerId, [photoId]) };
  }

  async findFile(ownerId: string, id: string) {
    const [row] = await db
      .select({
        kind: assets.kind,
        path: assets.path,
        originalName: assets.originalName,
        takenLocal: assets.takenLocal,
        liveVideoId: assets.liveVideoId,
      })
      .from(assets)
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)));
    if (!row) throw new NotFoundException();
    return row;
  }
}
