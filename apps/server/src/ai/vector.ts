export function normalize(vector: ArrayLike<number>): Float32Array {
  const length = Math.hypot(...Array.from(vector)) || 1;
  return Float32Array.from(vector, (value) => value / length);
}

// Disimpan sebagai int8, seperempat ukuran float32 dan tetap cukup teliti untuk diurutkan.
const SCALE = 127;

export function pack(vector: Float32Array): Buffer {
  const largest = vector.reduce((max, value) => Math.max(max, Math.abs(value)), 0) || 1;
  return Buffer.from(Int8Array.from(vector, (value) => Math.round((value / largest) * SCALE)).buffer);
}

export const unpack = (bytes: Buffer): Float32Array =>
  normalize(new Int8Array(bytes.buffer, bytes.byteOffset, bytes.length));

/** Kemiripan dua vektor yang panjangnya sudah 1. */
export function similarity(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let index = 0; index < a.length; index++) sum += a[index]! * b[index]!;
  return sum;
}
