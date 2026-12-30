export function normalize(vector: ArrayLike<number>): Float32Array {
  const length = Math.hypot(...Array.from(vector)) || 1;
  return Float32Array.from(vector, (value) => value / length);
}

// Stored as int8, a quarter of the float32 size and still precise enough for ranking.
const SCALE = 127;

export function pack(vector: Float32Array): Buffer {
  const largest = vector.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
  return Buffer.from(Int8Array.from(vector, (value) => Math.round((value / largest) * SCALE)).buffer);
}

export const unpack = (bytes: Buffer): Float32Array =>
  normalize(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length));

/** The similarity of two vectors that already have length 1. */
export function similarity(a: Float32Array, b: Float32Array): number {
  // Vectors of different models mean nothing together, so a mix-up fails loudly instead of ranking wrongly.
  if (a.length !== b.length) throw new Error(`Can't compare vectors of ${a.length} and ${b.length} dimensions`);
  let sum = 0;
  for (let index = 0; index < a.length; index++) sum += a[index]! * b[index]!;
  return sum;
}
