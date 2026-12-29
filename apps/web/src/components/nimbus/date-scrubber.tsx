"use client";

import { useLocale, useTranslations } from "next-intl";
import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import type { MonthInfo } from "@/lib/timeline-layout";

/** The months that have photos, the month being viewed, and how to scroll to a month. Passed from `Timeline` to the header. */
export type DatesNav = { months: MonthInfo[]; active: string | undefined; jump: (row: number) => void };

/** Where a month starts on the track, from 0 (top) to 1 (bottom), measured in scroll distance. */
export type Mark = { month: string; at: number };

type Props = {
  marks: Mark[];
  /** The month at the top of the screen. */
  active: string | undefined;
  /** The scroll position, 0 to 1. */
  progress: number;
  /** Scrolls the page to a fraction from 0 to 1 of its full length. */
  onSeek: (fraction: number) => void;
};

/** Years that are too close to the previous label get no text, so labels don't overlap. */
const MIN_LABEL_GAP = 0.045;
/** Minimum spacing between month ticks, about 4 px on a regular screen. */
const MIN_TICK_GAP = 0.006;

/**
 * The scroll ruler on the right edge, like Google Photos: a short tick for each month, a long tick and a number
 * for each year, and a needle at the current position. Dragged like a normal scrollbar, without stopping at each month.
 * Its touch area is wide, so the pointer doesn't have to touch it exactly. Only for screens ≥ 768 px.
 */
export function DateScrubber({ marks, active, progress, onSeek }: Props) {
  const t = useTranslations("photos");
  const locale = useLocale();
  const track = useRef<HTMLDivElement>(null);
  /** The fraction under the pointer while hovered or dragged. */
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
      className="group fixed top-24 right-1 bottom-28 z-10 hidden w-14 cursor-pointer touch-none outline-none select-none md:block"
    >
      <div className="absolute inset-0 group-focus-visible:outline-2 group-focus-visible:outline-accent">
        {/* A thin tick for each month and a long tick for each year. Year numbers sit in their own column left of the ticks, so the needle doesn't cover them. */}
        <div className="pointer-events-none absolute inset-y-0 right-1 w-4 opacity-70 transition-opacity duration-300 group-data-[hover]:opacity-100 group-data-[on]:opacity-100">
          {marks.map(({ month, at }, index) => {
            const year = yearStarts.has(month);
            // Months that are too close to the previous tick are skipped so they don't turn into a block.
            if (!year && at - (marks[index - 1]?.at ?? -1) < MIN_TICK_GAP) return null;
            return (
              <span
                key={month}
                className={`absolute right-0 -translate-y-1/2 rounded-pill ${year ? "h-px w-4 bg-text" : "h-px w-2 bg-text-muted"}`}
                style={{ top: `${at * 100}%` }}
              />
            );
          })}
        </div>
        <div className="pointer-events-none absolute inset-y-0 right-6 w-8">
          {labelled.map(({ month, at }) => (
            <span
              key={month}
              className="absolute right-0 -translate-y-1/2 text-[11px] leading-none font-bold text-text tabular-nums"
              style={{ top: `${at * 100}%` }}
            >
              {month.slice(0, 4)}
            </span>
          ))}
        </div>
        {/* Active tick: the current scroll position. Always visible, only in the tick column. */}
        <div
          className="pointer-events-none absolute right-1 h-[3px] w-4 -translate-y-1/2 rounded-pill bg-accent"
          style={{ top: `${progress * 100}%` }}
        >
          {!on && (
            <span className="panel absolute right-[calc(100%+40px)] flex min-h-9 -translate-y-[calc(50%-1.5px)] items-center rounded-pill px-3 text-small font-semibold whitespace-nowrap tabular-nums opacity-0 transition-opacity duration-300 group-data-[on]:opacity-100" style={{ top: "50%" }}>
              {label(active ?? shown)}
            </span>
          )}
        </div>
        {/* Hover tick: where the pointer is, with a month capsule beside it. */}
        {pointer !== null && (
          <div className="pointer-events-none absolute right-1 h-[2px] w-4 -translate-y-1/2 rounded-pill bg-text" style={{ top: `${pointer * 100}%` }}>
            <span className="panel absolute right-[calc(100%+40px)] flex min-h-9 -translate-y-[calc(50%-1px)] items-center rounded-pill px-3 text-small font-semibold whitespace-nowrap tabular-nums" style={{ top: "50%" }}>
              {label(shown)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
