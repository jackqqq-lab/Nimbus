import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { access, mkdtemp, readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fetchModel } from "./fetch-model.js";

const bytes = Buffer.from("pretend model");
const server = createServer((_, response) => response.end(bytes)).listen(0);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/m.onnx`;
test.after(() => server.close());

test("a model is kept only when its SHA-256 matches, and a wrong one leaves nothing behind", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  await assert.rejects(fetchModel({ file: "bad/m.onnx", url, sha256: "0".repeat(64) }, folder), /don't match/);
  await assert.rejects(access(join(folder, "bad", "m.onnx")));
  await assert.rejects(access(join(folder, "bad", "m.onnx.part")));

  assert.equal(await fetchModel({ file: "good/m.onnx", url, sha256 }, folder), true);
  assert.deepEqual(await readFile(join(folder, "good", "m.onnx")), bytes);
  assert.equal(await fetchModel({ file: "good/m.onnx", url, sha256 }, folder), false);
});
