import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { settings } from "../db/schema.js";

const KEY = "worker-heartbeat";
export const BEAT_EVERY_MS = 10_000;
/** Four missed beats. Longer than a slow database answer, shorter than anyone waits before wondering. */
export const STALE_AFTER_MS = 45_000;

const beat = () =>
  db
    .insert(settings)
    .values({ key: KEY, value: { at: new Date().toISOString() } })
    .onConflictDoUpdate({ target: settings.key, set: { value: { at: new Date().toISOString() } } });

/** Called by the worker, so the API (a separate process) can tell whether the worker is alive. */
export function startHeartbeat(): void {
  const safely = () => void beat().catch((error) => console.error("Heartbeat failed:", error));
  safely();
  setInterval(safely, BEAT_EVERY_MS);
}

export const isAlive = (at: unknown, now = Date.now()): boolean =>
  typeof at === "string" && now - new Date(at).getTime() < STALE_AFTER_MS;

export async function workerAlive(now = Date.now()): Promise<boolean> {
  const [row] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, KEY));
  return isAlive((row?.value as { at?: unknown } | undefined)?.at, now);
}
