"use client";

import { useTranslations } from "next-intl";
import { Library } from "@/components/nimbus/library";

export default function ArchivePage() {
  const t = useTranslations();
  return <Library title={t("nav.archive")} view="archive" empty={t("empty.archive")} />;
}
