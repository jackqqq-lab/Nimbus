import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test writes to a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { db, pool } = await import("../db/client.js");
const { importRuns, users } = await import("../db/schema.js");
const { cancelRun } = await import("./cancel.js");
const { readIcloudSettings, saveIcloudSettings } = await import("./icloud.js");
const { eq } = await import("drizzle-orm");

after(() => pool.end());

async function setup(source: "icloud" | "folder") {
  const [owner] = await db
    .insert(users)
    .values({ email: `${crypto.randomUUID()}@tes`, passwordHash: "x" })
    .returning({ id: users.id });
  const [run] = await db
    .insert(importRuns)
    .values({ ownerId: owner!.id, source, status: "running" })
    .returning({ id: importRuns.id });
  await saveIcloudSettings({ username: "someone@example.com", enabled: true });
  return { ownerId: owner!.id, runId: run!.id };
}

test("cancelling an iCloud import turns the hourly check off, so it doesn't start again", { skip }, async () => {
  const { ownerId, runId } = await setup("icloud");
  assert.equal(await cancelRun(ownerId, runId), true);
  const settings = await readIcloudSettings();
  assert.equal(settings.enabled, false);
  assert.equal(settings.username, "someone@example.com");
  await db.delete(users).where(eq(users.id, ownerId));
});

test("cancelling a folder import leaves the hourly iCloud check alone", { skip }, async () => {
  const { ownerId, runId } = await setup("folder");
  assert.equal(await cancelRun(ownerId, runId), true);
  assert.equal((await readIcloudSettings()).enabled, true);
  assert.equal(await cancelRun(ownerId, runId), false, "a second cancel finds nothing running");
  await db.delete(users).where(eq(users.id, ownerId));
});

test("someone else's import can't be cancelled", { skip }, async () => {
  const { ownerId, runId } = await setup("icloud");
  assert.equal(await cancelRun(crypto.randomUUID(), runId), false);
  assert.equal((await readIcloudSettings()).enabled, true);
  await db.delete(users).where(eq(users.id, ownerId));
});
