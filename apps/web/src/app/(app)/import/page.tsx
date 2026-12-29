"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import type { IcloudState, ImportRun, Storage } from "@nimbus/shared";
import { PathPicker } from "@/components/nimbus/path-picker";
import { Page } from "@/components/nimbus/shell";
import { CardSkeleton, Loading, Skeleton } from "@/components/ui/status";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { useToast } from "@/components/nimbus/toast";
import { Button } from "@/components/ui/button";
import { Checkbox, ErrorText, Field, Input } from "@/components/ui/field";
import { ApiError, postJson, sendJson } from "@/lib/api";
import { formatInstant, formatSize } from "@/lib/format";
import { icloudQuery, importsQuery, refreshTimeline, statusQuery, storageQuery } from "@/lib/queries";

export default function ImportPage() {
  const t = useTranslations("nav");
  const common = useTranslations("common");
  const icloud = useQuery(icloudQuery).data;
  const storage = useQuery(storageQuery).data;
  return (
    <Page title={t("import")}>
      <div className="grid items-start gap-4 pt-2 xl:grid-cols-2">
        {icloud ? <Icloud state={icloud} /> : <Loading label={common("loading")}><CardSkeleton lines={4} /></Loading>}
        <FolderImport watchFolder={icloud?.watchFolder} />
        <Runs />
        {storage ? <StorageMeter storage={storage} /> : <Loading label={common("loading")}><CardSkeleton lines={2} /></Loading>}
      </div>
    </Page>
  );
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface p-5">
    <h2 className="text-subtitle font-semibold">{title}</h2>
    {children}
  </section>
);

const Code = ({ children }: { children: string }) => (
  <code className="block rounded-sm bg-surface-muted px-3 py-2 font-mono text-caption break-all">{children}</code>
);

function useStartImport() {
  const t = useTranslations();
  const client = useQueryClient();
  const start = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => postJson<void>(path, body ?? {}),
    onSettled: () => client.invalidateQueries({ queryKey: importsQuery.queryKey }),
  });
  const status = start.error instanceof ApiError ? start.error.status : null;
  const error = start.error && t(status === 409 ? "import.busy" : status === 400 ? "import.invalid" : "common.failed");
  return { start, error };
}

function Icloud({ state }: { state: IcloudState }) {
  const t = useTranslations("import");
  const client = useQueryClient();
  const toast = useToast();
  const { start, error } = useStartImport();
  const save = useMutation({
    mutationFn: (body: { username: string; enabled: boolean }) => sendJson<void>("PUT", "/imports/icloud", body),
    onSuccess: () => client.invalidateQueries({ queryKey: icloudQuery.queryKey }),
  });
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    save.mutate({ username: String(form.get("username")), enabled: form.has("enabled") });
  };
  const { loginCommand } = state;

  return (
    <Card title={t("icloud")}>
      <p className="text-small text-text-muted">{t("icloudHint")}</p>
      {!state.installed && (
        <p className="rounded-sm bg-accent-soft px-3 py-2 text-small">
          {t("notInstalled")}{" "}
          <a
            href="https://github.com/icloud-photos-downloader/icloud_photos_downloader/releases"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-accent-text underline"
          >
            {t("install")}
          </a>
        </p>
      )}
      <form key={String(state.enabled)} onSubmit={submit} className="flex flex-col gap-3">
        <Field label={t("email")}>
          <Input name="username" type="email" required defaultValue={state.username} autoComplete="off" />
        </Field>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Checkbox name="enabled" label={t("hourly")} defaultChecked={state.enabled} />
          <Button type="submit" disabled={save.isPending}>
            {t("saveFirst")}
          </Button>
        </div>
      </form>
      {save.isError && <ErrorText>{t("invalid")}</ErrorText>}
      {loginCommand && (
        <>
          <p className="text-small">{t("login")}</p>
          <Code>{loginCommand}</Code>
          {error && <ErrorText>{error}</ErrorText>}
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() =>
                navigator.clipboard.writeText(loginCommand).then(
                  () => toast({ text: t("copied"), kind: "success" }),
                  () => {},
                )
              }
            >
              {t("copy")}
            </Button>
            <Button
              variant="primary"
              disabled={!state.installed || start.isPending}
              onClick={() => start.mutate({ path: "/imports/icloud" })}
            >
              {t("run")}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}

function FolderImport({ watchFolder }: { watchFolder: string | undefined }) {
  const t = useTranslations("import");
  const { start, error } = useStartImport();
  const [path, setPath] = useState("");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    start.mutate({ path: "/imports/folder", body: { path } });
  };
  return (
    <Card title={t("folder")}>
      <p className="text-small text-text-muted">{t("folderHint")}</p>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <PathPicker value={path} kinds={["folder", "zip"]} onChange={setPath} />
        {error && <ErrorText>{error}</ErrorText>}
        <Button type="submit" variant="success" className="self-start" disabled={!path || start.isPending}>
          {t("start")}
        </Button>
      </form>
      {watchFolder && (
        <div className="flex flex-col gap-2 border-t border-border pt-4">
          <h3 className="text-small font-semibold">{t("watch")}</h3>
          <p className="text-small text-text-muted">{t("watchHint")}</p>
          <Code>{watchFolder}</Code>
        </div>
      )}
    </Card>
  );
}

