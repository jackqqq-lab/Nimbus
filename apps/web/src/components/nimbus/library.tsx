import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Skeletons } from "@/components/ui/status";
import { kindFilter, timelineZoom } from "@/lib/preference";
import { daysQuery, refreshTimeline } from "@/lib/queries";
import type { DatesNav } from "./date-scrubber";
import { LoadError } from "./load-error";
import { SelectionBar } from "./selection-bar";
import { Page } from "./shell";
import { Timeline } from "./timeline";
import { ViewControls } from "./view-controls";

export type LibraryView = "library" | "favorites" | "archive" | "trash" | "all";

type Props = {
  title: string;
  view: LibraryView;
  albumId?: string;
  personId?: string;
  /** Filter tambahan selain tampilan dan album. */
  query?: string;
  empty: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
};

/** Halaman foto dengan filter apa pun: Library, favorit, album, sampah, atau hasil pencarian. */
export function Library({ title, view, albumId, personId, query = "", empty, actions, children }: Props) {
  const t = useTranslations();
  const client = useQueryClient();
  const params = new URLSearchParams(query);
  params.set("view", view);
  if (albumId) params.set("album", albumId);
  if (personId) params.set("person", personId);
  const kind = kindFilter.use();
  if (kind !== "all") params.set("kind", kind);
  const filter = params.toString();

  const days = useQuery(daysQuery(filter));
  const total = days.data?.reduce((sum, day) => sum + day.count, 0) ?? 0;

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const clear = useCallback(() => setSelected(new Set()), []);
  const toggle = useCallback(
    (id: string) =>
      setSelected((previous) => {
        const next = new Set(previous);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const add = useCallback((ids: string[]) => setSelected((previous) => new Set([...previous, ...ids])), []);
  useEffect(clear, [filter, clear]);

  const zoom = timelineZoom.use();
  const [dates, setDates] = useState<DatesNav | null>(null);

  return (
    <Page
      title={title}
      meta={days.data && t("photos.count", { count: total })}
      scrubber
      actions={
        <>
          {/* Jenis tetap tampil walau hasilnya kosong, supaya bisa dikembalikan ke "Semua". */}
          {(total > 0 || kind !== "all") && <ViewControls kind={kind} zoom={zoom} showZoom={total > 0} dates={dates} filter={filter} />}
          {actions}
        </>
      }
    >
      {children}
      {days.isError && !days.data ? (
        <LoadError onRetry={() => days.refetch()} />
      ) : !days.data ? (
        <div className="grid grid-cols-3 gap-[3px] md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
          <Skeletons count={21} className="aspect-square rounded-thumb" />
        </div>
      ) : total === 0 ? (
        kind !== "all" ? <p>{t("photos.noKind")}</p> : empty
      ) : (
        <Timeline
          key={filter}
          days={days.data}
          filter={filter}
          onDates={setDates}
          view={view}
          zoom={zoom}
          selected={selected}
          onToggle={toggle}
          onAdd={add}
        />
      )}
      {selected.size > 0 && (
        <SelectionBar
          view={view}
          albumId={albumId}
          personId={personId}
          ids={[...selected]}
          onClear={clear}
          onRefresh={() => refreshTimeline(client)}
        />
      )}
    </Page>
  );
}
