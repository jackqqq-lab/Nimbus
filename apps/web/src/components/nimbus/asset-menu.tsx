"use client";

import {
  Eye,
  EyeOff,
  Copy,
  Download,
  Heart,
  Images,
  Info,
  Link2,
  Unlink,
  Blend,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { LibraryAction, TimelineAsset } from "@nimbus/shared";
import { PurgeDialog, TrashDialog } from "@/components/ui/dialogs";
import { Modal } from "@/components/ui/modal";
import { assetUrl } from "@/lib/api";
import { refreshTimeline } from "@/lib/queries";
import { useLibraryAction } from "@/lib/use-library-action";
import { AlbumPicker } from "./album-picker";
import { LiveLinkDialog, unlinkLive } from "./live-pairing";
import { type MenuItem, PopupMenu, type Point } from "./popup-menu";
import type { LibraryView } from "./library";
import { ShareDialog } from "./share-dialog";
import { useToast } from "./toast";

type Props = {
  asset: TimelineAsset;
  view: LibraryView;
  /** Where the menu sits on screen: the pointer for a right-click, or the corner of the "…" button. */
  point: Point;
  /** Bila ada, menu menampilkan "Info". */
  onInfo?: () => void;
  /** Called after an action that changes the photo, so the viewer can close itself. */
  onActed?: (action: LibraryAction | "live") => void;
  onClose: () => void;
};

type Dialog = "album" | "share" | "purge" | "download" | "live" | "trash" | null;

/** The image is copied as PNG, the only image format every browser's clipboard accepts. */
async function copyImage(id: string): Promise<void> {
  const png = (async () => {
    const bitmap = await createImageBitmap(await (await fetch(assetUrl(id, "preview"))).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    return canvas.convertToBlob({ type: "image/png" });
  })();
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
}

/** Download directly using the most compatible version (JPEG or MP4 H.264). */
export const compatibleUrl = (id: string) => assetUrl(id, "compatible");

/**
 * The action menu for one photo, shared by right-click, the "…" button in the grid, and the viewer.
 * Stays mounted while a dialog from one of its items is still open.
 */
export function AssetMenu({ asset, view, point, onInfo, onActed, onClose }: Props) {
  const t = useTranslations();
  const toast = useToast();
  const { run, runAsync } = useLibraryAction();
  const client = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [shown, setShown] = useState(true);

  const finish = () => {
    setShown(false);
    onClose();
  };
  const open = (next: Exclude<Dialog, null>) => {
    setShown(false);
    setDialog(next);
  };
  const act = (action: LibraryAction) => {
    run({ action, ids: [asset.id] });
    onActed?.(action);
    finish();
  };
  const copy = async () => {
    try {
      await copyImage(asset.id);
      toast({ text: t("viewer.copied"), kind: "success" });
    } catch {
      toast({ text: t("common.failed"), kind: "danger" });
    }
    finish();
  };
  const download = () => {
    const link = document.createElement("a");
    link.href = compatibleUrl(asset.id);
    link.download = "";
    link.click();
    finish();
  };

  const item = (key: string, icon: MenuItem["icon"], onClick: () => void, danger = false): MenuItem => ({
    label: t(key),
    icon,
    danger,
    onClick,
  });
  const unlink = async () => {
    await unlinkLive(asset.id).catch(() => toast({ text: t("common.failed"), kind: "danger" }));
    await refreshTimeline(client);
    onActed?.("live");
    finish();
  };

  const groups: MenuItem[][] =
    view === "trash"
      ? [
          [item("actions.restore", RotateCcw, () => act("restore"))],
          [item("actions.purge", Trash2, () => open("purge"), true)],
        ]
      : [
          ...(onInfo ? [[item("viewer.info", Info, () => (onInfo(), finish()))]] : []),
          // Hidden items can't be favorited, shared, or added to an album.
          ...(asset.isArchived
            ? []
            : [[item(asset.isFavorite ? "actions.unfavorite" : "actions.favorite", Heart, () => act(asset.isFavorite ? "unfavorite" : "favorite"))]]),
          [
            ...(asset.kind === "photo" ? [item("viewer.copy", Copy, copy)] : []),
            item("actions.download", Download, download),
            { label: t("viewer.moreDownloads"), onClick: () => open("download") },
          ],
          [
            ...(asset.isArchived
              ? []
              : [item("viewer.shareLink", Link2, () => open("share")), item("actions.addToAlbum", Images, () => open("album"))]),
            asset.liveVideoId
              ? item("live.unlink", Unlink, unlink)
              : item(asset.kind === "photo" ? "live.link" : "live.linkVideo", Blend, () => open("live")),
          ],
          [
            asset.isArchived ? item("actions.unarchive", Eye, () => act("unarchive")) : item("actions.archive", EyeOff, () => act("archive")),
            item("actions.trash", Trash2, () => open("trash"), true),
          ],
        ];

  return (
    <>
      {shown && <PopupMenu point={point} groups={groups} onDismiss={() => !dialog && onClose()} />}
      {dialog === "trash" && (
        <TrashDialog
          count={1}
          onSubmit={async () => {
            await runAsync({ action: "trash", ids: [asset.id] });
            onActed?.("trash");
          }}
          onClose={onClose}
        />
      )}
      {dialog === "live" && <LiveLinkDialog asset={asset} onDone={() => onActed?.("live")} onClose={onClose} />}
      {dialog === "album" && <AlbumPicker ids={[asset.id]} onClose={onClose} />}
      {dialog === "share" && <ShareDialog name={t("viewer.thisItem")} target={{ assetId: asset.id }} onClose={onClose} />}
      {dialog === "download" && <DownloadOptions asset={asset} onClose={onClose} />}
      {dialog === "purge" && (
        <PurgeDialog
          count={1}
          onSubmit={async (password) => {
            await runAsync({ action: "purge", ids: [asset.id], password });
            onActed?.("purge");
          }}
          onClose={onClose}
        />
      )}
    </>
  );
}

/** Every way to download one photo or video. */
export function DownloadOptions({ asset, onClose }: { asset: TimelineAsset; onClose: () => void }) {
  const t = useTranslations("viewer");
  const live = asset.liveVideoId !== null;
  const options = [
    ...(live ? [{ file: "live-pair" as const, title: "dlLive", hint: "dlLiveHint" }] : []),
    {
      file: "original" as const,
      title: live ? "dlPhotoOnly" : asset.kind === "video" ? "dlVideoOriginal" : "dlOriginal",
      hint: "dlOriginalHint",
    },
    {
      file: "compatible" as const,
      title: asset.kind === "video" ? "dlCompatibleVideo" : "dlCompatible",
      hint: "dlCompatibleHint",
    },
  ];
  return (
    <Modal title={t("moreDownloads")} onClose={onClose}>
      <div className="-mx-2 flex flex-col">
        {options.map(({ file, title, hint }) => (
          <a
            key={file}
            href={assetUrl(asset.id, file)}
            download
            onClick={onClose}
            className="flex flex-col rounded-lg px-3 py-2.5 hover:bg-surface-muted"
          >
            <span className="text-small font-semibold">{t(title)}</span>
            <span className="text-caption text-text-muted">{t(hint)}</span>
          </a>
        ))}
      </div>
    </Modal>
  );
}
