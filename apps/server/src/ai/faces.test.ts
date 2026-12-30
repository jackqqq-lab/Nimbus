import assert from "node:assert/strict";
import { test } from "node:test";
import { align, findFaces } from "./faces.js";

const TEMPLATE: [number, number][] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

test("aligning a face that already sits on the template gives the same pixels, as RGB from 0 to 255", () => {
  const width = 112;
  const data = new Uint8Array(width * width * 3);
  for (let pixel = 0; pixel < width * width; pixel++) data.set([pixel % 256, (pixel * 3) % 256, (pixel * 7) % 256], pixel * 3);
  const output = align({ data, width, height: width }, TEMPLATE);
  for (const pixel of [width * 40 + 30, width * 60 + 70, width * 90 + 50]) {
    for (let channel = 0; channel < 3; channel++) assert.ok(Math.abs(output[channel * width * width + pixel]! - data[pixel * 3 + channel]!) < 1e-3);
  }
});

/** A detection model that answers like YuNet, with a few cells set. cells: [stride, column, row, score]. */
function fakeYunet(cells: [number, number, number, number][]) {
  return {
    async run() {
      const out: Record<string, { data: Float32Array }> = {};
      for (const stride of [8, 16, 32]) {
        const count = (640 / stride) ** 2;
        for (const [name, width] of [["cls", 1], ["obj", 1], ["bbox", 4], ["kps", 10]] as const) out[`${name}_${stride}`] = { data: new Float32Array(count * width) };
      }
      for (const [stride, column, row, score] of cells) {
        const index = row * (640 / stride) + column;
        out[`cls_${stride}`]!.data[index] = score;
        out[`obj_${stride}`]!.data[index] = score;
        out[`bbox_${stride}`]!.data.set([0.5, 0.5, Math.log(64 / stride), Math.log(64 / stride)], index * 4);
        // Eyes, nose and mouth corners, spread inside the box, as offsets from the cell in strides.
        out[`kps_${stride}`]!.data.set([-1, -1, 1, -1, 0, 0, -1, 1, 1, 1].map((value) => value * (8 / stride)), index * 10);
      }
      return out;
    },
    close() {},
  };
}
const recognition = { async run() { return { fc1: { data: Float32Array.from({ length: 128 }, (_, index) => index + 1) } }; }, close() {} };
const photo = { data: new Uint8Array(640 * 640 * 3).fill(100), width: 640, height: 640 };

test("a YuNet answer becomes a face with the right box, and a 128-number vector of length 1", async () => {
  const found = await findFaces({ detection: fakeYunet([[16, 10, 12, 0.9]]) as never, recognition: recognition as never }, photo, async () => photo);
  assert.equal(found.length, 1);
  // The cell is at column 10, row 12 of stride 16; its center is (10.5, 12.5) * 16 = (168, 200) and the box is 64 wide.
  const [face] = found;
  assert.ok(Math.abs(face!.x - 136 / 640) < 1e-6 && Math.abs(face!.y - 168 / 640) < 1e-6);
  assert.ok(Math.abs(face!.width - 0.1) < 1e-6 && Math.abs(face!.height - 0.1) < 1e-6);
  assert.equal(face!.embedding.length, 128);
  assert.ok(Math.abs(Math.hypot(...face!.embedding) - 1) < 1e-5);
});

test("two cells on one face give one face, and a weak cell gives none", async () => {
  // Both boxes are 64 wide and their centers are 6 pixels apart, so the weaker one is dropped.
  const twice = fakeYunet([[16, 10, 12, 0.9], [8, 21, 25, 0.8]]);
  const found = await findFaces({ detection: twice as never, recognition: recognition as never }, photo, async () => photo);
  assert.equal(found.length, 1);
  const none = await findFaces({ detection: fakeYunet([[16, 10, 12, 0.5]]) as never, recognition: recognition as never }, photo, async () => photo);
  assert.equal(none.length, 0);
});
