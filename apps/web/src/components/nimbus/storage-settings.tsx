"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { ErrorText } from "@/components/ui/field";
import { CardSkeleton, Loading } from "@/components/ui/status";
import { Modal } from "@/components/ui/modal";
import { PathPicker } from "./path-picker";
import { ApiError, api, postJson } from "@/lib/api";
import { formatSize } from "@/lib/format";
import { storageJobQuery, storageLocationQuery } from "@/lib/queries";

/** One location for original photos, thumbnails, Drive, and backups, and moving it to another folder or drive. */
export function StorageSettings() {
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const locale = useLocale();
  const client = useQueryClient();
  const { data } = useQuery(storageLocationQuery);
  const job = useQuery(storageJobQuery).data;
  const [moving, setMoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const copying = job?.phase === "copying";
  const size = (bytes: number) => formatSize(locale, bytes);

  // The location, usage, and free space change as soon as the move finishes.
  const phase = job?.phase;
  useEffect(() => {
    if (phase === "done") {
      void client.invalidateQueries({ queryKey: ["storage"] });
      void client.invalidateQueries({ queryKey: ["timeline", "storage"] });
    }
  }, [phase, client]);

  const dismiss = useMutation({
    mutationFn: () => api<void>("/storage/job", { method: "DELETE" }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["storage", "job"] }),
  });

  if (!data)
    return (
      <Loading label={common("loading")}>
        <CardSkeleton lines={3} />
      </Loading>
    );
  const finished = job && (job.phase === "done" || job.phase === "failed") ? job : null;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-small text-text-muted">{t("storageHint")}</p>
      {finished && (
        <div
          role="status"
          className={`flex flex-wrap items-center justify-between gap-2 rounded-sm px-3 py-2 text-small ${finished.phase === "done" ? "bg-accent-soft text-accent-text" : "bg-danger-soft text-danger-text"}`}
        >
          <span>
            {finished.phase === "done"
              ? t("moveDone", { path: finished.target })
              : `${t("moveFailed", { error: finished.error ?? "" })} ${t("moveStayOld")}`}
          </span>
          <Button variant="ghost" onClick={() => dismiss.mutate()}>
            {t("dismiss")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-small font-semibold">{t("storageFolder")}</p>
          <p className="text-caption break-all">{data.path}</p>
          <p className="text-caption text-text-muted">
            {t("usage", { used: size(data.used), free: size(data.free), total: size(data.total) })}
          </p>
        </div>
        <Button disabled={copying} title={copying ? t("moveBusy") : undefined} onClick={() => setMoving(true)}>
          {t("move")}
        </Button>
      </div>
      {data.leftover && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm bg-surface-muted px-3 py-2 text-small">
          <span className="min-w-0 break-all">
            {t("leftover", { paths: data.leftover.paths.join(", "), size: size(data.leftover.size) })}
          </span>
          <Button variant="danger-soft" onClick={() => setDeleting(true)}>
            {t("deleteOld")}
          </Button>
        </div>
      )}
      <p className="text-caption text-text-muted">{t("base", { path: data.base })}</p>

      {moving && (
        <MoveDialog
          current={data.path}
          onClose={() => setMoving(false)}
          onStarted={() => client.invalidateQueries({ queryKey: ["storage", "job"] })}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t("deleteOldTitle")}
          text={t("deleteOldText", { paths: data.leftover?.paths.join(", ") ?? "" })}
          action={t("deleteOld")}
          onSubmit={async () => {
            await api<void>("/storage/old", { method: "DELETE" });
            await client.invalidateQueries({ queryKey: ["storage"] });
            await client.invalidateQueries({ queryKey: ["timeline", "storage"] });
          }}
          onClose={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

function MoveDialog({ current, onClose, onStarted }: { current: string; onClose: () => void; onStarted: () => Promise<unknown> }) {
  const t = useTranslations();
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    try {
      await postJson("/storage/move", { path });
      await onStarted();
      onClose();
    } catch (cause) {
      setError(cause instanceof ApiError && cause.detail ? cause.detail : t("common.failed"));
      setPending(false);
    }
  };

  return (
    <Modal title={t("settings.moveTitle")} onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-caption break-all text-text-muted">{current}</p>
        <p className="text-small text-text-muted">{t("settings.moveHint")}</p>
        <PathPicker value={path} kinds={["folder"]} onChange={setPath} />
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={!path || pending}>
            {t("settings.moveAction")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
