import assert from "node:assert/strict";
import { test } from "node:test";
import { pairByContentId, type MediaFile } from "./pair.ts";

const photo = (path: string, contentId: string | null): MediaFile => ({
  path,
  kind: "photo",
  contentId,
});

const video = (path: string, contentId: string | null): MediaFile => ({
  path,
  kind: "video",
  contentId,
});

test("pairs a photo and video with the same contentId, even if the file names differ", () => {
  const p = photo("IMG_0001.HEIC", "AAA");
  const v = video("holiday.MOV", "AAA");

  assert.deepEqual(pairByContentId([p, v]), {
    pairs: [{ photo: p, video: v }],
    unpaired: [],
  });
});

test("the file order doesn't matter", () => {
  const p = photo("IMG_0001.HEIC", "AAA");
  const v = video("IMG_0001.MOV", "AAA");

  assert.deepEqual(pairByContentId([v, p]).pairs, [{ photo: p, video: v }]);
});

test("the same name but a different contentId isn't paired", () => {
  const p = photo("IMG_0001.HEIC", "AAA");
  const v = video("IMG_0001.MOV", "BBB");

  const result = pairByContentId([p, v]);

  assert.deepEqual(result.pairs, []);
  assert.equal(result.unpaired.length, 2);
  assert.ok(result.unpaired.includes(p));
  assert.ok(result.unpaired.includes(v));
});

test("two files without a contentId aren't treated as a pair", () => {
  const p = photo("IMG_0002.JPG", null);
  const v = video("IMG_0002.MOV", null);

  const result = pairByContentId([p, v]);

  assert.deepEqual(result.pairs, []);
  assert.equal(result.unpaired.length, 2);
});
