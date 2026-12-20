"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Images, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/ui/status";
import { LoadError } from "@/components/nimbus/load-error";
import { Page } from "@/components/nimbus/shell";
import { Button } from "@/components/ui/button";
import { NameDialog } from "@/components/ui/dialogs";
import { assetUrl, postJson } from "@/lib/api";
import { albumsQuery } from "@/lib/queries";

export default function AlbumsPage() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const albums = useQuery(albumsQuery);
  const [creating, setCreating] = useState(false);

  return (
    <Page
      title={t("nav.albums")}
      actions={
        <Button variant="primary" onClick={() => setCreating(true)}>
          <Plus className="size-[18px]" aria-hidden />
          {t("albums.create")}
        </Button>
      }
    >
      {albums.isError && !albums.data && <LoadError onRetry={() => albums.refetch()} />}
      {albums.data?.length === 0 && <EmptyState>{t("albums.empty")}</EmptyState>}
      <div className="grid grid-cols-2 gap-4 pt-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {albums.data?.map(({ id, name, count, coverId }) => (
          <Link key={id} href={`/albums/${id}`} className="min-w-0">
            <div className="grid aspect-square place-items-center overflow-hidden rounded-lg bg-surface-muted">
              {coverId ? (
                <img src={assetUrl(coverId, "thumbnail")} alt="" loading="lazy" className="size-full object-cover" />
              ) : (
                <Images className="size-12 text-text-muted" aria-hidden />
              )}
            </div>
            <p className="truncate pt-2 text-small font-semibold">{name}</p>
            <p className="text-caption text-text-muted tabular-nums">{t("albums.count", { count })}</p>
          </Link>
        ))}
      </div>
      {creating && (
        <NameDialog
          title={t("albums.create")}
          label={t("albums.name")}
          action={t("common.save")}
          onSubmit={async (name) => {
            const { id } = await postJson<{ id: string }>("/albums", { name });
            await client.invalidateQueries({ queryKey: albumsQuery.queryKey });
            router.push(`/albums/${id}`);
          }}
          onClose={() => setCreating(false)}
        />
      )}
    </Page>
  );
}
