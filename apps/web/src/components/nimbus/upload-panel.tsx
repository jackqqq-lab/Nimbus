import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { Uploads } from "@/lib/uploads";

export function UploadPanel({ uploads }: { uploads: Uploads }) {
  const t = useTranslations();
  const { batch, active, finished } = uploads;
  if (!uploads.visible) return null;

  const percent = batch.totalBytes > 0 ? Math.min(100, (batch.sentBytes / batch.totalBytes) * 100) : 100;
  const summary = [
    batch.created > 0 && t("upload.new", { count: batch.created }),
    batch.duplicates > 0 && t("upload.duplicate", { count: batch.duplicates }),
    batch.skipped > 0 && t("upload.skipped", { count: batch.skipped }),
  ].filter(Boolean);

  return (
    <section
      aria-live="polite"
      className="glass fixed right-3 bottom-[max(12px,env(safe-area-inset-bottom))] left-3 z-30 rounded-xl p-4 md:right-auto md:left-24 md:w-80 lg:left-[260px]"
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <p className="text-small font-semibold tabular-nums">
          {active ? t("upload.progress", { done: finished, total: batch.total }) : t("upload.done")}
        </p>
        {!active && (
          <Button variant="ghost" className="px-0" aria-label={t("common.close")} onClick={uploads.dismiss}>
            <X className="size-[18px]" aria-hidden />
          </Button>
        )}
      </div>
      {active && (
        <div
          role="progressbar"
          aria-label={t("upload.progress", { done: finished, total: batch.total })}
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 overflow-hidden rounded-pill bg-border"
        >
          <div className="h-full origin-left bg-accent transition-transform" style={{ transform: `scaleX(${percent / 100})` }} />
        </div>
      )}
      {summary.length > 0 && <p className="mt-2 text-small text-text-muted">{summary.join(", ")}</p>}
      {batch.failed.length > 0 && !active && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded-sm bg-danger-soft pl-3 text-small text-danger-text">
          <span>{t("upload.failed", { count: batch.failed.length })}</span>
          <Button variant="ghost" onClick={uploads.retry}>
            {t("common.retry")}
          </Button>
        </div>
      )}
    </section>
  );
}
