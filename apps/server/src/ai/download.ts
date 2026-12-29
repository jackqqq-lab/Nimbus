import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { config } from "../config.js";
import { MODELS } from "./models.js";

// The version is pinned and the contents are checked, so a file that changes at the source isn't picked up.
for (const { file, url, sha256 } of Object.values(MODELS)) {
  const target = join(config.modelsDir, file);
  if (await stat(target).catch(() => null)) {
    console.log(`${file} already exists.`);
    continue;
  }
  console.log(`Mengunduh ${file}...`);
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
}
console.log("Models ready. Restart Nimbus if it is running.");
