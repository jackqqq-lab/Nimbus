import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { promisify } from "node:util";
import type { AssetKind } from "@nimbus/shared";
import { parseExifLocalTime } from "../assets/local-time.js";

const run = promisify(execFile);
const OPTIONS = { maxBuffer: 64 * 1024 * 1024, windowsHide: true };

const asText = (value: unknown) => (value === undefined || value === "" ? null : String(value));
const asNumber = (value: unknown) => {
  const number = Number(value);
  return value === undefined || value === "" || !Number.isFinite(number) ? null : number;
};

export async function readMetadata(path: string) {
  const { stdout } = await run(
    "exiftool",
    [
      "-json", "-n",
      "-charset", "filename=utf8",
      "-api", "QuickTimeUTC=1",
      "-MIMEType", "-ImageWidth", "-ImageHeight", "-Duration", "-ContentIdentifier",
      "-DateTimeOriginal", "-CreationDate", "-CreateDate",
      "-Make", "-Model", "-LensModel", "-ISO", "-FNumber", "-ExposureTime", "-FocalLength",
      "-GPSLatitude", "-GPSLongitude", "-ProfileDescription",
      path,
    ],
    OPTIONS,
  );
  const tags: Record<string, unknown> = JSON.parse(stdout)[0];

  const mime = String(tags.MIMEType ?? "");
  const kind: AssetKind | null = mime.startsWith("image/") ? "photo" : mime.startsWith("video/") ? "video" : null;
  if (!kind) throw new Error(`Not a photo or video: ${mime}`);

  // iPhone video stores local time in CreationDate.
  const dates =
    kind === "video"
      ? [tags.CreationDate, tags.DateTimeOriginal, tags.CreateDate]
      : [tags.DateTimeOriginal, tags.CreateDate];
  const iso = asNumber(tags.ISO);

  return {
    kind,
    takenLocal: dates.map(parseExifLocalTime).find((date) => date !== null) ?? null,
    width: asNumber(tags.ImageWidth),
    height: asNumber(tags.ImageHeight),
    duration: kind === "video" ? asNumber(tags.Duration) : null,
    contentIdentifier: asText(tags.ContentIdentifier),
    displayP3: tags.ProfileDescription === "Display P3",
    exif: {
      make: asText(tags.Make),
      model: asText(tags.Model),
      lens: asText(tags.LensModel),
      iso: iso === null ? null : Math.round(iso),
      aperture: asNumber(tags.FNumber),
      exposure: asNumber(tags.ExposureTime),
      focalLength: asNumber(tags.FocalLength),
      latitude: asNumber(tags.GPSLatitude),
      longitude: asNumber(tags.GPSLongitude),
    },
  };
}

type Probe = {
  streams?: { codec_type?: string; codec_name?: string; width?: number; height?: number; color_transfer?: string }[];
  stream_groups?: unknown[];
};

async function probe(path: string): Promise<Probe> {
  const { stdout } = await run(
    "ffprobe",
    ["-v", "error", "-show_streams", "-show_stream_groups", "-of", "json", path],
    OPTIONS,
  );
  return JSON.parse(stdout);
}

async function ffmpeg(args: string[]): Promise<void> {
  await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...args], OPTIONS);
}

const fit = (size: number) =>
  `scale=w='min(${size},iw)':h='min(${size},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`;

/** iPhone HDR video is converted to SDR so its colors aren't washed out in the browser. */
function toneMap(info: Probe): string {
  const transfer = info.streams?.find((stream) => stream.codec_type === "video")?.color_transfer;
  const tail = "zscale=t=bt709:m=bt709:r=tv,format=yuv420p,";
  // HLG (iPhone video). With npl=100 and hable all highlights clip to white, so lamps and screens turn bluish white.
  // npl=300 with a mobius knee keeps HLG reference white (signal 0.75) and flattens the highlights above it.
  if (transfer === "arib-std-b67")
    return `zscale=t=linear:npl=300,format=gbrpf32le,zscale=p=bt709,tonemap=mobius:param=0.3:desat=0,${tail}`;
  if (transfer === "smpte2084") return `zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable,${tail}`;
  return "";
}

