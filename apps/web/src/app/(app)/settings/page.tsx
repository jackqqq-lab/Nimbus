"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { BackupSettings } from "@/components/nimbus/backup-settings";
import { Page } from "@/components/nimbus/shell";
import { StorageSettings } from "@/components/nimbus/storage-settings";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { api } from "@/lib/api";
import { liveAutoplay } from "@/lib/preference";
import { meQuery } from "@/lib/queries";

const THEMES = ["system", "light", "dark"] as const;

export default function SettingsPage() {
  const t = useTranslations("settings");
  const router = useRouter();
  const client = useQueryClient();
  const { theme = "system", setTheme } = useTheme();
  const onOff = [
    { value: "on", label: t("on") },
    { value: "off", label: t("off") },
  ] as const;

  const logout = useMutation({
    mutationFn: () => api<void>("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      client.setQueryData(meQuery.queryKey, { user: null, needsSetup: false });
      router.replace("/login");
    },
  });

  return (
    <Page title={t("title")}>
      <div className="flex max-w-2xl flex-col gap-6">
        <Section title={t("appearance")}>
          <Row label={t("theme")}>
            <Segmented
              label={t("theme")}
              value={THEMES.find((value) => value === theme) ?? "system"}
              options={THEMES.map((value) => ({ value, label: t(value) }))}
              onChange={setTheme}
            />
          </Row>
        </Section>
        <Section title={t("live")}>
          <Row label={t("liveAutoplay")}>
            <Segmented label={t("liveAutoplay")} value={liveAutoplay.use()} options={onOff} onChange={liveAutoplay.set} />
          </Row>
        </Section>
        <Section title={t("storage")}>
          <StorageSettings />
        </Section>
        <Section title={t("backup")}>
          <BackupSettings />
        </Section>
        <Section title={t("account")}>
          <div>
            <Button variant="danger" disabled={logout.isPending} onClick={() => logout.mutate()}>
              <LogOut className="size-[18px]" aria-hidden />
              {t("logout")}
            </Button>
          </div>
        </Section>
      </div>
    </Page>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
      <h2 className="text-subtitle font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-small font-semibold">{label}</p>
        {hint && <p className="text-caption text-text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
