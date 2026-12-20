import { and, desc, eq, isNull } from "drizzle-orm";
import { previewPath } from "../assets/files.js";
import { db } from "../db/client.js";
import { assets, faces, people } from "../db/schema.js";
import { readPixels } from "../worker/tools.js";
import { DETECTION_SIZE, type Face, findFaces } from "./faces.js";
import { type Model, modelsInstalled, openModel } from "./models.js";
import { pack, similarity, unpack } from "./vector.js";

/** Batas kemiripan dua wajah untuk dianggap orang yang sama. */
const SAME_PERSON = 0.5;

const isPending = and(
  isNull(assets.analyzedAt),
  eq(assets.status, "ready"),
  eq(assets.isHidden, false),
  isNull(assets.deletedAt),
);

type KnownFace = { id: string; embedding: Float32Array };

/** Menganalisis semua foto yang belum dianalisis, dari yang terbaru. Modelnya dilepas lagi setelah selesai. */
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
  if (!asset) return;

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
        // Tetap ditandai selesai, supaya satu gambar rusak tidak menghentikan yang lain.
        console.error(`Analisis ${id} gagal:`, error);
      }
      if (!known.has(ownerId)) known.set(ownerId, await loadFaces(ownerId));
      await save(id, ownerId, result, known.get(ownerId)!);
    }
  } finally {
    for (const model of opened) await model.close();
  }
}

async function loadFaces(ownerId: string): Promise<KnownFace[]> {
  const rows = await db
    .select({ id: faces.id, embedding: faces.embedding })
    .from(faces)
    .innerJoin(people, eq(people.id, faces.personId))
    .where(eq(people.ownerId, ownerId));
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
      .set({ analyzedAt: new Date() })
      .where(eq(assets.id, assetId))
      .returning({ id: assets.id });
    // Fotonya bisa saja baru dihapus permanen.
    if (!result || updated.length === 0) return [];
    const inserted: KnownFace[] = [];
    for (const { embedding, ...box } of result) {
      // Pemilik wajah dibaca dari database, karena bisa baru digabung atau dipisahkan di halaman Orang.
      const match = closest(known, embedding);
      const [owner] = match
        ? await tx.select({ personId: faces.personId }).from(faces).where(eq(faces.id, match.id))
        : [];
      const personId =
        owner?.personId ?? (await tx.insert(people).values({ ownerId }).returning({ id: people.id }))[0]!.id;
      const [face] = await tx
        .insert(faces)
        .values({ ...box, assetId, personId, embedding: pack(embedding) })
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
