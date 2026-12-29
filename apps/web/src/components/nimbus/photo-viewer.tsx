"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Download,
  Ellipsis,
  Heart,
  Images,
  Info,
  Maximize2,
  Minimize2,
  RotateCcw,
  Share2,
  Trash2,
  ZoomIn,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LibraryAction, TimelineAsset } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { PurgeDialog, TrashDialog } from "@/components/ui/dialogs";
import { assetUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { detailQuery, monthQuery } from "@/lib/queries";
import { type MonthInfo, neighbor, type Position } from "@/lib/timeline-layout";
import { useLibraryAction } from "@/lib/use-library-action";
import { AssetMenu, compatibleUrl } from "./asset-menu";
import type { Point } from "./popup-menu";
import { InfoPanel } from "./info-panel";
import type { LibraryView } from "./library";
import { ShareDialog } from "./share-dialog";
import { ZoomableImage } from "./zoomable-image";

type Props = {
  filter: string;
  view: LibraryView;
  /** Open with the info panel, for example from the "Info" menu in the grid. */
  initialInfo?: boolean;
  position: Position;
  months: MonthInfo[];
  onMove: (position: Position) => void;
  onClose: () => void;
};

/** How many photos on the left and right are shown in the bottom strip. */
const STRIP_REACH = 26;
// A tight thumbnail strip like iCloud: narrow slices, with the photo being viewed wider.
const THUMB = 28;
const THUMB_CURRENT = 48;
const THUMB_GAP = 2;
/** The fraction of the photo area's width, from the left or right edge, where the arrow appears. */
const EDGE = 0.18;

const key = ({ month, offset }: Position) => `${month}:${offset}`;

function around(months: MonthInfo[], position: Position, step: -1 | 1): Position[] {
  const found: Position[] = [];
  for (let current: Position | null = position; found.length < STRIP_REACH; ) {
    current = neighbor(months, current, step);
    if (!current) break;
    found.push(current);
  }
  return found;
}

/**
 * The video being viewed. When it changes, the old video is stopped and its source released: an element that is merely
 * removed from the page can keep playing sound until the browser cleans it up, so videos would pile up.
 */
function StageVideo({ id, onPrevious, onNext }: { id: string; onPrevious: () => void; onNext: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(0);
  const go = useRef({ onPrevious, onNext });
  go.current = { onPrevious, onNext };
  // Scrolling over a video also switches photos, like over an image. The pause absorbs the tail of a trackpad gesture.
  useEffect(() => {
    const element = box.current;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const now = Date.now();
      if (Math.abs(event.deltaY) < 4 || now - last.current < 450) return;
      last.current = now;
      if (event.deltaY > 0) go.current.onNext();
      else go.current.onPrevious();
    };
    element?.addEventListener("wheel", onWheel, { passive: false });
    return () => element?.removeEventListener("wheel", onWheel);
  }, []);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    // Not autoplayed: videos that keep switching shouldn't all make sound, and the user presses play themselves.
    element.src = assetUrl(id, "video");
    return () => {
      element.pause();
      element.removeAttribute("src");
      element.load();
    };
  }, [id]);
  return (
    <div ref={box} className="absolute inset-0">
      <video ref={video} poster={assetUrl(id, "preview")} controls playsInline className="absolute inset-0 m-auto max-h-full max-w-full shadow-[0_6px_28px_rgba(0,0,0,0.3)]" />
    </div>
  );
}

const iconButton = "px-0 text-accent hover:bg-accent-soft aria-pressed:bg-accent-soft";

