"use client";

import { useTranslations } from "next-intl";
import { Library } from "@/components/nimbus/library";
import { PasswordGate } from "@/components/nimbus/password-gate";

export default function ArchivePage() {
  const t = useTranslations();
  return (
    <PasswordGate name={t("nav.archive")}>
      <Library title={t("nav.archive")} view="archive" empty={t("empty.archive")} />
    </PasswordGate>
  );
}
