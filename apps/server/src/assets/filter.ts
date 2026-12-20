import { BadRequestException } from "@nestjs/common";
import { and, eq, exists, gte, ilike, isNotNull, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { albumAssets, assetExif, assets, faces } from "../db/schema.js";

const VIEWS = ["library", "favorites", "archive", "trash", "all"] as const;
const KINDS = ["photo", "video", "live"] as const;

export type Filter = {
  view?: (typeof VIEWS)[number];
  kind?: (typeof KINDS)[number];
  album?: string;
  q?: string;
  person?: string;
  camera?: string;
  /** Tanggal pertama dan terakhir, YYYY-MM-DD, keduanya ikut dihitung. */
  from?: string;
  to?: string;
  /** Barat, selatan, timur, utara. */
  bbox?: number[];
};

export const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

export const timelineColumns = {
  id: assets.id,
  kind: assets.kind,
  takenLocal: sql<string>`to_char(${assets.takenLocal}, 'YYYY-MM-DD"T"HH24:MI:SS')`,
  duration: assets.duration,
  liveVideoId: assets.liveVideoId,
  isFavorite: assets.isFavorite,
  isArchived: assets.isArchived,
  isDeleted: sql<boolean>`${assets.deletedAt} is not null`,
};

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

export function parseFilter(query: Record<string, unknown>): Filter {
  const filter: Filter = {};
  const read = (key: string, valid: (value: string) => boolean): string | undefined => {
    const value = query[key];
    if (value === undefined || value === "") return undefined;
    if (typeof value !== "string" || value.length > 200 || !valid(value))
      throw new BadRequestException(`Filter ${key} tidak valid`);
    return value;
  };
  const oneOf = (list: readonly string[]) => (value: string) => list.includes(value);

  filter.view = read("view", oneOf(VIEWS)) as Filter["view"];
  filter.kind = read("kind", oneOf(KINDS)) as Filter["kind"];
  filter.album = read("album", (value) => UUID.test(value));
  filter.q = read("q", () => true)?.trim();
  filter.person = read("person", (value) => UUID.test(value));
  filter.camera = read("camera", () => true);
  filter.from = read("from", isDate);
  filter.to = read("to", isDate);
  filter.bbox = read(
    "bbox",
    (value) => value.split(",").length === 4 && value.split(",").every((n) => n !== "" && Number.isFinite(Number(n))),
  )
    ?.split(",")
    .map(Number);
  return filter;
}

const exifMatches = (...conditions: (SQL | undefined)[]) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(assetExif)
      .where(and(eq(assetExif.assetId, assets.id), ...conditions)),
  );

const VIEW_CONDITIONS: Record<(typeof VIEWS)[number], SQL | undefined> = {
  library: and(isNull(assets.deletedAt), eq(assets.isArchived, false)),
  favorites: and(isNull(assets.deletedAt), eq(assets.isArchived, false), eq(assets.isFavorite, true)),
  archive: and(isNull(assets.deletedAt), eq(assets.isArchived, true)),
  trash: isNotNull(assets.deletedAt),
  all: isNull(assets.deletedAt),
};

const likeAnywhere = (text: string) => `%${text.replace(/[\\%_]/g, "\\$&")}%`;

/** Satu tempat untuk semua syarat: timeline, album, sampah, dan pencarian memakai daftar yang sama. */
export function filterAssets(ownerId: string, filter: Filter): SQL | undefined {
  const { view, kind, album, person, q, camera, from, to, bbox } = filter;
  const [west, south, east, north] = bbox ?? [];
  return and(
    eq(assets.ownerId, ownerId),
    eq(assets.status, "ready"),
    eq(assets.isHidden, false),
    // Yang disembunyikan tidak tampil di mana pun selain halaman Tersembunyi, termasuk di dalam album dan orang.
    VIEW_CONDITIONS[view ?? "library"],
    kind === "live" ? isNotNull(assets.liveVideoId) : kind && and(eq(assets.kind, kind), isNull(assets.liveVideoId)),
    album
      ? exists(
          db
            .select({ one: sql`1` })
            .from(albumAssets)
            .where(and(eq(albumAssets.assetId, assets.id), eq(albumAssets.albumId, album))),
        )
      : undefined,
    person
      ? exists(
          db
            .select({ one: sql`1` })
            .from(faces)
            .where(and(eq(faces.assetId, assets.id), eq(faces.personId, person))),
        )
      : undefined,
    ...(q ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .map((word) =>
        or(
          ilike(assets.originalName, likeAnywhere(word)),
          exifMatches(
            ilike(sql`concat_ws(' ', ${assetExif.make}, ${assetExif.model}, ${assetExif.lens})`, likeAnywhere(word)),
          ),
        ),
      ),
    camera ? exifMatches(eq(assetExif.model, camera)) : undefined,
    from ? gte(assets.takenLocal, from) : undefined,
    to ? lt(assets.takenLocal, sql`${to}::timestamp + interval '1 day'`) : undefined,
    bbox
      ? exifMatches(
          sql`${assetExif.longitude} between ${west} and ${east}`,
          sql`${assetExif.latitude} between ${south} and ${north}`,
        )
      : undefined,
  );
}
