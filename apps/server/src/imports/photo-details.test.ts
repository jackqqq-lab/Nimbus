import assert from "node:assert/strict";
import { test } from "node:test";
import { readPhotoDetails } from "./photo-details.js";

test("CSV Apple dibaca, termasuk koma di dalam tanda kutip", () => {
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
