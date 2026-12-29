"use client";

import { Check, Image as ImageIcon, SlidersHorizontal, Video } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { gridSize, KINDS, type Kind, kindFilter, timelineZoom, type Zoom, ZOOMS } from "@/lib/preference";
import type { DatesNav } from "./date-scrubber";
import { LiveIcon } from "./live-icon";
import { MonthPicker } from "./month-picker";

const MENU = "view-options";

type Props = { kind: Kind; zoom: Zoom; showZoom: boolean; dates: DatesNav | null; filter: string };

/**
 * In the header: the time scale as a segmented control (≥ 768 px) and one type-filter button.
 * The filter button opens a checkbox menu, with a blue dot when the type isn't All.
 * On narrow screens that menu also holds the time scale.
 */
export function ViewControls({ kind, zoom, showZoom, dates, filter }: Props) {
  const t = useTranslations("photos");
  const grid = gridSize.use();
  const icons = {
    all: null,
    photo: <ImageIcon className="size-4" aria-hidden />,
    live: <LiveIcon />,
    video: <Video className="size-4" aria-hidden />,
  };
  const kinds = KINDS.map((value) => ({ value, label: <>{icons[value]}{t(`kinds.${value}`)}</> }));
  const zooms = ZOOMS.map((value) => ({ value, label: t(`zooms.${value}`) }));

  return (
    <>
      {dates && <MonthPicker nav={dates} filter={filter} />}
      <button
        type="button"
        popoverTarget={MENU}
        aria-label={t("filter")}
        title={t("filter")}
        className="relative grid size-11 shrink-0 place-items-center rounded-pill transition hover:bg-surface-muted"
      >
        <SlidersHorizontal className="size-5 text-accent" aria-hidden />
        {kind !== "all" && <span className="absolute top-2 right-2 size-2.5 rounded-full bg-accent ring-2 ring-surface" aria-hidden />}
      </button>
      <div
        id={MENU}
        popover="auto"
        role="dialog"
        aria-label={t("filter")}
        className="panel fixed inset-auto top-24 right-3 m-0 w-[min(16rem,calc(100vw-24px))] rounded-xl p-1.5 text-text"
      >
        <Options label={t("kind")} value={kind} options={kinds} onChange={kindFilter.set} />
        {showZoom && (
          <>
            <div className="my-1 border-t border-border" />
            <Options label={t("zoom")} value={zoom} options={zooms} onChange={timelineZoom.set} />
            <div className="my-1 border-t border-border" />
            <div className="px-3 pt-2 pb-3">
              <h2 className="pb-2 text-caption font-semibold text-text-muted">{t("gridSize")}</h2>
              <div className="flex items-center gap-2">
                <span className="text-small text-text-muted" aria-hidden>−</span>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  value={grid}
                  onChange={(event) => gridSize.set(event.target.value as "1")}
                  aria-label={t("gridSize")}
                  className="h-1 flex-1 cursor-pointer accent-accent"
                />
                <span className="text-small text-text-muted" aria-hidden>+</span>
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function Options<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col gap-0.5 pb-1">
      <h2 className="px-3 pt-2 pb-1 text-caption font-semibold text-text-muted">{label}</h2>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          onClick={(event) => {
            event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();
            onChange(option.value);
          }}
          className="flex min-h-11 items-center gap-2 rounded-pill px-3 text-left text-small font-semibold transition hover:bg-surface-muted aria-checked:bg-accent-soft aria-checked:text-accent-text"
        >
          <span className="flex flex-1 items-center gap-2">{option.label}</span>
          {option.value === value && <Check className="size-4" aria-hidden />}
        </button>
      ))}
    </div>
  );
}
