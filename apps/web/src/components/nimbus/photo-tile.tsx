import { Check, Heart, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { TimelineAsset } from "@nimbus/shared";
import { assetUrl } from "@/lib/api";
import { formatDateTime, formatDuration } from "@/lib/format";
import { liveAutoplay } from "@/lib/preference";
import { useLibraryAction } from "@/lib/use-library-action";
import { useLivePress } from "@/lib/use-live-press";
import { LiveBadge } from "./live-badge";
import { LiveVideo } from "./live-video";

type Props = {
  asset: TimelineAsset | undefined;
  selected: boolean;
  /** Mode pilih: klik di mana saja pada foto ikut memilih. */
  selecting: boolean;
  /** Thumbnail kecil: tanda dan tombolnya disembunyikan supaya fotonya tetap terlihat. */
  compact: boolean;
  /** Tombol suka muncul saat kursor di atas foto. Mati di Sampah. */
  canLike: boolean;
  onSelect: (extend: boolean) => void;
  onOpen: () => void;
};

export function PhotoTile({ asset, ...props }: Props) {
  if (!asset) return <div className="aspect-square rounded-thumb bg-surface-muted" />;
  return <LoadedTile asset={asset} {...props} />;
}

function LoadedTile({ asset, selected, selecting, compact, canLike, onSelect, onOpen }: Props & { asset: TimelineAsset }) {
  const t = useTranslations();
  const locale = useLocale();
  const autoplay = liveAutoplay.use() === "on";
  // Video diputar sebagai pratinjau dengan cara yang sama seperti Live Photo.
  const live = useLivePress(asset.liveVideoId !== null || asset.kind === "video", { hover: true });
  const { run } = useLibraryAction();

  const date = formatDateTime(locale, asset.takenLocal);
  const alt = asset.liveVideoId
    ? t("live.photoAlt", { date })
    : t(asset.kind === "video" ? "photos.videoAlt" : "photos.photoAlt", { date });

  return (
    <div className="group relative aspect-square overflow-hidden rounded-thumb bg-surface-muted" {...live.handlers}>
      <button
        type="button"
        onClick={(event) => {
          if (live.consumeHold()) return;
          if (selecting || event.shiftKey) onSelect(event.shiftKey);
          else onOpen();
        }}
        className="absolute inset-0 size-full select-none -outline-offset-2 [-webkit-touch-callout:none]"
      >
        {/* Thumbnail sudah berukuran pas dan butuh cookie login, jadi tidak lewat next/image. */}
        <img
          src={assetUrl(asset.id, "thumbnail")}
          alt={alt}
          decoding="async"
          draggable={false}
          className="size-full object-cover"
        />
      </button>

      {live.playing && <LiveVideo videoId={asset.liveVideoId ?? asset.id} fit="cover" onEnded={live.stop} />}
      {selected && (
        <span className="pointer-events-none absolute inset-0 rounded-thumb ring-3 ring-accent ring-inset" aria-hidden />
      )}
      {asset.liveVideoId && !compact && (
        <LiveBadge
          off={!autoplay}
          aria-label={t(autoplay ? "live.autoplayOn" : "live.autoplayOff")}
          aria-pressed={autoplay}
          onClick={() => {
            live.stop();
            liveAutoplay.set(autoplay ? "off" : "on");
          }}
          className="absolute top-0 left-0 p-1"
        />
      )}
      <button
        type="button"
        aria-pressed={selected}
        aria-label={t("select.toggle", { name: alt })}
        onClick={(event) => onSelect(event.shiftKey)}
        className={`absolute top-0 right-0 grid size-11 place-items-center focus-visible:opacity-100 ${
          selected || selecting ? "" : `opacity-0 group-hover:opacity-100 ${compact ? "" : "max-md:opacity-100"}`
        }`}
      >
        <span
          className={`grid size-6 place-items-center rounded-full border-2 border-on-dark ${
            selected ? "bg-accent text-accent-fg" : "bg-badge text-transparent"
          }`}
        >
          <Check className="size-4" strokeWidth={3} aria-hidden />
        </span>
      </button>
      {canLike && !compact ? (
        <button
          type="button"
          aria-pressed={asset.isFavorite}
          aria-label={t(asset.isFavorite ? "actions.unfavorite" : "actions.favorite")}
          onClick={() => run({ action: asset.isFavorite ? "unfavorite" : "favorite", ids: [asset.id] })}
          className={`absolute bottom-0 left-0 grid size-11 place-items-center text-on-dark focus-visible:opacity-100 ${
            asset.isFavorite ? "" : "opacity-0 group-hover:opacity-100 max-md:opacity-100"
          }`}
        >
          <Heart
            className={`size-5 drop-shadow ${asset.isFavorite ? "fill-fav text-fav" : ""}`}
            aria-hidden
          />
        </button>
      ) : (
        asset.isFavorite && (
          <Heart
            className="pointer-events-none absolute bottom-2 left-2 size-4 fill-fav text-fav drop-shadow"
            aria-hidden
          />
        )
      )}
      {asset.kind === "video" && !compact && (
        <span className="pointer-events-none absolute right-1 bottom-1 flex items-center gap-1 rounded-pill bg-badge px-2 py-0.5 text-caption font-semibold text-on-dark tabular-nums">
          <Video className="size-4" aria-hidden />
          {asset.duration !== null && formatDuration(asset.duration)}
        </span>
      )}
    </div>
  );
}
