import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, truncate, writeFile } from "node:fs/promises";
import { extname, join, parse } from "node:path";
import type { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import type { DriveFolder, DriveNode } from "@nimbus/shared";
import { and, desc, eq, isNotNull, isNull, lt, type SQL, sql } from "drizzle-orm";
import { moveFile, safeFileName } from "../assets/files.js";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { driveNodes } from "../db/schema.js";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = typeof db | Transaction;
type Node = typeof driveNodes.$inferSelect;

/** The database and the folders on disk are changed in turn, so their contents always match. */
function exclusively<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('nimbus-drive'))`);
    return work(tx);
  });
}

/** This item and all the folders above it, from the outermost. */
async function lineage(reader: Reader, id: string): Promise<Node[]> {
  const chain: Node[] = [];
  for (let next: string | null = id; next;) {
    const [node]: Node[] = await reader.select().from(driveNodes).where(eq(driveNodes.id, next));
    if (!node) break;
    chain.unshift(node);
    next = node.parentId;
  }
  return chain;
}

function diskPath(chain: Node[]): string {
  const trashed = chain.findLastIndex((node) => node.deletedAt !== null);
  if (trashed === -1) return join(config.driveDir, ...chain.map((node) => node.name));
  return join(config.driveTrashDir, chain[trashed]!.id, ...chain.slice(trashed + 1).map((node) => node.name));
}

export async function locate(ownerId: string, id: string, reader: Reader = db) {
  const chain = await lineage(reader, id);
  const node = chain.at(-1);
  if (!node || node.ownerId !== ownerId) throw new NotFoundException();
  return { node, chain, path: diskPath(chain), trashed: chain.some(({ deletedAt }) => deletedAt !== null) };
}

async function locateFolder(ownerId: string, id: string | null, reader: Reader = db) {
  if (id === null) return { path: config.driveDir, chain: [] as Node[] };
  const { node, path, chain, trashed } = await locate(ownerId, id, reader);
  if (!node.isFolder || trashed) throw new NotFoundException();
  return { path, chain };
}

const inFolder = (ownerId: string, parentId: string | null) =>
  and(
    eq(driveNodes.ownerId, ownerId),
    parentId === null ? isNull(driveNodes.parentId) : eq(driveNodes.parentId, parentId),
    isNull(driveNodes.deletedAt),
  );

const findByName = async (tx: Transaction, ownerId: string, parentId: string | null, name: string) =>
  (
    await tx
      .select()
      .from(driveNodes)
      .where(and(inFolder(ownerId, parentId), sql`lower(${driveNodes.name}) = lower(${name})`))
  )[0];

async function freeName(tx: Transaction, ownerId: string, parentId: string | null, name: string): Promise<string> {
  const { name: stem, ext } = parse(name);
  let candidate = name;
  for (let n = 1; await findByName(tx, ownerId, parentId, candidate); n++) candidate = `${stem} (${n})${ext}`;
  return candidate;
}

function readNodes(condition: SQL | undefined, ...order: SQL[]): Promise<DriveNode[]> {
  return db
    .select({
      id: driveNodes.id,
      parentId: driveNodes.parentId,
      name: driveNodes.name,
      isFolder: driveNodes.isFolder,
      size: driveNodes.size,
      updatedAt: sql<string>`${driveNodes.updatedAt}`.mapWith((value) => new Date(value).toISOString()),
      deletedAt: sql<string | null>`${driveNodes.deletedAt}`.mapWith((value) => new Date(value).toISOString()),
      // The table name is written out directly, because Drizzle strips it from columns inside a select.
      shared: sql<boolean>`exists (select 1 from shared_links s where s.node_id = drive_nodes.id and s.expires_at > now())`,
    })
    .from(driveNodes)
    .where(condition)
    .orderBy(...order);
}

export async function listFolder(ownerId: string, id: string | null): Promise<DriveFolder> {
  const { chain } = await locateFolder(ownerId, id);
  return {
    trail: chain.map(({ id, name }) => ({ id, name })),
    nodes: await readNodes(inFolder(ownerId, id), desc(driveNodes.isFolder), sql`lower(${driveNodes.name})`),
  };
}

export const listTrash = (ownerId: string) =>
  readNodes(and(eq(driveNodes.ownerId, ownerId), isNotNull(driveNodes.deletedAt)), desc(driveNodes.deletedAt));

/** All the files inside one folder, with relative paths for the ZIP. */
export async function filesInside(folder: Node, path: string, prefix = ""): Promise<{ path: string; name: string }[]> {
  const children = await db.select().from(driveNodes).where(inFolder(folder.ownerId, folder.id));
  const nested = children.map((child) =>
    child.isFolder
      ? filesInside(child, join(path, child.name), `${prefix}${child.name}/`)
      : [{ path: join(path, child.name), name: prefix + child.name }],
  );
  return (await Promise.all(nested)).flat();
}

async function addFolder(tx: Transaction, ownerId: string, parentId: string | null, name: string): Promise<string> {
  const { path } = await locateFolder(ownerId, parentId, tx);
  const [created] = await tx
    .insert(driveNodes)
    .values({ ownerId, parentId, name, isFolder: true })
    .returning({ id: driveNodes.id });
  await mkdir(join(path, name), { recursive: true });
  return created!.id;
}

export function createFolder(ownerId: string, parentId: string | null, name: string): Promise<{ id: string }> {
  return exclusively(async (tx) => {
    if (await findByName(tx, ownerId, parentId, name)) throw new ConflictException("That name is already used");
    return { id: await addFolder(tx, ownerId, parentId, name) };
  });
}

/** Renames, moves, or both. */
export function moveNode(
  ownerId: string,
  id: string,
  change: { name?: string; parentId?: string | null },
): Promise<void> {
  return exclusively(async (tx) => {
    const { node, path, trashed } = await locate(ownerId, id, tx);
    if (trashed) throw new NotFoundException();
    const name = change.name ?? node.name;
    const parentId = change.parentId === undefined ? node.parentId : change.parentId;

    const target = await locateFolder(ownerId, parentId, tx);
    if (target.chain.some((folder) => folder.id === id))
      throw new BadRequestException("A folder can't be moved into itself");
    const same = await findByName(tx, ownerId, parentId, name);
    if (same && same.id !== id) throw new ConflictException("That name is already used");

    await tx.update(driveNodes).set({ name, parentId }).where(eq(driveNodes.id, id));
    await rename(path, join(target.path, name));
  });
}

export function trashNode(ownerId: string, id: string): Promise<void> {
  return exclusively(async (tx) => {
    const { path, trashed } = await locate(ownerId, id, tx);
    if (trashed) throw new NotFoundException();
    await tx.update(driveNodes).set({ deletedAt: new Date() }).where(eq(driveNodes.id, id));
    await mkdir(config.driveTrashDir, { recursive: true });
    await rename(path, join(config.driveTrashDir, id));
  });
}

export function restoreNode(ownerId: string, id: string): Promise<void> {
  return exclusively(async (tx) => {
    const { node, path } = await locate(ownerId, id, tx);
    if (!node.deletedAt) throw new NotFoundException();
    // If the original folder no longer exists, the item goes back to the top-level folder.
    const parent = await locateFolder(ownerId, node.parentId, tx).catch(() => null);
    const parentId = parent ? node.parentId : null;
    const name = await freeName(tx, ownerId, parentId, node.name);
    await tx.update(driveNodes).set({ deletedAt: null, parentId, name }).where(eq(driveNodes.id, id));
    await mkdir(config.driveDir, { recursive: true });
    await rename(path, join(parent?.path ?? config.driveDir, name));
  });
}

async function purge(condition: SQL | undefined): Promise<void> {
  await exclusively(async (tx) => {
    const doomed = await tx
      .select({ id: driveNodes.id })
      .from(driveNodes)
      .where(and(isNotNull(driveNodes.deletedAt), condition));
    for (const { id } of doomed) {
      // The file is deleted first. If it is locked (Windows), the item stays in the Trash and is retried on the next cleanup.
      try {
        await rm(join(config.driveTrashDir, id), { recursive: true, force: true });
      } catch (error) {
        console.error(`Trash item couldn't be deleted, will retry later: ${id}`, error);
        continue;
      }
      // Items inside this folder that were already in the Trash have their own files there, so the cascade must not delete them.
      await tx.execute(sql`
        WITH RECURSIVE inside AS (
          SELECT id FROM drive_nodes WHERE parent_id = ${id}
          UNION ALL
          SELECT n.id FROM drive_nodes n JOIN inside ON n.parent_id = inside.id
        )
        UPDATE drive_nodes SET parent_id = NULL
        WHERE deleted_at IS NOT NULL AND id IN (SELECT id FROM inside)`);
      await tx.delete(driveNodes).where(eq(driveNodes.id, id));
    }
  });
}

