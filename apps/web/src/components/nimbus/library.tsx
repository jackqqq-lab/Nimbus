import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Heart, EyeOff, Images, Trash2, UserRound } from "lucide-react";
import { EmptyState, Skeletons } from "@/components/ui/status";
import { gridSize, kindFilter, timelineZoom } from "@/lib/preference";
import { daysQuery, monthQuery, refreshTimeline } from "@/lib/queries";
import type { DatesNav } from "./date-scrubber";
import type { Point } from "./popup-menu";
import { LoadError } from "./load-error";
import { SelectionActions } from "./selection-bar";
import { Page } from "./shell";
import { Timeline } from "./timeline";
import { ViewControls } from "./view-controls";

export type LibraryView = "library" | "favorites" | "archive" | "trash" | "all";

type Props = {
  title: ReactNode;
  back?: { href: string; label: string };
  view: LibraryView;
  albumId?: string;
  personId?: string;
  /** Extra filters besides the view and album. */
  query?: string;
  empty: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
};

const EMPTY_ICON = { library: Images, all: Images, favorites: Heart, archive: EyeOff, trash: Trash2 } as const;

/** A photo page with any filter: Library, favorites, album, trash, or search results. */
export function Library({ title, back, view, albumId, personId, query = "", empty, actions, children }: Props) {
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
  const only = useCallback((id: string) => setSelected(new Set([id])), []);
  const add = useCallback((ids: string[]) => setSelected((previous) => new Set([...previous, ...ids])), []);
  useEffect(clear, [filter, clear]);
  const selectAll = useCallback(async () => {
    const months = [...new Set(days.data?.map(({ day }) => day.slice(0, 7)))];
    const lists = await Promise.all(months.map((month) => client.ensureQueryData(monthQuery(filter, month))));
    setSelected(new Set(lists.flat().map((asset) => asset.id)));
  }, [days.data, filter, client]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!(event.ctrlKey || event.metaKey) || (key !== "a" && key !== "d")) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      // Inside the viewer or a dialog, Ctrl+A isn't for the grid.
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      if (key === "d") clear();
      else void selectAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectAll, clear]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && clear();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clear]);

  const [context, setContext] = useState<Point | null>(null);
  const zoom = timelineZoom.use();
  const grid = Number(gridSize.use());
  const [dates, setDates] = useState<DatesNav | null>(null);

  return (
    <Page
      title={title}
      back={back}
      meta={days.data && t("photos.count", { count: total })}
      scrubber
      actions={
        <>
          {/* The type stays visible even when the result is empty, so it can be switched back to "All". */}
          {(total > 0 || kind !== "all") && <ViewControls kind={kind} zoom={zoom} showZoom={total > 0} dates={dates} filter={filter} />}
          <SelectionActions
            context={context}
            onContextDone={() => setContext(null)}
            onSelectAll={selectAll}
            view={view}
            albumId={albumId}
            personId={personId}
            ids={[...selected]}
            onClear={clear}
            onRefresh={() => refreshTimeline(client)}
          />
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
        kind !== "all" ? (
          <EmptyState icon={Images} title={t("photos.noKind")}>{t("empty.search")}</EmptyState>
        ) : (
          <EmptyState icon={personId ? UserRound : EMPTY_ICON[view]} title={t(`empty.titles.${personId ? "person" : albumId ? "album" : view === "all" ? "library" : view}`)}>
            {empty}
          </EmptyState>
        )
      ) : (
        <Timeline
          key={filter}
          days={days.data}
          filter={filter}
          onDates={setDates}
          view={view}
          zoom={zoom}
          grid={grid}
          selected={selected}
          onToggle={toggle}
          onOnly={only}
          onContextMenu={setContext}
          onAdd={add}
        />
      )}
    </Page>
  );
}
