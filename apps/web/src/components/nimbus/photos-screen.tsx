"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Image as ImageIcon, LoaderCircle, LogOut, Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { daysQuery, meQuery, refreshTimeline, statusQuery } from "@/lib/queries";
import { ACCEPTED_TYPES, useUploads } from "@/lib/uploads";
import { DropOverlay } from "./drop-overlay";
import { LoadError } from "./load-error";
import { Logo } from "./logo";
import { Timeline } from "./timeline";
import { UploadPanel } from "./upload-panel";

export function PhotosScreen() {
  const router = useRouter();
  const me = useQuery(meQuery);
  const loggedOut = me.data ? !me.data.user : false;

  useEffect(() => {
    if (loggedOut) router.replace("/login");
  }, [loggedOut, router]);

  if (me.isError && !me.data) return <LoadError onRetry={() => me.refetch()} />;
  return me.data?.user ? <Library /> : null;
}

function Library() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const uploads = useUploads();

  const days = useQuery(daysQuery);
  const total = days.data?.reduce((sum, day) => sum + day.count, 0) ?? 0;

  const status = useQuery(statusQuery).data;
  const processing = status?.processing;
  useEffect(() => {
    if (processing !== undefined) refreshTimeline(client);
  }, [processing, client]);

  const retry = useMutation({
    mutationFn: () => api<void>("/assets/retry-failed", { method: "POST" }),
    onSettled: () => client.invalidateQueries({ queryKey: statusQuery.queryKey }),
  });

  const logout = useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      client.clear();
      router.replace("/login");
    },
  });

  const logoutButton = (className: string, label: string) => (
    <Button variant="ghost" className={className} aria-label={t("auth.logout")} onClick={() => logout.mutate()}>
      <LogOut className="size-5" aria-hidden />
      <span className={label}>{t("auth.logout")}</span>
    </Button>
  );

  return (
    <>
      <nav
        aria-label={t("nav.main")}
        className="glass fixed inset-y-3 left-3 z-20 hidden w-[72px] flex-col gap-1 rounded-xl p-3 md:flex lg:w-[236px]"
      >
        <div className="mb-4 flex items-center gap-2 px-1 lg:px-2">
          <Logo className="size-9" />
          <span className="hidden text-subtitle font-bold tracking-[-0.045em] lg:inline">Nimbus</span>
        </div>
        <p className="hidden px-3 text-caption font-bold tracking-[0.08em] text-text-muted uppercase lg:block">{t("nav.photos")}</p>
        <a
          href="/"
          aria-current="page"
          aria-label={t("nav.library")}
          className="flex min-h-11 items-center justify-center gap-3 rounded-sm bg-accent/14 px-3 text-small font-medium text-accent-text lg:justify-start"
        >
          <ImageIcon className="size-5" aria-hidden />
          <span className="hidden lg:inline">{t("nav.library")}</span>
        </a>
        {logoutButton("mt-auto px-3 lg:justify-start", "hidden lg:inline")}
      </nav>

      <header className="glass fixed top-3 right-3 left-3 z-20 flex h-[68px] items-center gap-3 rounded-xl px-4 md:left-24 lg:left-[260px]">
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-title font-extrabold tracking-tight">{t("nav.library")}</h1>
          <p className="truncate text-caption font-semibold text-text-muted tabular-nums">{t("photos.count", { count: total })}</p>
        </div>
        {logoutButton("px-0 md:hidden", "hidden")}
        <Button variant="primary" onClick={() => fileInput.current?.click()}>
          <Upload className="size-[18px]" aria-hidden />
          {t("photos.upload")}
        </Button>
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
      </header>

      <main className="px-3 pt-[92px] pb-32 md:pl-24 lg:pr-[76px] lg:pl-[260px]">
        {status && status.processing > 0 && (
          <p role="status" className="flex items-center gap-2 py-2 text-small text-text-muted tabular-nums">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            {t("photos.processing", { count: status.processing })}
          </p>
        )}
        {status && status.failed > 0 && (
          <div role="alert" className="my-2 flex flex-wrap items-center gap-2 rounded-sm bg-danger-soft px-3 py-1 text-small text-danger-text">
            <CircleAlert className="size-4" aria-hidden />
            <span className="flex-1">{t("photos.failed", { count: status.failed })}</span>
            <Button variant="ghost" disabled={retry.isPending} onClick={() => retry.mutate()}>
              {t("common.retry")}
            </Button>
          </div>
        )}

        {days.isError && !days.data ? (
          <LoadError onRetry={() => days.refetch()} />
        ) : days.data && total === 0 && !status?.processing ? (
          <div className="grid min-h-[60dvh] place-content-center justify-items-center gap-4 text-center">
            <ImageIcon className="size-12 text-text-muted" aria-hidden />
            <p className="max-w-sm">{t("photos.empty")}</p>
            <Button onClick={() => fileInput.current?.click()}>{t("photos.upload")}</Button>
          </div>
        ) : (
          <Timeline days={days.data ?? []} />
        )}
      </main>

      <DropOverlay onFiles={uploads.add} />
      <UploadPanel uploads={uploads} />
    </>
  );
}
