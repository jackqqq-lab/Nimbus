"use client";

import { X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { FilterKey, useLibraryFilters } from "@/lib/library-filters";

/** The date or map area currently filtering the Library. Each one can be removed from here. */
export function FilterChips({ filters }: { filters: ReturnType<typeof useLibraryFilters> }) {
  const t = useTranslations("filters");
  const locale = useLocale();
  const { get, clear } = filters;
  const day = (value: string) =>
    new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${value}T00:00`));
  const from = get("from");
  const to = get("to");

  const chips: { label: string; keys: FilterKey[] }[] = [];
  if (from || to) {
    const label =
      from && to
        ? from === to
          ? day(from)
          : `${day(from)} - ${day(to)}`
        : from
          ? t("since", { date: day(from) })
          : t("until", { date: day(to) });
    chips.push({ label, keys: ["from", "to"] });
  }
  if (get("bbox")) chips.push({ label: t("area"), keys: ["bbox"] });

  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2 pb-2" aria-label={t("active")}>
      {chips.map(({ label, keys }) => (
        <li key={label}>
          <button
            type="button"
            aria-label={t("remove", { name: label })}
            onClick={() => clear(keys)}
            className="flex min-h-9 items-center gap-1.5 rounded-pill bg-accent-soft pr-2 pl-3 text-small font-semibold text-accent-text transition hover:brightness-95 pointer-coarse:min-h-11"
          >
            {label}
            <X className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