export const purgeNode = (ownerId: string, id: string) =>
  purge(and(eq(driveNodes.ownerId, ownerId), eq(driveNodes.id, id)));
export const emptyDriveTrash = (ownerId: string) => purge(eq(driveNodes.ownerId, ownerId));
export const purgeExpiredNodes = (before: Date) => purge(lt(driveNodes.deletedAt, before));

// A resumable upload: the file is sent in chunks, and the last position is the size of the temporary file.

type Upload = { ownerId: string; parentId: string | null; folders: string[]; name: string; size: number };

const busy = new Set<string>();
const partPath = (id: string) => join(config.driveUploadsDir, `${id}.part`);
const infoPath = (id: string) => join(config.driveUploadsDir, `${id}.json`);

async function readUpload(ownerId: string, id: string): Promise<Upload & { offset: number }> {
  try {
    const upload: Upload = JSON.parse(await readFile(infoPath(id), "utf8"));
    if (upload.ownerId === ownerId) return { ...upload, offset: (await stat(partPath(id))).size };
  } catch {
    // Already finished, expired, or never existed.
  }
  throw new NotFoundException();
}

export async function startUpload(upload: Upload): Promise<{ id: string; done: boolean }> {
  await locateFolder(upload.ownerId, upload.parentId);
  const id = randomUUID();
  await mkdir(config.driveUploadsDir, { recursive: true });
  await writeFile(partPath(id), "", { flag: "wx" });
  await writeFile(infoPath(id), JSON.stringify(upload));
  if (upload.size === 0) await finishUpload(id, upload);
  return { id, done: upload.size === 0 };
}

