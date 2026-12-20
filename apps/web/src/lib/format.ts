import type { Zoom } from "./preference";

// Waktu foto disimpan sebagai waktu setempat tanpa zona, jadi dibaca dan ditulis sebagai UTC.
const asUtc = (local: string) => new Date(local.length === 10 ? `${local}T00:00:00Z` : `${local}Z`);

function formatDay(locale: string, day: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" }).format(asUtc(day));
}

export function formatMonth(locale: string, month: string): string {
  return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(asUtc(`${month}-01`));
}

/** Judul kelompok foto: hari lengkap, bulan dan tahun, atau tahun saja. */
export function formatGroup(locale: string, day: string, zoom: Exclude<Zoom, "all">): string {
  if (zoom === "day") return formatDay(locale, day);
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: zoom === "month" ? "long" : undefined,
    timeZone: "UTC",
  }).format(asUtc(day));
}

export function formatDateTime(locale: string, local: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(asUtc(local));
}

/** Tanggal di perangkat ini, YYYY-MM-DD. */
export function localDate(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export const formatInstant = (locale: string, iso: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(total % 60)}` : `${minutes}:${pad(total % 60)}`;
}

export function formatSize(locale: string, bytes: number): string {
  const units = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"] as const;
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  return new Intl.NumberFormat(locale, { style: "unit", unit: units[unit], maximumFractionDigits: 1 }).format(value);
}
