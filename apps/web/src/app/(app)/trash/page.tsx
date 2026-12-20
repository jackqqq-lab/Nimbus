"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Library } from "@/components/nimbus/library";
import { PasswordGate } from "@/components/nimbus/password-gate";
import { Button } from "@/components/ui/button";
import { PurgeDialog } from "@/components/ui/dialogs";
import { sendJson } from "@/lib/api";
import { refreshTimeline } from "@/lib/queries";

export default function TrashPage() {
  const t = useTranslations();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  return (
    <PasswordGate name={t("nav.trash")}>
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
        <PurgeDialog
          all
          count={0}
          onSubmit={(password) => sendJson<void>("DELETE", "/library/trash", { password }).then(() => refreshTimeline(client))}
          onClose={() => setConfirming(false)}
        />
      )}
    </PasswordGate>
  );
}
