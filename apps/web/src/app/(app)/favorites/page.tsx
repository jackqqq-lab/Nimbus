"use client";

import { useTranslations } from "next-intl";
import { Library } from "@/components/nimbus/library";

export default function FavoritesPage() {
  const t = useTranslations();
  return <Library title={t("nav.favorites")} view="favorites" empty={t("empty.favorites")} />;
}
