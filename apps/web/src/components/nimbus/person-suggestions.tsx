"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api";
import { peopleQuery, refreshTimeline, suggestionsQuery } from "@/lib/queries";

/** After the face model changed: a new group of faces that may be a person who already has a name. */
export function PersonSuggestions() {
  const t = useTranslations("people");
  const client = useQueryClient();
  const { data } = useQuery(suggestionsQuery);
  if (!data?.length) return null;

  const answer = (method: "POST" | "DELETE", path: string) => () =>
    sendJson(method, path).then(() => Promise.all([refreshTimeline(client), client.invalidateQueries({ queryKey: suggestionsQuery.queryKey }), client.invalidateQueries({ queryKey: peopleQuery.queryKey })]));

  return (
    <section aria-label={t("suggestionsTitle")} className="my-2 flex flex-col gap-2 rounded-sm bg-accent-soft px-3 py-3">
      <p className="text-small font-semibold">{t("suggestionsTitle")}</p>
      <p className="text-caption text-text-muted">{t("suggestionsHint")}</p>
      <ul className="flex flex-col gap-2">
        {data.map(({ id, faceId, name }) => (
          <li key={id} className="flex items-center gap-3">
            <img src={`/api/people/faces/${faceId}`} alt="" className="size-12 shrink-0 rounded-full bg-surface-muted object-cover" />
            <span className="min-w-0 flex-1 truncate text-small">{t("suggestionQuestion", { name })}</span>
            <Button variant="success" onClick={answer("POST", `/people/suggestions/${id}/accept`)}>{t("suggestionYes")}</Button>
            <Button onClick={answer("DELETE", `/people/suggestions/${id}`)}>{t("suggestionNo")}</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
