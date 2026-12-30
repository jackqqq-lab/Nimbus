import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test";
const { db, pool } = await import("../db/client.js");
const { settings } = await import("../db/schema.js");
const { STALE_AFTER_MS, isAlive, workerAlive } = await import("./heartbeat.js");
const { eq } = await import("drizzle-orm");
after(() => pool.end());

test("the worker counts as down when its last beat is old or missing", () => {
  const now = Date.now();
  const ago = (ms: number) => new Date(now - ms).toISOString();
  assert.equal(isAlive(ago(5_000), now), true);
  assert.equal(isAlive(ago(STALE_AFTER_MS - 1), now), true);
  assert.equal(isAlive(ago(STALE_AFTER_MS + 1), now), false);
  assert.equal(isAlive(undefined, now), false);
  assert.equal(isAlive("not a date", now), false);
});

test("the health answer follows the heartbeat stored in the database", { skip }, async () => {
  const put = (value: unknown) => db.insert(settings).values({ key: "worker-heartbeat", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  const [saved] = await db.select().from(settings).where(eq(settings.key, "worker-heartbeat"));
  try {
    await db.delete(settings).where(eq(settings.key, "worker-heartbeat"));
    assert.equal(await workerAlive(), false, "never started");
    await put({ at: new Date().toISOString() });
    assert.equal(await workerAlive(), true);
    await put({ at: new Date(Date.now() - 5 * 60_000).toISOString() });
    assert.equal(await workerAlive(), false, "stopped five minutes ago");
  } finally {
    await db.delete(settings).where(eq(settings.key, "worker-heartbeat"));
    if (saved) await db.insert(settings).values(saved);
  }
});
