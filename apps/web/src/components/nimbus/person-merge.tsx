import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/modal";
import { postJson } from "@/lib/api";
import { peopleQuery, refreshTimeline } from "@/lib/queries";
import { useToast } from "./toast";

/** Memilih orang tujuan untuk menggabungkan `id` ke dalamnya. */
export function PersonMergeDialog({ id, onMerged, onClose }: { id: string; onMerged: (targetId: string) => void; onClose: () => void }) {
  const t = useTranslations("people");
  const client = useQueryClient();
  const toast = useToast();
  const others = useQuery(peopleQuery).data?.filter((person) => person.id !== id);

  const merge = async (targetId: string) => {
    try {
      await postJson(`/people/${id}/merge`, { targetId });
      await refreshTimeline(client);
      onMerged(targetId);
      onClose();
    } catch {
      toast({ text: t("mergeFailed"), kind: "danger" });
    }
  };

  return (
    <Modal title={t("mergeTitle")} onClose={onClose}>
      <p className="text-small text-text-muted">{t("mergeText")}</p>
      <div className="grid max-h-80 grid-cols-4 gap-3 overflow-y-auto">
        {others?.map(({ id: otherId, name, faceId }) => (
          <button key={otherId} type="button" onClick={() => merge(otherId)} className="min-w-0 rounded-lg p-1 text-center hover:bg-surface-muted">
            <img src={`/api/people/faces/${faceId}`} alt="" loading="lazy" className="aspect-square w-full rounded-full bg-surface-muted object-cover" />
            <span className={`block truncate pt-1 text-caption font-semibold ${name ? "" : "text-text-muted"}`}>{name ?? t("unnamed")}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
