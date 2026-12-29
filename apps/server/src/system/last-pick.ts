import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { config, storageRoot } from "../config.js";

// Di DATA_DIR, bukan di memori, supaya tetap diingat setelah server dijalankan ulang.
const file = () => join(config.dataDir, "last-pick.json");

/** Folder tempat jendela pilihan dibuka: yang terakhir dipilih, atau lokasi penyimpanan kalau belum pernah. */
export async function lastPickDir(): Promise<string> {
  try {
    const { dir } = JSON.parse(await readFile(file(), "utf8")) as { dir?: unknown };
    if (typeof dir === "string" && dir) return dir;
  } catch {
    // Belum pernah memilih, atau filenya rusak.
  }
  return storageRoot();
}

export const rememberPick = (kind: "folder" | "zip", picked: string) =>
  writeFile(file(), JSON.stringify({ dir: kind === "zip" ? dirname(picked) : picked }));
