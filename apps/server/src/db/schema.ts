import {
  type AnyPgColumn,
  bigint,
  boolean,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { AssetKind, AssetStatus, ImportSource, ImportStatus } from "@nimbus/shared";

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AssetKind>().notNull(),
    status: text("status").$type<AssetStatus>().notNull().default("processing"),
    path: text("path").notNull(),
    originalName: text("original_name").notNull(),
    checksum: text("checksum").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    // Waktu setempat tanpa zona, supaya foto tetap di hari saat ia diambil.
    takenLocal: timestamp("taken_local", { mode: "string" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    duration: real("duration"),
    // Nilainya sama di foto dan video dari satu Live Photo.
    contentIdentifier: text("content_identifier"),
    // Diisi di foto, menunjuk ke video pasangannya. Video itu disembunyikan dari timeline.
    liveVideoId: uuid("live_video_id")
      .unique()
      .references((): AnyPgColumn => assets.id, { onDelete: "set null" }),
    isHidden: boolean("is_hidden").notNull().default(false),
    // Pasangan diatur sendiri oleh pengguna, jadi tidak boleh diubah otomatis.
    liveManual: boolean("live_manual").notNull().default(false),
    isFavorite: boolean("is_favorite").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    // Terisi selama item ada di Sampah.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    source: text("source").notNull().default("upload"),
    // Terisi setelah isi foto dan wajahnya dibaca model AI.
    analyzedAt: timestamp("analyzed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    unique("assets_owner_checksum").on(t.ownerId, t.checksum),
    index("assets_timeline").on(t.ownerId, t.status, t.takenLocal),
    index("assets_content_identifier").on(t.contentIdentifier),
  ],
);

export const assetExif = pgTable("asset_exif", {
  assetId: uuid("asset_id")
    .primaryKey()
    .references(() => assets.id, { onDelete: "cascade" }),
  make: text("make"),
  model: text("model"),
  lens: text("lens"),
  iso: integer("iso"),
  aperture: real("aperture"),
  exposure: doublePrecision("exposure"),
  focalLength: real("focal_length"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  // Nama tempat dari koordinat. null: belum dicari, "": dicari tapi tidak ada hasilnya.
  place: text("place"),
});

export const people = pgTable("people", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name"),
  createdAt: createdAt(),
});

export const faces = pgTable(
  "faces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    // Kotak wajah, 0 sampai 1 relatif terhadap foto.
    x: real("x").notNull(),
    y: real("y").notNull(),
    width: real("width").notNull(),
    height: real("height").notNull(),
    score: real("score").notNull(),
    embedding: bytea("embedding").notNull(),
  },
  (t) => [index("faces_asset").on(t.assetId), index("faces_person").on(t.personId)],
);

export const albums = pgTable("albums", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const albumAssets = pgTable(
  "album_assets",
  {
    albumId: uuid("album_id")
      .notNull()
      .references(() => albums.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.albumId, t.assetId] }), index("album_assets_asset").on(t.assetId)],
);

export const importRuns = pgTable("import_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  source: text("source").$type<ImportSource>().notNull(),
  path: text("path"),
  status: text("status").$type<ImportStatus>().notNull().default("queued"),
  created: integer("created").notNull().default(0),
  duplicates: integer("duplicates").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  error: text("error"),
  createdAt: createdAt(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

/** File dari icloudpd yang sudah diimpor, supaya tidak dibaca ulang atau muncul lagi setelah dihapus. */
export const importedFiles = pgTable("imported_files", {
  path: text("path").primaryKey(),
  size: bigint("size", { mode: "number" }).notNull(),
});

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

export const driveNodes = pgTable(
  "drive_nodes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => driveNodes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    isFolder: boolean("is_folder").notNull(),
    size: bigint("size", { mode: "number" }).notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    // Hanya diisi di item yang dihapus langsung, bukan di isi foldernya.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("drive_nodes_parent").on(t.parentId),
    // NTFS tidak membedakan huruf besar dan kecil.
    uniqueIndex("drive_nodes_name")
      .on(t.ownerId, sql`coalesce(${t.parentId}, '00000000-0000-0000-0000-000000000000')`, sql`lower(${t.name})`)
      .where(sql`${t.deletedAt} is null`),
  ],
);

export const sharedLinks = pgTable("shared_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  albumId: uuid("album_id").references(() => albums.id, { onDelete: "cascade" }),
  nodeId: uuid("node_id").references(() => driveNodes.id, { onDelete: "cascade" }),
  passwordHash: text("password_hash"),
  allowDownload: boolean("allow_download").notNull().default(true),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});
