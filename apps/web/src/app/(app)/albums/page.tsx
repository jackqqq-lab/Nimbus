"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Ellipsis, FolderOpen, Images, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import type { Album } from "@nimbus/shared";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlbumDownloadDialog } from "@/components/nimbus/album-download";
import { EditableName } from "@/components/nimbus/inline-name";
import { LoadError } from "@/components/nimbus/load-error";
import { type MenuItem, type Point, PopupMenu } from "@/components/nimbus/popup-menu";
import { ShareDialog } from "@/components/nimbus/share-dialog";
import { Page } from "@/components/nimbus/shell";
import { Button } from "@/components/ui/button";
import { AskDialog, ConfirmDialog, NameDialog } from "@/components/ui/dialogs";
import { EmptyState, Loading, TileCardSkeleton } from "@/components/ui/status";
import { assetUrl, postJson, sendJson } from "@/lib/api";
import { albumsQuery } from "@/lib/queries";

export default function AlbumsPage() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const albums = useQuery(albumsQuery);
  const [creating, setCreating] = useState(false);

  return (
    <Page
      title={t("nav.albums")}
      actions={
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus className="size-[18px]" aria-hidden />
          {t("albums.create")}
        </Button>
      }
    >
      {albums.isError && !albums.data && <LoadError onRetry={() => albums.refetch()} />}
      {albums.data?.length === 0 && (
        <EmptyState icon={Images} title={t("empty.titles.albums")}>
          {t("albums.empty")}
        </EmptyState>
      )}
      <div className="grid grid-cols-2 gap-4 pt-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {albums.isPending && (
          <Loading label={t("common.loading")} className="contents">
            {Array.from({ length: 10 }, (_, index) => <TileCardSkeleton key={index} />)}
          </Loading>
        )}
        {albums.data?.map((album) => <AlbumCard key={album.id} album={album} />)}
      </div>
      {creating && (
        <NameDialog
          title={t("albums.create")}
          label={t("albums.name")}
          action={t("common.save")}
          onSubmit={async (name) => {
            const { id } = await postJson<{ id: string }>("/albums", { name });
            await client.invalidateQueries({ queryKey: albumsQuery.queryKey });
            router.push(`/albums/${id}`);
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </Page>
  );
}

function AlbumCard({ album: { id, name, count, coverId } }: { album: Album }) {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const [menu, setMenu] = useState<Point | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"remove" | "share" | "download" | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: albumsQuery.queryKey });

  const entry = (label: string, icon: MenuItem["icon"], onClick: () => void, danger = false): MenuItem => ({
    label,
    icon,
    danger,
    onClick: () => {
      setMenu(null);
      onClick();
    },
  });
  const groups: MenuItem[][] = [
    [entry(t("albums.open"), FolderOpen, () => router.push(`/albums/${id}`)), entry(t("albums.rename"), Pencil, () => setRenaming(true))],
    [
      ...(count > 0 ? [entry(t("albums.download"), Download, () => setDialog("download"))] : []),
      entry(t("albums.share"), Link2, () => setDialog("share")),
    ],
    [entry(t("albums.remove"), Trash2, () => setDialog("remove"), true)],
  ];

  const corner = "grid size-8 place-items-center rounded-full bg-badge text-on-dark hover:brightness-125";
  const dangerCorner = "grid size-8 place-items-center rounded-full bg-danger text-accent-fg hover:brightness-110";

  return (
    <div
      className="group relative min-w-0 rounded-xl p-2 transition hover:bg-surface-muted"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <Link href={`/albums/${id}`} className="grid aspect-square place-items-center overflow-hidden rounded-xl bg-surface-muted shadow-float">
        {coverId ? (
          <img src={assetUrl(coverId, "thumbnail")} alt="" loading="lazy" className="size-full object-cover" />
        ) : (
          <Images className="size-12 text-text-muted" aria-hidden />
        )}
      </Link>
      <div className="absolute top-3.5 right-3.5 flex gap-1 opacity-0 transition focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
        <button type="button" className={dangerCorner} aria-label={t("albums.remove")} title={t("albums.remove")} onClick={() => setDialog("remove")}>
          <Trash2 className="size-4" aria-hidden />
        </button>
        <button
          type="button"
          className={corner}
          aria-haspopup="menu"
          aria-label={t("albums.actions", { name })}
          title={t("common.more")}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            setMenu({ x: box.left, y: box.bottom + 4 });
          }}
        >
          <Ellipsis className="size-4" aria-hidden />
        </button>
      </div>
      <div className="px-1 pt-2 text-small font-semibold">
        <EditableName value={name} label={t("albums.rename")} editing={renaming} onEditing={setRenaming} onCommit={setNewName} />
        <p className="text-caption font-normal text-text-muted tabular-nums">{t("albums.count", { count })}</p>
      </div>

      {newName && (
        <AskDialog
          title={t("albums.rename")}
          text={t("common.renameConfirm", { from: name, to: newName })}
          action={t("common.save")}
          conflict={t("common.failed")}
          onSubmit={() => sendJson("PATCH", `/albums/${id}`, { name: newName }).then(refresh)}
          onClose={() => setNewName(null)}
        />
      )}
      {menu && <PopupMenu point={menu} groups={groups} onDismiss={() => setMenu(null)} />}
      {dialog === "download" && <AlbumDownloadDialog id={id} onClose={() => setDialog(null)} />}
      {dialog === "share" && <ShareDialog name={name} target={{ albumId: id }} onClose={() => setDialog(null)} />}
      {dialog === "remove" && (
        <ConfirmDialog
          title={t("albums.remove")}
          text={t("albums.removeHint")}
          action={t("albums.remove")}
          onSubmit={() => sendJson("DELETE", `/albums/${id}`).then(refresh)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
