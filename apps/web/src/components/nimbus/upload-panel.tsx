import { useTranslations } from "next-intl";
import { DURATION, Spinner, ToastCard } from "./toast";
import type { Uploads } from "@/lib/uploads";

/** The upload card in `ProcessPopup`. */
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
    <ToastCard
      hideable={active}
      kind={!active && batch.failed.length > 0 ? "warning" : !active ? "success" : "info"}
      icon={active ? <Spinner /> : undefined}
      progress={active ? percent : undefined}
      onClose={active ? undefined : uploads.dismiss}
      countdown={!active && batch.failed.length === 0 ? { ms: DURATION.success, onDone: uploads.dismiss } : undefined}
      action={!active && batch.failed.length > 0 ? { label: t("common.retry"), onClick: uploads.retry } : undefined}
    >
      <p className="tabular-nums">{active ? t("upload.progress", { done: finished, total: batch.total }) : t("upload.done")}</p>
      {summary.length > 0 && <p className="font-normal text-text-muted">{summary.join(", ")}</p>}
      {batch.failed.length > 0 && !active && <p className="font-normal">{t("upload.failed", { count: batch.failed.length })}</p>}
    </ToastCard>
  );
}
