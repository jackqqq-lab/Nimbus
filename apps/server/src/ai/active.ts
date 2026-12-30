import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { settings } from "../db/schema.js";
import { FACE_MODEL } from "./models.js";

const KEY = "faces-model";

/** The model whose faces the People page shows. It stays the old one until every photo has been analyzed again. */
export async function activeFaceModel(): Promise<string> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, KEY));
  return typeof row?.value === "string" ? row.value : FACE_MODEL;
}

export const setActiveFaceModel = (tx: Pick<typeof db, "insert">, model: string) =>
  tx
    .insert(settings)
    .values({ key: KEY, value: model })
    .onConflictDoUpdate({ target: settings.key, set: { value: model } });
