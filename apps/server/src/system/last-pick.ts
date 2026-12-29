import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { config, storageRoot } from "../config.js";

// In DATA_DIR, not in memory, so it is still remembered after the server restarts.
const file = () => join(config.dataDir, "last-pick.json");

/** The folder where the chooser window opens: the last one chosen, or the storage location if none yet. */
export async function lastPickDir(): Promise<string> {
  try {
    const { dir } = JSON.parse(await readFile(file(), "utf8")) as { dir?: unknown };
    if (typeof dir === "string" && dir) return dir;
  } catch {
    // Never chosen before, or the file is broken.
  }
  return storageRoot();
}

export const rememberPick = (kind: "folder" | "zip", picked: string) =>
  writeFile(file(), JSON.stringify({ dir: kind === "zip" ? dirname(picked) : picked }));
