import { mkdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { makePlayableVideo, makeThumbnail } from "./convert.ts";
import { pairByContentId } from "./pair.ts";
import { readMediaFolder } from "./read-metadata.ts";

const [folder, outputFolder] = process.argv.slice(2);
if (!folder) {
  console.error("Usage: node scan.ts <photo folder> [conversion output folder]");
  process.exit(1);
}

const files = await readMediaFolder(folder);
const { pairs, unpaired } = pairByContentId(files);

console.log(`Files read     : ${files.length}`);
console.log(`Live Photo     : ${pairs.length}`);
console.log(`Unpaired       : ${unpaired.length}`);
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
      console.error(`Failed: ${file.path}\n${error}`);
    }
  }
  console.log(`Converted      : ${files.length - failed}, failed ${failed}`);
  if (failed > 0) process.exitCode = 1;
}
