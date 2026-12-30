"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import type { BackupSchedule } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { Segmented } from "@/components/ui/segmented";
import { CardSkeleton, Loading } from "@/components/ui/status";
import { PathPicker } from "./path-picker";
import { ApiError, api, postJson, sendJson } from "@/lib/api";
import { formatSize } from "@/lib/format";
import { backupQuery } from "@/lib/queries";

const SCHEDULES: BackupSchedule[] = ["off", "daily", "weekly"];

/** Optional copy of the photos, Drive and database to another drive. Nothing runs until a folder is chosen. */
export function BackupSettings() {
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const locale = useLocale();
  const format = useFormatter();
  const client = useQueryClient();
  const { data } = useQuery(backupQuery);
  const [choosing, setChoosing] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: backupQuery.queryKey });
  const save = useMutation({
    mutationFn: (body: { path: string | null; schedule: BackupSchedule }) => sendJson<void>("PUT", "/backup", body),
    onSuccess: refresh,
  });
  const run = useMutation({
    mutationFn: (verify: boolean) => sendJson<void>("POST", "/backup/run", { verify }),
    onSuccess: refresh,
  });

  if (!data)
    return (
      <Loading label={common("loading")}>
        <CardSkeleton lines={3} />
      </Loading>
    );
  const { settings, status, disk } = data;
  const size = (bytes: number) => formatSize(locale, bytes);
  const waiting = Boolean(settings.requestedAt && (!status.startedAt || settings.requestedAt > status.startedAt));
  const busy = status.running || waiting;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-small text-text-muted">{t("backupHint")}</p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-small font-semibold">{t("backupFolder")}</p>
          <p className="text-caption break-all">{settings.path ?? t("backupNone")}</p>
          {disk && <p className="text-caption text-text-muted">{t("backupDisk", { free: size(disk.free), total: size(disk.total) })}</p>}
        </div>
        <Button onClick={() => setChoosing(true)}>{settings.path ? t("backupChange") : t("backupChoose")}</Button>
      </div>
      {settings.path && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={t("backupSchedule")}
            value={settings.schedule}
            options={SCHEDULES.map((value) => ({ value, label: t(`backup_${value}`) }))}
            onChange={(schedule) => save.mutate({ path: settings.path, schedule })}
          />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy || run.isPending} title={t("backupVerifyHint")} onClick={() => run.mutate(true)}>
              {t("backupVerify")}
            </Button>
            <Button variant="primary" disabled={busy || run.isPending} onClick={() => run.mutate(false)}>
              {t("backupNow")}
            </Button>
          </div>
        </div>
      )}
      {settings.path && <p className="text-caption text-text-muted">{t("backupVerifyHint")}</p>}
      {save.isError && <ErrorText>{save.error instanceof ApiError && save.error.detail ? save.error.detail : common("failed")}</ErrorText>}
      {status.running && status.progress && (
        <p role="status" className="text-small tabular-nums">
          {status.progress.total
            ? t("backupRunning", { done: size(status.progress.done), total: size(status.progress.total) })
            : t("backupStarting")}
        </p>
      )}
      {!status.running && waiting && <p role="status" className="text-small">{t("backupWaiting")}</p>}
      {!status.running && status.finishedAt && (
        <p
          role="status"
          className={`rounded-sm px-3 py-2 text-small ${status.ok ? "bg-accent-soft text-accent-text" : "bg-danger-soft text-danger-text"}`}
        >
          {status.ok && status.verified
            ? t("backupVerified", {
                date: format.dateTime(new Date(status.finishedAt), { dateStyle: "medium", timeStyle: "short" }),
                files: status.files,
                repaired: status.repaired,
              })
            : status.ok
            ? t("backupOk", {
                date: format.dateTime(new Date(status.finishedAt), { dateStyle: "medium", timeStyle: "short" }),
                files: status.files,
                size: size(status.bytes),
                copied: status.copied,
              })
            : t("backupFailed", {
                date: format.dateTime(new Date(status.finishedAt), { dateStyle: "medium", timeStyle: "short" }),
                error: status.error ?? "",
              })}
        </p>
      )}
      {choosing && (
        <ChooseDialog
          current={settings.path}
          schedule={settings.schedule === "off" ? "daily" : settings.schedule}
          onClose={() => setChoosing(false)}
          onSaved={refresh}
        />
      )}
    </div>
  );
}

function ChooseDialog({
  current,
  schedule,
  onClose,
  onSaved,
}: {
  current: string | null;
  schedule: BackupSchedule;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const t = useTranslations();
  const [path, setPath] = useState(current ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    try {
      await sendJson<void>("PUT", "/backup", { path, schedule });
      await onSaved();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError && cause.detail ? cause.detail : t("common.failed"));
      setPending(false);
    }
  };

  return (
    <Modal title={t("settings.backupChooseTitle")} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-small text-text-muted">{t("settings.backupChooseHint")}</p>
        <PathPicker value={path} kinds={["folder"]} onChange={setPath} />
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={!path || pending}>
            {t("settings.backupSave")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
