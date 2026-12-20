"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Ellipsis, File, Folder, FolderPlus, Link2, Search, Trash2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, Suspense, useEffect, useRef, useState } from "react";
import type { DriveNode } from "@nimbus/shared";
import { DrivePreview } from "@/components/nimbus/drive-preview";
import { DropOverlay } from "@/components/nimbus/drop-overlay";
import { FolderPicker } from "@/components/nimbus/folder-picker";
import { Loading, RowSkeleton } from "@/components/ui/status";
import { LoadError } from "@/components/nimbus/load-error";
import { ShareDialog } from "@/components/nimbus/share-dialog";
import { Page } from "@/components/nimbus/shell";
import { useSharedUploads } from "@/lib/shared-uploads";
import { useToast } from "@/components/nimbus/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, NameDialog } from "@/components/ui/dialogs";
import { Modal } from "@/components/ui/modal";
import { api, postJson, sendJson } from "@/lib/api";
import { formatInstant, formatSize } from "@/lib/format";
import { driveFolderQuery, driveTrashQuery } from "@/lib/queries";

type Action = "menu" | "preview" | "rename" | "move" | "share" | "purge";

export default function DrivePage() {
  return (
    <Suspense>
      <Drive />
    </Suspense>
  );
}

function Drive() {
  const t = useTranslations("drive");
  const common = useTranslations("common");
  const actions = useTranslations("actions");
  const locale = useLocale();
  const client = useQueryClient();
  const toast = useToast();
  const uploads = useSharedUploads();
  const params = useSearchParams();
  const folderId = params.get("folder");
  const inTrash = params.has("trash");

  const folder = useQuery({ ...driveFolderQuery(folderId), enabled: !inTrash });
  const trash = useQuery({ ...driveTrashQuery, enabled: inTrash });
  const { data: nodes, isError, refetch } = inTrash ? trash : { ...folder, data: folder.data?.nodes };
  const trail = folder.data?.trail ?? [];
  const [search, setSearch] = useState("");
  useEffect(() => setSearch(""), [folderId, inTrash]);
  const word = search.trim().toLowerCase();
  const shown = word ? nodes?.filter((node) => node.name.toLowerCase().includes(word)) : nodes;

  const fileInput = useRef<HTMLInputElement>(null);
  const [creating, setCreating] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const [active, setActive] = useState<{ node: DriveNode; action: Action } | null>(null);
  const close = () => setActive(null);

  const refresh = () => client.invalidateQueries({ queryKey: ["drive"] });
  const restore = (id: string) =>
    postJson(`/drive/nodes/${id}/restore`, {})
      .catch(() => toast({ text: common("failed"), kind: "danger" }))
      .finally(refresh);
  const remove = async ({ id, name }: DriveNode) => {
    close();
    try {
      await postJson(`/drive/nodes/${id}/trash`, {});
      toast({ text: t("removed", { name }), undo: () => void restore(id) });
    } catch {
      toast({ text: common("failed"), kind: "danger" });
    }
    await refresh();
  };

  const nodeLabel = (node: DriveNode) => (
    <>
      {node.isFolder ? (
        <Folder className="size-6 shrink-0 fill-accent/20 text-accent" aria-hidden />
      ) : (
        <File className="size-6 shrink-0 text-text-muted" aria-hidden />
      )}
      <span className="min-w-0">
        <span className="line-clamp-2 break-all">{node.name}</span>
        <span className="block text-caption font-normal text-text-muted tabular-nums md:hidden">
          {formatInstant(locale, node.updatedAt)}
          {!node.isFolder && `, ${formatSize(locale, node.size)}`}
        </span>
      </span>
    </>
  );
  const nodeStyle = "flex min-h-13 w-full items-center gap-3 py-2 text-left text-small font-semibold";

  return (
    <Page
      title={inTrash ? t("trash") : (trail.at(-1)?.name ?? t("root"))}
      actions={
        inTrash ? (
          <Button variant="danger-soft" disabled={!nodes?.length} onClick={() => setEmptying(true)}>
            {actions("emptyTrash")}
          </Button>
        ) : (
          <>
            <Button
              variant="ghost"
              className="px-0"
              aria-label={t("newFolder")}
              title={t("newFolder")}
              onClick={() => setCreating(true)}
            >
              <FolderPlus className="size-5" aria-hidden />
            </Button>
            <Button variant="primary" onClick={() => fileInput.current?.click()}>
              <Upload className="size-[18px]" aria-hidden />
              {t("upload")}
            </Button>
          </>
        )
      }
    >
      <div className="flex min-h-11 flex-wrap items-center gap-1 text-small font-semibold">
        <nav aria-label={t("root")} className="flex flex-1 flex-wrap items-center gap-1">
          <Link href="/drive" className="rounded-sm px-2 py-2 hover:bg-surface-muted">
            {t("root")}
          </Link>
          {!inTrash &&
            trail.map(({ id, name }) => (
              <Fragment key={id}>
                <ChevronRight className="size-4 text-text-muted" aria-hidden />
                <Link
                  href={`/drive?folder=${id}`}
                  className="max-w-48 truncate rounded-sm px-2 py-2 hover:bg-surface-muted"
                >
                  {name}
                </Link>
              </Fragment>
            ))}
        </nav>
        {!inTrash && (
          <Link
            href="/drive?trash"
            className="flex min-h-11 items-center gap-2 rounded-pill px-3 text-text-muted hover:bg-surface-muted"
          >
            <Trash2 className="size-4" aria-hidden />
            {t("trash")}
          </Link>
        )}
      </div>
      {inTrash && <p className="pb-2 text-small text-text-muted">{actions("trashHint")}</p>}
      {!!nodes?.length && (
        <label className="relative mb-3 block max-w-md">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-text-muted" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={200}
            placeholder={t("search")}
            className="min-h-11 w-full rounded-pill border border-border bg-surface pr-4 pl-10 text-small text-text placeholder:text-text-muted"
          />
        </label>
      )}

      {isError && !nodes ? (
        <LoadError onRetry={() => refetch()} />
      ) : !nodes ? (
        <Loading label={common("loading")} className="flex flex-col gap-3">
          {[0, 1, 2, 3, 4].map((index) => <RowSkeleton key={index} />)}
        </Loading>
      ) : nodes?.length === 0 ? (
        <div className="grid min-h-60 place-items-center rounded-lg border-2 border-dashed border-accent/35 p-8 text-center">
          {t(inTrash ? "emptyTrash" : "empty")}
        </div>
      ) : shown?.length === 0 ? (
        <p className="py-10 text-center text-small text-text-muted">{t("noMatch", { name: search.trim() })}</p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <table className="w-full text-small md:table-fixed">
            <thead className="text-left text-caption text-text-muted max-md:sr-only">
              <tr>
                <th className="px-4 py-2 font-semibold">{t("name")}</th>
                <th className="w-44 px-4 py-2 font-semibold max-md:hidden">{t("modified")}</th>
                <th className="w-28 px-4 py-2 font-semibold max-md:hidden">{t("size")}</th>
                <th className="w-28 px-4 py-2 font-semibold max-md:hidden">{t("access")}</th>
                <th className="w-14">
                  <span className="sr-only">{common("more")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown?.map((node) => (
                <tr key={node.id} className="border-border not-first:border-t hover:bg-accent/8">
                  <td className="pl-4 max-md:w-full">
                    {inTrash ? (
                      <span className={nodeStyle}>{nodeLabel(node)}</span>
                    ) : node.isFolder ? (
                      <Link href={`/drive?folder=${node.id}`} className={nodeStyle}>
                        {nodeLabel(node)}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className={nodeStyle}
                        onClick={() => setActive({ node, action: "preview" })}
                      >
                        {nodeLabel(node)}
                      </button>
                    )}
                  </td>
                  <td className="px-4 text-text-muted tabular-nums max-md:hidden">
                    {formatInstant(locale, node.updatedAt)}
                  </td>
                  <td className="px-4 text-text-muted tabular-nums max-md:hidden">
                    {node.isFolder ? t("folder") : formatSize(locale, node.size)}
                  </td>
                  <td className="px-4 max-md:hidden">
                    {node.shared ? (
                      <span className="inline-flex items-center gap-1 rounded-pill bg-share/16 px-2 py-0.5 text-caption font-semibold">
                        <Link2 className="size-4 text-share" aria-hidden />
                        {t("public")}
                      </span>
                    ) : (
                      <span className="text-text-muted">{t("private")}</span>
                    )}
                  </td>
                  <td className="w-14">
                    <Button
                      variant="ghost"
                      className="px-0"
                      aria-label={t("actions", { name: node.name })}
                      onClick={() => setActive({ node, action: "menu" })}
                    >
                      <Ellipsis className="size-5" aria-hidden />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {active?.action === "menu" && (
        <Modal title={active.node.name} onClose={close}>
          <div className="-mx-2 flex flex-col">
            {(inTrash
              ? [
                  { label: "restore", onClick: () => void restore(active.node.id).then(close) },
                  { label: "purge", onClick: () => setActive({ ...active, action: "purge" }) },
                ]
              : [
                  { label: "download", href: `/api/drive/nodes/${active.node.id}/file?download` },
                  { label: "share", onClick: () => setActive({ ...active, action: "share" }) },
                  { label: "rename", onClick: () => setActive({ ...active, action: "rename" }) },
                  { label: "move", onClick: () => setActive({ ...active, action: "move" }) },
                  { label: "remove", onClick: () => void remove(active.node) },
                ]
            ).map(({ label, ...target }) => {
              const style =
                "flex min-h-11 items-center rounded-sm px-3 text-left text-small font-semibold hover:bg-surface-muted";
              return "href" in target ? (
                <a key={label} href={target.href} download onClick={close} className={style}>
                  {t(label)}
                </a>
              ) : (
                <button key={label} type="button" onClick={target.onClick} className={style}>
                  {t(label)}
                </button>
              );
            })}
          </div>
        </Modal>
      )}
      {active?.action === "preview" && <DrivePreview node={active.node} onClose={close} />}
      {active?.action === "share" && (
        <ShareDialog name={active.node.name} target={{ nodeId: active.node.id }} onClose={close} />
      )}
      {active?.action === "rename" && (
        <NameDialog
          title={t("rename")}
          label={t("name")}
          action={common("save")}
          conflict={t("taken")}
          initial={active.node.name}
          onSubmit={(name) => sendJson("PATCH", `/drive/nodes/${active.node.id}`, { name }).then(refresh)}
          onClose={close}
        />
      )}
      {active?.action === "move" && (
        <FolderPicker
          node={active.node}
          onPick={(parentId) => sendJson("PATCH", `/drive/nodes/${active.node.id}`, { parentId }).then(refresh)}
          onClose={close}
        />
      )}
      {active?.action === "purge" && (
        <ConfirmDialog
          title={t("purge")}
          text={t("purgeHint", { name: active.node.name })}
          action={t("purge")}
          onSubmit={() => sendJson("DELETE", `/drive/nodes/${active.node.id}`).then(refresh)}
          onClose={close}
        />
      )}
      {creating && (
        <NameDialog
          title={t("newFolder")}
          label={t("folderName")}
          action={common("save")}
          conflict={t("taken")}
          onSubmit={(name) => postJson("/drive/folders", { name, parentId: folderId }).then(refresh)}
          onClose={() => setCreating(false)}
        />
      )}
      {emptying && (
        <ConfirmDialog
          title={actions("emptyTrash")}
          text={actions("emptyTrashHint")}
          action={actions("purge")}
          onSubmit={() => api<void>("/drive/trash", { method: "DELETE" }).then(refresh)}
          onClose={() => setEmptying(false)}
        />
      )}

      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          uploads.addToDrive([...(event.target.files ?? [])], folderId);
          event.target.value = "";
        }}
      />
      {!inTrash && <DropOverlay hint={t("dropHint")} onFiles={(files) => uploads.addToDrive(files, folderId)} />}
    </Page>
  );
}
