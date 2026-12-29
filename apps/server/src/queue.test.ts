import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// This test creates the queue schema in a real database, so it only runs on a dedicated test database.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test and a temporary DATA_DIR";

const { startQueue } = await import("./queue.js");

test("the processing queue gives long videos more than 2 hours before they count as expired", { skip }, async () => {
  const boss = await startQueue();
  try {
    const queue = await boss.getQueue("process-asset");
    assert.ok(queue!.expireInSeconds! >= 12 * 60 * 60, `expireInSeconds = ${queue!.expireInSeconds}`);
  } finally {
    await boss.stop({ graceful: false });
  }
});
