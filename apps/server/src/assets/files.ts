import { copyFile, mkdir, open, rename, rm } from "node:fs/promises";
import { extname, join } from "node:path";
import type { AssetKind } from "@nimbus/shared";
import { config } from "../config.js";

const PHOTO_EXTENSIONS = new Set([".heic", ".heif", ".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".tif", ".tiff"]);
const VIDEO_EXTENSIONS = new Set([".mov", ".mp4", ".m4v"]);

export function kindFromName(name: string): AssetKind | null {
  const extension = extname(name).toLowerCase();
  if (PHOTO_EXTENSIONS.has(extension)) return "photo";
  if (VIDEO_EXTENSIONS.has(extension)) return "video";
  return null;
}

/** Strips the path and the characters that aren't allowed in Windows file names. */
export function safeFileName(name: string): string {
  const base = (name.split(/[\\/]/).at(-1) ?? "")
    .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
    .replace(/^[. ]+|[. ]+$/g, "");
  const extension = extname(base);
  const stem = base.slice(0, base.length - extension.length).slice(0, 150) || "file";
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem);
  return `${reserved ? "_" : ""}${stem}${extension}`;
}

/** A `rename` that also works across drives, because the library and Drive can be on a different drive from the import folder. */
export async function moveFile(source: string, target: string): Promise<void> {
  try {
    await rename(source, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await copyFile(source, target);
    await rm(source);
  }
}

/** Moves a file into the destination folder without ever overwriting another file. */
export async function moveWithoutOverwrite(source: string, folder: string, name: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);

  for (let n = 0; ; n++) {
    const target = join(folder, n === 0 ? name : `${stem} (${n})${extension}`);
    try {
      // "wx" fails if the name is already used, so this name is surely ours.
      await (await open(target, "wx")).close();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    await moveFile(source, target);
    return target;
  }
}

/**
 * Moves a file and records its new location. If recording fails (database down), the file goes back to where it was,
 * so the stored path still points at a file that exists and the job can simply be retried.
 */
export async function moveThenRecord(
  source: string,
  folder: string,
  name: string,
  record: (target: string) => Promise<void>,
): Promise<string> {
  const target = await moveWithoutOverwrite(source, folder, name);
  try {
    await record(target);
  } catch (error) {
    await moveFile(target, source).catch((moveError) => console.error(`Couldn't move ${target} back to ${source}:`, moveError));
    throw error;
  }
  return target;
}

const shard = (id: string) => id.slice(0, 2);

export const thumbnailPath = (id: string) => join(config.thumbsDir, shard(id), `${id}-thumb.webp`);
export const previewPath = (id: string) => join(config.thumbsDir, shard(id), `${id}-preview.webp`);
export const encodedVideoPath = (id: string) => join(config.encodedVideoDir, shard(id), `${id}.mp4`);
