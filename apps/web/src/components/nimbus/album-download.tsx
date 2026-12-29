import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";

/** What an album download contains. */
export function AlbumDownloadDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const t = useTranslations("albums");
  const options = [
    { href: `/api/albums/${id}/zip`, title: "dlLive", hint: "dlLiveHint" },
    { href: `/api/albums/${id}/zip?live=0`, title: "dlPhotos", hint: "dlPhotosHint" },
  ];
  return (
    <Modal title={t("downloadAsk")} onClose={onClose}>
      <div className="-mx-2 flex flex-col">
        {options.map(({ href, title, hint }) => (
          <a key={href} href={href} download onClick={onClose} className="flex flex-col rounded-lg px-3 py-2.5 hover:bg-surface-muted">
            <span className="text-small font-semibold">{t(title)}</span>
            <span className="text-caption text-text-muted">{t(hint)}</span>
          </a>
        ))}
      </div>
    </Modal>
  );
}
