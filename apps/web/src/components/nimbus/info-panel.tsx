import { useQuery } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import type { TimelineAsset } from "@nimbus/shared";
import { formatDuration, formatSize } from "@/lib/format";
import { detailQuery } from "@/lib/queries";

const formatExposure = (seconds: number) => (seconds < 1 ? `1/${Math.round(1 / seconds)} s` : `${seconds} s`);

export function InfoPanel({ asset }: { asset: TimelineAsset }) {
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
          data.place ||
            (data.latitude !== null &&
            data.longitude !== null &&
            `${coordinate.format(data.latitude)}; ${coordinate.format(data.longitude)}`),
        ],
      ]
    : [];

  return (
    <aside
      aria-label={t("info")}
      className="panel z-10 overflow-y-auto rounded-xl p-5 max-md:absolute max-md:inset-x-3 max-md:bottom-3 max-md:max-h-[45%] md:m-3 md:w-80 md:shrink-0"
    >
      <dl className="flex flex-col gap-3 text-small">
        {entries.map(
          ([label, value]) =>
            value && (
              <div key={label}>
                <dt className="text-caption font-semibold text-text-muted">{label}</dt>
                <dd className="break-words tabular-nums">{value}</dd>
              </div>
            ),
        )}
      </dl>
    </aside>
  );
}
