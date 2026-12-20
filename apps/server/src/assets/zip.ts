import { extname, parse } from "node:path";
import { and, eq, inArray } from "drizzle-orm";
import type { Response } from "express";
import yazl from "yazl";
import { db } from "../db/client.js";
import { assets } from "../db/schema.js";

export type ZipFile = { path: string; name: string };

function uniqueName(name: string, used: Set<string>): string {
  const { dir, name: stem, ext } = parse(name);
  let candidate = name;
  for (let n = 1; used.has(candidate.toLowerCase()); n++) candidate = `${dir ? `${dir}/` : ""}${stem} (${n})${ext}`;
  used.add(candidate.toLowerCase());
  return candidate;
}

/** Dikirim sambil dibuat, jadi album besar tidak memenuhi memori. */
export function sendZip(response: Response, name: string, files: ZipFile[]): void {
  const zip = new yazl.ZipFile();
  const used = new Set<string>();
  const abort = (error: unknown) => {
    console.error("ZIP gagal dibuat:", error);
    response.destroy();
  };
  zip.on("error", abort);
  response.attachment(name).type("application/zip");
  zip.outputStream.on("error", abort).pipe(response);
  // Foto dan video sudah terkompresi.
  for (const file of files) zip.addFile(file.path, uniqueName(file.name, used), { compress: false });
  zip.end();
}

/** File asli beserta video pasangannya. Nama dasarnya disamakan supaya Live Photo bisa dipasangkan lagi. */
export async function originalFiles(ownerId: string, ids: string[], withLive = true): Promise<ZipFile[]> {
  if (ids.length === 0) return [];
  const columns = { id: assets.id, path: assets.path, name: assets.originalName, liveVideoId: assets.liveVideoId };
  const rows = await db
    .select(columns)
    .from(assets)
    .where(and(eq(assets.ownerId, ownerId), inArray(assets.id, ids)));
  const videoIds = rows.flatMap((row) => row.liveVideoId ?? []);
  const videos = videoIds.length > 0 ? await db.select(columns).from(assets).where(inArray(assets.id, videoIds)) : [];
  const videoById = new Map(videos.map((video) => [video.id, video]));

  const used = new Set<string>();
  return rows.flatMap(({ path, name, liveVideoId }) => {
    const unique = uniqueName(name, used);
    const video = withLive && liveVideoId && videoById.get(liveVideoId);
    if (!video) return [{ path, name: unique }];
    return [
      { path, name: unique },
      { path: video.path, name: uniqueName(parse(unique).name + extname(video.name), used) },
    ];
  });
}
