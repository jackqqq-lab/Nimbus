import { createHash, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { access, copyFile, link, mkdir, rm } from "node:fs/promises";
import { extname, join } from "node:path";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { BadRequestException } from "@nestjs/common";
import type { UploadResult } from "@nimbus/shared";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { assets } from "../db/schema.js";
import { enqueueAsset } from "../queue.js";
import { kindFromName, safeFileName } from "./files.js";

export type Incoming = {
  ownerId: string;
  name: string;
  /** Used when the file doesn't store its capture time. */
  takenLocal: string;
  source: string;
  isFavorite?: boolean;
};

type Received = { path: string; checksum: string; size: number };

async function measure(body: Readable, target: Writable): Promise<{ checksum: string; size: number }> {
  const hash = createHash("sha1");
  let size = 0;
  await pipeline(
    body,
    async function* (source: AsyncIterable<Buffer>) {
      for await (const chunk of source) {
        hash.update(chunk);
        size += chunk.length;
        yield chunk;
      }
    },
    target,
  );
  if (size === 0) throw new BadRequestException("Empty file");
  return { checksum: hash.digest("hex"), size };
}

async function register(boss: PgBoss, incoming: Incoming, { path, checksum, size }: Received): Promise<UploadResult> {
  const { ownerId, takenLocal, source, isFavorite } = incoming;
  const originalName = safeFileName(incoming.name);
  let created: { id: string } | undefined;
  let keep = false;
  try {
    [created] = await db
      .insert(assets)
      .values({
        ownerId,
        kind: kindFromName(originalName)!,
        path,
        originalName,
        checksum,
        size,
        takenLocal,
        source,
        isFavorite,
      })
      .onConflictDoNothing({ target: [assets.ownerId, assets.checksum] })
      .returning({ id: assets.id });

    if (created) {
      keep = true;
      await enqueueAsset(boss, created.id);
      return { id: created.id, duplicate: false };
    }

    const [existing] = await db
      .select({ id: assets.id, path: assets.path, deletedAt: assets.deletedAt, liveVideoId: assets.liveVideoId })
      .from(assets)
      .where(and(eq(assets.ownerId, ownerId), eq(assets.checksum, checksum)));
    // The row exists but its file is gone from disk (folder deleted by hand): use the newly arrived file.
    const missing = await access(existing!.path).then(
      () => false,
      (error: NodeJS.ErrnoException) => error.code === "ENOENT",
    );
    if (missing) {
      keep = true;
      await db.update(assets).set({ path, status: "processing" }).where(eq(assets.id, existing!.id));
      await enqueueAsset(boss, existing!.id);
    }
    // An upload itself means the photo is wanted again. An automatic import must not empty the Trash.
    if (existing!.deletedAt && source === "upload") {
      const ids = existing!.liveVideoId ? [existing!.id, existing!.liveVideoId] : [existing!.id];
      await db
        .update(assets)
        .set({ deletedAt: null })
        .where(and(inArray(assets.id, ids), isNotNull(assets.deletedAt)));
      return { id: existing!.id, duplicate: false };
    }
    return { id: existing!.id, duplicate: !missing };
  } finally {
    if (!keep) await rm(path, { force: true });
  }
}

async function inboxPath(name: string): Promise<string> {
  if (!kindFromName(safeFileName(name))) throw new BadRequestException("This file type isn't supported yet");
  await mkdir(config.inboxDir, { recursive: true });
  return join(config.inboxDir, randomUUID() + extname(name).toLowerCase());
}

/** The entry point for all photos and videos, whichever way they arrive. */
export async function ingest(boss: PgBoss, incoming: Incoming, body: Readable): Promise<UploadResult> {
  const path = await inboxPath(incoming.name);
  let received: Received;
  try {
    received = { path, ...(await measure(body, createWriteStream(path, { flags: "wx" }))) };
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return register(boss, incoming, received);
}

/** Uses a hardlink: the source file stays where it is without taking up space twice. */
export async function ingestLinked(boss: PgBoss, incoming: Incoming, source: string): Promise<UploadResult> {
  const path = await inboxPath(incoming.name);
  const ignore = new Writable({ write: (_chunk, _encoding, done) => done() });
  const measured = await measure(createReadStream(source), ignore);
  await link(source, path).catch(() => copyFile(source, path));
  return register(boss, incoming, { path, ...measured });
}
