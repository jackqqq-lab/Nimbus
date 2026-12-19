import assert from "node:assert/strict";
import { test } from "node:test";
import { parseExifLocalTime } from "./local-time.js";

test("waktu EXIF dibaca sebagai waktu setempat", () => {
  assert.equal(parseExifLocalTime("2025:09:27 16:37:37+07:00"), "2025-09-27 16:37:37");
  assert.equal(parseExifLocalTime("2025:09:27 16:37:38"), "2025-09-27 16:37:38");
});

test("waktu kosong atau tidak sah ditolak", () => {
  for (const value of [undefined, "", "0000:00:00 00:00:00", "2025:13:01 00:00:00", "2025:02:30 10:00:00"]) {
    assert.equal(parseExifLocalTime(value), null);
  }
});
