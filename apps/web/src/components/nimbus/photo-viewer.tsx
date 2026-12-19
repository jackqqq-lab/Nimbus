"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft, ChevronRight, Download, Info } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { assetUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { monthQuery } from "@/lib/queries";
import { type MonthInfo, neighbor, type Position } from "@/lib/timeline-layout";
import { InfoPanel } from "./info-panel";
import { ZoomableImage } from "./zoomable-image";

type Props = {
  position: Position;
  months: MonthInfo[];
  onMove: (position: Position) => void;
  onClose: () => void;
};

function useAssetAt(position: Position | null) {
  const query = useQuery({ ...monthQuery(position?.month ?? ""), enabled: position !== null });
  return position ? query.data?.[position.offset] : undefined;
}

export function PhotoViewer({ position, months, onMove, onClose }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const dialog = useRef<HTMLDialogElement>(null);
  const [showInfo, setShowInfo] = useState(false);

  const previous = neighbor(months, position, -1);
  const next = neighbor(months, position, 1);
  const asset = useAssetAt(position);
  const previousAsset = useAssetAt(previous);
  const nextAsset = useAssetAt(next);

  const goPrevious = useCallback(() => previous && onMove(previous), [previous, onMove]);
  const goNext = useCallback(() => next && onMove(next), [next, onMove]);

  useEffect(() => {
    dialog.current?.showModal();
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
      ref={dialog}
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
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-viewer text-on-dark"
    >
      {asset?.kind === "photo" && (
        <ZoomableImage
          key={asset.id}
          src={assetUrl(asset.id, "preview")}
          placeholder={assetUrl(asset.id, "thumbnail")}
          alt={t("photos.photoAlt", { date: formatDateTime(locale, asset.takenLocal) })}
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
          className="absolute inset-x-0 top-[76px] bottom-3 m-auto max-h-[calc(100%-88px)] max-w-full"
        />
      )}

      <div className="glass-dark absolute top-3 right-3 left-3 flex h-14 items-center gap-1 rounded-xl px-2">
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
        {asset && (
          <a
            href={assetUrl(asset.id, "original")}
            download
            aria-label={t("viewer.download")}
            className="grid size-11 place-items-center rounded-pill transition hover:bg-white/15"
          >
            <Download className="size-6" aria-hidden />
          </a>
        )}
      </div>

      {previous && (
        <Button
          variant="glass"
          className="absolute top-1/2 left-3 -translate-y-1/2 px-0 max-md:hidden"
          aria-label={t("viewer.previous")}
          onClick={goPrevious}
        >
          <ChevronLeft className="size-6" aria-hidden />
        </Button>
      )}
      {next && (
        <Button
          variant="glass"
          className={`absolute top-1/2 -translate-y-1/2 px-0 max-md:hidden ${showInfo ? "right-[344px]" : "right-3"}`}
          aria-label={t("viewer.next")}
          onClick={goNext}
        >
          <ChevronRight className="size-6" aria-hidden />
        </Button>
      )}

      {showInfo && asset && <InfoPanel id={asset.id} />}
    </dialog>
  );
}
