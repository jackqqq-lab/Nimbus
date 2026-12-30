"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { buttonStyle } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { api } from "@/lib/api";
import { formatSize } from "@/lib/format";
import { analysisQuery, healthQuery, importsQuery, refreshTimeline, statusQuery, storageJobQuery } from "@/lib/queries";
import type { Uploads } from "@/lib/uploads";
import { Spinner, ToastCard, useToast } from "./toast";
import { UploadPanel } from "./upload-panel";

/** Every process that is running, in the bottom-right corner. Empty, so invisible, when nothing is running. */
export function ProcessPopup({ uploads }: { uploads: Uploads }) {
  return (
    <>
      <WorkerDown />
      <UploadPanel uploads={uploads} />
      <Processing />
      <Analysis />
      <Import />
      <Moving />
    </>
  );
}

/** The worker does the processing, imports and backups. If it isn't running, nothing else says so. */
function WorkerDown() {
  const t = useTranslations("process");
  const health = useQuery(healthQuery).data;
  if (!health || health.worker) return null;
  return (
    <ToastCard kind="warning">
      {t("workerDown")}
    </ToastCard>
  );
}

function Processing() {
  const t = useTranslations("photos");
  const client = useQueryClient();
  const processing = useQuery(statusQuery).data?.processing ?? 0;
  // New photos appear in the gallery as soon as they finish processing, without waiting for all of them.
  useEffect(() => {
    refreshTimeline(client);
  }, [processing, client]);
  const [asking, setAsking] = useState(false);
  const stop = useMutation({
    mutationFn: () => api<void>("/assets/stop-processing", { method: "POST" }),
    onSuccess: () => client.invalidateQueries(),
  });
  if (processing === 0) return null;
  return (
    <ToastCard hideable icon={<Spinner />} progress={null} action={{ label: t("stop"), danger: true, onClick: () => setAsking(true) }}>
      {t("processing", { count: processing })}
      {asking && (
        <ConfirmDialog title={t("stop")} text={t("stopHint")} action={t("stop")} onSubmit={() => stop.mutateAsync()} onClose={() => setAsking(false)} />
      )}
    </ToastCard>
  );
}

/** A scan of fewer photos than this isn't worth a "finished" message; new photos arrive one by one. */
const WORTH_A_MESSAGE = 20;

function Analysis() {
  const t = useTranslations("process");
  const toast = useToast();
  const data = useQuery(analysisQuery).data;
  const run = useRef<{ busy: boolean; most: number; installed: boolean }>({ busy: false, most: 0, installed: false });

  const busy = !!data && (data.installing || (data.installed && data.done < data.total));
  useEffect(() => {
    if (!data) return;
    const before = run.current;
    if (busy) run.current = { busy: true, most: Math.max(before.most, data.total - data.done), installed: before.installed || data.installing };
    else if (before.busy) {
      run.current = { busy: false, most: 0, installed: false };
      if (data.installFailed) toast({ text: t("installFailed"), kind: "danger" });
      else if (data.installed && (before.installed || before.most >= WORTH_A_MESSAGE)) toast({ text: t("facesDone", { count: data.total }), kind: "success" });
    }
  }, [busy, data, t, toast]);

  if (data?.installing) {
    return (
      <ToastCard hideable icon={<Spinner />} progress={null}>
        {t("installing")}
      </ToastCard>
    );
  }
  if (!data?.installed || data.done >= data.total) return null;
  return (
    <ToastCard hideable icon={<Spinner />} progress={(data.done / data.total) * 100}>
      {t("faces", { done: data.done, total: data.total })}
    </ToastCard>
  );
}

function Import() {
  const t = useTranslations("process");
  const running = useQuery(importsQuery).data?.some((run) => run.status === "queued" || run.status === "running");
  if (!running) return null;
  return (
    <ToastCard hideable icon={<Spinner />} progress={null}>
      <span className="flex flex-wrap items-center justify-between gap-2">
        {t("import")}
        <Link href="/import" className={buttonStyle("soft")}>
          {t("open")}
        </Link>
      </span>
    </ToastCard>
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
    <ToastCard hideable icon={<Spinner />} progress={percent}>
      {text}
    </ToastCard>
  );
}
