import type { TimelineDay } from "@nimbus/shared";
import type { Zoom } from "./preference";

/** Letak satu foto: urutan ke-`offset` di dalam `month`, dari yang terbaru. */
export type Position = { month: string; offset: number };

/** Deretan foto berurutan dalam satu bulan. */
export type Run = Position & { count: number };

export type Row =
  | { type: "header"; day: string; month: string }
  /** Satu baris bisa melewati batas bulan, karena itu isinya beberapa deretan. `ratios`: lebar per tinggi tiap foto. */
  | { type: "tiles"; month: string; runs: Run[]; count: number; ratios: number[]; height: number; closed: boolean };

export type MonthInfo = { month: string; count: number; firstRow: number };

/** Panjang awalan YYYY-MM-DD yang menentukan satu kelompok. */
const GROUP_LENGTH: Record<Zoom, number> = { day: 10, month: 7, year: 4, all: 0 };

/**
 * Menyusun seluruh baris timeline hanya dari rasio foto per hari, seperti Google Foto: tiap foto selebar rasio
 * aslinya, dan baris yang penuh diskalakan sampai tepat selebar halaman. Baris terakhir tiap kelompok tetap
 * setinggi `target`. Tinggi halaman langsung tepat, sedangkan isi tiap bulan dimuat saat terlihat.
 */
export function buildLayout(
  days: TimelineDay[],
  width: number,
  target: number,
  gap: number,
  zoom: Zoom,
): { rows: Row[]; months: MonthInfo[] } {
  const rows: Row[] = [];
  const months: MonthInfo[] = [];
  let group: string | undefined;

  for (const { day, count, ratios } of days) {
    const month = day.slice(0, 7);
    const nextGroup = day.slice(0, GROUP_LENGTH[zoom]);
    const startsGroup = nextGroup !== group;
    group = nextGroup;
    if (startsGroup && zoom !== "all") {
      const last = rows.at(-1);
      if (last?.type === "tiles") last.closed = true;
      rows.push({ type: "header", day, month });
    }

    let info = months.at(-1);
    if (info?.month !== month) {
      const last = rows.at(-1);
      const joinsLast = last?.type === "header" || (last?.type === "tiles" && !last.closed);
      info = { month, count: 0, firstRow: joinsLast ? rows.length - 1 : rows.length };
      months.push(info);
    }

    for (let n = 0; n < count; n++) {
      let row = rows.at(-1);
      if (row?.type !== "tiles" || row.closed) {
        row = { type: "tiles", month, runs: [], count: 0, ratios: [], height: target, closed: false };
        rows.push(row);
      }
      const last = row.runs.at(-1);
      if (last && last.month === month && last.offset + last.count === info.count) last.count++;
      else row.runs.push({ month, offset: info.count, count: 1 });
      row.count++;
      info.count++;
      row.ratios.push(ratios?.[n] || 1);

      const sum = row.ratios.reduce((total, ratio) => total + ratio, 0);
      if (sum * target + gap * (row.count - 1) >= width) {
        row.closed = true;
        row.height = (width - gap * (row.count - 1)) / sum;
      }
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
