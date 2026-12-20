import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { NameDialog } from "@/components/ui/dialogs";
import { Modal } from "@/components/ui/modal";
import { postJson } from "@/lib/api";
import { albumsQuery, refreshTimeline } from "@/lib/queries";
import { useToast } from "./toast";

export function AlbumPicker({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const t = useTranslations();
  const client = useQueryClient();
  const toast = useToast();
  const albums = useQuery(albumsQuery);
  const [creating, setCreating] = useState(false);

  const addTo = async (id: string, name: string) => {
    await postJson(`/albums/${id}/assets`, { ids });
    await refreshTimeline(client);
    toast({ text: t("actions.doneAlbum", { name, kind: "success" }) });
  };

  if (creating) {
    return (
      <NameDialog
        title={t("albums.create")}
        label={t("albums.name")}
        action={t("common.save")}
        onSubmit={async (name) => addTo((await postJson<{ id: string }>("/albums", { name })).id, name)}
        onClose={onClose}
      />
    );
  }
  return (
    <Modal title={t("actions.addToAlbum")} onClose={onClose}>
      <ul className="-mx-2 flex max-h-[50dvh] flex-col overflow-y-auto">
        {albums.data?.map(({ id, name, count }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() =>
                addTo(id, name)
                  .catch(() => toast({ text: t("common.failed"), kind: "danger" }))
                  .finally(onClose)
              }
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-sm px-3 text-left text-small font-semibold hover:bg-surface-muted"
            >
              <span className="truncate">{name}</span>
              <span className="shrink-0 font-normal text-text-muted tabular-nums">{t("albums.count", { count })}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="flex justify-between gap-2">
        <Button onClick={() => setCreating(true)}>
          <Plus className="size-[18px]" aria-hidden />
          {t("albums.create")}
        </Button>
        <Button onClick={onClose}>{t("common.cancel")}</Button>
      </div>
    </Modal>
  );
}
