import { Check, Heart, Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { memo, type RefObject, useState } from "react";
import type { TimelineAsset } from "@nimbus/shared";
import { assetUrl } from "@/lib/api";
import { formatDateTime, formatDuration } from "@/lib/format";
import { liveAutoplay } from "@/lib/preference";
import { useLibraryAction } from "@/lib/use-library-action";
import { useLivePress } from "@/lib/use-live-press";
import { AssetMenu } from "./asset-menu";
import type { Point } from "./popup-menu";
import type { LibraryView } from "./library";
import type { Position } from "@/lib/timeline-layout";
import { LiveBadge } from "./live-badge";
import { LiveVideo } from "./live-video";

export type SelectMode = "toggle" | "range";

type Props = {
  asset: TimelineAsset | undefined;
  view: LibraryView;
  selected: boolean;
  /** Some photos are selected: tapping on a touch screen selects instead of opening. */
  selecting: boolean;
  /** Small thumbnail: the badges and buttons are hidden so the photo stays visible. */
  compact: boolean;
  position: Position;
  /** The latest handlers from Timeline via a ref, so tiles aren't redrawn every time Timeline changes. */
  actions: RefObject<TileActions>;
};

export type TileActions = {
  /** Ctrl+click adds or removes one, Shift+click selects a range. */
  select: (position: Position, id: string, mode: SelectMode) => void;
  /** Click opens the viewer. `info` opens it with the info panel. */
  open: (position: Position, info?: boolean) => void;
  /** Right-click while something is selected: the menu for the whole selection. */
  selectionMenu: (id: string, point: Point) => void;
};

function PhotoTileBase({ asset, ...props }: Props) {
  if (!asset) return <div className="size-full rounded-thumb bg-surface-muted" />;
  return <LoadedTile asset={asset} {...props} />;
}

/** Only redrawn when its data changes: the grid holds hundreds of tiles. */
export const PhotoTile = memo(
  PhotoTileBase,
  (a, b) =>
    a.asset === b.asset &&
    a.selected === b.selected &&
    a.selecting === b.selecting &&
    a.compact === b.compact &&
    a.view === b.view &&
    a.position.month === b.position.month &&
    a.position.offset === b.position.offset,
);

function LoadedTile({ asset, view, selected, selecting, compact, position, actions }: Props & { asset: TimelineAsset }) {
  const onSelect = (mode: SelectMode) => actions.current.select(position, asset.id, mode);
  const onOpen = (info?: boolean) => actions.current.open(position, info);
  const onSelectionMenu = (point: Point) => actions.current.selectionMenu(asset.id, point);
  const t = useTranslations();
  const locale = useLocale();
  const autoplay = liveAutoplay.use() === "on";
  // A video is played as a preview the same way as a Live Photo.
  const live = useLivePress(asset.liveVideoId !== null || asset.kind === "video", { hover: true });
  const { run } = useLibraryAction();
  const [menu, setMenu] = useState<Point | null>(null);
  const canLike = view !== "trash" && !asset.isArchived;

  const date = formatDateTime(locale, asset.takenLocal);
  const alt = asset.liveVideoId
    ? t("live.photoAlt", { date })
    : t(asset.kind === "video" ? "photos.videoAlt" : "photos.photoAlt", { date });

  return (
    <div
      className="group relative size-full overflow-hidden rounded-thumb bg-surface-muted"
      {...live.handlers}
      onContextMenu={(event) => {
        event.preventDefault();
        const point = { x: event.clientX, y: event.clientY };
        if (selecting) onSelectionMenu(point);
        else setMenu(point);
      }}
    >
      <button
        type="button"
        onClick={(event) => {
          if (live.consumeHold()) return;
          // A plain click opens. Ctrl or Shift starts select mode, and in select mode a plain click selects too.
          if (event.shiftKey) return onSelect("range");
          if (event.ctrlKey || event.metaKey || selecting) return onSelect("toggle");
          onOpen();
        }}
        aria-pressed={selected}
        className="absolute inset-0 size-full select-none -outline-offset-2 [-webkit-touch-callout:none]"
      >
        {/* The thumbnail is already the right size and needs the login cookie, so it doesn't go through next/image. When selected, the photo shrinks. */}
        <span
          className={`absolute inset-0 block overflow-hidden rounded-thumb transition-transform duration-150 ${
            selected ? "scale-[0.86] ring-3 ring-accent" : ""
          }`}
        >
          <img
            src={assetUrl(asset.id, "thumbnail")}
            alt={alt}
            decoding="async"
            draggable={false}
            className="size-full object-contain"
          />
        </span>
      </button>

      {live.playing && <LiveVideo videoId={asset.liveVideoId ?? asset.id} fit="cover" onEnded={live.stop} />}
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
      {!compact && (
        <button
          type="button"
          role="checkbox"
          aria-checked={selected}
          aria-label={t("select.toggle", { name: alt })}
          onClick={() => onSelect("toggle")}
          className={`absolute top-0 right-0 grid size-9 place-items-center focus-visible:opacity-100 ${
            selected ? "" : "opacity-0 group-hover:opacity-100 max-md:opacity-100"
          }`}
        >
          <span
            className={`grid size-6 place-items-center rounded-full border-[1.5px] text-white ${
              selected ? "border-accent bg-accent" : "border-white/90 bg-black/30"
            }`}
          >
            <Check className="size-4" strokeWidth={3} aria-hidden />
          </span>
        </button>
      )}
      {canLike && !compact ? (
        <button
          type="button"
          aria-pressed={asset.isFavorite}
          aria-label={t(asset.isFavorite ? "actions.unfavorite" : "actions.favorite")}
          onClick={() => run({ action: asset.isFavorite ? "unfavorite" : "favorite", ids: [asset.id] })}
          className={`absolute bottom-0 left-0 grid size-9 place-items-center focus-visible:opacity-100 ${
            asset.isFavorite ? "" : "opacity-0 group-hover:opacity-100 max-md:opacity-100"
          }`}
        >
          <span className="grid size-6 place-items-center rounded-full bg-black/30">
            <Heart className={`size-4 ${asset.isFavorite ? "fill-fav text-fav" : "text-white"}`} aria-hidden />
          </span>
        </button>
      ) : (
        asset.isFavorite && (
          <span className="pointer-events-none absolute bottom-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-black/30">
            <Heart className="size-4 fill-fav text-fav" aria-hidden />
          </span>
        )
      )}
      {menu && (
        <AssetMenu
          asset={asset}
          view={view}
          point={menu}
          onInfo={() => onOpen(true)}
          onClose={() => setMenu(null)}
        />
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
