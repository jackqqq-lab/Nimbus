import type { TimelineDay } from "@nimbus/shared";

/** Letak satu foto: urutan ke-`offset` di dalam `month`, dari yang terbaru. */
export type Position = { month: string; offset: number };

export type Row =
  | { type: "header"; day: string; month: string }
  | { type: "tiles"; month: string; offset: number; count: number };

export type MonthInfo = { month: string; count: number; firstRow: number };

/**
 * Menyusun seluruh baris timeline hanya dari jumlah foto per hari.
 * Tinggi halaman langsung tepat, sedangkan isi tiap bulan dimuat saat terlihat.
 */
export function buildLayout(days: TimelineDay[], columns: number): { rows: Row[]; months: MonthInfo[] } {
  const rows: Row[] = [];
  const months: MonthInfo[] = [];

  for (const { day, count } of days) {
    const month = day.slice(0, 7);
    let info = months.at(-1);
    if (info?.month !== month) {
      info = { month, count: 0, firstRow: rows.length };
      months.push(info);
    }

    rows.push({ type: "header", day, month });
    for (let start = 0; start < count; start += columns) {
      rows.push({ type: "tiles", month, offset: info.count + start, count: Math.min(columns, count - start) });
    }
    info.count += count;
  }
  return { rows, months };
}

/** Foto sebelum (-1) atau sesudah (+1) posisi ini, melewati batas bulan. */
export function neighbor(months: MonthInfo[], { month, offset }: Position, step: -1 | 1): Position | null {
  const index = months.findIndex((info) => info.month === month);
  const info = months[index];
  if (!info) return null;

  const next = offset + step;
  if (next >= 0 && next < info.count) return { month, offset: next };

  const other = months[index + step];
  return other ? { month: other.month, offset: step === 1 ? 0 : other.count - 1 } : null;
}