// iPhone photos use the Display P3 color space. The WebP here has no color profile, so it is treated as sRGB.
const P3_TO_SRGB =
  "format=gbrp,zscale=min=gbr:pin=smpte432:tin=iec61966-2-1:m=gbr:p=bt709:t=iec61966-2-1,";

/** Makes a small thumbnail for the grid and a large preview for the viewer. */
export async function makeImages(
  input: string,
  { kind, displayP3 }: { kind: AssetKind; displayP3: boolean },
  thumbnail: string,
  preview: string,
) {
  await mkdir(dirname(thumbnail), { recursive: true });
  const info = await probe(input);

  // An iPhone HEIC is made of many tiles. [0:g:0] takes the whole image.
  const source = kind === "photo" && info.stream_groups?.length ? "[0:g:0]" : "[0:v:0]";
  const filter =
    `${source}${toneMap(info)}${displayP3 ? P3_TO_SRGB : ""}split[a][b];` +
    `[a]${fit(2048)}[preview];` +
    `[b]scale=w=720:h=720:force_original_aspect_ratio=decrease[thumb]`;
  const webp = ["-frames:v", "1", "-c:v", "libwebp"];

  await ffmpeg([
    "-i", input,
    "-filter_complex", filter,
    "-map", "[preview]", ...webp, "-quality", "85", preview,
    "-map", "[thumb]", ...webp, "-quality", "78", thumbnail,
  ]);

  const result = (await probe(preview)).streams?.[0];
  return { width: result?.width ?? 0, height: result?.height ?? 0 };
}

/** The most compatible JPEG at the original size, from any format (HEIC, PNG, WebP, ...). */
export async function makeJpeg(input: string, displayP3: boolean, output: string): Promise<void> {
  const info = await probe(input);
  const source = info.stream_groups?.length ? "[0:g:0]" : "[0:v:0]";
  const filter = `${source}${toneMap(info)}${displayP3 ? P3_TO_SRGB : ""}format=rgb24,scale=out_color_matrix=bt709:out_range=pc,format=yuvj420p[out]`;
  await ffmpeg(["-i", input, "-filter_complex", filter, "-map", "[out]", "-frames:v", "1", "-q:v", "2", output]);
}

/** True if this video file is already MP4 with H.264, so it needs no conversion. */
export async function isH264Mp4(path: string): Promise<boolean> {
  if (!/\.(mp4|m4v)$/i.test(path)) return false;
  const codec = (await probe(path)).streams?.find((stream) => stream.codec_type === "video")?.codec_name;
  return codec === "h264";
}

const RAW = { ...OPTIONS, encoding: "buffer" as const };

/** Reads an image as RGB pixels, for analysis. */
export async function readPixels(path: string, filter = "null") {
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-nostdin", "-i", path, "-vf", filter, "-frames:v", "1", "-pix_fmt", "rgb24", "-f", "image2pipe", "-c:v", "ppm", "-"],
    RAW,
  );
  // The PPM header: "P6\nwidth height\n255\n", then the pixels.
  const header = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(stdout.toString("latin1", 0, 64));
  if (!header) throw new Error("The image can't be read");
  return { width: Number(header[1]), height: Number(header[2]), data: stdout.subarray(header[0].length) };
}

/** A square crop around the face, a bit wider than the face. */
export async function cropFace(path: string, box: { x: number; y: number; width: number; height: number }) {
  const side = `min(min(iw,ih),1.6*max(${box.width}*iw,${box.height}*ih))`;
  const from = (center: number, size: "iw" | "ih") => `max(0,min(${size}-out_w,${center}*${size}-out_w/2))`;
  const crop = `crop=w='${side}':h='${side}':x='${from(box.x + box.width / 2, "iw")}':y='${from(box.y + box.height / 2, "ih")}'`;
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-nostdin", "-i", path, "-vf", `${crop},scale=256:256`, "-frames:v", "1", "-f", "webp", "-"],
    RAW,
  );
  return stdout;
}

export async function makeVideo(input: string, output: string): Promise<void> {
  await mkdir(dirname(output), { recursive: true });
  const info = await probe(input);
  await ffmpeg([
    "-i", input,
    "-map", "0:v:0",
    "-map", "0:a:0?",
    "-vf", `${toneMap(info)}${fit(1920)},format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    output,
  ]);
}