export const uploadOffset = async (ownerId: string, id: string) => ({ offset: (await readUpload(ownerId, id)).offset });

export async function appendUpload(ownerId: string, id: string, offset: number, body: Readable) {
  if (busy.has(id)) throw new ConflictException("The previous chunk is still being processed");
  busy.add(id);
  try {
    const upload = await readUpload(ownerId, id);
    if (offset !== upload.offset) throw new ConflictException("The upload position doesn't match");
    await pipeline(body, createWriteStream(partPath(id), { flags: "a" }));

    const { size } = await stat(partPath(id));
    if (size > upload.size) {
      await truncate(partPath(id), offset);
      throw new BadRequestException("The file is larger than what was registered");
    }
    if (size === upload.size) await finishUpload(id, upload);
    return { offset: size, done: size === upload.size };
  } finally {
    busy.delete(id);
  }
}

async function finishUpload(id: string, { ownerId, parentId, folders, name, size }: Upload): Promise<void> {
  await exclusively(async (tx) => {
    let parent = parentId;
    for (const folder of folders) {
      const existing = await findByName(tx, ownerId, parent, folder);
      parent = existing?.isFolder
        ? existing.id
        : await addFolder(tx, ownerId, parent, await freeName(tx, ownerId, parent, folder));
    }
    const target = await locateFolder(ownerId, parent, tx);
    const free = await freeName(tx, ownerId, parent, name);
    await tx.insert(driveNodes).values({ ownerId, parentId: parent, name: free, isFolder: false, size });
    await mkdir(target.path, { recursive: true });
    await moveFile(partPath(id), join(target.path, free));
  });
  await rm(infoPath(id), { force: true });
}

export async function deleteStaleUploads(before: Date): Promise<void> {
  const names = await readdir(config.driveUploadsDir).catch(() => []);
  for (const name of names) {
    const path = join(config.driveUploadsDir, name);
    if ((await stat(path)).mtime < before) await rm(path, { force: true });
  }
}

const INLINE_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".m4v": "video/mp4",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".pdf": "application/pdf",
};
const TEXT_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".csv",
  ".json",
  ".log",
  ".xml",
  ".yml",
  ".yaml",
  ".ini",
  ".js",
  ".ts",
  ".css",
  ".html",
  ".py",
  ".sql",
  ".srt",
]);

/** Types that are safe to open in the browser. HTML and SVG are never run as a page. */
export function inlineType(name: string): string | null {
  const extension = extname(name).toLowerCase();
  return TEXT_EXTENSIONS.has(extension) ? "text/plain; charset=utf-8" : (INLINE_TYPES[extension] ?? null);
}

export const cleanName = (name: string) => safeFileName(name);
