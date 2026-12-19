"use client";

import { useQueries } from "@tanstack/react-query";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { useLocale } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { TimelineDay } from "@nimbus/shared";
import { formatDay } from "@/lib/format";
import { monthQuery } from "@/lib/queries";
import { buildLayout, type Position } from "@/lib/timeline-layout";
import { DateScrubber } from "./date-scrubber";
import { PhotoTile } from "./photo-tile";
import { PhotoViewer } from "./photo-viewer";

const GAP = 3;
const HEADER_HEIGHT = 52;
// Ruang untuk toolbar yang mengambang di atas grid.
const TOOLBAR_SPACE = 92;

function columnsFor(viewportWidth: number): number {
  if (viewportWidth >= 1280) return 7;
  if (viewportWidth >= 1024) return 5;
  if (viewportWidth >= 768) return 4;
  return 3;
}

export function Timeline({ days }: { days: TimelineDay[] }) {
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, columns: 3, top: 0 });
  const [open, setOpen] = useState<Position | null>(null);

  useLayoutEffect(() => {
    const element = container.current;
    if (!element) return;
    const measure = () =>
      setSize({
        width: element.clientWidth,
        columns: columnsFor(window.innerWidth),
        top: element.getBoundingClientRect().top + window.scrollY,
      });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { rows, months } = useMemo(() => buildLayout(days, size.columns), [days, size.columns]);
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
  const visibleMonths = [...new Set(items.flatMap((item) => rows[item.index]?.month ?? []))];
  const results = useQueries({ queries: visibleMonths.map((month) => monthQuery(month)) });
  const assetAt = (month: string, index: number) => results[visibleMonths.indexOf(month)]?.data?.[index];

  const scrollTop = virtualizer.scrollOffset ?? 0;
  const firstVisible = items.find((item) => item.end > scrollTop + TOOLBAR_SPACE);
  const activeMonth = firstVisible && rows[firstVisible.index]?.month;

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
                className="absolute inset-x-0 top-0 flex items-end pb-2 text-subtitle font-semibold"
              >
                {formatDay(locale, row.day)}
              </h2>
            );
          }
          return (
            <div
              key={item.key}
              style={{ ...style, gap: GAP, gridTemplateColumns: `repeat(${size.columns}, 1fr)` }}
              className="absolute inset-x-0 top-0 grid content-start"
            >
              {Array.from({ length: row.count }, (_, n) => {
                const offset = row.offset + n;
                const asset = assetAt(row.month, offset);
                return (
                  <PhotoTile
                    key={asset?.id ?? offset}
                    asset={asset}
                    onOpen={() => openAt({ month: row.month, offset })}
                  />
                );
              })}
            </div>
          );
        })}
      </div>

      {months.length > 1 && (
        <DateScrubber
          months={months}
          active={activeMonth}
          onJump={(row) => virtualizer.scrollToIndex(row, { align: "start" })}
        />
      )}
      {open && <PhotoViewer position={open} months={months} onMove={setOpen} onClose={close} />}
    </>
  );
}
