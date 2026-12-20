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

/** Membuang path dan karakter yang tidak boleh ada di nama file Windows. */
export function safeFileName(name: string): string {
  const base = (name.split(/[\\/]/).at(-1) ?? "")
    .replace(/[<>:"|?*\u0000-\u001f]/g, "_")
    .replace(/^[. ]+|[. ]+$/g, "");
  const extension = extname(base);
  const stem = base.slice(0, base.length - extension.length).slice(0, 150) || "file";
  const reserved = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(stem);
  return `${reserved ? "_" : ""}${stem}${extension}`;
}

/** `rename` yang juga jalan antar drive, karena library dan Drive bisa ada di drive lain dari folder impor. */
export async function moveFile(source: string, target: string): Promise<void> {
  try {
    await rename(source, target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await copyFile(source, target);
    await rm(source);
  }
}

/** Memindahkan file ke folder tujuan tanpa pernah menimpa file lain. */
export async function moveWithoutOverwrite(source: string, folder: string, name: string): Promise<string> {
  await mkdir(folder, { recursive: true });
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);

  for (let n = 0; ; n++) {
    const target = join(folder, n === 0 ? name : `${stem} (${n})${extension}`);
    try {
      // "wx" gagal kalau nama sudah dipakai, jadi nama ini pasti milik kita.
      await (await open(target, "wx")).close();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      throw error;
    }
    await moveFile(source, target);
    return target;
  }
}

const shard = (id: string) => id.slice(0, 2);

export const thumbnailPath = (id: string) => join(config.thumbsDir, shard(id), `${id}-thumb.webp`);
export const previewPath = (id: string) => join(config.thumbsDir, shard(id), `${id}-preview.webp`);
export const encodedVideoPath = (id: string) => join(config.encodedVideoDir, shard(id), `${id}.mp4`);
