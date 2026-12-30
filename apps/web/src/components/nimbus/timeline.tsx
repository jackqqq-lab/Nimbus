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
import dynamic from "next/dynamic";
import { PhotoTile, type SelectMode, type TileActions } from "./photo-tile";
import type { Point } from "./popup-menu";
const PhotoViewer = dynamic(() => import("./photo-viewer").then((module) => module.PhotoViewer), { ssr: false });
import { useToast } from "./toast";

const GAP = 3;
const HEADER_HEIGHT = 52;
// Room for the header that floats above the grid.
const TOOLBAR_SPACE = 92;

/** The target row height for thumbnail sizes 1 to 5 on a wide screen. Narrow screens use a fraction of it. */
const TARGET_HEIGHT = [110, 150, 200, 260, 340];

/** Makin jauh zoom-nya, makin kecil fotonya. */
const DENSITY: Record<Zoom, number> = { day: 1, month: 1.4, year: 1.9, all: 1 };
const COMPACT_HEIGHT = 110;

function targetFor(grid: number, zoom: Zoom, width: number): number {
  const screen = Math.min(1, width / 1100);
  return Math.max(60, (TARGET_HEIGHT[grid - 1]! * Math.max(0.55, screen)) / DENSITY[zoom]);
}

type Props = {
  days: TimelineDay[];
  filter: string;
  view: LibraryView;
  zoom: Zoom;
  /** The thumbnail size, 1 to 5. */
  grid: number;
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /** Selects only one photo, replacing the previous selection. */
  onOnly: (id: string) => void;
  /** Right-click in select mode: the menu for the whole selection. */
  onContextMenu: (point: Point) => void;
  onAdd: (ids: string[]) => void;
  /** The months that have photos and the current position, for the month picker in the header. */
  onDates: (nav: DatesNav | null) => void;
};

export function Timeline({ days, filter, view, zoom, grid, selected, onToggle, onOnly, onContextMenu, onAdd, onDates }: Props) {
  const t = useTranslations("common");
  const locale = useLocale();
  const client = useQueryClient();
  const toast = useToast();
  /** The photo last clicked to select, the start of a Shift+click range. */
  const anchor = useRef<Position | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, target: 200, top: 0 });
  const [open, setOpen] = useState<Position | null>(null);
  const [openInfo, setOpenInfo] = useState(false);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () =>
      setSize({
        width: element.clientWidth,
        target: targetFor(grid, zoom, element.clientWidth),
        top: element.getBoundingClientRect().top + window.scrollY,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [zoom, grid]);

  const { rows, months } = useMemo(() => buildLayout(days, size.width, size.target, GAP, zoom), [days, size.width, size.target, zoom]);

  const virtualizer = useWindowVirtualizer({
    count: size.width > 0 ? rows.length : 0,
    estimateSize: (index) => {
      const row = rows[index];
      return row?.type === "tiles" ? row.height + GAP : HEADER_HEIGHT;
    },
    overscan: 6,
    // Rendering inside the scroll event itself blocks scrolling; React batches it just after instead.
    useFlushSync: false,
    scrollMargin: size.top,
    scrollPaddingStart: TOOLBAR_SPACE,
  });

  useLayoutEffect(() => virtualizer.measure(), [virtualizer, rows]);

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
  const select = async (position: Position, id: string, mode: SelectMode) => {
    const from = anchor.current;
    anchor.current = position;
    if (mode === "toggle" || !from) return onToggle(id);
    try {
      const ids = runsBetween(months, from, position).map(async ({ month, offset, count }) =>
        (await client.ensureQueryData(monthQuery(filter, month))).slice(offset, offset + count).map((asset) => asset.id),
      );
      onAdd((await Promise.all(ids)).flat());
    } catch {
      toast({ text: t("failed"), kind: "danger" });
    }
  };

  const scrollTop = virtualizer.scrollOffset ?? 0;
  const firstVisible = items.find((item) => item.end > scrollTop + TOOLBAR_SPACE);
  const activeMonth = firstVisible && rows[firstVisible.index]?.month;

  // Where each month sits in scroll distance, so the ruler lines up with the page content.
  const maxScroll = size.width > 0 ? Math.max(1, virtualizer.getTotalSize() + size.top - window.innerHeight) : 1;
  const marks = useMemo(() => {
    let y = 0;
    const tops = rows.map((row) => {
      const top = y;
      y += row.type === "header" ? HEADER_HEIGHT : row.height + GAP;
      return top;
    });
    return months.map(({ month, firstRow }) => ({
      month,
      at: Math.min(1, Math.max(0, (size.top + (tops[firstRow] ?? 0) - TOOLBAR_SPACE) / maxScroll)),
    }));
  }, [rows, months, size.top, maxScroll]);

  const hasMonths = months.length > 1;
  useEffect(() => {
    onDates(hasMonths ? { months, active: activeMonth, jump: (row) => virtualizer.scrollToIndex(row, { align: "start" }) } : null);
  }, [hasMonths, months, activeMonth, virtualizer, onDates]);
  useEffect(() => () => onDates(null), [onDates]);

  // The back button on a phone closes the viewer instead of leaving the page.
  const openAt = (position: Position, info = false) => {
    setOpenInfo(info);
    window.history.pushState(null, "", window.location.href);
    setOpen(position);
  };
  const close = useCallback(() => window.history.back(), []);
  // Tiles are built with `memo`, so the latest handlers are passed through a stable ref.
  const tileActions = useRef<TileActions>({ select: () => {}, open: () => {}, selectionMenu: () => {} });
  tileActions.current = {
    select: (position, id, mode) => void select(position, id, mode),
    open: openAt,
    selectionMenu: (id, point) => {
      if (!selected.has(id)) onToggle(id);
      onContextMenu(point);
    },
  };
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
            <div key={item.key} style={{ ...style, gap: GAP }} className="absolute inset-x-0 top-0 flex content-start">
              {row.runs
                .flatMap((run) => Array.from({ length: run.count }, (_, n) => ({ month: run.month, offset: run.offset + n })))
                .map((position, index) => {
                  const asset = assetAt(position.month, position.offset);
                  return (
                    <div
                      key={`${position.month}:${position.offset}`}
                      style={{ width: (row.ratios[index] ?? 1) * row.height, height: row.height }}
                      className="min-w-0 shrink"
                    >
                      <PhotoTile
                        asset={asset}
                        selected={asset !== undefined && selected.has(asset.id)}
                        selecting={selected.size > 0}
                        compact={row.height < COMPACT_HEIGHT}
                        view={view}
                        position={position}
                        actions={tileActions}
                      />
                    </div>
                  );
                })}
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
        <PhotoViewer filter={filter} view={view} position={open} initialInfo={openInfo} months={months} onMove={setOpen} onClose={close} />
      )}
    </>
  );
}
