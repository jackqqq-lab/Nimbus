"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { LoaderCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import type { ReactNode } from "react";
import { Button, buttonStyle } from "@/components/ui/button";
import { api } from "@/lib/api";
import { formatSize } from "@/lib/format";
import { analysisQuery, importsQuery, refreshTimeline, statusQuery, storageJobQuery } from "@/lib/queries";
import type { Uploads } from "@/lib/uploads";
import { UploadPanel } from "./upload-panel";

/** Semua proses yang sedang berjalan, di pojok kanan bawah. Kosong, jadi tak terlihat, kalau tidak ada yang berjalan. */
export function ProcessPopup({ uploads }: { uploads: Uploads }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-3 bottom-[calc(144px+env(safe-area-inset-bottom))] z-30 flex w-[min(20rem,calc(100vw-24px))] flex-col gap-2 md:bottom-3"
    >
      <UploadPanel uploads={uploads} />
      <Processing />
      <Analysis />
      <Import />
      <Moving />
    </div>
  );
}

function Card({ children }: { children: ReactNode }) {
  return <section className="panel pointer-events-auto flex items-center gap-3 rounded-xl p-4 text-small font-semibold tabular-nums">{children}</section>;
}

function Processing() {
  const t = useTranslations("photos");
  const client = useQueryClient();
  const processing = useQuery(statusQuery).data?.processing ?? 0;
  // Foto baru muncul di galeri begitu selesai diproses, tanpa menunggu semuanya.
  useEffect(() => {
    refreshTimeline(client);
  }, [processing, client]);
  const stop = useMutation({
    mutationFn: () => api<void>("/assets/stop-processing", { method: "POST" }),
    onSuccess: () => client.invalidateQueries(),
  });
  if (processing === 0) return null;
  return (
    <Card>
      <LoaderCircle className="size-5 shrink-0 animate-spin text-accent" aria-hidden />
      <span className="flex-1">{t("processing", { count: processing })}</span>
      <Button variant="danger-soft" disabled={stop.isPending} onClick={() => stop.mutate()}>
        {t("stop")}
      </Button>
    </Card>
  );
}

function Analysis() {
  const t = useTranslations("process");
  const data = useQuery(analysisQuery).data;
  if (!data?.installed || data.done >= data.total) return null;
  const percent = (data.done / data.total) * 100;
  return (
    <Card>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex items-center gap-3">
          <LoaderCircle className="size-5 shrink-0 animate-spin text-accent" aria-hidden />
          {t("faces", { done: data.done, total: data.total })}
        </span>
        <div
          role="progressbar"
          aria-label={t("faces", { done: data.done, total: data.total })}
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 overflow-hidden rounded-pill bg-border"
        >
          <div className="h-full origin-left bg-accent transition-transform" style={{ transform: `scaleX(${percent / 100})` }} />
        </div>
      </div>
    </Card>
  );
}

function Import() {
  const t = useTranslations("process");
  const running = useQuery(importsQuery).data?.some((run) => run.status === "queued" || run.status === "running");
  if (!running) return null;
  return (
    <Card>
      <LoaderCircle className="size-5 shrink-0 animate-spin text-accent" aria-hidden />
      <span className="flex-1">{t("import")}</span>
      <Link href="/import" className={buttonStyle("soft")}>
        {t("open")}
      </Link>
    </Card>
  );
}

function Moving() {
  const t = useTranslations();
  const locale = useLocale();
  const job = useQuery(storageJobQuery).data;
  if (job?.phase !== "copying") return null;
  const percent = job.total > 0 ? Math.min(100, (job.copied / job.total) * 100) : 100;
  const text = t("process.move", {
    copied: formatSize(locale, job.copied),
    total: formatSize(locale, job.total),
  });
  return (
    <Card>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <span className="flex items-center gap-3">
          <LoaderCircle className="size-5 shrink-0 animate-spin text-accent" aria-hidden />
          {text}
        </span>
        <div
          role="progressbar"
          aria-label={text}
          aria-valuenow={Math.round(percent)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-1.5 overflow-hidden rounded-pill bg-border"
        >
          <div className="h-full origin-left bg-accent transition-transform" style={{ transform: `scaleX(${percent / 100})` }} />
        </div>
      </div>
    </Card>
  );
}
