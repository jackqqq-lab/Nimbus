import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

const FIT_720 = "scale=w=720:h=720:force_original_aspect_ratio=decrease";

async function ffmpeg(args: string[]): Promise<void> {
  await run("ffmpeg", ["-v", "error", "-nostdin", "-y", ...args]);
}

export async function makeThumbnail(input: string, output: string): Promise<void> {
  // An iPhone HEIC is made of many tiles. [0:g:0] takes the whole image;
  // a plain `-vf` is rejected by ffmpeg for files like this.
  const isHeic = /\.hei[cf]$/i.test(input);
  const filter = isHeic ? ["-filter_complex", `[0:g:0]${FIT_720}`] : ["-vf", FIT_720];
  await ffmpeg(["-i", input, ...filter, "-frames:v", "1", output]);
}

export async function makePlayableVideo(input: string, output: string): Promise<void> {
  await ffmpeg([
    "-i", input,
    "-map", "0:v:0",
    "-map", "0:a:0?",
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "23",
    "-pix_fmt", "yuv420p",
    "-c:a", "aac",
    "-movflags", "+faststart",
    output,
  ]);
}
