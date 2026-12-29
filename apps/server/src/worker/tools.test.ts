import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const { makeVideo } = await import("./tools.js");

const hasX265 = await run("ffmpeg", ["-hide_banner", "-encoders"]).then(
  ({ stdout }) => stdout.includes("libx265"),
  () => false,
);

/** An HLG clip (like iPhone HDR video) holding one gray color at a given signal level, 0 to 1. */
async function hlgClip(folder: string, level: number): Promise<string> {
  const path = join(folder, `hlg-${level}.mp4`);
  const luma = Math.round(64 + level * 876);
  await run("ffmpeg", [
    "-v", "error", "-nostdin", "-y",
    "-f", "lavfi", "-i", `color=c=black:s=128x128:r=1:d=1,format=yuv420p10le,geq=lum=${luma}:cb=512:cr=512`,
    "-c:v", "libx265", "-pix_fmt", "yuv420p10le",
    "-x265-params", "log-level=error:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:range=limited",
    "-tag:v", "hvc1", path,
  ]);
  return path;
}

async function brightness(video: string): Promise<number> {
  const { stdout } = await run(
    "ffmpeg",
    ["-v", "error", "-nostdin", "-i", video, "-frames:v", "1", "-vf", "format=gray", "-f", "rawvideo", "-"],
    { encoding: "buffer" },
  );
  return stdout[stdout.length / 2]!;
}

test("HLG HDR video is converted to SDR without glare: highlights aren't clipped to white", { skip: !hasX265 && "ffmpeg without libx265" }, async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const converted: Record<string, number> = {};
  for (const level of [0.75, 0.9]) {
    const output = join(folder, `sdr-${level}.mp4`);
    await makeVideo(await hlgClip(folder, level), output);
    converted[level] = await brightness(output);
  }
  // 0.75 is HLG reference white, 0.9 is a highlight above it. The highlight must stay brighter but not blow out to 255.
  assert.ok(converted[0.75]! <= 215, `reference white is too bright: ${converted[0.75]}`);
  assert.ok(converted[0.9]! < 250, `highlights clipped to white: ${converted[0.9]}`);
  assert.ok(converted[0.9]! > converted[0.75]!, "highlights must be brighter than reference white");
});
