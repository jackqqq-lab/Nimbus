import { copyFile, mkdir, readdir, rm, stat, statfs, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { BadRequestException, ConflictException } from "@nestjs/common";
import type { StorageJob, StorageLocation } from "@nimbus/shared";
import { type AnyColumn, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { config, readStorageFile, storageFile, storageRoot } from "../config.js";
import { db } from "../db/client.js";
import { assets, importedFiles } from "../db/schema.js";

/** The data folders under one parent folder. The layout is the same at the old and the new location. */
const FOLDERS = [
  "library",
  "thumbs",
  "encoded-video",
  "drive",
  "drive-trash",
  join("backups", "db"),
  join("inbox", "icloud"),
  join("inbox", "manual"),
];
const foldersIn = (base: string) => FOLDERS.map((name) => join(base, name));

type FileEntry = { path: string; size: number };

/** All files under one folder. A folder that doesn't exist counts as empty. */
export async function listFiles(folder: string): Promise<FileEntry[]> {
  let names: string[];
  try {
    names = await readdir(folder, { recursive: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const found = await Promise.all(
    names.map(async (name) => {
      const info = await stat(join(folder, name));
      return info.isFile() ? [{ path: name, size: info.size }] : [];
    }),
  );
  return found.flat();
}

/** Copies all files. A file already at the destination with the same size is skipped, so it is safe to repeat. */
export async function copyTree(from: string, to: string, onBytes?: (bytes: number) => void): Promise<void> {
  for (const file of await listFiles(from)) {
    const target = join(to, file.path);
    const done = await stat(target).then((info) => info.size === file.size, () => false);
    if (!done) {
      await mkdir(dirname(target), { recursive: true });
      await copyFile(join(from, file.path), target);
    }
    onBytes?.(file.size);
  }
}

const sum = (files: FileEntry[]) => files.reduce((total, file) => total + file.size, 0);
const sizeOf = async (folders: string[]) => sum((await Promise.all(folders.map(listFiles))).flat());

/** statfs needs a folder that exists, so go up to the nearest parent. */
export async function diskOf(path: string) {
  for (let folder = path; ; folder = dirname(folder)) {
    try {
      const disk = await statfs(folder);
      return { free: disk.bavail * disk.bsize, total: disk.blocks * disk.bsize };
    } catch (error) {
      if (dirname(folder) === folder) throw error;
    }
  }
}

let job: StorageJob | null = null;
export const currentJob = (): StorageJob | null => job;

export async function storageLocation(): Promise<StorageLocation> {
  const path = storageRoot();
  const leftover = readStorageFile().leftover;
  return {
    base: config.dataDir,
    path,
    used: await sizeOf(foldersIn(path)),
    ...(await diskOf(path)),
    leftover: leftover ? { paths: leftover, size: await sizeOf(leftover) } : null,
    job,
  };
}

const inside = (parent: string, child: string) => {
  const path = relative(parent, child);
  return path === "" || (!path.startsWith("..") && !isAbsolute(path));
};

/** Returns the cleaned-up destination path, or throws a message the owner can read. */
async function checkTarget(input: unknown): Promise<string> {
  if (typeof input !== "string" || !isAbsolute(input.trim())) throw new BadRequestException("Enter the full path, for example E:\\Nimbus");
  const target = resolve(input.trim());
  const current = storageRoot();
  if (target === current) throw new BadRequestException("This location is already in use.");
  if (inside(current, target) || inside(target, current)) throw new BadRequestException("The new location can't be inside the old one, or the other way around.");
  const old = readStorageFile().leftover ?? [];
  if (old.some((path) => inside(path, target) || inside(target, path))) throw new BadRequestException("Delete the old data from the previous move first.");
  try {
    if ((await readdir(target)).length > 0) throw new BadRequestException("The destination folder must be empty.");
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new BadRequestException("That folder can't be read.");
  }
  try {
    await mkdir(target, { recursive: true });
    const probe = join(target, ".nimbus-write");
    await writeFile(probe, "");
    await rm(probe);
  } catch {
    throw new BadRequestException("Nimbus can't write to that folder.");
  }
  return target;
}

export async function startMove(input: unknown): Promise<void> {
  if (job?.phase === "copying") throw new ConflictException("A move is still running.");
  const [{ count }] = (await db.execute(sql`select count(*)::int as count from assets where status = 'processing'`)).rows as [{ count: number }];
  if (count > 0) throw new ConflictException("Some files are still being processed. Wait until they finish.");
  const target = await checkTarget(input);
  const total = await sizeOf(foldersIn(storageRoot()));
  if (total > (await diskOf(target)).free) throw new BadRequestException("There isn't enough free space at the destination.");

  job = { target, phase: "copying", copied: 0, total, error: null };
  void run(target).catch((error: unknown) => {
    job = { ...job!, phase: "failed", error: error instanceof Error ? error.message : String(error) };
  });
}

type Executor = Pick<typeof db, "update">;

/** Points every path under `from` at the same place under `to`. Matched with `left()`, because LIKE treats a backslash as an escape. */
export async function rewritePathPrefix(executor: Executor, table: PgTable, column: AnyColumn, from: string, to: string): Promise<void> {
  await executor
    .update(table)
    .set({ [column.name]: sql`${to} || substr(${column}, ${from.length + 1})` } as never)
    .where(sql`left(${column}, ${from.length + 1}) = ${from + sep}`);
}

async function run(target: string): Promise<void> {
  const current = storageRoot();
  const from = foldersIn(current);
  const to = foldersIn(target);
  const state = job!;
  // The first copy can take a long time, so what arrives meanwhile is caught up in a second copy.
  for (const pass of [0, 1]) {
    for (const [index, source] of from.entries()) {
      await copyTree(source, to[index]!, pass === 0 ? (bytes) => (state.copied += bytes) : undefined);
    }
  }
  // The photos, the files that aren't ready yet (or failed), and the iCloud downloads moved, so their records follow in one step.
  await db.transaction(async (tx) => {
    await rewritePathPrefix(tx, assets, assets.path, config.libraryDir, join(target, "library"));
    await rewritePathPrefix(tx, assets, assets.path, config.inboxDir, join(target, "inbox", "manual"));
    await rewritePathPrefix(tx, importedFiles, importedFiles.path, config.icloudDir, join(target, "inbox", "icloud"));
  });
  const leftover = [...(readStorageFile().leftover ?? []), ...from];
  await writeFile(storageFile, JSON.stringify({ root: target, leftover }, null, 2));
  // Waits out the 1-second read cache, so the next request already uses the new location.
  await new Promise((done) => setTimeout(done, 1100));
  job = { ...state, phase: "done" };
}

/** Deletes the old folders once the owner is sure. Only those recorded as left over from a move. */
export async function deleteLeftover(): Promise<void> {
  const file = readStorageFile();
  if (!file.leftover) throw new BadRequestException("There is no old data to delete.");
  const current = storageRoot();
  for (const path of file.leftover) {
    if (inside(path, current) || inside(current, path)) throw new ConflictException("The old folder is still in use.");
  }
  for (const path of file.leftover) await rm(path, { recursive: true, force: true });
  await writeFile(storageFile, JSON.stringify({ root: file.root }, null, 2));
}

/** A move that has finished or failed is cleared from the status once the owner has read it. */
export function dismissJob(): void {
  if (job && job.phase !== "copying") job = null;
}
