"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { SharedLink } from "@nimbus/shared";
import { EmptyState, Loading, RowSkeleton } from "@/components/ui/status";
import { LoadError } from "@/components/nimbus/load-error";
import { Page } from "@/components/nimbus/shell";
import { useToast } from "@/components/nimbus/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { sendJson } from "@/lib/api";
import { formatInstant } from "@/lib/format";
import { sharesQuery } from "@/lib/queries";

export default function SharesPage() {
  const t = useTranslations("share");
  const nav = useTranslations("nav");
  const loading = useTranslations("common")("loading");
  const locale = useLocale();
  const client = useQueryClient();
  const toast = useToast();
  const links = useQuery(sharesQuery);
  const [revoking, setRevoking] = useState<SharedLink | null>(null);

  return (
    <Page title={nav("shares")}>
      {links.isError && !links.data && <LoadError onRetry={() => links.refetch()} />}
      {links.data?.length === 0 && <EmptyState>{t("empty")}</EmptyState>}
      {links.isPending && (
        <Loading label={loading} className="flex flex-col gap-3 pt-2">
          {[0, 1, 2].map((index) => <RowSkeleton key={index} />)}
        </Loading>
      )}
      <ul className="flex flex-col gap-3 pt-2">
        {links.data?.map((link) => (
          <li
            key={link.id}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-4"
          >
            <div className="min-w-48 flex-1">
              <p className="font-semibold break-words">{link.name}</p>
              <p className="text-small text-text-muted">
                {[
                  t("until", { date: formatInstant(locale, link.expiresAt) }),
                  link.hasPassword && t("withPassword"),
                  !link.allowDownload && t("noDownload"),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            <Button
              variant="soft"
              onClick={() =>
                navigator.clipboard.writeText(link.url).then(
                  () => toast({ text: t("copied"), kind: "success" }),
                  () => {},
                )
              }
            >
              {t("copy")}
            </Button>
            <Button variant="danger-soft" onClick={() => setRevoking(link)}>
              {t("revoke")}
            </Button>
          </li>
        ))}
      </ul>
      {revoking && (
        <ConfirmDialog
          title={t("revoke")}
          text={t("revokeHint", { name: revoking.name })}
          action={t("revoke")}
          onSubmit={async () => {
            await sendJson("DELETE", `/shares/${revoking.id}`);
            await client.invalidateQueries({ queryKey: sharesQuery.queryKey });
            await client.invalidateQueries({ queryKey: ["drive"] });
          }}
          onClose={() => setRevoking(null)}
        />
      )}
    </Page>
  );
}