export function PhotoViewer({ filter, view, initialInfo = false, position, months, onMove, onClose }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const element = useRef<HTMLDialogElement>(null);
  const { run, runAsync } = useLibraryAction();
  // The photo is pinned when a dialog or menu opens: while an import runs, what sits at this position can shift to another photo.
  const [dialog, setDialog] = useState<{ kind: "purge" | "share" | "trash"; asset: TimelineAsset } | null>(null);
  const [menu, setMenu] = useState<{ point: Point; asset: TimelineAsset } | null>(null);
  const [showInfo, setShowInfo] = useState(initialInfo);
  const [full, setFull] = useState(false);
  const [zoomMode, setZoomMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [chrome, setChrome] = useState(false);
  const [edge, setEdge] = useState<"left" | "right" | null>(null);

  const strip = useMemo(
    () => [...around(months, position, -1).reverse(), position, ...around(months, position, 1)],
    [months, position],
  );
  const before = strip.findIndex((item) => key(item) === key(position));

  // The contents of every month the bottom strip needs are loaded together and shared with the timeline.
  const monthsNeeded = [...new Set(strip.map((item) => item.month))];
  const loaded = useQueries({ queries: monthsNeeded.map((month) => monthQuery(filter, month)) });
  const assetAt = (item: Position | null) =>
    item ? loaded[monthsNeeded.indexOf(item.month)]?.data?.[item.offset] : undefined;

  const asset = assetAt(position);
  const previous = strip[before - 1] ?? null;
  const next = strip[before + 1] ?? null;

  const number = months.slice(0, months.findIndex((info) => info.month === position.month)).reduce((sum, info) => sum + info.count, 0) + position.offset + 1;
  const total = months.reduce((sum, info) => sum + info.count, 0);

  const { data: detail } = useQuery({
    ...detailQuery(asset?.id ?? ""),
    enabled: asset !== undefined,
    // The server looks up the place name in the background, so ask again shortly.
    refetchInterval: (query) =>
      query.state.data?.place === null && query.state.data.latitude !== null && query.state.dataUpdateCount < 5 ? 3000 : false,
  });

  const goPrevious = useCallback(() => previous && onMove(previous), [previous, onMove]);
  const goNext = useCallback(() => next && onMove(next), [next, onMove]);
  const leave = () => (full ? setFull(false) : onClose());

  const act = (action: LibraryAction) => {
    if (!asset) return;
    run({ action, ids: [asset.id] });
    // An item that stays in this list doesn't need to close the viewer.
    if (action !== "favorite" && !(action === "unfavorite" && view !== "favorites")) onClose();
  };

  useEffect(() => {
    element.current?.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, []);

  // Load the photos on the left and right first so moving to them feels instant.
  const previousAsset = assetAt(previous);
  const nextAsset = assetAt(next);
  useEffect(() => {
    for (const neighborAsset of [previousAsset, nextAsset]) {
      if (neighborAsset) new Image().src = assetUrl(neighborAsset.id, "preview");
    }
  }, [previousAsset, nextAsset]);

  const date = asset && formatDateTime(locale, asset.takenLocal);
  const place = detail?.place || null;

  const trash = view === "trash";
  // The buttons that are always visible at the top right, and the ones that go into the "More" menu.
  const main =
    asset &&
    (trash
      ? [
          { label: "actions.restore", icon: RotateCcw, onClick: () => act("restore") },
          { label: "actions.purge", icon: Trash2, onClick: () => setDialog({ kind: "purge", asset }) },
        ]
      : // Hidden items can't be shared or favorited.
        asset.isArchived
        ? []
        : [
            { label: "viewer.share", icon: Share2, onClick: () => setDialog({ kind: "share", asset }) },
            {
              label: asset.isFavorite ? "actions.unfavorite" : "actions.favorite",
              icon: Heart,
              pressed: asset.isFavorite,
              className: asset.isFavorite ? "fill-fav text-fav" : "",
              onClick: () => act(asset.isFavorite ? "unfavorite" : "favorite"),
            },
          ]);

  return (
    <dialog
      ref={element}
      aria-label={t("viewer.title")}
      onCancel={(event) => {
        event.preventDefault();
        leave();
      }}
      onClick={(event) => event.target === event.currentTarget && !full && onClose()}
      onKeyDown={(event) => {
        // Arrow keys inside a video are used to seek.
        if (event.target instanceof HTMLVideoElement) return;
        if (event.key === "ArrowLeft") goPrevious();
        if (event.key === "ArrowRight") goNext();
        if (view === "trash") return;
        if (event.key.toLowerCase() === "f" && !asset?.isArchived) act(asset?.isFavorite ? "unfavorite" : "favorite");
        if (event.key === "Delete" && asset) setDialog({ kind: "trash", asset });
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none place-items-center overflow-hidden bg-transparent p-0 text-text backdrop:bg-black/60 open:grid"
    >
      <div
        onContextMenu={(event) => {
          event.preventDefault();
          if (asset) setMenu({ point: { x: event.clientX, y: event.clientY }, asset });
        }}
        className={`relative flex flex-col overflow-hidden bg-surface ${
          full
            ? "size-full"
            : "size-full border-border md:h-[min(860px,92dvh)] md:w-[min(1180px,94vw)] md:rounded-2xl md:border"
        }`}
      >
        {/* Full mode: the top bar only appears when the pointer is at the top. */}
        <div
          onPointerEnter={() => setChrome(true)}
          onPointerLeave={() => setChrome(false)}
          className={full ? "absolute inset-x-0 top-0 z-20 h-28" : "shrink-0"}
        >
          <header
            className={`grid min-h-14 grid-cols-[1fr_auto_1fr] items-center gap-2 px-2 ${
              full
                ? `panel m-3 rounded-xl transition-transform duration-200 pointer-coarse:translate-y-0 ${
                    chrome ? "" : "-translate-y-[140%]"
                  }`
                : "border-b border-border py-1"
            }`}
          >
            <div className="flex min-w-0 items-center">
              <Button variant="ghost" className={iconButton} aria-label={t(full ? "viewer.exitFull" : "common.close")} title={t(full ? "viewer.exitFull" : "common.close")} onClick={leave}>
                <ChevronLeft className="size-6" aria-hidden />
              </Button>
              {!full && (
                <Button variant="ghost" className={`${iconButton} max-md:hidden`} aria-label={t("viewer.full")} title={t("viewer.full")} onClick={() => setFull(true)}>
                  <Maximize2 className="size-5" aria-hidden />
                </Button>
              )}
              {asset?.kind === "photo" && (
                <div className="flex items-center gap-2 px-1 max-md:hidden">
                  <span className="text-small text-text-muted" aria-hidden>−</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={0.05}
                    value={zoom}
                    onChange={(event) => setZoom(Number(event.target.value))}
                    aria-label={t("viewer.zoom")}
                    className="h-1 w-28 cursor-pointer accent-accent"
                  />
                  <span className="text-small text-text-muted" aria-hidden>+</span>
                  <Button
                    variant="ghost"
                    className={iconButton}
                    aria-label={t(zoomMode ? "viewer.zoomOff" : "viewer.zoom")}
                    title={t("viewer.zoomHint")}
                    aria-pressed={zoomMode}
                    onClick={() => setZoomMode((on) => !on)}
                  >
                    <ZoomIn className="size-5" aria-hidden />
                  </Button>
                </div>
              )}
            </div>

            <div className="min-w-0 px-2 text-center">
              {asset && (
                <>
                  <p className="truncate text-body font-semibold">{place ?? date}</p>
                  <p className="truncate text-caption text-text-muted tabular-nums">
                    {[place ? date : null, t("viewer.counter", { index: number, total })].filter(Boolean).join(" · ")}
                  </p>
                </>
              )}
            </div>

            <div className="flex min-w-0 items-center justify-end">
              <Button variant="ghost" className={iconButton} aria-label={t("viewer.info")} title={t("viewer.info")} aria-pressed={showInfo} onClick={() => setShowInfo((shown) => !shown)}>
                <Info className="size-6" aria-hidden />
              </Button>
              {main?.map(({ label, icon: Icon, onClick, ...style }) => (
                <Button
                  key={label}
                  variant="ghost"
                  className={iconButton}
                  aria-label={t(label)}
                  title={t(label)}
                  aria-pressed={"pressed" in style ? style.pressed : undefined}
                  onClick={onClick}
                >
                  <Icon className={`size-6 ${"className" in style ? style.className : ""}`} aria-hidden />
                </Button>
              ))}
              {asset && !trash && (
                <a
                  href={compatibleUrl(asset.id)}
                  download
                  aria-label={t("viewer.download")}
                  title={t("viewer.downloadHint")}
                  className="grid size-11 place-items-center rounded-pill text-accent transition hover:bg-accent-soft"
                >
                  <Download className="size-6" aria-hidden />
                </a>
              )}
              {asset && !trash && (
                <Button variant="ghost" className="px-0 text-danger hover:bg-danger-soft" aria-label={t("actions.trash")} title={t("actions.trash")} onClick={() => setDialog({ kind: "trash", asset })}>
                  <Trash2 className="size-6" aria-hidden />
                </Button>
              )}
              {asset && (
                <Button
                  variant="ghost"
                  className={iconButton}
                  aria-label={t("viewer.more")}
                  title={t("viewer.more")}
                  aria-haspopup="menu"
                  onClick={(event) => {
                    const box = event.currentTarget.getBoundingClientRect();
                    if (asset) setMenu({ point: { x: box.right - 256, y: box.bottom + 6 }, asset });
                  }}
                >
                  <Ellipsis className="size-6" aria-hidden />
                </Button>
              )}
            </div>
          </header>
        </div>

        <div className="relative flex min-h-0 flex-1">
        <div
          className="relative min-w-0 flex-1 overflow-hidden"
          onPointerMove={(event) => {
            if (event.pointerType !== "mouse") return;
            const box = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - box.left) / box.width;
            setEdge(x < EDGE ? "left" : x > 1 - EDGE ? "right" : null);
          }}
          onPointerLeave={() => setEdge(null)}
        >
          {asset?.kind === "photo" && (
            <ZoomableImage
              key={`image:${asset.id}`}
              liveVideoId={asset.liveVideoId}
              src={assetUrl(asset.id, "preview")}
              placeholder={assetUrl(asset.id, "thumbnail")}
              zoomMode={zoomMode}
              zoom={zoom}
              onZoom={setZoom}
              alt={t(asset.liveVideoId ? "live.photoAlt" : "photos.photoAlt", { date: date ?? "" })}
              onPrevious={goPrevious}
              onNext={goNext}
            />
          )}
          {asset?.kind === "video" && (
            <StageVideo key={`video:${asset.id}`} id={asset.id} onPrevious={goPrevious} onNext={goNext} />
          )}

          {previous && (
            <Button
              variant="secondary"
              className={`absolute top-1/2 left-3 size-12 -translate-y-1/2 rounded-full p-0 transition-opacity max-md:hidden ${
                edge === "left" ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
              aria-label={t("viewer.previous")}
              onClick={goPrevious}
            >
              <ChevronLeft className="size-6" aria-hidden />
            </Button>
          )}
          {next && (
            <Button
              variant="secondary"
              className={`absolute top-1/2 size-12 -translate-y-1/2 rounded-full p-0 transition-opacity max-md:hidden right-3 ${
                edge === "right" ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
              aria-label={t("viewer.next")}
              onClick={goNext}
            >
              <ChevronRight className="size-6" aria-hidden />
            </Button>
          )}

        </div>
          {showInfo && asset && <InfoPanel key={`info:${asset.id}`} asset={asset} />}
        </div>

        {/* The strip of nearby photos, with the photo being viewed always in the middle. */}
        {!full && (
          <nav aria-label={t("viewer.nearby")} className="relative h-[72px] shrink-0 overflow-hidden border-t border-border">
            <ul
              className="absolute top-1/2 left-1/2 flex"
              style={{ gap: THUMB_GAP, transform: `translate(${-(before * (THUMB + THUMB_GAP) + THUMB_CURRENT / 2)}px, -50%)` }}
            >
              {strip.map((item) => {
                const shown = assetAt(item);
                const current = key(item) === key(position);
                return (
                  <li key={key(item)} className={current ? "relative z-10" : ""}>
                    <button
                      type="button"
                      aria-current={current ? "true" : undefined}
                      aria-label={t("viewer.title")}
                      onClick={() => onMove(item)}
                      style={{ width: current ? THUMB_CURRENT : THUMB, height: 52 }}
                      className={`relative block overflow-hidden rounded-sm bg-surface-muted transition-[width] ${
                        current ? "ring-2 ring-accent" : "opacity-80 hover:opacity-100"
                      }`}
                    >
                      {shown && (
                        <img src={assetUrl(shown.id, "thumbnail")} alt="" width={THUMB} height={52} draggable={false} className="size-full object-cover" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      {menu && (
        <AssetMenu
          asset={menu.asset}
          view={view}
          point={menu.point}
          onInfo={() => setShowInfo(true)}
          onActed={(action) => action !== "favorite" && !(action === "unfavorite" && view !== "favorites") && onClose()}
          onClose={() => setMenu(null)}
        />
      )}
      {dialog?.kind === "trash" && (
        <TrashDialog
          count={1}
          onSubmit={async () => {
            await runAsync({ action: "trash", ids: [dialog.asset.id] });
            onClose();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "share" && (
        <ShareDialog name={detail?.originalName ?? t("viewer.thisItem")} target={{ assetId: dialog.asset.id }} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "purge" && (
        <PurgeDialog
          count={1}
          onSubmit={async (password) => {
            await runAsync({ action: "purge", ids: [dialog.asset.id], password });
            onClose();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </dialog>
  );
}
