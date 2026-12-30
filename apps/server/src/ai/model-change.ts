import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { faces, personSuggestions, people } from "../db/schema.js";
import { activeFaceModel, setActiveFaceModel } from "./active.js";
import { FACE_MODEL } from "./models.js";

/** Two boxes of the same face found by two models overlap at least this much (intersection over union). */
const SAME_FACE = 0.5;

type Box = { x: number; y: number; width: number; height: number };
type OldFace = Box & { id: string; assetId: string; personId: string };
type NewFace = Box & { id: string; assetId: string; personId: string };

function overlap(a: Box, b: Box): number {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  if (width <= 0 || height <= 0) return 0;
  const both = width * height;
  return both / (a.width * a.height + b.width * b.height - both);
}

/**
 * For every new face: the old named person it is at the same place as in the same photo.
 * `sure`: exactly one old face overlaps it and that old face overlaps no other new face.
 * `maybe`: several overlap, so the people they belong to are only candidates.
 */
export function matchFaces(oldFaces: OldFace[], newFaces: NewFace[]) {
  const sure = new Map<string, string>();
  const maybe = new Map<string, Set<string>>();
  const near = (a: Box, list: (Box & { id: string })[]) => list.filter((b) => overlap(a, b) >= SAME_FACE);
  for (const face of newFaces) {
    const here = oldFaces.filter((old) => old.assetId === face.assetId);
    const candidates = near(face, here) as OldFace[];
    if (candidates.length === 0) continue;
    const rivals = candidates.flatMap((old) => near(old, newFaces.filter((other) => other.assetId === face.assetId)));
    if (candidates.length === 1 && rivals.length === 1) sure.set(face.id, candidates[0]!.personId);
    else maybe.set(face.id, new Set(candidates.map((old) => old.personId)));
  }
  return { sure, maybe };
}

/**
 * Called when every photo has been analyzed by the new model. In one step: named people keep their id and name,
 * the faces of the old model are deleted, and the new model becomes the one that is shown.
 * Where a new group could belong to more than one named person, nothing is guessed: it becomes a suggestion.
 */
export async function finishModelChange(): Promise<{ moved: number; suggestions: number } | null> {
  if ((await activeFaceModel()) === FACE_MODEL) return null;
  return db.transaction(async (tx) => {
    // Two workers finishing at once would do this twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('faces-model-change'))`);
    if ((await activeFaceModel()) === FACE_MODEL) return null;

    // shortcut: all faces of named people are held in memory, fine for a personal library, page it past ~1M faces.
    const columns = { id: faces.id, assetId: faces.assetId, personId: faces.personId, x: faces.x, y: faces.y, width: faces.width, height: faces.height };
    const oldFaces = await tx
      .select(columns)
      .from(faces)
      .innerJoin(people, eq(people.id, faces.personId))
      .where(and(ne(faces.model, FACE_MODEL), isNotNull(people.name)));
    const newFaces = await tx.select(columns).from(faces).where(eq(faces.model, FACE_MODEL));
    const { sure, maybe } = matchFaces(oldFaces.map(({ id, assetId, personId, x, y, width, height }) => ({ id, assetId, personId, x, y, width, height })), newFaces);

    // Per new group: which named people its faces point to.
    const groups = new Map<string, { faces: NewFace[]; named: Set<string> }>();
    for (const face of newFaces) {
      const group = groups.get(face.personId) ?? { faces: [], named: new Set<string>() };
      group.faces.push(face);
      const people = sure.has(face.id) ? [sure.get(face.id)!] : [...(maybe.get(face.id) ?? [])];
      for (const person of people) group.named.add(person);
      groups.set(face.personId, group);
    }

    let moved = 0;
    const suggested: { personId: string; candidateId: string }[] = [];
    const moveTo = async (ids: string[], personId: string) => {
      if (ids.length === 0) return;
      await tx.update(faces).set({ personId }).where(inArray(faces.id, ids));
      moved += ids.length;
    };
    for (const [groupId, group] of groups) {
      if (group.named.size === 0) continue;
      if (group.named.size === 1) {
        await moveTo(group.faces.map((face) => face.id), [...group.named][0]!);
        continue;
      }
      // More than one named person: faces with an exact match go to their own person, the rest wait for the user.
      const byPerson = new Map<string, string[]>();
      for (const face of group.faces) {
        const person = sure.get(face.id);
        if (person) byPerson.set(person, [...(byPerson.get(person) ?? []), face.id]);
      }
      for (const [person, ids] of byPerson) await moveTo(ids, person);
      if (byPerson.size < group.faces.length) for (const candidateId of group.named) suggested.push({ personId: groupId, candidateId });
    }
    if (suggested.length > 0) await tx.insert(personSuggestions).values(suggested).onConflictDoNothing();

    await tx.delete(faces).where(ne(faces.model, FACE_MODEL));
    await setActiveFaceModel(tx, FACE_MODEL);
    return { moved, suggestions: suggested.length };
  });
}
