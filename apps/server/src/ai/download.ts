import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { config } from "../config.js";
import { MODELS } from "./models.js";

// Versinya dikunci dan isinya dicocokkan, supaya file yang berubah di sumbernya tidak ikut terpakai.
for (const { file, url, sha256 } of Object.values(MODELS)) {
  const target = join(config.modelsDir, file);
  if (await stat(target).catch(() => null)) {
    console.log(`${file} sudah ada.`);
    continue;
  }
  console.log(`Mengunduh ${file}...`);
  await mkdir(dirname(target), { recursive: true });
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Unduhan ${file} gagal: ${response.status}`);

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
    throw new Error(`Isi ${file} tidak cocok dengan yang diharapkan. Coba lagi.`);
  }
  await rename(`${target}.part`, target);
}
console.log("Model siap. Nyalakan ulang Nimbus kalau sedang berjalan.");
