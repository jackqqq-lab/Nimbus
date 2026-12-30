import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { assets, faces, people, personSuggestions, settings, users } = await import("../db/schema.js");
const { finishModelChange, matchFaces } = await import("./model-change.js");
const { activeFaceModel, setActiveFaceModel } = await import("./active.js");
const { isPending } = await import("./analyze.js");
const { FACE_MODEL } = await import("./models.js");
const { and, eq, inArray } = await import("drizzle-orm");

after(() => pool.end());

const box = (x: number) => ({ x, y: 0.2, width: 0.1, height: 0.1 });

test("the same face found by two models is matched only when it is clear which one", () => {
  const old = [
    { id: "o1", assetId: "a", personId: "anna", ...box(0.1) },
    { id: "o2", assetId: "a", personId: "bob", ...box(0.6) },
    { id: "o3", assetId: "b", personId: "anna", ...box(0.1) },
    { id: "o4", assetId: "b", personId: "bob", ...box(0.11) },
  ];
  const added = [
    { id: "n1", assetId: "a", personId: "g1", ...box(0.105) },
    { id: "n2", assetId: "a", personId: "g2", ...box(0.605) },
    { id: "n3", assetId: "b", personId: "g1", ...box(0.1) },
    { id: "n4", assetId: "c", personId: "g3", ...box(0.1) },
  ];
  const { sure, maybe } = matchFaces(old, added);
  assert.deepEqual([...sure], [["n1", "anna"], ["n2", "bob"]]);
  // Photo b has two old faces on the same spot: it could be either person.
  assert.deepEqual([...(maybe.get("n3") ?? [])].sort(), ["anna", "bob"]);
  // Photo c has no old face, so nothing is known.
  assert.ok(!sure.has("n4") && !maybe.has("n4"));
});

async function scenario() {
  const [owner] = await db.insert(users).values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" }).returning();
  const photo = async () =>
    (await db.insert(assets).values({ ownerId: owner!.id, kind: "photo", status: "ready", path: "x", originalName: "x.jpg", checksum: crypto.randomUUID(), size: 1, takenLocal: "2026-01-01 00:00:00" }).returning({ id: assets.id }))[0]!.id;
  const person = async (name: string | null) => (await db.insert(people).values({ ownerId: owner!.id, name }).returning({ id: people.id }))[0]!.id;
  const face = async (assetId: string, personId: string, x: number, model: string) =>
    (await db.insert(faces).values({ assetId, personId, ...box(x), score: 1, model, embedding: Buffer.alloc(4) }).returning({ id: faces.id }))[0]!.id;
  return { owner: owner!, photo, person, face };
}

