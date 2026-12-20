"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Images,
  Info,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { LibraryAction } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { assetUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { monthQuery } from "@/lib/queries";
import { type MonthInfo, neighbor, type Position } from "@/lib/timeline-layout";
import { useLibraryAction } from "@/lib/use-library-action";
import { AlbumPicker } from "./album-picker";
import { InfoPanel } from "./info-panel";
import type { LibraryView } from "./library";
import { ZoomableImage } from "./zoomable-image";

type Props = {
  filter: string;
  view: LibraryView;
  position: Position;
  months: MonthInfo[];
  onMove: (position: Position) => void;
  onClose: () => void;
};

function useAssetAt(filter: string, position: Position | null) {
  const query = useQuery({ ...monthQuery(filter, position?.month ?? ""), enabled: position !== null });
  return position ? query.data?.[position.offset] : undefined;
}

export function PhotoViewer({ filter, view, position, months, onMove, onClose }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const element = useRef<HTMLDialogElement>(null);
  const downloadMenu = useId();
  const { run, runAsync } = useLibraryAction();
  const [dialog, setDialog] = useState<"album" | "purge" | null>(null);
  const [showInfo, setShowInfo] = useState(false);

  const previous = neighbor(months, position, -1);
  const next = neighbor(months, position, 1);
  const asset = useAssetAt(filter, position);
  const previousAsset = useAssetAt(filter, previous);
  const nextAsset = useAssetAt(filter, next);

  const goPrevious = useCallback(() => previous && onMove(previous), [previous, onMove]);
  const goNext = useCallback(() => next && onMove(next), [next, onMove]);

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
  useEffect(() => {
    for (const neighborAsset of [previousAsset, nextAsset]) {
      if (neighborAsset) new Image().src = assetUrl(neighborAsset.id, "preview");
    }
  }, [previousAsset, nextAsset]);

  return (
    <dialog
      ref={element}
      aria-label={t("viewer.title")}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={(event) => {
        // Panah di dalam video dipakai untuk maju dan mundur.
        if (event.target instanceof HTMLVideoElement) return;
        if (event.key === "ArrowLeft") goPrevious();
        if (event.key === "ArrowRight") goNext();
        if (view === "trash") return;
        if (event.key.toLowerCase() === "f") act(asset?.isFavorite ? "unfavorite" : "favorite");
        if (event.key === "Delete") act("trash");
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-viewer text-on-dark"
    >
      {asset?.kind === "photo" && (
        <ZoomableImage
          key={asset.id}
          liveVideoId={asset.liveVideoId}
          src={assetUrl(asset.id, "preview")}
          placeholder={assetUrl(asset.id, "thumbnail")}
          alt={t(asset.liveVideoId ? "live.photoAlt" : "photos.photoAlt", {
            date: formatDateTime(locale, asset.takenLocal),
          })}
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
          className="absolute inset-x-0 top-[76px] bottom-[76px] m-auto max-h-[calc(100%-152px)] max-w-full"
        />
      )}

      <div className="panel-dark absolute top-3 right-3 left-3 flex h-14 items-center gap-1 rounded-xl px-2">
        <Button variant="ghost" className="px-0 hover:bg-white/15" aria-label={t("common.close")} onClick={onClose}>
          <ArrowLeft className="size-6" aria-hidden />
        </Button>
        <p className="min-w-0 flex-1 truncate text-small font-semibold tabular-nums">
          {asset && formatDateTime(locale, asset.takenLocal)}
        </p>
        <Button
          variant="ghost"
          className="px-0 hover:bg-white/15 aria-pressed:bg-white/20"
          aria-label={t("viewer.info")}
          aria-pressed={showInfo}
          onClick={() => setShowInfo((shown) => !shown)}
        >
          <Info className="size-6" aria-hidden />
        </Button>
        {asset?.liveVideoId ? (
          <Button
            variant="ghost"
            className="px-0 hover:bg-white/15"
            aria-label={t("viewer.download")}
            popoverTarget={downloadMenu}
          >
            <Download className="size-6" aria-hidden />
          </Button>
        ) : (
          asset && (
            <a
              href={assetUrl(asset.id, "original")}
              download
              aria-label={t("viewer.download")}
              className="grid size-11 place-items-center rounded-pill transition hover:bg-white/15"
            >
              <Download className="size-6" aria-hidden />
            </a>
          )
        )}
      </div>

      {asset?.liveVideoId && (
        <div
          id={downloadMenu}
          popover="auto"
          className="panel-dark fixed inset-auto top-[76px] right-3 m-0 rounded-md p-1"
        >
          {(["original", "live-pair"] as const).map((file) => (
            <a
              key={file}
              href={assetUrl(asset.id, file)}
              download
              onClick={(event) => event.currentTarget.parentElement?.hidePopover()}
              className="flex min-h-11 items-center rounded-sm px-4 text-small font-semibold hover:bg-white/15"
            >
              {t(file === "original" ? "live.photoOnly" : "live.pair")}
            </a>
          ))}
        </div>
      )}

      {previous && (
        <Button
          variant="overlay"
          className="absolute top-1/2 left-3 -translate-y-1/2 px-0 max-md:hidden"
          aria-label={t("viewer.previous")}
          onClick={goPrevious}
        >
          <ChevronLeft className="size-6" aria-hidden />
        </Button>
      )}
      {next && (
        <Button
          variant="overlay"
          className={`absolute top-1/2 -translate-y-1/2 px-0 max-md:hidden ${showInfo ? "right-[344px]" : "right-3"}`}
          aria-label={t("viewer.next")}
          onClick={goNext}
        >
          <ChevronRight className="size-6" aria-hidden />
        </Button>
      )}

      {asset && (
        <div className="panel-dark absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center rounded-xl px-2">
          {(view === "trash"
            ? [
                { label: "actions.restore", icon: RotateCcw, onClick: () => act("restore") },
                { label: "actions.purge", icon: Trash2, onClick: () => setDialog("purge") },
              ]
            : [
                {
                  label: asset.isFavorite ? "actions.unfavorite" : "actions.favorite",
                  icon: Heart,
                  className: asset.isFavorite ? "fill-fav text-fav" : "",
                  onClick: () => act(asset.isFavorite ? "unfavorite" : "favorite"),
                },
                { label: "actions.addToAlbum", icon: Images, onClick: () => setDialog("album") },
                asset.isArchived
                  ? { label: "actions.unarchive", icon: ArchiveRestore, onClick: () => act("unarchive") }
                  : { label: "actions.archive", icon: Archive, onClick: () => act("archive") },
                { label: "actions.trash", icon: Trash2, onClick: () => act("trash") },
              ]
          ).map(({ label, icon: Icon, onClick, ...style }) => (
            <Button
              key={label}
              variant="ghost"
              className="px-0 hover:bg-white/15"
              aria-label={t(label)}
              title={t(label)}
              onClick={onClick}
            >
              <Icon className={`size-6 ${"className" in style ? style.className : ""}`} aria-hidden />
            </Button>
          ))}
        </div>
      )}
      {asset && dialog === "album" && <AlbumPicker ids={[asset.id]} onClose={() => setDialog(null)} />}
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

      {showInfo && asset && <InfoPanel key={asset.id} asset={asset} onChanged={onClose} />}
    </dialog>
  );
}
