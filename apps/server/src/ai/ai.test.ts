import assert from "node:assert/strict";
import { test } from "node:test";
import { normalize, pack, similarity, unpack } from "./vector.js";

test("the vector stays close to the original after being compacted", () => {
  const vector = normalize(Array.from({ length: 512 }, (_, index) => Math.sin(index * 7)));
  assert.ok(similarity(vector, unpack(pack(vector))) > 0.999);
});
