import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { assets } from "../db/schema.js";
import { enqueueAsset, startQueue, workAssets } from "../queue.js";
import { processAsset } from "./process-asset.js";

const boss = await startQueue();

await workAssets(boss, async (assetId) => {
  try {
    await processAsset(assetId);
  } catch (error) {
    console.error(`Gagal memproses ${assetId}:`, error);
    throw error;
  }
});

// Lanjutkan aset yang tertinggal kalau server mati di tengah jalan.
const pending = await db.select({ id: assets.id }).from(assets).where(eq(assets.status, "processing"));
for (const { id } of pending) await enqueueAsset(boss, id);

console.log("Worker siap.");
