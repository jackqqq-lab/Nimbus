import {
  Archive,
  ArchiveRestore,
  Download,
  Heart,
  ImageMinus,
  Images,
  RotateCcw,
  Trash2,
  UserRoundX,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { downloadZip, sendJson } from "@/lib/api";
import { useLibraryAction } from "@/lib/use-library-action";
import { AlbumPicker } from "./album-picker";
import type { LibraryView } from "./library";
import { useToast } from "./toast";

type Props = {
  view: LibraryView;
  albumId?: string;
  personId?: string;
  ids: string[];
  onClear: () => void;
  onRefresh: () => void;
};

export function SelectionBar({ view, albumId, personId, ids, onClear, onRefresh }: Props) {
  const t = useTranslations();
  const toast = useToast();
  const { run, runAsync } = useLibraryAction();
  const [dialog, setDialog] = useState<"album" | "purge" | null>(null);

  const act = (action: Parameters<typeof run>[0]["action"]) => {
    run({ action, ids });
    onClear();
  };
  const separate = async (method: "DELETE" | "POST", path: string) => {
    await sendJson(method, path, { ids }).catch(() => toast({ text: t("common.failed") }));
    onClear();
    onRefresh();
  };

  const actions =
    view === "trash"
      ? [
          { label: "actions.restore", icon: RotateCcw, onClick: () => act("restore") },
          { label: "actions.purge", icon: Trash2, onClick: () => setDialog("purge") },
        ]
      : [
          { label: "actions.addToAlbum", icon: Images, onClick: () => setDialog("album") },
          albumId !== undefined && {
            label: "actions.removeFromAlbum",
            icon: ImageMinus,
            onClick: () => separate("DELETE", `/albums/${albumId}/assets`),
          },
          personId !== undefined && {
            label: "people.split",
            icon: UserRoundX,
            onClick: () => separate("POST", `/people/${personId}/split`),
          },
          view === "favorites"
            ? { label: "actions.unfavorite", icon: Heart, onClick: () => act("unfavorite") }
            : { label: "actions.favorite", icon: Heart, onClick: () => act("favorite") },
          view === "archive"
            ? { label: "actions.unarchive", icon: ArchiveRestore, onClick: () => act("unarchive") }
            : { label: "actions.archive", icon: Archive, onClick: () => act("archive") },
          { label: "actions.download", icon: Download, onClick: () => downloadZip(ids) },
          { label: "actions.trash", icon: Trash2, onClick: () => act("trash") },
        ].filter((action) => action !== false);

  return (
    <>
      <div
        role="toolbar"
        aria-label={t("select.count", { count: ids.length })}
        className="panel fixed bottom-[calc(84px+env(safe-area-inset-bottom))] left-1/2 z-30 flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center rounded-xl px-2 py-1 md:bottom-3"
      >
        <span className="px-2 text-small font-semibold tabular-nums">{t("select.count", { count: ids.length })}</span>
        {actions.map(({ label, icon: Icon, onClick }) => (
          <Button key={label} variant="ghost" className="px-0" aria-label={t(label)} title={t(label)} onClick={onClick}>
            <Icon className="size-5" aria-hidden />
          </Button>
        ))}
        <Button
          variant="ghost"
          className="px-0"
          aria-label={t("select.clear")}
          title={t("select.clear")}
          onClick={onClear}
        >
          <X className="size-5" aria-hidden />
        </Button>
      </div>

      {dialog === "album" && (
        <AlbumPicker
          ids={ids}
          onClose={() => {
            setDialog(null);
            onClear();
          }}
        />
      )}
      {dialog === "purge" && (
        <ConfirmDialog
          title={t("actions.purge")}
          text={t("actions.purgeHint", { count: ids.length })}
          action={t("actions.purge")}
          onSubmit={async () => {
            await runAsync({ action: "purge", ids });
            onClear();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
