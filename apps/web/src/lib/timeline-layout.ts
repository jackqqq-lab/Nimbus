import type { TimelineDay } from "@nimbus/shared";
import type { Zoom } from "./preference";

/** Letak satu foto: urutan ke-`offset` di dalam `month`, dari yang terbaru. */
export type Position = { month: string; offset: number };

/** Deretan foto berurutan dalam satu bulan. */
export type Run = Position & { count: number };

export type Row =
  | { type: "header"; day: string; month: string }
  /** Satu baris bisa melewati batas bulan, karena itu isinya beberapa deretan. */
  | { type: "tiles"; month: string; runs: Run[]; count: number };

export type MonthInfo = { month: string; count: number; firstRow: number };

/** Panjang awalan YYYY-MM-DD yang menentukan satu kelompok. */
const GROUP_LENGTH: Record<Zoom, number> = { day: 10, month: 7, year: 4, all: 0 };

/**
 * Menyusun seluruh baris timeline hanya dari jumlah foto per hari.
 * Tinggi halaman langsung tepat, sedangkan isi tiap bulan dimuat saat terlihat.
 */
export function buildLayout(days: TimelineDay[], columns: number, zoom: Zoom): { rows: Row[]; months: MonthInfo[] } {
  const rows: Row[] = [];
  const months: MonthInfo[] = [];
  let group: string | undefined;

  for (const { day, count } of days) {
    const month = day.slice(0, 7);
    const nextGroup = day.slice(0, GROUP_LENGTH[zoom]);
    const startsGroup = nextGroup !== group;
    group = nextGroup;
    if (startsGroup && zoom !== "all") rows.push({ type: "header", day, month });

    let info = months.at(-1);
    if (info?.month !== month) {
      const last = rows.at(-1);
      const joinsLast = last?.type === "header" || (last !== undefined && last.count < columns);
      info = { month, count: 0, firstRow: joinsLast ? rows.length - 1 : rows.length };
      months.push(info);
    }

    for (let left = count; left > 0; ) {
      let row = rows.at(-1);
      if (row?.type !== "tiles" || row.count === columns) {
        row = { type: "tiles", month, runs: [], count: 0 };
        rows.push(row);
      }
      const taken = Math.min(left, columns - row.count);
      row.runs.push({ month, offset: info.count, count: taken });
      row.count += taken;
      info.count += taken;
      left -= taken;
    }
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

/** Semua foto di antara dua posisi, termasuk keduanya, dalam urutan mana pun. */
export function runsBetween(months: MonthInfo[], a: Position, b: Position): Run[] {
  const indexOf = ({ month }: Position) => months.findIndex((info) => info.month === month);
  const [first, last] =
    indexOf(a) < indexOf(b) || (a.month === b.month && a.offset <= b.offset) ? [a, b] : [b, a];
  return months.slice(indexOf(first), indexOf(last) + 1).map(({ month, count }) => {
    const offset = month === first.month ? first.offset : 0;
    const end = month === last.month ? last.offset + 1 : count;
    return { month, offset, count: end - offset };
  });
}
