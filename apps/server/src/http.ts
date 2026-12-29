import { BadRequestException } from "@nestjs/common";
import { UUID } from "./assets/filter.js";

export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** Accepts an array, or comma-separated text from a download form. */
export function readIds(value: unknown): string[] {
  const ids = typeof value === "string" ? value.split(",") : value;
  if (!Array.isArray(ids) || ids.length === 0 || !ids.every(isUuid))
    throw new BadRequestException("Invalid item list");
  return [...new Set(ids)];
}

export function readText(value: unknown, label: string, max = 200): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || text.length > max) throw new BadRequestException(`Invalid ${label}`);
  return text;
}
