"use client";

import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import type { MonthInfo } from "@/lib/timeline-layout";

/** Bulan yang punya foto, bulan yang sedang dilihat, dan cara menggulir ke satu bulan. Dikirim `Timeline` ke header. */
export type DatesNav = { months: MonthInfo[]; active: string | undefined; jump: (row: number) => void };

/** Letak awal satu bulan di jalur, 0 (paling atas) sampai 1 (paling bawah), diukur dalam jarak gulir. */
export type Mark = { month: string; at: number };

type Props = {
  marks: Mark[];
  /** Bulan di bagian atas layar. */
  active: string | undefined;
  /** Posisi gulir, 0 sampai 1. */
  progress: number;
  /** Menggulir halaman ke pecahan 0 sampai 1 dari seluruh panjangnya. */
  onSeek: (fraction: number) => void;
};

/** Tahun yang terlalu dekat dengan label sebelumnya tidak diberi tulisan, supaya tidak bertumpuk. */
const MIN_LABEL_GAP = 0.045;

/**
 * Penggaris gulir di tepi kanan, mengikuti Google Foto: garis pendek untuk tiap bulan, garis panjang dan angka
 * untuk tiap tahun, dan jarum di posisi sekarang. Diseret seperti bilah gulir biasa, tanpa berhenti di tiap bulan.
 * Daerah sentuhnya lebar, jadi kursor tidak perlu menempel. Hanya untuk layar ≥ 768 px.
 */
export function DateScrubber({ marks, active, progress, onSeek }: Props) {
  const t = useTranslations("photos");
  const locale = useLocale();
  const track = useRef<HTMLDivElement>(null);
  /** Pecahan di bawah kursor selama disorot atau diseret. */
  const [pointer, setPointer] = useState<number | null>(null);
  const [awake, setAwake] = useState(false);

  useEffect(() => {
    setAwake(true);
    const timer = window.setTimeout(() => setAwake(false), 1200);
    return () => window.clearTimeout(timer);
  }, [progress]);

  const label = (month: string) =>
    new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  const short = (month: string) =>
    new Intl.DateTimeFormat(locale, { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T00:00:00Z`));
  const monthAt = (fraction: number) => (marks.findLast((mark) => mark.at <= fraction) ?? marks[0])?.month ?? "";
  const shown = pointer === null ? (active ?? marks[0]?.month ?? "") : monthAt(pointer);

  const years = marks.filter((mark, i) => mark.month.slice(0, 4) !== marks[i - 1]?.month.slice(0, 4));
  const labelled = years.reduce<Mark[]>((kept, mark) => (mark.at - (kept.at(-1)?.at ?? -1) >= MIN_LABEL_GAP ? [...kept, mark] : kept), []);
  const labelledMonths = new Set(labelled.map((mark) => mark.month));

  const fractionOf = (event: PointerEvent) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return 0;
    return Math.min(1, Math.max(0, (event.clientY - box.top) / box.height));
  };
  const move = (event: PointerEvent) => {
    const fraction = fractionOf(event);
    setPointer(fraction);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) onSeek(fraction);
  };
  const onKey = (event: KeyboardEvent) => {
    const index = marks.findIndex((mark) => mark.month === shown);
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, PageDown: index + 1, PageUp: index - 1, Home: 0, End: marks.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const target = marks[Math.min(marks.length - 1, Math.max(0, next))];
    if (target) onSeek(target.at);
  };

  const on = pointer !== null;
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={t("jump")}
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress * 100)}
      aria-valuetext={label(shown)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        move(event);
      }}
      onPointerMove={move}
      onPointerLeave={(event) => !event.currentTarget.hasPointerCapture(event.pointerId) && setPointer(null)}
      onPointerUp={(event) => event.pointerType !== "mouse" && setPointer(null)}
      onPointerCancel={() => setPointer(null)}
      onKeyDown={onKey}
      data-on={awake ? "" : undefined}
      data-hover={on ? "" : undefined}
      // Ukuran dan letak diukur dari Google Foto: jalur 56 px, 16 px dari tepi kanan layar.
      className="group fixed top-24 right-4 select-none bottom-28 z-10 hidden w-14 cursor-pointer touch-none outline-none md:block"
    >
      <div className="absolute inset-0 group-focus-visible:outline-2 group-focus-visible:outline-accent">
        {marks.map(({ month, at }) => {
          const year = labelledMonths.has(month);
          const style = { top: `${at * 100}%` };
          return year ? (
            <span
              key={month}
              className="absolute right-0.5 flex h-4 -translate-y-1/2 items-center rounded-[10px] bg-surface/60 px-1.5 text-[12px] leading-none font-medium text-text-muted tabular-nums"
              style={style}
            >
              {month.slice(0, 4)}
            </span>
          ) : labelled.some((mark) => Math.abs(mark.at - at) < 0.03) ? null : (
            <span key={month} className="absolute right-[9px] size-1 -translate-y-1/2 rounded-full bg-text-muted/35" style={style} />
          );
        })}
        {/* Satu penanda untuk hover, seret, dan menggulir: garis biru 40 px dengan label di atasnya. */}
        <div
          className="pointer-events-none absolute right-0 h-px w-10 bg-accent opacity-0 transition-opacity duration-150 group-data-[hover]:opacity-100 group-data-[on]:opacity-100"
          style={{ top: `${(pointer ?? progress) * 100}%` }}
        >
          <span className="absolute right-0 bottom-full flex h-[26px] items-center rounded-tl-[4px] bg-surface/90 px-2.5 text-[14px] leading-none font-medium whitespace-nowrap text-text tabular-nums shadow-[0_1px_2px_rgba(0,0,0,0.3)]">
            {short(shown)}
          </span>
        </div>
      </div>
    </div>
  );
}
