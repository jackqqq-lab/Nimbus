import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

/** Downloads a model next to `folder`, and keeps it only if its SHA-256 is the expected one. */
export async function fetchModel({ file, url, sha256 }: { file: string; url: string; sha256: string }, folder: string) {
  const target = join(folder, file);
  if (await stat(target).catch(() => null)) return false;
  await mkdir(dirname(target), { recursive: true });
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Download of ${file} failed: ${response.status}`);

  const hash = createHash("sha256");
  const measure = new Transform({
    transform(chunk, _, done) {
      hash.update(chunk);
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), measure, createWriteStream(`${target}.part`));
  if (hash.digest("hex") !== sha256) {
    await rm(`${target}.part`);
    throw new Error(`The contents of ${file} don't match what was expected. Try again.`);
  }
  await rename(`${target}.part`, target);
  return true;
}
