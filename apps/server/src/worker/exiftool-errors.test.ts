import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const { closeExiftool, readMetadata, runningExiftool } = await import("./tools.js");
after(() => closeExiftool());

// An unhandled "error" event or a write to a dead process would end this test process, as it would end the worker.
const crashes: Error[] = [];
process.on("uncaughtException", (error) => crashes.push(error));

async function photo(width: number) {
  const path = join(await mkdtemp(join(tmpdir(), "nimbus-")), `p${width}.jpg`);
  await run("ffmpeg", ["-v", "error", "-nostdin", "-y", "-f", "lavfi", "-i", `testsrc=size=${width}x${width}`, "-frames:v", "1", path]);
  return path;
}

test("exiftool that isn't installed is an error for that file, not the end of the worker", async () => {
  const path = await photo(64);
  const saved = process.env.PATH;
  process.env.PATH = await mkdtemp(join(tmpdir(), "nimbus-empty-"));
  try {
    await assert.rejects(readMetadata(path), /exiftool couldn't run/);
    await assert.rejects(readMetadata(path), /exiftool couldn't run/, "and again for the next file");
  } finally {
    process.env.PATH = saved;
  }
  assert.equal((await readMetadata(path)).width, 64, "once it is installed again the next file works");
  assert.deepEqual(crashes, []);
});

const kill = async () => {
  const child = runningExiftool()!;
  const closed = once(child, "close");
  child.kill();
  await closed;
};

test("exiftool that dies between files is replaced by a new copy for the next file", async () => {
  const [first, second] = [await photo(80), await photo(96)];
  assert.equal((await readMetadata(first)).width, 80);
  await kill();
  assert.equal((await readMetadata(second)).width, 96);
  assert.deepEqual(crashes, []);
});

test("exiftool that dies while it is being used fails at most that file, and the file after it works", async () => {
  const [first, second] = [await photo(112), await photo(128)];
  assert.equal((await readMetadata(first)).width, 112);
  // Killed right after the request is made: the worker's queue retries a failed file, so one failure is allowed.
  const reading = readMetadata(second);
  runningExiftool()!.kill();
  await reading.catch(() => undefined);
  for (let attempt = 0; ; attempt++) {
    // Windows reports the end of the killed process a moment later, so a second file may meet it too.
    const result = await readMetadata(first).catch((error: Error) => (attempt < 3 ? null : Promise.reject(error)));
    if (result) return assert.equal(result.width, 112);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
});

test("nothing above stopped this process", () => assert.deepEqual(crashes, []));
