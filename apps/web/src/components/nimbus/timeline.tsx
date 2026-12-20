"use client";

import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { TimelineDay } from "@nimbus/shared";
import { formatGroup } from "@/lib/format";
import type { Zoom } from "@/lib/preference";
import { monthQuery } from "@/lib/queries";
import { buildLayout, type Position, runsBetween } from "@/lib/timeline-layout";
import { DateScrubber, type DatesNav } from "./date-scrubber";
import type { LibraryView } from "./library";
import { PhotoTile } from "./photo-tile";
import { PhotoViewer } from "./photo-viewer";
import { useToast } from "./toast";

const GAP = 3;
const HEADER_HEIGHT = 52;
// Ruang untuk header yang mengambang di atas grid.
const TOOLBAR_SPACE = 92;

function columnsFor(viewportWidth: number): number {
  if (viewportWidth >= 1280) return 7;
  if (viewportWidth >= 1024) return 5;
  if (viewportWidth >= 768) return 4;
  return 3;
}

/** Makin jauh zoom-nya, makin banyak foto per baris. */
const DENSITY: Record<Zoom, number> = { day: 1, month: 1.5, year: 2, all: 1 };
const COMPACT_WIDTH = 100;

type Props = {
  days: TimelineDay[];
  filter: string;
  view: LibraryView;
  zoom: Zoom;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onAdd: (ids: string[]) => void;
  /** Bulan yang punya foto dan posisi sekarang, untuk pemilih bulan di header. */
  onDates: (nav: DatesNav | null) => void;
};

export function Timeline({ days, filter, view, zoom, selected, onToggle, onAdd, onDates }: Props) {
  const t = useTranslations("common");
  const locale = useLocale();
  const client = useQueryClient();
  const toast = useToast();
  /** Foto yang terakhir diklik untuk dipilih, awal dari rentang Shift+klik. */
  const anchor = useRef<Position | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, columns: 3, top: 0 });
  const [open, setOpen] = useState<Position | null>(null);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () =>
      setSize({
        width: element.clientWidth,
        columns: Math.round(columnsFor(window.innerWidth) * DENSITY[zoom]),
        top: element.getBoundingClientRect().top + window.scrollY,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [zoom]);

  const { rows, months } = useMemo(() => buildLayout(days, size.columns, zoom), [days, size.columns, zoom]);
  const tileHeight = (size.width - GAP * (size.columns - 1)) / size.columns + GAP;

  const virtualizer = useWindowVirtualizer({
    count: size.width > 0 ? rows.length : 0,
    estimateSize: (index) => (rows[index]?.type === "header" ? HEADER_HEIGHT : tileHeight),
    overscan: 6,
    scrollMargin: size.top,
    scrollPaddingStart: TOOLBAR_SPACE,
  });

  useLayoutEffect(() => virtualizer.measure(), [virtualizer, tileHeight, rows]);

  const items = virtualizer.getVirtualItems();
  const visibleMonths = [...new Set(items.flatMap(({ index }) => {
        const row = rows[index];
        return row?.type === "tiles" ? row.runs.map((run) => run.month) : (row?.month ?? []);
      }))];
  const results = useQueries({ queries: visibleMonths.map((month) => monthQuery(filter, month)) });
  const assetAt = (month: string, index: number) => results[visibleMonths.indexOf(month)]?.data?.[index];

  useEffect(() => {
    anchor.current = null;
  }, [days]);
  const select = async (position: Position, id: string, extend: boolean) => {
    const from = anchor.current;
    anchor.current = position;
    if (!extend || !from) return onToggle(id);
    try {
      const ids = runsBetween(months, from, position).map(async ({ month, offset, count }) =>
        (await client.ensureQueryData(monthQuery(filter, month))).slice(offset, offset + count).map((asset) => asset.id),
      );
      onAdd((await Promise.all(ids)).flat());
    } catch {
      toast({ text: t("failed") });
    }
  };

  const scrollTop = virtualizer.scrollOffset ?? 0;
  const firstVisible = items.find((item) => item.end > scrollTop + TOOLBAR_SPACE);
  const activeMonth = firstVisible && rows[firstVisible.index]?.month;

  // Letak tiap bulan dalam jarak gulir, supaya penggaris sejajar dengan isi halaman.
  const maxScroll = size.width > 0 ? Math.max(1, virtualizer.getTotalSize() + size.top - window.innerHeight) : 1;
  const marks = useMemo(() => {
    let y = 0;
    const tops = rows.map((row) => {
      const top = y;
      y += row.type === "header" ? HEADER_HEIGHT : tileHeight;
      return top;
    });
    return months.map(({ month, firstRow }) => ({
      month,
      at: Math.min(1, Math.max(0, (size.top + (tops[firstRow] ?? 0) - TOOLBAR_SPACE) / maxScroll)),
    }));
  }, [rows, months, tileHeight, size.top, maxScroll]);

  const hasMonths = months.length > 1;
  useEffect(() => {
    onDates(hasMonths ? { months, active: activeMonth, jump: (row) => virtualizer.scrollToIndex(row, { align: "start" }) } : null);
  }, [hasMonths, months, activeMonth, virtualizer, onDates]);
  useEffect(() => () => onDates(null), [onDates]);

  // Tombol kembali di HP menutup viewer, bukan keluar dari halaman.
  const openAt = (position: Position) => {
    window.history.pushState(null, "", window.location.href);
    setOpen(position);
  };
  const close = useCallback(() => window.history.back(), []);
  useEffect(() => {
    const onPopState = () => setOpen(null);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  return (
    <>
      <div ref={container} className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {items.map((item) => {
          const row = rows[item.index];
          if (!row) return null;
          const style = { height: item.size, transform: `translateY(${item.start - size.top}px)` };

          if (row.type === "header") {
            return (
              <h2
                key={item.key}
                style={style}
                className={`absolute inset-x-0 top-0 flex items-end pb-2 ${zoom === "day" ? "text-subtitle font-semibold" : "text-title font-extrabold tracking-[-0.02em]"}`}
              >
                {zoom !== "all" && formatGroup(locale, row.day, zoom)}
              </h2>
            );
          }
          return (
            <div
              key={item.key}
              style={{ ...style, gap: GAP, gridTemplateColumns: `repeat(${size.columns}, 1fr)` }}
              className="absolute inset-x-0 top-0 grid content-start"
            >
              {row.runs.flatMap((run) =>
                Array.from({ length: run.count }, (_, n) => {
                  const position = { month: run.month, offset: run.offset + n };
                  const asset = assetAt(position.month, position.offset);
                  return (
                    <PhotoTile
                      key={asset?.id ?? `${position.month}:${position.offset}`}
                      asset={asset}
                      selected={asset !== undefined && selected.has(asset.id)}
                      selecting={selected.size > 0}
                      compact={tileHeight < COMPACT_WIDTH}
                      canLike={view !== "trash"}
                      onSelect={(extend) => asset && void select(position, asset.id, extend)}
                      onOpen={() => openAt(position)}
                    />
                  );
                }),
              )}
            </div>
          );
        })}
      </div>

      {months.length > 1 && size.width > 0 && (
        <DateScrubber
          marks={marks}
          active={activeMonth}
          progress={Math.min(1, Math.max(0, scrollTop / maxScroll))}
          onSeek={(fraction) => window.scrollTo({ top: fraction * maxScroll })}
        />
      )}
      {open && (
        <PhotoViewer filter={filter} view={view} position={open} months={months} onMove={setOpen} onClose={close} />
      )}
    </>
  );
}
