import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { previewPath } from "../assets/files.js";
import { db } from "../db/client.js";
import { assets, faces, people } from "../db/schema.js";
import { readPixels } from "../worker/tools.js";
import { DETECTION_SIZE, type Face, findFaces } from "./faces.js";
import { finishModelChange } from "./model-change.js";
import { FACE_MODEL, type Model, modelsInstalled, openModel } from "./models.js";
import { pack, similarity, unpack } from "./vector.js";

/**
 * The similarity limit (cosine) for two SFace vectors to count as the same person. Chosen on 2,158 LFW photos of 1,000
 * people: the lowest value where wrong merges fall to the floor the old model had (2 faces, which are label noise in
 * LFW), because a wrong merge is worse than a person split in two, which can be merged by hand. OpenCV's own 0.363
 * gave 687 wrongly merged faces here, since a library groups by single link and chains of near matches add up.
 */
const SAME_PERSON = 0.54;

// Also photos analyzed by an older model: they are done again, and the old faces stay until all are done.
export const isPending = and(
  or(isNull(assets.analyzedAt), sql`${assets.facesModel} is distinct from ${FACE_MODEL}`),
  eq(assets.status, "ready"),
  eq(assets.isHidden, false),
  isNull(assets.deletedAt),
);

type KnownFace = { id: string; embedding: Float32Array };

/** Analyzes every photo that hasn't been analyzed, newest first. The model is released again when done. */
export async function analyzePending(): Promise<void> {
  if (!modelsInstalled()) return;
  const next = () =>
    db
      .select({ id: assets.id, ownerId: assets.ownerId, kind: assets.kind })
      .from(assets)
      .where(isPending)
      .orderBy(desc(assets.takenLocal))
      .limit(1);
  let [asset] = await next();
  if (!asset) return void (await finishModelChange());

  const opened: Model[] = [];
  const open = async (name: Parameters<typeof openModel>[0]) => {
    const model = await openModel(name);
    opened.push(model);
    return model;
  };
  try {
    const detection = await open("faceDetection");
    const recognition = await open("faceRecognition");
    const known = new Map<string, KnownFace[]>();

    for (; asset; [asset] = await next()) {
      const { id, ownerId, kind } = asset;
      let result: Face[] | null = null;
      try {
        const preview = previewPath(id);
        result =
          kind === "photo"
            ? await findFaces(
                { detection, recognition },
                await readPixels(
                  preview,
                  `scale=${DETECTION_SIZE}:${DETECTION_SIZE}:force_original_aspect_ratio=decrease,pad=${DETECTION_SIZE}:${DETECTION_SIZE}:0:0`,
                ),
                () => readPixels(preview),
              )
            : [];
      } catch (error) {
        // Still marked done, so one broken image doesn't stop the others.
        console.error(`Analysis of ${id} failed:`, error);
      }
      if (!known.has(ownerId)) known.set(ownerId, await loadFaces(ownerId));
      await save(id, ownerId, result, known.get(ownerId)!);
    }
  } finally {
    for (const model of opened) await model.close();
  }
  await finishModelChange();
}

async function loadFaces(ownerId: string): Promise<KnownFace[]> {
  const rows = await db
    .select({ id: faces.id, embedding: faces.embedding })
    .from(faces)
    .innerJoin(people, eq(people.id, faces.personId))
    .where(and(eq(people.ownerId, ownerId), eq(faces.model, FACE_MODEL)));
  return rows.map((row) => ({ id: row.id, embedding: unpack(row.embedding) }));
}

async function save(
  assetId: string,
  ownerId: string,
  result: Face[] | null,
  known: KnownFace[],
): Promise<void> {
  const added = await db.transaction(async (tx) => {
    const updated = await tx
      .update(assets)
      .set({ analyzedAt: new Date(), facesModel: FACE_MODEL })
      .where(eq(assets.id, assetId))
      .returning({ id: assets.id });
    // The photo may have just been permanently deleted.
    if (!result || updated.length === 0) return [];
    // Done again after an interruption: only this model's faces of the photo are replaced.
    await tx.delete(faces).where(and(eq(faces.assetId, assetId), eq(faces.model, FACE_MODEL)));
    const inserted: KnownFace[] = [];
    for (const { embedding, ...box } of result) {
      // The face's owner is read from the database, because it may have just been merged or split on the People page.
      const match = closest(known, embedding);
      const [owner] = match
        ? await tx.select({ personId: faces.personId }).from(faces).where(eq(faces.id, match.id))
        : [];
      const personId =
        owner?.personId ?? (await tx.insert(people).values({ ownerId }).returning({ id: people.id }))[0]!.id;
      const [face] = await tx
        .insert(faces)
        .values({ ...box, assetId, personId, model: FACE_MODEL, embedding: pack(embedding) })
        .returning({ id: faces.id });
      inserted.push({ id: face!.id, embedding });
    }
    return inserted;
  });
  known.push(...added);
}

function closest(known: KnownFace[], embedding: Float32Array): KnownFace | null {
  let best: KnownFace | null = null;
  let bestScore = SAME_PERSON;
  for (const face of known) {
    const score = similarity(face.embedding, embedding);
    if (score >= bestScore) [best, bestScore] = [face, score];
  }
  return best;
}
