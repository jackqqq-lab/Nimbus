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

test("memasangkan foto dan video dengan contentId sama, walau nama file beda", () => {
  const p = photo("IMG_0001.HEIC", "AAA");
  const v = video("liburan.MOV", "AAA");

  assert.deepEqual(pairByContentId([p, v]), {
    pairs: [{ photo: p, video: v }],
    unpaired: [],
  });
});

test("urutan file tidak berpengaruh", () => {
  const p = photo("IMG_0001.HEIC", "AAA");
  const v = video("IMG_0001.MOV", "AAA");

  assert.deepEqual(pairByContentId([v, p]).pairs, [{ photo: p, video: v }]);
});

test("nama sama tetapi contentId beda tidak dipasangkan", () => {
  const p = photo("IMG_0001.HEIC", "AAA");
  const v = video("IMG_0001.MOV", "BBB");

  const result = pairByContentId([p, v]);

  assert.deepEqual(result.pairs, []);
  assert.equal(result.unpaired.length, 2);
  assert.ok(result.unpaired.includes(p));
  assert.ok(result.unpaired.includes(v));
});

test("dua file tanpa contentId tidak dianggap pasangan", () => {
  const p = photo("IMG_0002.JPG", null);
  const v = video("IMG_0002.MOV", null);

  const result = pairByContentId([p, v]);

  assert.deepEqual(result.pairs, []);
  assert.equal(result.unpaired.length, 2);
});
