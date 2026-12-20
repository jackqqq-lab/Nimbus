"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Merge, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { EditableName } from "@/components/nimbus/inline-name";
import { Library } from "@/components/nimbus/library";
import { AskDialog, ConfirmDialog } from "@/components/ui/dialogs";
import { PersonMergeDialog } from "@/components/nimbus/person-merge";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api";
import { peopleQuery, refreshTimeline } from "@/lib/queries";

export default function PersonPage() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const people = useQuery(peopleQuery).data;
  const name = people?.find((person) => person.id === id)?.name ?? null;
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState<string | null>(null);
  const [merging, setMerging] = useState(false);
  const [removing, setRemoving] = useState(false);

  return (
    <>
      <Library
        title={
          people ? (
            <EditableName value={name ?? ""} placeholder={t("people.unnamed")} label={t("people.rename")} editing={renaming} onEditing={setRenaming} onCommit={setNewName} />
          ) : (
            ""
          )
        }
        back={{ href: "/people", label: t("people.back") }}
        view="library"
        personId={id}
        empty={t("people.emptyPerson")}
        actions={
          <>
            <Button className="max-md:px-0" variant="ghost" aria-label={t("people.merge")} onClick={() => setMerging(true)}>
              <Merge className="size-[18px]" aria-hidden />
              <span className="max-md:hidden">{t("people.merge")}</span>
            </Button>
            <Button className="px-0 text-danger-text" variant="ghost" aria-label={t("people.remove")} title={t("people.remove")} onClick={() => setRemoving(true)}>
              <Trash2 className="size-5" aria-hidden />
            </Button>
          </>
        }
      />
      {newName && (
        <AskDialog
          title={t("people.rename")}
          text={`${t("people.renameConfirm", { to: newName })} ${t("people.mergeHint")}`}
          action={t("common.save")}
          onSubmit={async () => {
            const person = await sendJson<{ id: string }>("PATCH", `/people/${id}`, { name: newName });
            if (person.id !== id) router.replace(`/people/${person.id}`);
            await refreshTimeline(client);
          }}
          onClose={() => setNewName(null)}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t("people.remove")}
          text={t("people.removeHint")}
          action={t("people.remove")}
          onSubmit={async () => {
            await sendJson("DELETE", `/people/${id}`);
            router.replace("/people");
            await refreshTimeline(client);
          }}
          onClose={() => setRemoving(false)}
        />
      )}
      {merging && (
        <PersonMergeDialog id={id} onMerged={(target) => router.replace(`/people/${target}`)} onClose={() => setMerging(false)} />
      )}
    </>
  );
}
