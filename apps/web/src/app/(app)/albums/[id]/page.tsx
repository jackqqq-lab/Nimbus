"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Link2, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Library } from "@/components/nimbus/library";
import { ShareDialog } from "@/components/nimbus/share-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, NameDialog } from "@/components/ui/dialogs";
import { sendJson } from "@/lib/api";
import { albumsQuery } from "@/lib/queries";

export default function AlbumPage() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const album = useQuery(albumsQuery).data?.find((item) => item.id === id);
  const [dialog, setDialog] = useState<"rename" | "remove" | "share" | null>(null);

  const name = album?.name ?? "";
  const refresh = () => client.invalidateQueries({ queryKey: albumsQuery.queryKey });
  const close = () => setDialog(null);

  return (
    <>
      <Library
        title={name}
        view="all"
        albumId={id}
        empty={t("empty.album")}
        actions={
          album && (
            <div className="flex items-center">
              <Button
                variant="ghost"
                className="px-0"
                aria-label={t("albums.rename")}
                title={t("albums.rename")}
                onClick={() => setDialog("rename")}
              >
                <Pencil className="size-5" aria-hidden />
              </Button>
              <Button
                variant="ghost"
                className="px-0"
                aria-label={t("albums.remove")}
                title={t("albums.remove")}
                onClick={() => setDialog("remove")}
              >
                <Trash2 className="size-5" aria-hidden />
              </Button>
              {album.count > 0 && (
                <a
                  href={`/api/albums/${id}/zip`}
                  download
                  aria-label={t("actions.download")}
                  title={t("actions.download")}
                  className="grid size-11 place-items-center rounded-pill hover:bg-surface-muted"
                >
                  <Download className="size-5" aria-hidden />
                </a>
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
      {dialog === "rename" && (
        <NameDialog
          title={t("albums.rename")}
          label={t("albums.name")}
          action={t("common.save")}
          initial={name}
          onSubmit={(next) => sendJson("PATCH", `/albums/${id}`, { name: next }).then(refresh)}
          onClose={close}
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
      {dialog === "share" && <ShareDialog name={name} target={{ albumId: id }} onClose={close} />}
    </>
  );
}
