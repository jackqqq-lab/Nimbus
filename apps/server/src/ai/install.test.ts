import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, mkdtemp } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

process.env.DATA_DIR ??= tmpdir();
const { installModels, installState } = await import("./install.js");

const bytes = Buffer.from("pretend model");
const server = createServer((_, response) => response.end(bytes)).listen(0);
const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/m.onnx`;
test.after(() => server.close());

const finished = async () => {
  while (installState().installing) await new Promise((resolve) => setTimeout(resolve, 10));
  return installState();
};

test("the Scan faces button downloads the models by itself, and a failed download can be tried again", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const present = () => false;

  installModels([{ file: "a/m.onnx", url, sha256: "0".repeat(64) }], folder, present);
  assert.equal(installState().installing, true);
  assert.deepEqual(await finished(), { installing: false, installFailed: true });

  installModels([{ file: "a/m.onnx", url, sha256 }], folder, present);
  assert.deepEqual(await finished(), { installing: false, installFailed: false });
  await access(join(folder, "a", "m.onnx"));
});

test("nothing is downloaded when the models are already there", async () => {
  installModels([{ file: "never/m.onnx", url, sha256: "0".repeat(64) }], await mkdtemp(join(tmpdir(), "nimbus-")), () => true);
  assert.equal(installState().installing, false);
});