test("after the change: named people keep their id and name, doubtful groups become suggestions, old faces are gone", { skip }, async () => {
  const { owner, photo, person, face } = await scenario();
  await setActiveFaceModel(db, "buffalo_s");
  const [p1, p2, p3] = [await photo(), await photo(), await photo()];
  const [anna, bob, nobody] = [await person("Anna"), await person("Bob"), await person(null)];
  // The old model: Anna in photos 1 and 3, Bob in photos 2 and 3 (next to her), someone unnamed in photo 1.
  const oldFaces = [await face(p1, anna, 0.1, "buffalo_s"), await face(p2, bob, 0.1, "buffalo_s"), await face(p3, anna, 0.3, "buffalo_s"), await face(p3, bob, 0.6, "buffalo_s"), await face(p1, nobody, 0.7, "buffalo_s")];

  // The new model: group A is Anna in photos 1 and 3 (clear). Group B puts Bob (photo 2) and Anna (photo 3, second face
  // is Bob's) together with a face no old face matches. Group C is a stranger.
  const [a, b, c] = [await person(null), await person(null), await person(null)];
  const a1 = await face(p1, a, 0.1, FACE_MODEL);
  const a3 = await face(p3, a, 0.3, FACE_MODEL);
  const b2 = await face(p2, b, 0.1, FACE_MODEL);
  const b3 = await face(p3, b, 0.6, FACE_MODEL);
  const bNew = await face(p2, b, 0.8, FACE_MODEL);
  const c1 = await face(p1, c, 0.7, FACE_MODEL);

  const result = await finishModelChange();
  assert.ok(result);
  assert.equal(await activeFaceModel(), FACE_MODEL);

  const where = async (ids: string[]) => Object.fromEntries((await db.select({ id: faces.id, person: faces.personId }).from(faces).where(inArray(faces.id, ids))).map((row) => [row.id, row.person]));
  const moved = await where([a1, a3, b2, b3, bNew, c1]);
  // Anna's two faces went to Anna, who kept her id.
  assert.equal(moved[a1], anna);
  assert.equal(moved[a3], anna);
  // Bob's faces matched exactly, so they went to Bob. Group B had only Bob as a candidate, so the extra face joins too.
  assert.equal(moved[b2], bob);
  assert.equal(moved[b3], bob);
  assert.equal(moved[bNew], bob);
  // The unnamed one stays a group of its own, with no name and no suggestion.
  assert.equal(moved[c1], c);
  assert.equal((await db.select().from(personSuggestions).where(inArray(personSuggestions.personId, [a, b, c]))).length, 0);
  assert.equal((await db.select().from(faces).where(inArray(faces.id, oldFaces))).length, 0);
  assert.equal((await db.select({ name: people.name }).from(people).where(eq(people.id, anna)))[0]?.name, "Anna");
  assert.equal(await finishModelChange(), null);
  await db.delete(users).where(eq(users.id, owner.id));
});

test("a group that could be two named people is not guessed: its unclear faces wait as suggestions", { skip }, async () => {
  const { owner, photo, person, face } = await scenario();
  await setActiveFaceModel(db, "buffalo_s");
  const [p1, p2, p3] = [await photo(), await photo(), await photo()];
  const [anna, bob] = [await person("Anna"), await person("Bob")];
  await face(p1, anna, 0.1, "buffalo_s");
  await face(p2, bob, 0.1, "buffalo_s");
  // In photo 3 two old faces sit on the same spot, so which person it is can't be told.
  await face(p3, anna, 0.4, "buffalo_s");
  await face(p3, bob, 0.41, "buffalo_s");

  const group = await person(null);
  const f1 = await face(p1, group, 0.1, FACE_MODEL);
  const f2 = await face(p2, group, 0.1, FACE_MODEL);
  const f3 = await face(p3, group, 0.4, FACE_MODEL);
  await finishModelChange();

  const rows = await db.select({ id: faces.id, person: faces.personId }).from(faces).where(inArray(faces.id, [f1, f2, f3]));
  const at = Object.fromEntries(rows.map((row) => [row.id, row.person]));
  assert.equal(at[f1], anna);
  assert.equal(at[f2], bob);
  assert.equal(at[f3], group);
  const suggestions = await db.select({ candidate: personSuggestions.candidateId }).from(personSuggestions).where(eq(personSuggestions.personId, group));
  assert.deepEqual(suggestions.map((row) => row.candidate).sort(), [anna, bob].sort());
  await db.delete(users).where(eq(users.id, owner.id));
});

test("photos analyzed by an older model, or not at all, are pending; photos done with the current model are not", { skip }, async () => {
  const { owner, photo } = await scenario();
  const [never, older, current] = [await photo(), await photo(), await photo()];
  await db.update(assets).set({ analyzedAt: new Date() }).where(eq(assets.id, older));
  await db.update(assets).set({ analyzedAt: new Date(), facesModel: FACE_MODEL }).where(eq(assets.id, current));
  const pending = await db.select({ id: assets.id }).from(assets).where(and(isPending, eq(assets.ownerId, owner.id)));
  assert.deepEqual(pending.map((row) => row.id).sort(), [never, older].sort());
  await db.delete(users).where(eq(users.id, owner.id));
});

test("on a fresh database the current model is already the active one", { skip }, async () => {
  await db.delete(settings).where(eq(settings.key, "faces-model"));
  assert.equal(await activeFaceModel(), FACE_MODEL);
});
