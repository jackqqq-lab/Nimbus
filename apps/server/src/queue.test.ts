import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
// Tes ini membuat skema antrian di database sungguhan, jadi hanya jalan di database khusus tes.
const skip = process.env.PGDATABASE?.endsWith("_test") ? false : "set PGDATABASE=nimbus_test dan DATA_DIR sementara";

const { startQueue } = await import("./queue.js");

test("antrian pemrosesan memberi video panjang waktu lebih dari 2 jam sebelum dianggap kedaluwarsa", { skip }, async () => {
  const boss = await startQueue();
  try {
    const queue = await boss.getQueue("process-asset");
    assert.ok(queue!.expireInSeconds! >= 12 * 60 * 60, `expireInSeconds = ${queue!.expireInSeconds}`);
  } finally {
    await boss.stop({ graceful: false });
  }
});
