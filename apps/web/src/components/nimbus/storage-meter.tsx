import { useLocale, useTranslations } from "next-intl";
import type { Storage } from "@nimbus/shared";
import { formatSize } from "@/lib/format";

const SEGMENTS = [
  { key: "photos", color: "bg-photos" },
  { key: "videos", color: "bg-album" },
  { key: "drive", color: "bg-drive" },
  { key: "trash", color: "bg-text-muted" },
] as const;

/** Isi disk Nimbus. `detailed` menambah rincian tiap jenis. */
export function StorageMeter({ storage, detailed = false }: { storage: Storage; detailed?: boolean }) {
  const t = useTranslations("import");
  const locale = useLocale();
  const used = SEGMENTS.reduce((sum, { key }) => sum + storage[key], 0);

  return (
    <>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-pill bg-border" aria-hidden>
        {used > 0 &&
          SEGMENTS.map(({ key, color }) => (
            <div key={key} className={color} style={{ width: `${(storage[key] / used) * 100}%` }} />
          ))}
      </div>
      {detailed && (
        <dl className="grid grid-cols-2 gap-3 text-small sm:grid-cols-4">
          {SEGMENTS.map(({ key, color }) => (
            <div key={key}>
              <dt className="flex items-center gap-2 text-text-muted">
                <span className={`size-2 rounded-full ${color}`} aria-hidden />
                {t(key)}
              </dt>
              <dd className="font-semibold tabular-nums">{formatSize(locale, storage[key])}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className={`text-text-muted tabular-nums ${detailed ? "text-small" : "text-caption font-semibold"}`}>
        {t("free", { free: formatSize(locale, storage.diskFree), total: formatSize(locale, storage.diskTotal), drive: storage.diskName })}
      </p>
    </>
  );
}
