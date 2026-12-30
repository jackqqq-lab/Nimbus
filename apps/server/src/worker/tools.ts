import { type ChildProcess, execFile, spawn } from "node:child_process";
import { mkdir, open } from "node:fs/promises";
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

const READY = /\{ready\}\r?\n/;
const EXIFTOOL_TIMEOUT_MS = 60_000;
let exiftoolProcess: ChildProcess | undefined;
let exiftoolQueue: Promise<unknown> = Promise.resolve();

/** While an answer is awaited the process keeps the program alive. Between files it doesn't, so a script can exit. */
function keepAlive(child: ChildProcess, on: boolean): void {
  const handles = [child, child.stdin, child.stdout, child.stderr] as ({ ref?: () => void; unref?: () => void } | null)[];
  for (const handle of handles) (on ? handle?.ref : handle?.unref)?.call(handle);
}

/** Fails the file being read right now. Set while an answer is awaited. */
let current: { child: ChildProcess; fail: (error: Error) => void } | null = null;

/** Starts exiftool. Every way it can fail is handled here: an unhandled "error" event would stop the whole worker. */
function startExiftool(): ChildProcess {
  const child = spawn("exiftool", ["-charset", "exiftool=utf8", "-stay_open", "True", "-@", "-"], { windowsHide: true });
  const drop = (error: Error) => {
    if (exiftoolProcess === child) exiftoolProcess = undefined;
    child.kill();
    // Only the file read on THIS process fails. A late error of a dropped process must not fail the next file.
    if (current?.child === child) current.fail(error);
  };
  child.on("error", (error) => drop(new Error(`exiftool couldn't run: ${error.message}`))); // not installed, or couldn't start
  child.stdin.on("error", (error) => drop(new Error(`exiftool stopped listening: ${error.message}`))); // it died while we were writing (EPIPE)
  child.stdout.on("error", drop);
  child.stderr.on("error", drop);
  child.on("close", () => {
    if (exiftoolProcess === child) exiftoolProcess = undefined;
  });
  return child;
}

/** For tests: the running exiftool, to be killed. */
export const runningExiftool = () => exiftoolProcess;

/**
 * Starting exiftool costs about 300 ms per file on Windows, as much as everything else in reading a file. One copy is
 * kept running and given one command at a time. It ends by itself when the worker does, because its input closes.
 */
function exiftool(args: string[]): Promise<{ stdout: string; stderr: string }> {
  const job = exiftoolQueue.then(
    () =>
      new Promise<{ stdout: string; stderr: string }>((resolve, reject) => {
        const child = exiftoolProcess ?? (exiftoolProcess = startExiftool());
        keepAlive(child, true);
        let stdout = "";
        let stderr = "";
        const finish = (error?: Error) => {
          clearTimeout(timer);
          if (current?.child === child) current = null;
          keepAlive(child, false);
          child.stdout?.off("data", onOut);
          child.stderr?.off("data", onErr);
          child.off("close", onClose);
          if (error) {
            // A process that failed or hung is dropped, so the next file starts a fresh one.
            if (exiftoolProcess === child) exiftoolProcess = undefined;
            child.kill();
            reject(error);
          } else resolve({ stdout: stdout.replace(READY, ""), stderr });
        };
        const onOut = (chunk: Buffer) => {
          stdout += chunk.toString("utf8");
          if (READY.test(stdout)) finish();
        };
        const onErr = (chunk: Buffer) => (stderr += chunk.toString("utf8"));
        const onClose = () => finish(new Error(`exiftool stopped: ${stderr.trim()}`));
        const timer = setTimeout(() => finish(new Error("exiftool didn't answer in time")), EXIFTOOL_TIMEOUT_MS);
        current = { child, fail: finish };
        child.stdout?.on("data", onOut);
        child.stderr?.on("data", onErr);
        child.once("close", onClose);
        child.stdin?.write(`${args.join("\n")}\n-execute\n`);
      }),
  );
  exiftoolQueue = job.catch(() => undefined);
  return job;
}

/** Ends the kept-alive exiftool. The worker doesn't need this; tests do, so their process can exit. */
export function closeExiftool(): void {
  exiftoolProcess?.stdin?.end("-stay_open\nFalse\n");
  exiftoolProcess = undefined;
}

export async function readMetadata(path: string) {
  const { stdout, stderr } = await exiftool([
    "-json", "-n",
    "-charset", "filename=utf8",
    "-api", "QuickTimeUTC=1",
    "-MIMEType", "-ImageWidth", "-ImageHeight", "-Duration", "-ContentIdentifier",
    "-DateTimeOriginal", "-CreationDate", "-CreateDate",
    "-Make", "-Model", "-LensModel", "-ISO", "-FNumber", "-ExposureTime", "-FocalLength",
    "-GPSLatitude", "-GPSLongitude", "-ProfileDescription",
    path,
  ]);
  if (!stdout.trim()) throw new Error(`exiftool couldn't read ${path}: ${stderr.trim()}`);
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
    // A plain JPEG, PNG or WebP is one picture in SDR, so ffprobe has nothing to tell us about it.
    plain: /^image\/(jpeg|png|webp)$/.test(mime),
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
  { kind, displayP3, plain = false }: { kind: AssetKind; displayP3: boolean; plain?: boolean },
  thumbnail: string,
  preview: string,
) {
  await mkdir(dirname(thumbnail), { recursive: true });
  const info = plain ? {} : await probe(input);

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

  return webpSize(preview);
}

/** Width and height from a WebP header. Reading 30 bytes is much cheaper than starting ffprobe for the same answer. */
export async function webpSize(path: string): Promise<{ width: number; height: number }> {
  const file = await open(path, "r");
  const head = Buffer.alloc(30);
  try {
    await file.read(head, 0, 30, 0);
  } finally {
    await file.close();
  }
  if (head.toString("latin1", 0, 4) !== "RIFF" || head.toString("latin1", 8, 12) !== "WEBP") throw new Error(`Not a WebP file: ${path}`);
  switch (head.toString("latin1", 12, 16)) {
    case "VP8 ":
      return { width: head.readUInt16LE(26) & 0x3fff, height: head.readUInt16LE(28) & 0x3fff };
    case "VP8L": {
      const bits = head.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    case "VP8X":
      return { width: head.readUIntLE(24, 3) + 1, height: head.readUIntLE(27, 3) + 1 };
    default:
      throw new Error(`Unknown WebP kind in ${path}`);
  }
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
