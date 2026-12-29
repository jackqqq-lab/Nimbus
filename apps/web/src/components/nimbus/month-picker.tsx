"use client";

import { useQueries } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { assetUrl } from "@/lib/api";
import { formatMonth } from "@/lib/format";
import { monthQuery } from "@/lib/queries";
import type { DatesNav } from "./date-scrubber";

const ID = "month-picker";

/**
 * The calendar button in the header, like iCloud Photos: a list of years on the left, a grid of months on the right
 * with each month's cover photo. Choosing a month scrolls the grid there.
 */
export function MonthPicker({ nav, filter }: { nav: DatesNav; filter: string }) {
  const t = useTranslations("photos");
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const years = [...new Set(nav.months.map((info) => info.month.slice(0, 4)))].reverse();
  const year = picked && years.includes(picked) ? picked : (nav.active ?? nav.months[0]?.month ?? "").slice(0, 4);
  // Months without photos aren't shown or loaded. Ordered from January.
  const inYear = nav.months.filter((info) => info.month.startsWith(year)).toReversed();

  // The cover comes from each month's first photo, and only while the window is open.
  const covers = useQueries({
    queries: inYear.map((info) => ({ ...monthQuery(filter, info.month), enabled: open })),
  });

  const pick = (row: number, element: HTMLElement) => {
    element.closest<HTMLElement>("[popover]")?.hidePopover();
    nav.jump(row);
  };

  return (
    <>
      <button
        type="button"
        popoverTarget={ID}
        aria-label={t("jump")}
        title={t("jump")}
        className="grid size-11 shrink-0 place-items-center rounded-pill transition hover:bg-surface-muted"
      >
        <CalendarDays className="size-5 text-accent" aria-hidden />
      </button>
      <div
        id={ID}
        popover="auto"
        role="dialog"
        aria-label={t("jump")}
        onToggle={(event) => {
          setOpen(event.newState === "open");
          if (event.newState === "open") setPicked(null);
        }}
        className="panel fixed inset-auto top-24 right-3 m-0 max-h-[min(30rem,calc(100dvh-120px))] w-[min(26rem,calc(100vw-24px))] overflow-hidden rounded-xl text-text [&:popover-open]:flex"
      >
        <ul className="flex w-24 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2">
          {years.map((value) => (
            <li key={value}>
              <button
                type="button"
                aria-current={value === year ? "true" : undefined}
                onClick={() => setPicked(value)}
                className="min-h-11 w-full rounded-pill text-small font-semibold tabular-nums text-text-muted transition hover:bg-surface-muted aria-[current]:bg-accent-soft aria-[current]:text-accent-text"
              >
                {value}
              </button>
            </li>
          ))}
        </ul>
        <div className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <h2 className="text-subtitle font-bold tabular-nums">{year}</h2>
          <ul className="grid grid-cols-3 gap-2">
            {inYear.map((info, index) => {
              const cover = covers[index]?.data?.[0];
              return (
                <li key={info.month}>
                  <button
                    type="button"
                    aria-current={info.month === nav.active ? "date" : undefined}
                    onClick={(event) => pick(info.firstRow, event.currentTarget)}
                    className="relative block aspect-square w-full overflow-hidden rounded-thumb bg-surface-muted text-left aria-[current]:ring-3 aria-[current]:ring-accent"
                  >
                    {cover && <img src={assetUrl(cover.id, "thumbnail")} alt="" width={160} height={160} className="size-full object-cover" />}
                    <span className="absolute inset-x-0 bottom-0 bg-black/55 px-2 py-1 text-small font-bold text-white">
                      {formatMonth(locale, info.month)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </>
  );
}
