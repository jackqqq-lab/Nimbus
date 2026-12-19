import {
  bigint,
  doublePrecision,
  index,
  integer,
  pgTable,
  real,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { AssetKind, AssetStatus } from "@nimbus/shared";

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
    // Kunci pemasangan Live Photo, dipakai di fase 2.
    contentIdentifier: text("content_identifier"),
    source: text("source").notNull().default("upload"),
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
});
