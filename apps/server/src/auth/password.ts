import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

const MEMORY_KIB = 65536;
const PASSES = 3;
const PARALLELISM = 1;

function derive(password: string, nonce: Buffer, memory: number, passes: number, parallelism: number) {
  return argon2Async("argon2id", { message: password, nonce, memory, passes, parallelism, tagLength: 32 });
}

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const tag = await derive(password, nonce, MEMORY_KIB, PASSES, PARALLELISM);
  return ["argon2id", MEMORY_KIB, PASSES, PARALLELISM, nonce.toString("base64url"), tag.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, memory, passes, parallelism, nonce, tag] = stored.split("$");
  if (algorithm !== "argon2id" || !nonce || !tag) return false;

  const expected = Buffer.from(tag, "base64url");
  const actual = await derive(password, Buffer.from(nonce, "base64url"), Number(memory), Number(passes), Number(parallelism));
  return timingSafeEqual(actual, expected);
}
