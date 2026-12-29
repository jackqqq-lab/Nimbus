import assert from "node:assert/strict";
import { test } from "node:test";
import { readPhotoDetails } from "./photo-details.js";

test("Apple's CSV is read, including commas inside quotes", () => {
  const details = new Map();
  readPhotoDetails(
    'imgName,fileChecksum,favorite,hidden,deleted,originalCreationDate,viewCount\r\n"IMG_1.HEIC",abc,yes,no,no,"Friday October 8,2021 4:58 PM GMT",3\r\nIMG_2.MOV,def,no,no,no,,0\r\n',
    details,
  );
  const first = details.get("img_1.heic");
  assert.equal(new Date(first.takenLocal).toISOString(), "2021-10-08T16:58:00.000Z");
  assert.equal(first.isFavorite, true);
  assert.deepEqual(details.get("img_2.mov"), { takenLocal: null, isFavorite: false });
});

test("two photos with the same name don't share a date or favorite", () => {
  const details = new Map();
  readPhotoDetails(
    [
      "imgName,fileChecksum,favorite,hidden,deleted,originalCreationDate,viewCount",
      'IMG_7.JPG,a,yes,no,no,"Friday October 8,2021 4:58 PM GMT",1',
      'img_7.jpg,b,no,no,no,"Monday March 3,2025 9:00 AM GMT",1',
      'IMG_7.JPG,c,yes,no,no,"Friday October 8,2021 4:58 PM GMT",1',
      'IMG_8.JPG,d,yes,no,no,"Friday October 8,2021 4:58 PM GMT",1',
      'IMG_8.JPG,d,yes,no,no,"Friday October 8,2021 4:58 PM GMT",1',
    ].join("\r\n"),
    details,
  );
  assert.deepEqual(details.get("img_7.jpg"), { takenLocal: null, isFavorite: false });
  assert.equal(details.get("img_8.jpg").isFavorite, true, "the same row twice isn't a conflict");
});
