import assert from "node:assert/strict";
import fs, { type ReadStream } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { get } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { syncBuiltinESMExports } from "node:module";
import { test } from "node:test";
import express from "express";

process.env.DATA_DIR ??= tmpdir();
const { sendZip } = await import("./zip.js");

test("a cancelled ZIP download closes every file being read", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  const big = join(folder, "large.bin");
  await writeFile(big, Buffer.alloc(40 * 1024 * 1024));

  const opened: ReadStream[] = [];
  const original = fs.createReadStream;
  fs.createReadStream = ((...args: Parameters<typeof original>) => {
    const stream = original(...args);
    opened.push(stream);
    return stream;
  }) as typeof original;
  syncBuiltinESMExports();

  const app = express().get("/", (_request, response) => sendZip(response, "a.zip", [{ path: big, name: "large.bin" }]));
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => {
      const request = get({ port: (server.address() as AddressInfo).port }, (response) => {
        response.once("data", () => {
          request.destroy();
          resolve();
        });
      });
      request.on("error", () => {});
    });
    for (let waited = 0; waited < 2000 && !opened.every((stream) => stream.destroyed); waited += 50)
      await new Promise((done) => setTimeout(done, 50));

    assert.ok(opened.length > 0, "the file must have been opened");
    assert.deepEqual(
      opened.map((stream) => stream.destroyed),
      opened.map(() => true),
    );
  } finally {
    fs.createReadStream = original;
    syncBuiltinESMExports();
    server.close();
    server.closeAllConnections();
  }
});

test("a ZIP download that isn't cancelled contains the file with its name and contents", async () => {
  const folder = await mkdtemp(join(tmpdir(), "nimbus-"));
  await writeFile(join(folder, "a.txt"), "hello world");
  const app = express().get("/", (_request, response) => sendZip(response, "a.zip", [{ path: join(folder, "a.txt"), name: "a.txt" }]));
  const server = app.listen(0);
  try {
    const body = await new Promise<Buffer>((resolve, reject) => {
      get({ port: (server.address() as AddressInfo).port }, (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk)).on("end", () => resolve(Buffer.concat(chunks)));
      }).on("error", reject);
    });
    assert.equal(body.subarray(0, 2).toString(), "PK");
    assert.ok(body.includes("a.txt") && body.includes("hello world"));
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
