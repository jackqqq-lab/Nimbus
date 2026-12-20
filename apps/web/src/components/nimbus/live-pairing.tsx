import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { TimelineAsset } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { api, assetUrl } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { liveCandidatesQuery, refreshTimeline } from "@/lib/queries";

const BUTTON = "w-full border border-white/20 hover:bg-white/15";

/** Memisahkan atau menggabungkan Live Photo secara manual. */
export function LivePairing({ asset, onChanged }: { asset: TimelineAsset; onChanged: () => void }) {
  const t = useTranslations("live");
  const locale = useLocale();
  const client = useQueryClient();
  const [picking, setPicking] = useState(false);
  const candidates = useQuery({ ...liveCandidatesQuery(asset.id), enabled: picking });

  const change = useMutation({
    mutationFn: (otherId: string | null) =>
      otherId
        ? api<void>(`/assets/${asset.id}/live`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ otherId }),
          })
        : api<void>(`/assets/${asset.id}/live`, { method: "DELETE" }),
    onSuccess: async () => {
      onChanged();
      await refreshTimeline(client);
    },
  });

  return (
    <section className="mt-4 flex flex-col gap-3 border-t border-white/15 pt-4">
      {asset.liveVideoId ? (
        <Button variant="ghost" className={BUTTON} disabled={change.isPending} onClick={() => change.mutate(null)}>
          {t("unlink")}
        </Button>
      ) : picking ? (
        <>
          <p className="text-small font-semibold">{t(asset.kind === "photo" ? "pickVideo" : "pickPhoto")}</p>
          {candidates.data?.length === 0 && <p className="text-small text-on-dark-muted">{t("noCandidates")}</p>}
          <div className="grid grid-cols-3 gap-1">
            {candidates.data?.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                disabled={change.isPending}
                onClick={() => change.mutate(candidate.id)}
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
        </>
      ) : (
        <Button variant="ghost" className={BUTTON} onClick={() => setPicking(true)}>
          {t("link")}
        </Button>
      )}
      {(change.isError || candidates.isError) && (
        <p role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-small text-danger-text">
          {t("failed")}
        </p>
      )}
    </section>
  );
}
