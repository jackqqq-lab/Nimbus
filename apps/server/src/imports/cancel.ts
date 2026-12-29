import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db/client.js";
import { importRuns } from "../db/schema.js";
import { readIcloudSettings, saveIcloudSettings } from "./icloud.js";

/**
 * Cancels a queued or running import. Cancelling an iCloud import also turns the hourly check off, otherwise the
 * next check starts it again and the cancel looks like it did nothing. Returns false when it wasn't running.
 */
export async function cancelRun(ownerId: string, id: string): Promise<boolean> {
  const [run] = await db
    .update(importRuns)
    .set({ status: "cancelled", finishedAt: new Date() })
    .where(and(eq(importRuns.id, id), eq(importRuns.ownerId, ownerId), inArray(importRuns.status, ["queued", "running"])))
    .returning({ source: importRuns.source });
  if (!run) return false;
  if (run.source === "icloud") await saveIcloudSettings({ ...(await readIcloudSettings()), enabled: false });
  return true;
}
