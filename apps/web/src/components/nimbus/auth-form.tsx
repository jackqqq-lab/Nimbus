"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect } from "react";
import type { User } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { ApiError, postJson } from "@/lib/api";
import { meQuery } from "@/lib/queries";
import { LoadError } from "./load-error";
import { Logo } from "./logo";

const INPUT = "min-h-11 w-full rounded-md border border-border bg-surface px-4 text-[16px]";

export function AuthForm() {
  const t = useTranslations("auth");
  const router = useRouter();
  const client = useQueryClient();
  const me = useQuery(meQuery);
  const needsSetup = me.data?.needsSetup ?? false;

  const submit = useMutation({
    mutationFn: (body: { email: string; password: string }) => postJson<User>(needsSetup ? "/auth/setup" : "/auth/login", body),
    onSuccess: (user) => client.setQueryData(meQuery.queryKey, { user, needsSetup: false }),
  });

  const loggedIn = Boolean(me.data?.user);
  useEffect(() => {
    if (loggedIn) router.replace("/");
  }, [loggedIn, router]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    submit.mutate({ email: String(form.get("email")), password: String(form.get("password")) });
  }

  if (me.isError) return <LoadError onRetry={() => me.refetch()} />;
  if (!me.data || loggedIn) return null;

  const status = submit.error instanceof ApiError ? submit.error.status : null;
  const error = !submit.isError ? null : status === 401 ? t("wrong") : status === 429 ? t("locked") : t("failed");

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={onSubmit} className="flex w-full max-w-sm flex-col gap-4 rounded-lg border border-border bg-surface p-6">
        <Logo className="size-12 text-accent" />
        <div>
          <h1 className="text-title font-extrabold tracking-tight">{needsSetup ? t("setupTitle") : t("loginTitle")}</h1>
          {needsSetup && <p className="text-small text-text-muted">{t("setupHint")}</p>}
        </div>
        <label className="flex flex-col gap-1 text-small font-medium">
          {t("email")}
          <input name="email" type="email" autoComplete="username" required className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 text-small font-medium">
          {t("password")}
          <input
            name="password"
            type="password"
            autoComplete={needsSetup ? "new-password" : "current-password"}
            minLength={needsSetup ? 10 : undefined}
            required
            className={INPUT}
          />
          {needsSetup && <span className="text-caption text-text-muted">{t("passwordHint")}</span>}
        </label>
        {error && (
          <p role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-small text-danger-text">
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" disabled={submit.isPending}>
          {submit.isPending && <LoaderCircle className="size-[18px] animate-spin" aria-hidden />}
          {needsSetup ? t("setup") : t("login")}
        </Button>
      </form>
    </main>
  );
}
