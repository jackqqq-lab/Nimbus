"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { Library } from "@/components/nimbus/library";
import { Button } from "@/components/ui/button";
import { NameDialog } from "@/components/ui/dialogs";
import { sendJson } from "@/lib/api";
import { peopleQuery, refreshTimeline } from "@/lib/queries";

export default function PersonPage() {
  const t = useTranslations();
  const router = useRouter();
  const client = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const people = useQuery(peopleQuery).data;
  const name = people?.find((person) => person.id === id)?.name ?? null;
  const [naming, setNaming] = useState(false);
  const action = t(name ? "people.rename" : "people.addName");

  return (
    <>
      <Library
        title={name ?? (people ? t("people.unnamed") : "")}
        view="library"
        personId={id}
        empty={t("people.emptyPerson")}
        actions={
          <Button className="max-md:px-0" variant="ghost" aria-label={action} onClick={() => setNaming(true)}>
            <Pencil className="size-[18px]" aria-hidden />
            <span className="max-md:hidden">{action}</span>
          </Button>
        }
      />
      {naming && (
        <NameDialog
          title={t("people.nameTitle")}
          label={t("people.name")}
          hint={t("people.mergeHint")}
          action={t("common.save")}
          initial={name ?? ""}
          onSubmit={async (next) => {
            const person = await sendJson<{ id: string }>("PATCH", `/people/${id}`, { name: next });
            if (person.id !== id) router.replace(`/people/${person.id}`);
            await refreshTimeline(client);
          }}
          onClose={() => setNaming(false)}
        />
      )}
    </>
  );
}
