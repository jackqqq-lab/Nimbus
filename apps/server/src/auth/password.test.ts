import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "./password.js";

test("password benar diterima, yang salah ditolak", async () => {
  const stored = await hashPassword("rahasia-panjang");
  assert.ok(!stored.includes("rahasia"));
  assert.equal(await verifyPassword("rahasia-panjang", stored), true);
  assert.equal(await verifyPassword("rahasia-salah", stored), false);
});
