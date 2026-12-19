import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { makePlayableVideo, makeThumbnail } from "./convert.ts";
import { pairByContentId } from "./pair.ts";
import { readMediaFolder } from "./read-metadata.ts";

const [folder, outputFolder] = process.argv.slice(2);
if (!folder) {
  console.error("Cara pakai: node scan.ts <folder foto> [folder hasil konversi]");
  process.exit(1);
}

const files = await readMediaFolder(folder);
const { pairs, unpaired } = pairByContentId(files);

console.log(`File dibaca    : ${files.length}`);
console.log(`Live Photo     : ${pairs.length}`);
console.log(`Tanpa pasangan : ${unpaired.length}`);
for (const file of unpaired) console.log(`  ${file.path}`);

if (outputFolder) {
  await mkdir(outputFolder, { recursive: true });

  let failed = 0;
  for (const file of files) {
    const isPhoto = file.kind === "photo";
    const output = join(outputFolder, basename(file.path) + (isPhoto ? ".webp" : ".mp4"));
    try {
      await (isPhoto ? makeThumbnail : makePlayableVideo)(file.path, output);
    } catch (error) {
      failed++;
      console.error(`Gagal: ${file.path}\n${error}`);
    }
  }
  console.log(`Dikonversi     : ${files.length - failed}, gagal ${failed}`);
  if (failed > 0) process.exitCode = 1;
}
