import type { Model } from "./models.js";
import { normalize } from "./vector.js";

/** RGB pixels with no padding between rows. */
export type Pixels = { data: Uint8Array; width: number; height: number };

type Point = [number, number];
type Candidate = { score: number; x1: number; y1: number; x2: number; y2: number; points: Point[] };

/** The box position and size are written 0 to 1, relative to the image. */
export type Face = { x: number; y: number; width: number; height: number; score: number; embedding: Float32Array };

export const DETECTION_SIZE = 640;
const STRIDES = [8, 16, 32];
const MIN_SCORE = 0.7;
const MAX_OVERLAP = 0.3;
// Faces smaller than this, in preview pixels, are too blurry to recognize.
const MIN_FACE = 48;

const FACE_SIZE = 112;
// The positions of the eyes, nose, and mouth corners that SFace expects (the same template OpenCV's alignCrop uses).
const TEMPLATE: Point[] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

function overlap(a: Candidate, b: Candidate): number {
  const width = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const height = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (width <= 0 || height <= 0) return 0;
  const area = (box: Candidate) => (box.x2 - box.x1) * (box.y2 - box.y1);
  return (width * height) / (area(a) + area(b) - width * height);
}

const unit = (value: number) => Math.min(1, Math.max(0, value));

/** YuNet: per stride, a score (class x objectness), a box and 5 points for every cell. Input is BGR, 0 to 255. */
async function detect(model: Model, { data }: Pixels): Promise<Candidate[]> {
  const plane = DETECTION_SIZE ** 2;
  const input = new Float32Array(plane * 3);
  for (let pixel = 0; pixel < plane; pixel++) {
    for (let channel = 0; channel < 3; channel++) input[channel * plane + pixel] = data[pixel * 3 + 2 - channel]!;
  }
  const outputs = await model.run(input, [1, 3, DETECTION_SIZE, DETECTION_SIZE]);

  const found: Candidate[] = [];
  for (const stride of STRIDES) {
    const cells = DETECTION_SIZE / stride;
    const read = (name: string) => outputs[`${name}_${stride}`]!.data as Float32Array;
    const [cls, obj, boxes, points] = [read("cls"), read("obj"), read("bbox"), read("kps")];
    for (let index = 0; index < cells * cells; index++) {
      const score = Math.sqrt(unit(cls[index]!) * unit(obj[index]!));
      if (score < MIN_SCORE) continue;
      const [column, row] = [index % cells, Math.floor(index / cells)];
      const centerX = (column + boxes[index * 4]!) * stride;
      const centerY = (row + boxes[index * 4 + 1]!) * stride;
      const width = Math.exp(boxes[index * 4 + 2]!) * stride;
      const height = Math.exp(boxes[index * 4 + 3]!) * stride;
      found.push({
        score,
        x1: centerX - width / 2,
        y1: centerY - height / 2,
        x2: centerX + width / 2,
        y2: centerY + height / 2,
        points: TEMPLATE.map((_, point) => [
          (points[index * 10 + point * 2]! + column) * stride,
          (points[index * 10 + point * 2 + 1]! + row) * stride,
        ]),
      });
    }
  }
  const kept: Candidate[] = [];
  for (const face of found.sort((a, b) => b.score - a.score)) {
    if (kept.every((other) => overlap(face, other) <= MAX_OVERLAP)) kept.push(face);
  }
  return kept;
}

/** Rotates and shrinks the face so its eyes, nose, and mouth land at the TEMPLATE positions. */
export function align({ data, width, height }: Pixels, points: Point[]): Float32Array {
  const mean = (list: Point[], axis: 0 | 1) => list.reduce((sum, point) => sum + point[axis], 0) / list.length;
  const [fromX, fromY, toX, toY] = [mean(TEMPLATE, 0), mean(TEMPLATE, 1), mean(points, 0), mean(points, 1)];
  let [cosine, sine, total] = [0, 0, 0];
  TEMPLATE.forEach(([templateX, templateY], index) => {
    const [x, y] = [templateX - fromX, templateY - fromY];
    const [u, v] = [points[index]![0] - toX, points[index]![1] - toY];
    cosine += x * u + y * v;
    sine += x * v - y * u;
    total += x * x + y * y;
  });
  cosine /= total;
  sine /= total;

  const plane = FACE_SIZE ** 2;
  const output = new Float32Array(plane * 3);
  const at = (x: number, y: number, channel: number) =>
    x < 0 || y < 0 || x >= width || y >= height ? 0 : data[(y * width + x) * 3 + channel]!;
  for (let row = 0; row < FACE_SIZE; row++) {
    for (let column = 0; column < FACE_SIZE; column++) {
      const x = cosine * (column - fromX) - sine * (row - fromY) + toX;
      const y = sine * (column - fromX) + cosine * (row - fromY) + toY;
      const [left, top] = [Math.floor(x), Math.floor(y)];
      const [dx, dy] = [x - left, y - top];
      for (let channel = 0; channel < 3; channel++) {
        const value =
          (at(left, top, channel) * (1 - dx) + at(left + 1, top, channel) * dx) * (1 - dy) +
          (at(left, top + 1, channel) * (1 - dx) + at(left + 1, top + 1, channel) * dx) * dy;
        // SFace takes RGB as it is, 0 to 255.
        output[channel * plane + row * FACE_SIZE + column] = value;
      }
    }
  }
  return output;
}

/** `small` is the same image, shrunk into the top-left corner of the DETECTION_SIZE box. */
export async function findFaces(
  models: { detection: Model; recognition: Model },
  small: Pixels,
  readFull: () => Promise<Pixels>,
): Promise<Face[]> {
  const candidates = await detect(models.detection, small);
  if (candidates.length === 0) return [];

  const full = await readFull();
  const scale = Math.max(full.width, full.height) / DETECTION_SIZE;
  const faces: Face[] = [];
  for (const { score, x1, y1, x2, y2, points } of candidates) {
    const [width, height] = [(x2 - x1) * scale, (y2 - y1) * scale];
    if (Math.min(width, height) < MIN_FACE) continue;
    const input = align(
      full,
      points.map(([x, y]) => [x * scale, y * scale]),
    );
    const [output] = Object.values(await models.recognition.run(input, [1, 3, FACE_SIZE, FACE_SIZE]));
    faces.push({
      score,
      x: (x1 * scale) / full.width,
      y: (y1 * scale) / full.height,
      width: width / full.width,
      height: height / full.height,
      embedding: normalize(output!.data as Float32Array),
    });
  }
  return faces;
}
