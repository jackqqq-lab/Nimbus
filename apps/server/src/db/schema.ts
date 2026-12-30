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
    // Local time without a zone, so a photo stays on the day it was taken.
    takenLocal: timestamp("taken_local", { mode: "string" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    duration: real("duration"),
    // The same value on the photo and the video of one Live Photo.
    contentIdentifier: text("content_identifier"),
    // Set on the photo, pointing to its paired video. That video is hidden from the timeline.
    liveVideoId: uuid("live_video_id")
      .unique()
      .references((): AnyPgColumn => assets.id, { onDelete: "set null" }),
    isHidden: boolean("is_hidden").notNull().default(false),
    // The pairing is set by the user, so it must not be changed automatically.
    liveManual: boolean("live_manual").notNull().default(false),
    isFavorite: boolean("is_favorite").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    // Set while the item is in the Trash.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    source: text("source").notNull().default("upload"),
    // Set after the photo's contents and faces have been read by the AI model.
    analyzedAt: timestamp("analyzed_at", { withTimezone: true }),
    // The face model that did it. null: the first model (buffalo_s), from before this was recorded.
    facesModel: text("faces_model"),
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
  // The place name from the coordinates. null: not looked up yet, "": looked up but nothing found.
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
    // The face box, 0 to 1 relative to the photo.
    x: real("x").notNull(),
    y: real("y").notNull(),
    width: real("width").notNull(),
    height: real("height").notNull(),
    score: real("score").notNull(),
    // Which model made the vector. Vectors of different models are never compared.
    model: text("model").notNull().default("buffalo_s"),
    embedding: bytea("embedding").notNull(),
  },
  (t) => [index("faces_asset").on(t.assetId), index("faces_person").on(t.personId)],
);

/** After a model change: "this new group may be that named person", waiting for the user to confirm. */
export const personSuggestions = pgTable(
  "person_suggestions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
  },
  (t) => [unique("person_suggestions_pair").on(t.personId, t.candidateId)],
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

/** Files from icloudpd that have been imported, so they aren't read again or reappear after being deleted. */
export const importedFiles = pgTable("imported_files", {
  path: text("path").primaryKey(),
  size: bigint("size", { mode: "number" }).notNull(),
  /** The photo was deleted permanently. If icloudpd downloads the file again, the import deletes it instead of importing it. */
  purgedAt: timestamp("purged_at", { withTimezone: true }),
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
    // Only set on an item that was deleted directly, not on the contents of its folder.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("drive_nodes_parent").on(t.parentId),
    // NTFS doesn't distinguish upper and lower case.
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
