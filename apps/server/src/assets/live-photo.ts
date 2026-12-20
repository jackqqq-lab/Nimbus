import type { AssetKind } from "@nimbus/shared";
import { and, eq, isNotNull, isNull, lte, type SQL, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { assets } from "../db/schema.js";

// Batas untuk mencocokkan lewat nama, saat kode Live Photo tidak ada.
const MAX_SECONDS_APART = 5;
const MAX_LIVE_DURATION = 6;

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Asset = typeof assets.$inferSelect;

export const oppositeKind = (kind: AssetKind): AssetKind => (kind === "photo" ? "video" : "photo");

export const secondsFrom = (takenLocal: string) =>
  sql<number>`abs(extract(epoch from ${assets.takenLocal} - ${takenLocal}::timestamp))`;

/** "IMG_1234_HEVC.MOV" dan "img_1234.heic" sama-sama menjadi "img_1234". */
const nameStem = (name: SQL | typeof assets.originalName | string) =>
  sql`regexp_replace(lower(${name}), '(_hevc)?\\.[^.]*$', '')`;

const isFree = and(
  eq(assets.status, "ready"),
  eq(assets.isHidden, false),
  isNull(assets.liveVideoId),
  isNull(assets.deletedAt),
);

/** Worker berjalan paralel, jadi pemasangan dilakukan bergantian supaya tidak bentrok. */
function exclusively<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('nimbus-live-photo'))`);
    return work(tx);
  });
}

async function findFree(tx: Transaction, id: string, ...conditions: SQL[]): Promise<Asset | undefined> {
  const [asset] = await tx
    .select()
    .from(assets)
    .where(and(isFree, eq(assets.id, id), ...conditions));
  return asset;
}

async function link(tx: Transaction, one: Asset, other: Asset, manual: boolean): Promise<void> {
  const [photo, video] = one.kind === "photo" ? [one, other] : [other, one];
  await tx.update(assets).set({ liveVideoId: video.id, liveManual: manual }).where(eq(assets.id, photo.id));
  await tx.update(assets).set({ isHidden: true, liveManual: manual }).where(eq(assets.id, video.id));
}

async function findPartner(tx: Transaction, asset: Asset): Promise<Asset | undefined> {
  const search = async (...conditions: (SQL | undefined)[]) => {
    const [found] = await tx
      .select()
      .from(assets)
      .where(
        and(
          isFree,
          eq(assets.liveManual, false),
          eq(assets.ownerId, asset.ownerId),
          eq(assets.kind, oppositeKind(asset.kind)),
          ...conditions,
        ),
      )
      .orderBy(secondsFrom(asset.takenLocal))
      .limit(1);
    return found;
  };

  if (asset.contentIdentifier) {
    const exact = await search(eq(assets.contentIdentifier, asset.contentIdentifier));
    if (exact) return exact;
  }

  if (asset.kind === "video" && (asset.duration === null || asset.duration > MAX_LIVE_DURATION)) return undefined;
  return search(
    sql`${nameStem(assets.originalName)} = ${nameStem(asset.originalName)}`,
    lte(secondsFrom(asset.takenLocal), MAX_SECONDS_APART),
    // Dua kode yang berbeda berarti memang bukan pasangan.
    asset.contentIdentifier ? isNull(assets.contentIdentifier) : undefined,
    asset.kind === "photo" ? lte(assets.duration, MAX_LIVE_DURATION) : undefined,
  );
}

/** Mencari pasangan untuk satu aset yang baru selesai diproses. Urutan datangnya file bebas. */
export function linkAutomatically(assetId: string): Promise<boolean> {
  return exclusively(async (tx) => {
    const asset = await findFree(tx, assetId, eq(assets.liveManual, false));
    const partner = asset && (await findPartner(tx, asset));
    if (!partner) return false;
    await link(tx, asset, partner, false);
    return true;
  });
}

/** Memasangkan aset yang sudah ada sebelum fitur ini, atau yang terlewat saat server mati. */
export async function linkExisting(): Promise<number> {
  const videos = await db
    .select({ id: assets.id })
    .from(assets)
    .where(and(isFree, eq(assets.kind, "video"), eq(assets.liveManual, false)));

  let linked = 0;
  for (const { id } of videos) if (await linkAutomatically(id)) linked++;
  return linked;
}

export function linkManually(ownerId: string, id: string, otherId: string): Promise<boolean> {
  return exclusively(async (tx) => {
    const one = await findFree(tx, id, eq(assets.ownerId, ownerId));
    const other = await findFree(tx, otherId, eq(assets.ownerId, ownerId));
    if (!one || !other || one.kind === other.kind) return false;
    await link(tx, one, other, true);
    return true;
  });
}

export function unlink(ownerId: string, photoId: string): Promise<boolean> {
  return exclusively(async (tx) => {
    const [photo] = await tx
      .select()
      .from(assets)
      .where(and(eq(assets.id, photoId), eq(assets.ownerId, ownerId), isNotNull(assets.liveVideoId)));
    if (!photo?.liveVideoId) return false;

    await tx.update(assets).set({ liveVideoId: null, liveManual: true }).where(eq(assets.id, photo.id));
    await tx.update(assets).set({ isHidden: false, liveManual: true }).where(eq(assets.id, photo.liveVideoId));
    return true;
  });
}
