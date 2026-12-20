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
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type { LibraryAction } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { assetUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { detailQuery, monthQuery } from "@/lib/queries";
import { type MonthInfo, neighbor, type Position } from "@/lib/timeline-layout";
import { useLibraryAction } from "@/lib/use-library-action";
import { AlbumPicker } from "./album-picker";
import { InfoPanel } from "./info-panel";
import type { LibraryView } from "./library";
import { ShareDialog } from "./share-dialog";
import { ZoomableImage } from "./zoomable-image";

type Props = {
  filter: string;
  view: LibraryView;
  position: Position;
  months: MonthInfo[];
  onMove: (position: Position) => void;
  onClose: () => void;
};

/** Berapa foto di kiri dan kanan yang tampil di deretan bawah. */
const STRIP_REACH = 26;
// Deretan thumbnail rapat seperti iCloud: irisan sempit, dan foto yang dilihat lebih lebar.
const THUMB = 28;
const THUMB_CURRENT = 48;
const THUMB_GAP = 2;
/** Bagian lebar area foto, dari tepi kiri atau kanan, tempat panah muncul. */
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

const iconButton = "px-0 text-accent hover:bg-accent-soft aria-pressed:bg-accent-soft";

export function PhotoViewer({ filter, view, position, months, onMove, onClose }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const element = useRef<HTMLDialogElement>(null);
  const downloadMenu = useId();
  const moreMenu = useId();
  const { run, runAsync } = useLibraryAction();
  const [dialog, setDialog] = useState<"album" | "purge" | "share" | null>(null);
  const [showInfo, setShowInfo] = useState(false);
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

  // Isi tiap bulan yang dibutuhkan deretan bawah dimuat sekaligus dan dipakai bersama timeline.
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
    // Nama tempat dicari server di latar belakang, jadi tanyakan lagi sebentar kemudian.
    refetchInterval: (query) =>
      query.state.data?.place === null && query.state.data.latitude !== null && query.state.dataUpdateCount < 5 ? 3000 : false,
  });

  const goPrevious = useCallback(() => previous && onMove(previous), [previous, onMove]);
  const goNext = useCallback(() => next && onMove(next), [next, onMove]);
  const leave = () => (full ? setFull(false) : onClose());

  const act = (action: LibraryAction) => {
    if (!asset) return;
    run({ action, ids: [asset.id] });
    // Item yang tetap ada di daftar ini tidak perlu menutup penampil.
    if (action !== "favorite" && !(action === "unfavorite" && view !== "favorites")) onClose();
  };

  useEffect(() => {
    element.current?.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, []);

  // Muat foto di kiri dan kanan lebih dulu supaya perpindahannya terasa langsung.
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
  // Tombol yang selalu terlihat di kanan atas, dan yang masuk ke menu "Lainnya".
  const main =
    asset &&
    (trash
      ? [
          { label: "actions.restore", icon: RotateCcw, onClick: () => act("restore") },
          { label: "actions.purge", icon: Trash2, onClick: () => setDialog("purge") },
        ]
      : [
          { label: "viewer.share", icon: Share2, onClick: () => setDialog("share") },
          {
            label: asset.isFavorite ? "actions.unfavorite" : "actions.favorite",
            icon: Heart,
            pressed: asset.isFavorite,
            className: asset.isFavorite ? "fill-fav text-fav" : "",
            onClick: () => act(asset.isFavorite ? "unfavorite" : "favorite"),
          },
        ]);
  const more =
    asset && !trash
      ? [
          { label: "actions.addToAlbum", icon: Images, onClick: () => setDialog("album") },
          asset.isArchived
            ? { label: "actions.unarchive", icon: ArchiveRestore, onClick: () => act("unarchive") }
            : { label: "actions.archive", icon: Archive, onClick: () => act("archive") },
        ]
      : [];
  const downloads = asset && [
    ...(asset.liveVideoId ? [{ file: "live-pair" as const, title: "viewer.dlLive", hint: "viewer.dlLiveHint" }] : []),
    {
      file: "original" as const,
      title: asset.liveVideoId ? "viewer.dlPhotoOnly" : asset.kind === "video" ? "viewer.dlVideoOriginal" : "viewer.dlOriginal",
      hint: "viewer.dlOriginalHint",
    },
    {
      file: "compatible" as const,
      title: asset.kind === "video" ? "viewer.dlCompatibleVideo" : "viewer.dlCompatible",
      hint: "viewer.dlCompatibleHint",
    },
  ];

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
        // Panah di dalam video dipakai untuk maju dan mundur.
        if (event.target instanceof HTMLVideoElement) return;
        if (event.key === "ArrowLeft") goPrevious();
        if (event.key === "ArrowRight") goNext();
        if (view === "trash") return;
        if (event.key.toLowerCase() === "f") act(asset?.isFavorite ? "unfavorite" : "favorite");
        if (event.key === "Delete") act("trash");
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none place-items-center overflow-hidden bg-transparent p-0 text-text backdrop:bg-black/60 open:grid"
    >
      <div
        className={`relative flex flex-col overflow-hidden bg-surface ${
          full
            ? "size-full"
            : "size-full border-border md:h-[min(860px,92dvh)] md:w-[min(1180px,94vw)] md:rounded-2xl md:border"
        }`}
      >
        {/* Mode penuh: bilah atas hanya muncul saat kursor di bagian atas. */}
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
              {asset && (
                <Button variant="ghost" className={iconButton} aria-label={t("viewer.download")} title={t("viewer.download")} popoverTarget={downloadMenu}>
                  <Download className="size-6" aria-hidden />
                </Button>
              )}
              {asset && !trash && (
                <Button variant="ghost" className={iconButton} aria-label={t("actions.trash")} title={t("actions.trash")} onClick={() => act("trash")}>
                  <Trash2 className="size-6" aria-hidden />
                </Button>
              )}
              {more.length > 0 && (
                <Button variant="ghost" className={iconButton} aria-label={t("viewer.more")} title={t("viewer.more")} popoverTarget={moreMenu}>
                  <Ellipsis className="size-6" aria-hidden />
                </Button>
              )}
            </div>
          </header>
        </div>

        {asset && (
          <div id={downloadMenu} popover="auto" className="panel fixed inset-auto top-[72px] right-6 m-0 w-72 rounded-xl p-1.5 text-text">
            {downloads?.map(({ file, title, hint }) => (
              <a
                key={file}
                href={assetUrl(asset.id, file)}
                download
                onClick={(event) => event.currentTarget.parentElement?.hidePopover()}
                className="flex flex-col rounded-lg px-3 py-2 hover:bg-surface-muted"
              >
                <span className="text-small font-semibold">{t(title)}</span>
                <span className="text-caption text-text-muted">{t(hint)}</span>
              </a>
            ))}
          </div>
        )}
        {more.length > 0 && (
          <div id={moreMenu} popover="auto" className="panel fixed inset-auto top-[72px] right-6 m-0 w-60 rounded-xl p-1.5 text-text">
            {more.map(({ label, icon: Icon, onClick }) => (
              <button
                key={label}
                type="button"
                onClick={(event) => {
                  event.currentTarget.parentElement?.hidePopover();
                  onClick();
                }}
                className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-small font-semibold hover:bg-surface-muted"
              >
                <Icon className="size-5 text-accent" aria-hidden />
                {t(label)}
              </button>
            ))}
          </div>
        )}

        <div
          className="relative min-h-0 flex-1 overflow-hidden"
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
              key={asset.id}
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
            <video
              key={asset.id}
              src={assetUrl(asset.id, "video")}
              poster={assetUrl(asset.id, "preview")}
              controls
              autoPlay
              playsInline
              className="absolute inset-0 m-auto max-h-full max-w-full"
            />
          )}

          {previous && (
            <Button
              variant="secondary"
              className={`absolute top-1/2 left-3 -translate-y-1/2 px-0 transition-opacity max-md:hidden ${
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
              className={`absolute top-1/2 -translate-y-1/2 px-0 transition-opacity max-md:hidden ${
                showInfo ? "right-[344px]" : "right-3"
              } ${edge === "right" || (showInfo && edge) ? "opacity-100" : "pointer-events-none opacity-0"}`}
              aria-label={t("viewer.next")}
              onClick={goNext}
            >
              <ChevronRight className="size-6" aria-hidden />
            </Button>
          )}

          {showInfo && asset && <InfoPanel key={asset.id} asset={asset} onChanged={onClose} />}
        </div>

        {/* Deretan foto di sekitarnya, foto yang sedang dilihat selalu di tengah. */}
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

      {asset && dialog === "album" && <AlbumPicker ids={[asset.id]} onClose={() => setDialog(null)} />}
      {asset && dialog === "share" && (
        <ShareDialog name={detail?.originalName ?? ""} target={{ assetId: asset.id }} onClose={() => setDialog(null)} />
      )}
      {asset && dialog === "purge" && (
        <ConfirmDialog
          title={t("actions.purge")}
          text={t("actions.purgeHint", { count: 1 })}
          action={t("actions.purge")}
          onSubmit={async () => {
            await runAsync({ action: "purge", ids: [asset.id] });
            onClose();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </dialog>
  );
}
