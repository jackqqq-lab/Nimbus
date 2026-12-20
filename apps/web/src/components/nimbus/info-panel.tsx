import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import type { TimelineAsset } from "@nimbus/shared";
import { formatDuration, formatSize } from "@/lib/format";
import { detailQuery } from "@/lib/queries";
import { LivePairing } from "./live-pairing";

const formatExposure = (seconds: number) => (seconds < 1 ? `1/${Math.round(1 / seconds)} s` : `${seconds} s`);

export function InfoPanel({ asset, onChanged }: { asset: TimelineAsset; onChanged: () => void }) {
  const t = useTranslations("viewer");
  const locale = useLocale();
  const { data } = useQuery(detailQuery(asset.id));
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const coordinate = new Intl.NumberFormat(locale, { minimumFractionDigits: 5, maximumFractionDigits: 5 });

  const settings = data && [
    data.iso !== null && `ISO ${data.iso}`,
    data.aperture !== null && `f/${number.format(data.aperture)}`,
    data.exposure && formatExposure(data.exposure),
    data.focalLength !== null && `${number.format(data.focalLength)} mm`,
  ];

  const entries: [string, string | null | false | undefined][] = data
    ? [
        [t("file"), data.originalName],
        [t("dimensions"), data.width && data.height ? `${data.width} × ${data.height}` : null],
        [t("size"), formatSize(locale, data.size)],
        [t("duration"), data.duration !== null && formatDuration(data.duration)],
        [t("camera"), [data.make, data.model].filter(Boolean).join(" ")],
        [t("lens"), data.lens],
        [t("settings"), settings?.filter(Boolean).join(" · ")],
        [
          t("location"),
          data.latitude !== null &&
            data.longitude !== null &&
            `${coordinate.format(data.latitude)}; ${coordinate.format(data.longitude)}`,
        ],
      ]
    : [];

  return (
    <aside
      aria-label={t("info")}
      className="panel-dark absolute right-3 bottom-[76px] left-3 max-h-[45dvh] overflow-y-auto rounded-xl p-5 md:top-[76px] md:bottom-auto md:left-auto md:max-h-[calc(100%-152px)] md:w-80"
    >
      <dl className="flex flex-col gap-3 text-small">
        {entries.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt className="text-caption font-semibold text-on-dark-muted">{label}</dt>
                <dd className="break-words tabular-nums">{value}</dd>
              </div>
            ),
        )}
      </dl>
      <LivePairing asset={asset} onChanged={onChanged} />
    </aside>
  );
}
