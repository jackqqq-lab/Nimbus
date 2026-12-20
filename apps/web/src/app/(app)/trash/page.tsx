"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Library } from "@/components/nimbus/library";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialogs";
import { api } from "@/lib/api";
import { refreshTimeline } from "@/lib/queries";

export default function TrashPage() {
  const t = useTranslations();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Library
        title={t("nav.trash")}
        view="trash"
        empty={t("empty.trash")}
        actions={
          <Button variant="danger-soft" onClick={() => setConfirming(true)}>
            {t("actions.emptyTrash")}
          </Button>
        }
      >
        <p className="text-small text-text-muted">{t("actions.trashHint")}</p>
      </Library>
      {confirming && (
        <ConfirmDialog
          title={t("actions.emptyTrash")}
          text={t("actions.emptyTrashHint")}
          action={t("actions.purge")}
          onSubmit={() => api<void>("/library/trash", { method: "DELETE" }).then(() => refreshTimeline(client))}
          onClose={() => setConfirming(false)}
        />
      )}
    </>
  );
}
