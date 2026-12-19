import { Video } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { TimelineAsset } from "@nimbus/shared";
import { assetUrl } from "@/lib/api";
import { formatDateTime, formatDuration } from "@/lib/format";

export function PhotoTile({ asset, onOpen }: { asset: TimelineAsset | undefined; onOpen: () => void }) {
  const t = useTranslations("photos");
  const locale = useLocale();
  if (!asset) return <div className="aspect-square rounded-thumb bg-surface-muted" />;

  const date = formatDateTime(locale, asset.takenLocal);
  return (
    <button type="button" onClick={onOpen} className="relative aspect-square overflow-hidden rounded-thumb bg-surface-muted">
      {/* Thumbnail sudah berukuran pas dan butuh cookie login, jadi tidak lewat next/image. */}
      <img
        src={assetUrl(asset.id, "thumbnail")}
        alt={asset.kind === "video" ? t("videoAlt", { date }) : t("photoAlt", { date })}
        decoding="async"
        draggable={false}
        className="size-full object-cover"
      />
      {asset.kind === "video" && (
        <span className="absolute right-1 bottom-1 flex items-center gap-1 rounded-pill bg-black/60 px-2 py-0.5 text-caption font-semibold text-on-dark tabular-nums">
          <Video className="size-4" aria-hidden />
          {asset.duration !== null && formatDuration(asset.duration)}
        </span>
      )}
    </button>
  );
}
