import { copyFile, mkdir, readdir, rm, stat, statfs, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { BadRequestException, ConflictException } from "@nestjs/common";
import type { StorageJob, StorageLocation } from "@nimbus/shared";
import { sql } from "drizzle-orm";
import { config, readStorageFile, storageFile, storageRoot } from "../config.js";
import { db } from "../db/client.js";
import { assets } from "../db/schema.js";

/** Folder data di bawah satu folder induk. Susunannya sama di lokasi lama maupun baru. */
const FOLDERS = ["library", "thumbs", "encoded-video", "drive", "drive-trash", join("backups", "db")];
const foldersIn = (base: string) => FOLDERS.map((name) => join(base, name));

type FileEntry = { path: string; size: number };

/** Semua file di bawah satu folder. Folder yang belum ada dianggap kosong. */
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

/** Menyalin semua file. File yang sudah ada di tujuan dengan ukuran sama dilewati, jadi aman diulang. */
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

/** statfs butuh folder yang ada, jadi naik ke induk terdekat. */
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

/** Mengembalikan jalur tujuan yang sudah dirapikan, atau melempar pesan yang bisa dibaca pemilik. */
async function checkTarget(input: unknown): Promise<string> {
  if (typeof input !== "string" || !isAbsolute(input.trim())) throw new BadRequestException("Isi dengan jalur lengkap, misalnya E:\\Nimbus");
  const target = resolve(input.trim());
  const current = storageRoot();
  if (target === current) throw new BadRequestException("Lokasi ini sudah dipakai.");
  if (inside(current, target) || inside(target, current)) throw new BadRequestException("Lokasi baru tidak boleh berada di dalam lokasi lama, atau sebaliknya.");
  const old = readStorageFile().leftover ?? [];
  if (old.some((path) => inside(path, target) || inside(target, path))) throw new BadRequestException("Hapus dulu data lama dari pemindahan sebelumnya.");
  try {
    if ((await readdir(target)).length > 0) throw new BadRequestException("Folder tujuan harus kosong.");
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw new BadRequestException("Folder itu tidak bisa dibaca.");
  }
  try {
    await mkdir(target, { recursive: true });
    const probe = join(target, ".nimbus-tulis");
    await writeFile(probe, "");
    await rm(probe);
  } catch {
    throw new BadRequestException("Nimbus tidak bisa menulis ke folder itu.");
  }
  return target;
}

export async function startMove(input: unknown): Promise<void> {
  if (job?.phase === "copying") throw new ConflictException("Masih ada pemindahan yang berjalan.");
  const [{ count }] = (await db.execute(sql`select count(*)::int as count from assets where status = 'processing'`)).rows as [{ count: number }];
  if (count > 0) throw new ConflictException("Masih ada file yang diproses. Tunggu sampai selesai.");
  const target = await checkTarget(input);
  const total = await sizeOf(foldersIn(storageRoot()));
  if (total > (await diskOf(target)).free) throw new BadRequestException("Ruang kosong di tujuan tidak cukup.");

  job = { target, phase: "copying", copied: 0, total, error: null };
  void run(target).catch((error: unknown) => {
    job = { ...job!, phase: "failed", error: error instanceof Error ? error.message : String(error) };
  });
}

async function run(target: string): Promise<void> {
  const current = storageRoot();
  const from = foldersIn(current);
  const to = foldersIn(target);
  const state = job!;
  // Salinan pertama bisa makan waktu lama, jadi yang masuk selama itu disusul di salinan kedua.
  for (const pass of [0, 1]) {
    for (const [index, source] of from.entries()) {
      await copyTree(source, to[index]!, pass === 0 ? (bytes) => (state.copied += bytes) : undefined);
    }
  }
  const old = config.libraryDir;
  await db
    .update(assets)
    .set({ path: sql`${join(target, "library")} || substr(${assets.path}, ${old.length + 1})` })
    .where(sql`left(${assets.path}, ${old.length + 1}) = ${old + sep}`);
  const leftover = [...(readStorageFile().leftover ?? []), ...from];
  await writeFile(storageFile, JSON.stringify({ root: target, leftover }, null, 2));
  // Menunggu tembolok baca 1 detik, supaya permintaan berikutnya sudah memakai lokasi baru.
  await new Promise((done) => setTimeout(done, 1100));
  job = { ...state, phase: "done" };
}

/** Menghapus folder lama sesudah pemilik yakin. Hanya yang tercatat sebagai sisa pemindahan. */
export async function deleteLeftover(): Promise<void> {
  const file = readStorageFile();
  if (!file.leftover) throw new BadRequestException("Tidak ada data lama untuk dihapus.");
  const current = storageRoot();
  for (const path of file.leftover) {
    if (inside(path, current) || inside(current, path)) throw new ConflictException("Folder lama masih dipakai.");
  }
  for (const path of file.leftover) await rm(path, { recursive: true, force: true });
  await writeFile(storageFile, JSON.stringify({ root: file.root }, null, 2));
}

/** Pemindahan yang sudah selesai atau gagal dibersihkan dari status begitu dibaca pemilik. */
export function dismissJob(): void {
  if (job && job.phase !== "copying") job = null;
}
