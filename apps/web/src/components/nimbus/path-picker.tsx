"use client";

import { FileArchive, FolderOpen } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/field";
import { ApiError, postJson } from "@/lib/api";

export type PickKind = "folder" | "zip";

type Props = { value: string; kinds: readonly PickKind[]; onChange: (path: string) => void };

/** Chooses a folder or ZIP file through File Explorer on the Nimbus computer, without typing a path. */
export function PathPicker({ value, kinds, onChange }: Props) {
  const t = useTranslations("picker");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (kind: PickKind) => {
    setBusy(true);
    setError(null);
    try {
      const { path } = await postJson<{ path: string | null }>("/system/pick", { kind });
      if (path) onChange(path);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.detail ? cause.detail : t("failed"));
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-2">
      <p
        aria-live="polite"
        className={`min-h-11 rounded-sm border border-border bg-surface-muted px-3 py-2.5 text-small break-all ${value ? "" : "text-text-muted"}`}
      >
        {busy ? t("waiting") : value || t("none")}
      </p>
      <div className="flex flex-wrap gap-2">
        {kinds.includes("folder") && (
          <Button disabled={busy} onClick={() => void pick("folder")}>
            <FolderOpen className="size-[18px]" aria-hidden />
            {t("folder")}
          </Button>
        )}
        {kinds.includes("zip") && (
          <Button disabled={busy} onClick={() => void pick("zip")}>
            <FileArchive className="size-[18px]" aria-hidden />
            {t("zip")}
          </Button>
        )}
      </div>
      {error && <ErrorText>{error}</ErrorText>}
    </div>
  );
}
