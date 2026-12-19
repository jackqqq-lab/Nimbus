import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { extname, join } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { AssetDetail, ProcessingStatus, TimelineAsset, TimelineDay, UploadResult } from "@nimbus/shared";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { assetExif, assets } from "../db/schema.js";
import { enqueueAsset } from "../queue.js";
import { kindFromName, safeFileName } from "./files.js";
import { toLocalTime } from "./local-time.js";

export const QUEUE = "QUEUE";

const takenLocal = sql<string>`to_char(${assets.takenLocal}, 'YYYY-MM-DD"T"HH24:MI:SS')`;
const timelineColumns = { id: assets.id, kind: assets.kind, takenLocal, duration: assets.duration };

@Injectable()
export class AssetsService {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  async upload(ownerId: string, rawName: string, lastModified: Date, body: Readable): Promise<UploadResult> {
    const originalName = safeFileName(rawName);
    const kind = kindFromName(originalName);
    if (!kind) throw new BadRequestException("Jenis file ini belum didukung");

    await mkdir(config.inboxDir, { recursive: true });
    const path = join(config.inboxDir, randomUUID() + extname(originalName).toLowerCase());
    const { checksum, size } = await this.receive(body, path);

    let created: { id: string } | undefined;
    try {
      [created] = await db
        .insert(assets)
        .values({ ownerId, kind, path, originalName, checksum, size, takenLocal: toLocalTime(lastModified) })
        .onConflictDoNothing({ target: [assets.ownerId, assets.checksum] })
        .returning({ id: assets.id });
    } finally {
      if (!created) await rm(path, { force: true });
    }

    if (created) {
      await enqueueAsset(this.boss, created.id);
      return { id: created.id, duplicate: false };
    }
    const [existing] = await db
      .select({ id: assets.id })
      .from(assets)
      .where(and(eq(assets.ownerId, ownerId), eq(assets.checksum, checksum)));
    return { id: existing!.id, duplicate: true };
  }

  private async receive(body: Readable, path: string): Promise<{ checksum: string; size: number }> {
    const hash = createHash("sha1");
    let size = 0;
    try {
      await pipeline(
        body,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            hash.update(chunk);
            size += chunk.length;
            yield chunk;
          }
        },
        createWriteStream(path, { flags: "wx" }),
      );
      if (size === 0) throw new BadRequestException("File kosong");
      return { checksum: hash.digest("hex"), size };
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  }

  async days(ownerId: string): Promise<TimelineDay[]> {
    const day = sql<string>`to_char(${assets.takenLocal}, 'YYYY-MM-DD')`;
    return db
      .select({ day, count: count() })
      .from(assets)
      .where(and(eq(assets.ownerId, ownerId), eq(assets.status, "ready")))
      .groupBy(day)
      .orderBy(desc(day));
  }

  async month(ownerId: string, month: string): Promise<TimelineAsset[]> {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new BadRequestException("Bulan tidak valid");
    const start = `${month}-01`;
    return db
      .select(timelineColumns)
      .from(assets)
      .where(
        and(
          eq(assets.ownerId, ownerId),
          eq(assets.status, "ready"),
          gte(assets.takenLocal, start),
          lt(assets.takenLocal, sql`${start}::timestamp + interval '1 month'`),
        ),
      )
      .orderBy(desc(assets.takenLocal), desc(assets.id));
  }

  async status(ownerId: string): Promise<ProcessingStatus> {
    const rows = await db
      .select({ status: assets.status, count: count() })
      .from(assets)
      .where(eq(assets.ownerId, ownerId))
      .groupBy(assets.status);
    const countOf = (status: string) => rows.find((row) => row.status === status)?.count ?? 0;
    return { processing: countOf("processing"), failed: countOf("failed") };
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
      })
      .from(assets)
      .leftJoin(assetExif, eq(assetExif.assetId, assets.id))
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)));
    if (!row) throw new NotFoundException();
    return row;
  }

  async findFile(ownerId: string, id: string) {
    const [row] = await db
      .select({ kind: assets.kind, path: assets.path, originalName: assets.originalName })
      .from(assets)
      .where(and(eq(assets.id, id), eq(assets.ownerId, ownerId)));
    if (!row) throw new NotFoundException();
    return row;
  }
}
