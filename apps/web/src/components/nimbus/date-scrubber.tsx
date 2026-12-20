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
    const timer = window.setTimeout(() => setAwake(false), 2500);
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
  const yearStarts = new Set(years.map((mark) => mark.month));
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
      className="group fixed top-24 right-0 bottom-28 z-10 hidden w-16 cursor-pointer touch-none outline-none select-none md:block"
    >
      <div className="absolute inset-0 group-focus-visible:outline-2 group-focus-visible:outline-accent">
        {/* Rel tipis, dengan tanda bulan dan tahun menempel di sisi kirinya. */}
        <span aria-hidden className="absolute inset-y-0 right-2 w-px rounded-pill bg-border" />
        <div className="absolute inset-0 opacity-70 transition-opacity group-data-[hover]:opacity-100 group-data-[on]:opacity-100">
          {marks.map(({ month, at }) => {
            const year = yearStarts.has(month);
            return (
              <span
                key={month}
                className={`absolute right-[9px] h-px rounded-pill ${year ? "w-3.5 bg-text-muted" : "w-1.5 bg-text-muted/50"}`}
                style={{ top: `${at * 100}%` }}
              >
                {labelledMonths.has(month) && (
                  <span className="absolute right-full mr-2 -translate-y-1/2 text-caption font-bold text-text tabular-nums">
                    {month.slice(0, 4)}
                  </span>
                )}
              </span>
            );
          })}
        </div>
        {/* Garis aktif: posisi gulir sekarang. Selalu terlihat. Kapsul bulannya hilang setelah beberapa detik. */}
        <div className="pointer-events-none absolute right-0 h-[3px] w-6 -translate-y-1/2 rounded-pill bg-accent shadow-[0_0_0_2px_var(--surface)]" style={{ top: `${progress * 100}%` }}>
          {!on && (
            <span className="panel absolute right-9 flex min-h-9 -translate-y-1/2 items-center rounded-pill px-3 text-small font-semibold whitespace-nowrap tabular-nums opacity-0 transition-opacity duration-300 group-data-[on]:opacity-100" style={{ top: "50%" }}>
              {label(active ?? shown)}
            </span>
          )}
        </div>
        {/* Garis hover: tempat kursor berada, dengan kapsul bulan di sampingnya. */}
        {pointer !== null && (
          <div className="pointer-events-none absolute right-0 h-px w-6 bg-text" style={{ top: `${pointer * 100}%` }}>
            <span className="panel absolute right-9 flex min-h-9 -translate-y-1/2 items-center rounded-pill px-3 text-small font-semibold whitespace-nowrap tabular-nums">
              {label(shown)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
