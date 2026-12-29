import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "./password.js";

test("the right password is accepted and a wrong one is rejected", async () => {
  const stored = await hashPassword("rahasia-panjang");
  assert.ok(!stored.includes("rahasia"));
  assert.equal(await verifyPassword("rahasia-panjang", stored), true);
  assert.equal(await verifyPassword("wrong-secret", stored), false);
});
