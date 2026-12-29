"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { Suspense, useEffect, useRef, useState } from "react";
import { DropOverlay } from "@/components/nimbus/drop-overlay";
import { FilterChips } from "@/components/nimbus/filter-chips";
import { Library } from "@/components/nimbus/library";
import { useSharedUploads } from "@/lib/shared-uploads";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { api, assetUrl } from "@/lib/api";
import { localDate } from "@/lib/format";
import { useLibraryFilters } from "@/lib/library-filters";
import { memoriesQuery, refreshTimeline, statusQuery } from "@/lib/queries";
import { ACCEPTED_TYPES } from "@/lib/uploads";

export default function LibraryPage() {
  return (
    <Suspense>
      <LibraryScreen />
    </Suspense>
  );
}

function LibraryScreen() {
  const t = useTranslations();
  const filters = useLibraryFilters();
  const filtered = filters.query !== "";
  const uploads = useSharedUploads();
  const fileInput = useRef<HTMLInputElement>(null);
  const pick = () => fileInput.current?.click();

  return (
    <>
      <Library
        title={t("nav.library")}
        view="library"
        query={filters.query}
        empty={
          filtered ? (
            <p>{t("empty.search")}</p>
          ) : (
            <>
              <p>{t("photos.empty")}</p>
              <Button onClick={pick}>{t("photos.upload")}</Button>
            </>
          )
        }
        actions={
          <Button variant="primary" onClick={pick}>
            <Upload className="size-[18px]" aria-hidden />
            {t("photos.upload")}
          </Button>
        }
      >
        <FilterChips filters={filters} />
        <ProcessingStatus />
        {!filtered && <Memories onPick={(date) => filters.set({ from: date, to: date })} />}
      </Library>
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        accept={ACCEPTED_TYPES}
        onChange={(event) => {
          uploads.add([...(event.target.files ?? [])]);
          event.target.value = "";
        }}
      />
      <DropOverlay onFiles={uploads.add} />
    </>
  );
}

function ProcessingStatus() {
  const t = useTranslations();
  const client = useQueryClient();
  const status = useQuery(statusQuery).data;
  const [confirming, setConfirming] = useState(false);

  const processing = status?.processing;
  useEffect(() => {
    if (processing !== undefined) refreshTimeline(client);
  }, [processing, client]);

  const refresh = () => client.invalidateQueries({ queryKey: statusQuery.queryKey });
  const retry = useMutation({
    mutationFn: () => api<void>("/assets/retry-failed", { method: "POST" }),
    onSettled: refresh,
  });

  return (
    <>
      {status && status.failed > 0 && (
        <div
          role="alert"
          className="my-2 flex flex-wrap items-center gap-x-2 rounded-sm bg-danger-soft px-3 py-1 text-small text-danger-text"
        >
          <CircleAlert className="size-4" aria-hidden />
          <span className="flex-1">{t("photos.failed", { count: status.failed })}</span>
          <Button variant="ghost" disabled={retry.isPending} onClick={() => retry.mutate()}>
            {t("common.retry")}
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(true)}>
            {t("photos.deleteFailed")}
          </Button>
        </div>
      )}
      {confirming && (
        <ConfirmDialog
          title={t("photos.deleteFailed")}
          text={[
            t("photos.deleteFailedHint", { count: status?.failed ?? 0 }),
            status?.failedOnlyCopy ? t("photos.deleteFailedOnlyCopy", { count: status.failedOnlyCopy }) : "",
          ]
            .filter(Boolean)
            .join(" ")}
          action={t("actions.purge")}
          onSubmit={() => api<void>("/library/failed", { method: "DELETE" }).then(refresh)}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}

function Memories({ onPick }: { onPick: (date: string) => void }) {
  const t = useTranslations("photos");
  const today = localDate(new Date());
  const { data } = useQuery(memoriesQuery(today));
  if (!data?.length) return null;

  return (
    <section aria-label={t("memories")} className="pt-2">
      <h2 className="pb-2 text-subtitle font-semibold">{t("memories")}</h2>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {data.map(({ date, count, coverId }) => (
          <button
            key={date}
            type="button"
            onClick={() => onPick(date)}
            className="relative h-44 w-36 shrink-0 overflow-hidden rounded-lg bg-surface-muted text-left"
          >
            <img src={assetUrl(coverId, "thumbnail")} alt="" className="size-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/75 to-transparent p-3 pt-10 text-small font-bold text-on-dark">
              {t("yearsAgo", { count: Number(today.slice(0, 4)) - Number(date.slice(0, 4)) })}
              <span className="block text-caption font-semibold">{t("count", { count })}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
