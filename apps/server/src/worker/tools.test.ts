import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const { closeExiftool, makeVideo, readMetadata, webpSize } = await import("./tools.js");

after(() => closeExiftool());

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

const picture = async (path: string, width: number, height: number, ...extra: string[]) => {
  await run("ffmpeg", ["-v", "error", "-nostdin", "-y", "-f", "lavfi", "-i", `testsrc=size=${width}x${height}`, "-frames:v", "1", ...extra, path]);
  return path;
};

test("the kept-alive exiftool answers many files at once, each with its own answer, including odd file names", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const sizes = [[320, 240], [640, 480], [200, 300], [128, 128], [800, 200], [100, 400]] as const;
  const files = await Promise.all(sizes.map(([w, h], index) => picture(join(folder, index === 0 ? "holiday photo é 🌴.jpg" : `p${index}.jpg`), w, h)));
  const found = await Promise.all(files.map((file) => readMetadata(file)));
  assert.deepEqual(
    found.map((meta) => [meta.kind, meta.width, meta.height]),
    sizes.map(([w, h]) => ["photo", w, h]),
  );
});

test("a file exiftool can't make sense of is rejected, and the next file still works", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const text = join(folder, "notes.txt");
  await writeFile(text, "not a photo");
  await assert.rejects(readMetadata(text));
  await assert.rejects(readMetadata(join(folder, "missing.jpg")));
  const after = await readMetadata(await picture(join(folder, "ok.jpg"), 64, 48));
  assert.equal(after.width, 64);
});

test("the size read from a WebP header matches ffprobe, for every kind of WebP", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const kinds = {
    lossy: ["-c:v", "libwebp", "-quality", "80"],
    lossless: ["-c:v", "libwebp", "-lossless", "1"],
    alpha: ["-c:v", "libwebp", "-pix_fmt", "yuva420p"],
  };
  for (const [name, args] of Object.entries(kinds)) {
    const path = await picture(join(folder, `${name}.webp`), 321, 177, ...args);
    const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", path]);
    const [width, height] = stdout.trim().split(",").map(Number);
    assert.deepEqual(await webpSize(path), { width, height }, name);
  }
});

test("a plain JPEG gets a preview that fits 2048 and a thumbnail that fits 720, without asking ffprobe", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const jpeg = await picture(join(folder, "big.jpg"), 3000, 2000);
  const meta = await readMetadata(jpeg);
  assert.equal(meta.plain, true);
  const { makeImages } = await import("./tools.js");
  const size = await makeImages(jpeg, { kind: meta.kind, displayP3: meta.displayP3, plain: meta.plain }, join(folder, "t.webp"), join(folder, "p.webp"));
  assert.deepEqual(size, { width: 2048, height: 1366 });
  assert.deepEqual(await webpSize(join(folder, "t.webp")), { width: 720, height: 480 });
});
