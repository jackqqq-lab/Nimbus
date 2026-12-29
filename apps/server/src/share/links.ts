import { randomBytes } from "node:crypto";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import type { SharedLink } from "@nimbus/shared";
import { and, desc, eq, gt } from "drizzle-orm";
import { hashPassword } from "../auth/password.js";
import { config } from "../config.js";
import { db } from "../db/client.js";
import { albumAssets, albums, assets, driveNodes, sharedLinks } from "../db/schema.js";
import { locate } from "../drive/drive.js";

const MAX_DAYS = 90;

export type NewLink = {
  albumId?: string;
  nodeId?: string;
  /** One photo or video: shared through its own album that contains only that item. */
  assetId?: string;
  days: number;
  password: string | null;
  allowDownload: boolean;
};

const linkUrl = (token: string) => `${config.shareUrl}/s/${token}`;

export async function createLink(ownerId: string, { albumId, nodeId, assetId, days, password, allowDownload }: NewLink) {
  if (!Number.isInteger(days) || days < 1 || days > MAX_DAYS)
    throw new BadRequestException(`Validity must be 1 to ${MAX_DAYS} days`);
  if (password !== null && password.length < 6) throw new BadRequestException("Password must be at least 6 characters");
  if (assetId) {
    const [asset] = await db
      .select({ name: assets.originalName })
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.ownerId, ownerId), eq(assets.isArchived, false)));
    if (!asset) throw new NotFoundException();
    const [album] = await db.insert(albums).values({ ownerId, name: `Dibagikan: ${asset.name}` }).returning({ id: albums.id });
    await db.insert(albumAssets).values({ albumId: album!.id, assetId });
    albumId = album!.id;
  }
  if (albumId) {
    const [album] = await db
      .select({ id: albums.id })
      .from(albums)
      .where(and(eq(albums.id, albumId), eq(albums.ownerId, ownerId)));
    if (!album) throw new NotFoundException();
  } else if (!nodeId || (await locate(ownerId, nodeId)).trashed) throw new NotFoundException();

  const token = randomBytes(16).toString("base64url");
  await db.insert(sharedLinks).values({
    ownerId,
    token,
    albumId,
    nodeId: albumId ? undefined : nodeId,
    passwordHash: password === null ? null : await hashPassword(password),
    allowDownload,
    expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
  });
  return { url: linkUrl(token) };
}

export async function listLinks(ownerId: string): Promise<SharedLink[]> {
  const rows = await db
    .select({ link: sharedLinks, album: albums.name, node: driveNodes.name, isFolder: driveNodes.isFolder })
    .from(sharedLinks)
    .leftJoin(albums, eq(albums.id, sharedLinks.albumId))
    .leftJoin(driveNodes, eq(driveNodes.id, sharedLinks.nodeId))
    .where(and(eq(sharedLinks.ownerId, ownerId), gt(sharedLinks.expiresAt, new Date())))
    .orderBy(desc(sharedLinks.createdAt));
  return rows.map(({ link, album, node, isFolder }) => ({
    id: link.id,
    url: linkUrl(link.token),
    name: album ?? node ?? "",
    kind: link.albumId ? "album" : isFolder ? "folder" : "file",
    hasPassword: link.passwordHash !== null,
    allowDownload: link.allowDownload,
    expiresAt: link.expiresAt.toISOString(),
  }));
}

export async function revokeLink(ownerId: string, id: string): Promise<void> {
  await db.delete(sharedLinks).where(and(eq(sharedLinks.id, id), eq(sharedLinks.ownerId, ownerId)));
}
