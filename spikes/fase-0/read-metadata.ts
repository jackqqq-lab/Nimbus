import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { MediaFile } from "./pair.ts";

const run = promisify(execFile);

type ExifToolRow = {
  SourceFile: string;
  MIMEType?: string;
  ContentIdentifier?: string;
};

export async function readMediaFolder(folder: string): Promise<MediaFile[]> {
  const { stdout } = await run(
    "exiftool",
    ["-json", "-charset", "filename=utf8", "-MIMEType", "-ContentIdentifier", folder],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  const rows: ExifToolRow[] = JSON.parse(stdout);

  const files: MediaFile[] = [];
  for (const row of rows) {
    const isPhoto = row.MIMEType?.startsWith("image/");
    const isVideo = row.MIMEType?.startsWith("video/");
    if (!isPhoto && !isVideo) continue;

    files.push({
      path: row.SourceFile,
      kind: isPhoto ? "photo" : "video",
      contentId: row.ContentIdentifier ?? null,
    });
  }
  return files;
}
