"use client";

import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorText, Field, Input } from "@/components/ui/field";
import { postJson } from "@/lib/api";
import { Page } from "./shell";

/** A page that asks for the account password every time it is opened. Leaving the page locks it again. */
export function PasswordGate({ name, children }: { name: string; children: ReactNode }) {
  const t = useTranslations("lock");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);

  if (open) return children;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setPending(true);
    try {
      await postJson("/auth/verify", { password });
      setOpen(true);
    } catch {
      setError(true);
      setPending(false);
    }
  };

  return (
    <Page title={name}>
      <form
        onSubmit={submit}
        className="mx-auto mt-6 flex max-w-sm flex-col gap-4 rounded-xl border border-border bg-surface p-8 shadow-float md:mt-10"
      >
        <span className="mx-auto grid size-16 place-items-center rounded-full bg-accent-soft text-accent">
          <Lock className="size-8" strokeWidth={1.5} aria-hidden />
        </span>
        <div className="text-center">
          <h2 className="text-subtitle font-semibold">{t("title")}</h2>
          <p className="text-small text-text-muted">{t("text", { name })}</p>
        </div>
        <Field label={t("password")}>
          <Input name="password" type="password" required autoFocus autoComplete="current-password" />
        </Field>
        {error && <ErrorText>{t("wrong")}</ErrorText>}
        <Button type="submit" variant="primary" disabled={pending}>
          {t("open")}
        </Button>
      </form>
    </Page>
  );
}
