import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Blend,
  Download,
  Ellipsis,
  Eye,
  EyeOff,
  Heart,
  ImageMinus,
  Images,
  RotateCcw,
  Share2,
  Trash2,
  Unlink,
  ListChecks,
  type LucideIcon,
  UserRoundX,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useReducer, useState } from "react";
import type { TimelineAsset } from "@nimbus/shared";
import { PurgeDialog, TrashDialog } from "@/components/ui/dialogs";
import { downloadZip, sendJson } from "@/lib/api";
import { detailQuery } from "@/lib/queries";
import { useLibraryAction } from "@/lib/use-library-action";
import { AlbumPicker } from "./album-picker";
import type { LibraryView } from "./library";
import { LiveLinkDialog, unlinkLive } from "./live-pairing";
import { type MenuItem, type Point, PopupMenu } from "./popup-menu";
import { ShareDialog } from "./share-dialog";
import { useToast } from "./toast";

type Props = {
  view: LibraryView;
  albumId?: string;
  personId?: string;
  ids: string[];
  onClear: () => void;
  onRefresh: () => void;
  /** The right-click point in select mode: opens the full menu there. */
  context: Point | null;
  onContextDone: () => void;
  onSelectAll: () => void;
};

type Dialog = "album" | "purge" | "share" | "live" | "trash" | null;
type Action = {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  /** Only for a single photo. */
  only?: boolean;
  /** Doesn't apply to hidden items. */
  hidden?: boolean;
  filled?: boolean;
};

/**
 * Actions for the selected photos, in the page header. Gray and disabled while nothing is selected,
 * blue and clickable once something is.
 */
