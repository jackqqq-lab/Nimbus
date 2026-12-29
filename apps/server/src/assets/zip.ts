import { createReadStream, type ReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, parse } from "node:path";
import type { Readable } from "node:stream";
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

/** Sent while being built, so a large album doesn't fill memory. */
export async function sendZip(response: Response, name: string, files: ZipFile[]): Promise<void> {
  const zip = new yazl.ZipFile();
  const used = new Set<string>();
  const open: ReadStream[] = [];
  let closed = false;
  const abort = (error: unknown) => {
    console.error("ZIP creation failed:", error);
    response.destroy();
  };
  zip.on("error", abort);
  response.attachment(name).type("application/zip");
  // yazl doesn't close the file being read if the download is cancelled, so the streams are held and closed here.
  response.on("close", () => {
    closed = true;
    (zip.outputStream as Readable).destroy();
    for (const stream of open) stream.destroy();
  });
  zip.outputStream.on("error", abort).pipe(response);
  try {
    for (const file of files) {
      const { mtime, mode } = await stat(file.path);
      // Photos and videos are already compressed.
      zip.addReadStreamLazy(uniqueName(file.name, used), { compress: false, mtime, mode }, (done) => {
        if (closed) return;
        const stream = createReadStream(file.path).on("error", abort);
        open.push(stream);
        done(null, stream);
      });
    }
  } catch (error) {
    return abort(error);
  }
  zip.end();
}

/** The original files along with their paired videos. The base names are kept equal so a Live Photo can be paired again. */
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