function Runs() {
  const t = useTranslations("import");
  const photos = useTranslations("photos");
  const common = useTranslations("common");
  const locale = useLocale();
  const client = useQueryClient();
  const toast = useToast();
  const runs = useQuery(importsQuery).data;
  const hourly = useQuery(icloudQuery).data?.enabled;
  const cancel = useMutation({
    mutationFn: (run: ImportRun) => postJson<void>(`/imports/${run.id}/cancel`, {}),
    onSuccess: (_, run) => toast({ text: t(run.source === "icloud" && hourly ? "cancelHourly" : "cancelDone"), kind: "success" }),
    onSettled: () => {
      client.invalidateQueries({ queryKey: importsQuery.queryKey });
      client.invalidateQueries({ queryKey: icloudQuery.queryKey });
    },
  });
  const processing = useQuery(statusQuery).data?.processing;
  const [asking, setAsking] = useState<ImportRun | null>(null);

  const imported = runs?.reduce((sum, run) => sum + run.created, 0);
  useEffect(() => {
    if (imported === undefined) return;
    client.invalidateQueries({ queryKey: statusQuery.queryKey });
    refreshTimeline(client);
  }, [imported, client]);

  return (
    <Card title={t("runs")}>
      {processing ? (
        <p role="status" className="text-small text-text-muted tabular-nums">
          {photos("processing", { count: processing })}
        </p>
      ) : null}
      {!runs && (
        <Loading label={common("loading")} className="flex flex-col gap-3">
          {[0, 1, 2].map((index) => (
            <div key={index} className="flex flex-col gap-2">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </Loading>
      )}
      {runs?.length === 0 && <p className="text-small text-text-muted">{t("noRuns")}</p>}
      <ul className="flex max-h-96 flex-col divide-y divide-border overflow-y-auto pr-3">
        {runs?.map((run) => (
          <li key={run.id} className="flex flex-col gap-1 py-3 text-small first:pt-0">
            <p className="flex justify-between gap-3 font-semibold">
              <span className="min-w-0 break-all">{run.path ?? t("icloud")}</span>
              <span className={`shrink-0 ${run.status === "failed" ? "text-danger-text" : ""}`}>{t(run.status)}</span>
            </p>
            <p className="text-text-muted tabular-nums">
              {t("result", { created: run.created, duplicates: run.duplicates, failed: run.failed })}
            </p>
            {run.error && <p className="text-danger-text">{run.error}</p>}
            <p className="text-caption text-text-muted tabular-nums">{formatInstant(locale, run.createdAt)}</p>
            {(run.status === "queued" || run.status === "running") && (
              <Button variant="danger" className="self-start" disabled={cancel.isPending} onClick={() => setAsking(run)}>
                {t("cancel")}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {asking && (
        <ConfirmDialog
          title={t("cancelTitle")}
          text={t("cancelHint")}
          action={t("cancel")}
          onSubmit={() => cancel.mutateAsync(asking)}
          onClose={() => setAsking(null)}
        />
      )}
    </Card>
  );
}

const SEGMENTS = [
  { key: "photos", color: "bg-accent" },
  { key: "videos", color: "bg-accent/75" },
  { key: "drive", color: "bg-accent/50" },
  { key: "trash", color: "bg-text-muted" },
] as const;

function StorageMeter({ storage }: { storage: Storage }) {
  const t = useTranslations("import");
  const locale = useLocale();
  const used = SEGMENTS.reduce((sum, { key }) => sum + storage[key], 0);
  return (
    <Card title={t("storage")}>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-pill bg-border" aria-hidden>
        {used > 0 &&
          SEGMENTS.map(({ key, color }) => (
            <div key={key} className={color} style={{ width: `${(storage[key] / used) * 100}%` }} />
          ))}
      </div>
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
      <p className="text-small text-text-muted tabular-nums">
        {t("free", { free: formatSize(locale, storage.diskFree), total: formatSize(locale, storage.diskTotal), drive: storage.diskName })}
      </p>
    </Card>
  );
}