export function SelectionActions({ view, albumId, personId, ids, onClear, onRefresh, context, onContextDone, onSelectAll }: Props) {
  const t = useTranslations();
  const client = useQueryClient();
  const toast = useToast();
  const { run, runAsync } = useLibraryAction();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [local, setMenu] = useState<Point | null>(null);
  const menu = context ?? local;
  const on = ids.length > 0;
  // The favorite status is read from the month data already loaded, and updated when that data changes.
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  useEffect(
    () =>
      client.getQueryCache().subscribe((event) => {
        // Only when the month data really changes, and outside other components' render.
        if (event.type === "updated" && event.action.type === "success" && event.query.queryKey[1] === "month") queueMicrotask(refresh);
      }),
    [client],
  );
  const known = new Map(client.getQueriesData<TimelineAsset[]>({ queryKey: ["timeline", "month"] }).flatMap(([, list]) => list ?? []).map((asset) => [asset.id, asset]));
  const chosen = ids.map((id) => known.get(id));
  const allFavorite = on && chosen.every((asset) => asset?.isFavorite);
  const anyHidden = view === "archive" || chosen.some((asset) => asset?.isArchived);
  const single = ids.length === 1 ? ids[0]! : null;
  const detail = useQuery({ ...detailQuery(single ?? ""), enabled: single !== null }).data;

  const act = (action: Parameters<typeof run>[0]["action"]) => {
    run({ action, ids });
    onClear();
  };
  const separate = async (method: "DELETE" | "POST", path: string) => {
    await sendJson(method, path, { ids }).catch(() => toast({ text: t("common.failed"), kind: "danger" }));
    onClear();
    onRefresh();
  };

  const main: Action[] =
    view === "trash"
      ? [
          { label: "actions.restore", icon: RotateCcw, onClick: () => act("restore") },
          { label: "actions.purge", icon: Trash2, onClick: () => setDialog("purge") },
        ]
      : [
          { label: "viewer.share", icon: Share2, only: true, hidden: true, onClick: () => setDialog("share") },
          allFavorite
            ? { label: "actions.unfavorite", icon: Heart, filled: true, onClick: () => act("unfavorite") }
            : { label: "actions.favorite", icon: Heart, hidden: true, onClick: () => act("favorite") },
          { label: "actions.download", icon: Download, onClick: () => downloadZip(ids) },
          { label: "actions.trash", icon: Trash2, onClick: () => setDialog("trash") },
        ];

  const close = () => (context ? onContextDone() : setMenu(null));
  const entry = (key: string, icon: MenuItem["icon"], onClick: () => void, shortcut?: string): MenuItem => ({
    label: t(key),
    icon,
    shortcut,
    onClick: () => {
      close();
      onClick();
    },
  });
  // The right-click menu puts the main actions above the advanced ones.
  const more: MenuItem[][] = [
    ...(context ? [main.filter((action) => !(action.only && !single) && !(action.hidden && anyHidden)).map((action) => entry(action.label, action.icon, action.onClick))] : []),
    [
      ...(anyHidden ? [] : [entry("actions.addToAlbum", Images, () => setDialog("album"))]),
      ...(albumId !== undefined ? [entry("actions.removeFromAlbum", ImageMinus, () => separate("DELETE", `/albums/${albumId}/assets`))] : []),
      ...(personId !== undefined ? [entry("people.split", UserRoundX, () => separate("POST", `/people/${personId}/split`))] : []),
      view === "archive"
        ? entry("actions.unarchive", Eye, () => act("unarchive"))
        : entry("actions.archive", EyeOff, () => act("archive")),
    ],
    ...(detail
      ? [
          [
            detail.liveVideoId
              ? entry("live.unlink", Unlink, async () => {
                  await unlinkLive(detail.id).catch(() => toast({ text: t("common.failed"), kind: "danger" }));
                  onClear();
                  onRefresh();
                })
              : entry(detail.kind === "photo" ? "live.link" : "live.linkVideo", Blend, () => setDialog("live")),
          ],
        ]
      : []),
    [entry("common.selectAll", ListChecks, onSelectAll, "Ctrl+A"), entry("select.clear", X, onClear, "Ctrl+D")],
  ];

  if (!on) return null;

  const button = "grid size-10 shrink-0 place-items-center rounded-pill transition enabled:text-accent enabled:hover:bg-accent-soft disabled:text-text-muted/50";

  return (
    <>
      <div role="toolbar" aria-label={t("select.count", { count: ids.length })} className="flex items-center">
        <span className="px-2 text-small font-semibold whitespace-nowrap tabular-nums max-md:hidden">
          {t("select.count", { count: ids.length })}
        </span>
        {main.filter((action) => !(action.hidden && anyHidden)).map(({ label, icon: Icon, onClick, only, filled }) => (
          <button
            key={label}
            type="button"
            disabled={only && !single}
            aria-label={t(label)}
            title={t(label)}
            onClick={onClick}
            className={button}
          >
            <Icon className={`size-5 ${filled ? "fill-fav text-fav" : ""}`} aria-hidden />
          </button>
        ))}
        {view !== "trash" && (
          <button
            type="button"
            aria-haspopup="menu"
            aria-label={t("common.more")}
            title={t("common.more")}
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              setMenu({ x: box.right - 208, y: box.bottom + 6 });
            }}
            className={button}
          >
            <Ellipsis className="size-5" aria-hidden />
          </button>
        )}
      </div>

      {menu && <PopupMenu point={menu} groups={more} onDismiss={close} />}
      {dialog === "album" && (
        <AlbumPicker
          ids={ids}
          onClose={() => {
            setDialog(null);
            onClear();
          }}
        />
      )}
      {dialog === "share" && single && (
        <ShareDialog name={detail?.originalName ?? t("viewer.thisItem")} target={{ assetId: single }} onClose={() => setDialog(null)} />
      )}
      {dialog === "live" && detail && (
        <LiveLinkDialog asset={detail} onDone={() => (onClear(), onRefresh())} onClose={() => setDialog(null)} />
      )}
      {dialog === "trash" && (
        <TrashDialog
          count={ids.length}
          onSubmit={async () => {
            await runAsync({ action: "trash", ids });
            onClear();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "purge" && (
        <PurgeDialog
          count={ids.length}
          onSubmit={async (password) => {
            await runAsync({ action: "purge", ids, password });
            onClear();
          }}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
