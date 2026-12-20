import { BadRequestException } from "@nestjs/common";
import { UUID } from "./assets/filter.js";

export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Menerima array, atau teks dipisah koma dari form unduhan. */
export function readIds(value: unknown): string[] {
  const ids = typeof value === "string" ? value.split(",") : value;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every(isUuid))
    throw new BadRequestException("Daftar item tidak valid");
  return [...new Set(ids)];
}

export function readText(value: unknown, label: string, max = 200): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max) throw new BadRequestException(`${label} tidak valid`);
  return text;
}
