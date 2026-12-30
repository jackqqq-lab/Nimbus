import { join } from "node:path";
import { eq } from "drizzle-orm";
import { encodedVideoPath, moveThenRecord, previewPath, thumbnailPath } from "../assets/files.js";
import { linkAutomatically } from "../assets/live-photo.js";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { assetExif, assets } from "../db/schema.js";
import { makeImages, makeVideo, readMetadata } from "./tools.js";

export async function processAsset(assetId: string): Promise<void> {
  const [asset] = await db.select().from(assets).where(eq(assets.id, assetId));
  if (!asset) return;

  if (asset.status !== "ready") await convert(asset);
  await linkAutomatically(assetId);
}

async function convert(asset: typeof assets.$inferSelect): Promise<void> {
  const assetId = asset.id;
  try {
    const { kind, exif, width, height, displayP3, plain, ...meta } = await readMetadata(asset.path);
    const takenLocal = meta.takenLocal ?? asset.takenLocal;

    const preview = await makeImages(asset.path, { kind, displayP3, plain }, thumbnailPath(assetId), previewPath(assetId));
    if (kind === "video") await makeVideo(asset.path, encodedVideoPath(assetId));

    // The size in the metadata doesn't account for rotation, while the preview does.
    const rotated = width !== null && height !== null && width > height !== preview.width > preview.height;

    await db
      .insert(assetExif)
      .values({ assetId, ...exif })
      .onConflictDoUpdate({ target: assetExif.assetId, set: exif });

    const [year, month] = takenLocal.split("-") as [string, string];
    await moveThenRecord(asset.path, join(config.libraryDir, year, month), asset.originalName, (path) =>
      db
        .update(assets)
        .set({
          kind,
          path,
          takenLocal,
          width: rotated ? height : width,
          height: rotated ? width : height,
          duration: meta.duration,
          contentIdentifier: meta.contentIdentifier,
          status: "ready",
        })
        .where(eq(assets.id, assetId))
        .then(() => undefined),
    );
  } catch (error) {
    // The queue will still retry. If it succeeds, the status becomes "ready".
    await db.update(assets).set({ status: "failed" }).where(eq(assets.id, assetId));
    throw error;
  }
}
