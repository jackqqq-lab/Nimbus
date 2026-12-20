"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Link2, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AlbumDownloadDialog } from "@/components/nimbus/album-download";
import { EditableName } from "@/components/nimbus/inline-name";
import { Library } from "@/components/nimbus/library";
import { ShareDialog } from "@/components/nimbus/share-dialog";
import { Button } from "@/components/ui/button";
import { AskDialog, ConfirmDialog } from "@/components/ui/dialogs";
import { sendJson } from "@/lib/api";
import { albumsQuery } from "@/lib/queries";

export default function AlbumPage() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const album = useQuery(albumsQuery).data?.find((item) => item.id === id);
  const [dialog, setDialog] = useState<"remove" | "share" | "download" | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);

  const name = album?.name ?? "";
  const refresh = () => client.invalidateQueries({ queryKey: albumsQuery.queryKey });
  const close = () => setDialog(null);

  return (
    <>
      <Library
        title={
          album ? (
            <EditableName value={name} label={t("albums.rename")} editing={renaming} onEditing={setRenaming} onCommit={setNewName} />
          ) : (
            ""
          )
        }
        back={{ href: "/albums", label: t("albums.back") }}
        view="library"
        albumId={id}
        empty={t("empty.album")}
        actions={
          album && (
            <div className="flex items-center">
              <Button
                variant="ghost"
                className="px-0 text-danger-text"
                aria-label={t("albums.remove")}
                title={t("albums.remove")}
                onClick={() => setDialog("remove")}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
              {album.count > 0 && (
                <Button
                  variant="ghost"
                  className="px-0"
                  aria-label={t("albums.download")}
                  title={t("albums.download")}
                  onClick={() => setDialog("download")}
                >
                  <Download className="size-5" aria-hidden />
                </Button>
              )}
              <Button
                variant="soft"
                className="max-md:px-0"
                aria-label={t("share.button")}
                onClick={() => setDialog("share")}
              >
                <Link2 className="size-[18px]" aria-hidden />
                <span className="max-md:hidden">{t("share.button")}</span>
              </Button>
            </div>
          )
        }
      />
      {newName && (
        <AskDialog
          title={t("albums.rename")}
          text={t("common.renameConfirm", { from: name, to: newName })}
          action={t("common.save")}
          onSubmit={() => sendJson("PATCH", `/albums/${id}`, { name: newName }).then(refresh)}
          onClose={() => setNewName(null)}
        />
      )}
      {dialog === "remove" && (
        <ConfirmDialog
          title={t("albums.remove")}
          text={t("albums.removeHint")}
          action={t("albums.remove")}
          onSubmit={async () => {
            await sendJson("DELETE", `/albums/${id}`);
            router.replace("/albums");
            await refresh();
          }}
          onClose={close}
        />
      )}
      {dialog === "download" && <AlbumDownloadDialog id={id} onClose={close} />}
      {dialog === "share" && <ShareDialog name={name} target={{ albumId: id }} onClose={close} />}
    </>
  );
}
