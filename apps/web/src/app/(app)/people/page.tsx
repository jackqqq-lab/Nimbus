"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect } from "react";
import { AnalysisNotice } from "@/components/nimbus/analysis-notice";
import { EmptyState } from "@/components/ui/status";
import { LoadError } from "@/components/nimbus/load-error";
import { Page } from "@/components/nimbus/shell";
import { analysisQuery, peopleQuery } from "@/lib/queries";

export default function PeoplePage() {
  const t = useTranslations();
  const client = useQueryClient();
  const people = useQuery(peopleQuery);
  const analysis = useQuery(analysisQuery).data;

  useEffect(() => {
    if (analysis?.done) client.invalidateQueries({ queryKey: peopleQuery.queryKey });
  }, [analysis?.done, client]);

  return (
    <Page title={t("nav.people")}>
      <AnalysisNotice />
      {people.isError && !people.data && <LoadError onRetry={() => people.refetch()} />}
      {people.data?.length === 0 && analysis?.installed && <EmptyState>{t("people.empty")}</EmptyState>}
      <div className="grid grid-cols-3 gap-4 pt-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
        {people.data?.map(({ id, name, count, faceId }) => (
          <Link key={id} href={`/people/${id}`} className="min-w-0 text-center">
            <img
              src={`/api/people/faces/${faceId}`}
              alt=""
              loading="lazy"
              className="aspect-square w-full rounded-full bg-surface-muted object-cover"
            />
            <p className={`truncate pt-2 text-small font-semibold ${name ? "" : "text-text-muted"}`}>
              {name ?? t("people.unnamed")}
            </p>
            <p className="text-caption text-text-muted tabular-nums">{t("people.count", { count })}</p>
          </Link>
        ))}
      </div>
    </Page>
  );
}
