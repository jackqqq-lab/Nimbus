import { ArrowLeft, Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import type { DriveNode } from "@nimbus/shared";
import { Button } from "@/components/ui/button";

const TYPES = {
  image: /\.(jpe?g|png|gif|webp|avif)$/i,
  video: /\.(mp4|webm|m4v)$/i,
  audio: /\.(mp3|m4a|wav)$/i,
  page: /\.(pdf|txt|md|csv|json|log|xml|ya?ml|ini|js|ts|css|html|py|sql|srt)$/i,
};

export function DrivePreview({ node, onClose }: { node: DriveNode; onClose: () => void }) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  const url = `/api/drive/nodes/${node.id}/file`;
  const type = (Object.keys(TYPES) as (keyof typeof TYPES)[]).find((key) => TYPES[key].test(node.name));
  const fit = "absolute inset-x-0 top-[76px] bottom-3 m-auto max-h-[calc(100%-88px)] max-w-full";

  return (
    <dialog
      ref={dialog}
      aria-label={node.name}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden bg-viewer text-on-dark"
    >
      {type === "image" && <img src={url} alt={node.name} className={fit} />}
      {type === "video" && <video src={url} controls autoPlay playsInline className={fit} />}
      {type === "audio" && <audio src={url} controls className={fit} />}
      {type === "page" && (
        <iframe
          src={url}
          title={node.name}
          className="absolute inset-x-3 top-[76px] h-[calc(100%-88px)] w-[calc(100%-24px)] rounded-md bg-white scheme-light"
        />
      )}
      {!type && <p className="grid h-full place-content-center p-6 text-center">{t("drive.noPreview")}</p>}
      <div className="panel-dark absolute top-3 right-3 left-3 flex h-14 items-center gap-1 rounded-xl px-2">
        <Button variant="ghost" className="px-0 hover:bg-white/15" aria-label={t("common.close")} onClick={onClose}>
          <ArrowLeft className="size-6" aria-hidden />
        </Button>
        <p className="min-w-0 flex-1 truncate text-small font-semibold">{node.name}</p>
        <a
          href={`${url}?download`}
          download
          aria-label={t("drive.download")}
          className="grid size-11 place-items-center rounded-pill transition hover:bg-white/15"
        >
          <Download className="size-6" aria-hidden />
        </a>
      </div>
    </dialog>
  );
}
