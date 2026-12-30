"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ellipsis, FolderOpen, Merge, Pencil, Trash2, UserRound } from "lucide-react";
import type { Person } from "@nimbus/shared";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnalysisNotice } from "@/components/nimbus/analysis-notice";
import { EditableName } from "@/components/nimbus/inline-name";
import { PersonSuggestions } from "@/components/nimbus/person-suggestions";
import { LoadError } from "@/components/nimbus/load-error";
import { PersonMergeDialog } from "@/components/nimbus/person-merge";
import { type MenuItem, type Point, PopupMenu } from "@/components/nimbus/popup-menu";
import { Page } from "@/components/nimbus/shell";
import { AskDialog, ConfirmDialog } from "@/components/ui/dialogs";
import { EmptyState, Loading, TileCardSkeleton } from "@/components/ui/status";
import { sendJson } from "@/lib/api";
import { analysisQuery, peopleQuery, refreshTimeline } from "@/lib/queries";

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
      <PersonSuggestions />
      {people.isError && !people.data && <LoadError onRetry={() => people.refetch()} />}
      {people.data?.length === 0 && analysis?.installed && (
        <EmptyState icon={UserRound} title={t("empty.titles.people")}>
          {t("people.empty")}
        </EmptyState>
      )}
      <div className="grid grid-cols-3 gap-4 pt-2 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
        {people.isPending && (
          <Loading label={t("common.loading")} className="contents">
            {Array.from({ length: 14 }, (_, index) => <TileCardSkeleton key={index} round />)}
          </Loading>
        )}
        {people.data?.map((person) => <PersonCard key={person.id} person={person} />)}
      </div>
    </Page>
  );
}

function PersonCard({ person: { id, name, count, faceId } }: { person: Person }) {
  const t = useTranslations("people");
  const common = useTranslations("common");
  const router = useRouter();
  const client = useQueryClient();
  const [menu, setMenu] = useState<Point | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [removing, setRemoving] = useState(false);

  const entry = (label: string, icon: MenuItem["icon"], onClick: () => void, danger = false): MenuItem => ({
    label,
    icon,
    danger,
    onClick: () => {
      setMenu(null);
      onClick();
    },
  });
  const groups: MenuItem[][] = [
    [entry(t("open"), FolderOpen, () => router.push(`/people/${id}`)), entry(t("rename"), Pencil, () => setRenaming(true))],
    [entry(t("merge"), Merge, () => setMerging(true))],
    [entry(t("remove"), Trash2, () => setRemoving(true), true)],
  ];

  return (
    <div
      className="group relative min-w-0 rounded-xl p-2 text-center transition hover:bg-surface-muted"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenu({ x: event.clientX, y: event.clientY });
      }}
    >
      <Link href={`/people/${id}`} className="block">
        <img src={`/api/people/faces/${faceId}`} alt="" loading="lazy" className="aspect-square w-full rounded-full bg-surface-muted object-cover shadow-float" />
      </Link>
      <button
        type="button"
        aria-haspopup="menu"
        aria-label={t("actions", { name: name ?? t("unnamed") })}
        title={t("actions", { name: name ?? t("unnamed") })}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setMenu({ x: box.left, y: box.bottom + 4 });
        }}
        className="absolute top-3 right-3 grid size-8 place-items-center rounded-full bg-badge text-on-dark opacity-0 transition hover:brightness-125 focus-visible:opacity-100 group-hover:opacity-100 max-md:opacity-100"
      >
        <Ellipsis className="size-4" aria-hidden />
      </button>
      <div className="flex min-w-0 justify-center pt-2 text-small font-semibold">
        <EditableName value={name ?? ""} placeholder={t("unnamed")} label={t("rename")} editing={renaming} onEditing={setRenaming} onCommit={setNewName} />
      </div>
      <p className="text-caption text-text-muted tabular-nums">{t("count", { count })}</p>

      {newName && (
        <AskDialog
          title={t("rename")}
          text={`${t("renameConfirm", { to: newName })} ${t("mergeHint")}`}
          action={common("save")}
          onSubmit={() => sendJson("PATCH", `/people/${id}`, { name: newName }).then(() => refreshTimeline(client))}
          onClose={() => setNewName(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("remove")}
          text={t("removeHint")}
          action={t("remove")}
          onSubmit={() => sendJson("DELETE", `/people/${id}`).then(() => refreshTimeline(client))}
          onClose={() => setRemoving(false)}
        />
      )}
      {menu && <PopupMenu point={menu} groups={groups} onDismiss={() => setMenu(null)} />}
      {merging && <PersonMergeDialog id={id} onMerged={() => {}} onClose={() => setMerging(false)} />}
    </div>
  );
}
