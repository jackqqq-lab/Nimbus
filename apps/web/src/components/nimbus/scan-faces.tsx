"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ScanFace } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { analysisQuery } from "@/lib/queries";
import { Spinner, useToast } from "./toast";

/** Shown until the face models are installed. One click downloads them; scanning then runs by itself in the background. */
export function ScanFaces() {
  const t = useTranslations("people");
  const client = useQueryClient();
  const toast = useToast();
  const { data } = useQuery(analysisQuery);
  const start = useMutation({
    mutationFn: () => api<void>("/people/scan", { method: "POST" }),
    onSuccess: () => {
      toast({ text: t("scanStarted"), kind: "info" });
      return client.invalidateQueries({ queryKey: analysisQuery.queryKey });
    },
    onError: () => toast({ text: t("scanFailed"), kind: "danger" }),
  });
  if (!data || data.installed) return null;

  const busy = data.installing || start.isPending;
  return (
    <div className="my-2 flex flex-wrap items-center justify-between gap-3 rounded-sm bg-accent-soft px-3 py-3 text-small">
      <p className="min-w-0 flex-1 basis-64">{data.installFailed && !busy ? t("scanDownloadFailed") : t("scanExplain")}</p>
      <Button variant="primary" disabled={busy} onClick={() => start.mutate()}>
        {busy ? <Spinner /> : <ScanFace className="size-5" aria-hidden />}
        {busy ? t("scanDownloading") : data.installFailed ? t("scanRetry") : t("scan")}
      </Button>
    </div>
  );
}
