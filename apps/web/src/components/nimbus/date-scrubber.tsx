import { useLocale, useTranslations } from "next-intl";
import { Fragment } from "react";
import { formatMonth } from "@/lib/format";
import type { MonthInfo } from "@/lib/timeline-layout";

type Props = { months: MonthInfo[]; active: string | undefined; onJump: (row: number) => void };

export function DateScrubber({ months, active, onJump }: Props) {
  const t = useTranslations("photos");
  const locale = useLocale();

  return (
    <nav
      aria-label={t("jump")}
      className="fixed top-[92px] right-3 bottom-3 z-10 hidden w-14 flex-col overflow-y-auto text-center text-caption font-semibold [scrollbar-width:none] lg:flex"
    >
      {months.map(({ month, firstRow }, index) => {
        const year = month.slice(0, 4);
        return (
          <Fragment key={month}>
            {months[index - 1]?.month.slice(0, 4) !== year && <span className="pt-2 pb-1 font-bold tabular-nums">{year}</span>}
            <button
              type="button"
              aria-current={month === active ? "true" : undefined}
              onClick={() => onJump(firstRow)}
              className="min-h-8 shrink-0 rounded-sm text-text-muted transition hover:bg-surface-muted aria-[current]:bg-accent-soft aria-[current]:text-accent-text"
            >
              {formatMonth(locale, month)}
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}
