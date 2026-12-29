import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import type { TimelineAsset } from "@nimbus/shared";
import { Modal } from "@/components/ui/modal";
import { api, assetUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { liveCandidatesQuery, refreshTimeline } from "@/lib/queries";

/** Separates a Live Photo into a regular photo and video. */
export const unlinkLive = (id: string) => api<void>(`/assets/${id}/live`, { method: "DELETE" });

/** Chooses the matching video or photo to combine into a Live Photo. */
export function LiveLinkDialog({ asset, onDone, onClose }: { asset: TimelineAsset; onDone: () => void; onClose: () => void }) {
  const t = useTranslations("live");
  const locale = useLocale();
  const client = useQueryClient();
  const candidates = useQuery(liveCandidatesQuery(asset.id));
  const link = useMutation({
    mutationFn: (otherId: string) =>
      api<void>(`/assets/${asset.id}/live`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ otherId }),
      }),
    onSuccess: async () => {
      onDone();
      onClose();
      await refreshTimeline(client);
    },
  });

  return (
    <Modal title={t(asset.kind === "photo" ? "pickVideo" : "pickPhoto")} onClose={onClose}>
      {candidates.data?.length === 0 && <p className="text-small text-text-muted">{t("noCandidates")}</p>}
      <div className="grid grid-cols-4 gap-1">
        {candidates.data?.map((candidate) => (
          <button
            key={candidate.id}
            type="button"
            disabled={link.isPending}
            onClick={() => link.mutate(candidate.id)}
            className="aspect-square overflow-hidden rounded-thumb"
          >
            <img
              src={assetUrl(candidate.id, "thumbnail")}
              alt={formatDateTime(locale, candidate.takenLocal)}
              className="size-full object-cover"
            />
          </button>
        ))}
      </div>
      {(link.isError || candidates.isError) && (
        <p role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-small text-danger-text">
          {t("failed")}
        </p>
      )}
    </Modal>
  );
}
