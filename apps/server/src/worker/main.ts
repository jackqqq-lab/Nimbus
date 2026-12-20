import { eq } from "drizzle-orm";
import { linkExisting } from "../assets/live-photo.js";
import { db } from "../db/client.js";
import { assets, importRuns } from "../db/schema.js";
import { runImport } from "../imports/run-import.js";
import { enqueueAsset, startQueue, workAssets, workImports } from "../queue.js";
import { startMaintenance } from "./maintenance.js";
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

const linked = await linkExisting();
if (linked > 0) console.log(`${linked} Live Photo lama dipasangkan.`);

// Impor yang terputus saat server mati tidak dilanjutkan sendiri, tapi aman diulang.
await db
  .update(importRuns)
  .set({
    status: "failed",
    error: "Terhenti karena Nimbus dimatikan. Jalankan lagi, file yang sudah masuk akan dilewati.",
    finishedAt: new Date(),
  })
  .where(eq(importRuns.status, "running"));
await workImports(boss, (runId) => runImport(boss, runId));
startMaintenance(boss);

console.log("Worker siap.");
