import { eq } from "drizzle-orm";
import { markInterruptedBackup } from "../backup/backup.js";
import { linkExisting } from "../assets/live-photo.js";
import { db } from "../db/client.js";
import { assets, importRuns } from "../db/schema.js";
import { stopIcloudpd, stopLeftoverIcloudpd } from "../imports/icloud.js";
import { markMissingAsPurged, runImport } from "../imports/run-import.js";
import { enqueueAsset, startQueue, workAssets, workImports } from "../queue.js";
import { startHeartbeat } from "./heartbeat.js";
import { startMaintenance } from "./maintenance.js";
import { processAsset } from "./process-asset.js";

// An icloudpd left behind by a worker that was killed would keep downloading with nobody watching it.
if (stopLeftoverIcloudpd()) console.log("Stopped an icloudpd left over from the previous worker.");
process.on("exit", stopIcloudpd);
for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) process.on(signal, () => process.exit(0));

startHeartbeat();
const boss = await startQueue();

await workAssets(boss, async (assetId) => {
  try {
    await processAsset(assetId);
  } catch (error) {
    console.error(`Failed to process ${assetId}:`, error);
    throw error;
  }
});

// Resume assets left behind if the server died midway.
const pending = await db.select({ id: assets.id }).from(assets).where(eq(assets.status, "processing"));
for (const { id } of pending) await enqueueAsset(boss, id);

const linked = await linkExisting();
if (linked > 0) console.log(`${linked} older Live Photos were paired.`);

// An import cut off when the server died isn't resumed by itself, but it is safe to repeat.
await db
  .update(importRuns)
  .set({
    status: "failed",
    error: "Stopped because Nimbus was shut down. Run it again, files that were already imported will be skipped.",
    finishedAt: new Date(),
  })
  .where(eq(importRuns.status, "running"));
await markInterruptedBackup();
await markMissingAsPurged().catch((error) => console.error("Couldn't check the iCloud records:", error));
await workImports(boss, (runId) => runImport(boss, runId));
startMaintenance(boss);

console.log("Worker ready.");
