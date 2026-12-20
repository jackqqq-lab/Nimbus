import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, ErrorText, Field, Input, Select } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { postJson } from "@/lib/api";
import { useToast } from "./toast";

const DAYS = [1, 3, 7, 14, 30, 90];

type Props = { name: string; target: { albumId: string } | { assetId: string } | { nodeId: string }; onClose: () => void };

export function ShareDialog({ name, target, onClose }: Props) {
  const t = useTranslations();
  const toast = useToast();
  const client = useQueryClient();
  const isAlbum = !("nodeId" in target);
  const [days, setDays] = useState(7);
  const [password, setPassword] = useState("");
  const [allowDownload, setAllowDownload] = useState(true);
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "pending" | "failed">("idle");

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setState("pending");
    try {
      const link = await postJson<{ url: string }>("/shares", { ...target, days, password, allowDownload });
      setUrl(link.url);
      client.invalidateQueries({ queryKey: ["shares"] });
      client.invalidateQueries({ queryKey: ["drive"] });
    } catch {
      setState("failed");
    }
  };

  if (url) {
    return (
      <Modal title={t("share.title", { name })} onClose={onClose}>
        <Input readOnly value={url} aria-label={t("share.copy")} onFocus={(event) => event.target.select()} />
        <p className="text-small text-text-muted">
          {t(url.startsWith("http://localhost") ? "share.localOnly" : "share.ready")}
        </p>
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t("common.close")}</Button>
          <Button
            variant="primary"
            onClick={() =>
              navigator.clipboard.writeText(url).then(
                () => toast({ text: t("share.copied"), kind: "success" }),
                () => {},
              )
            }
          >
            {t("share.copy")}
          </Button>
        </div>
      </Modal>
    );
  }
  return (
    <Modal title={t("share.title", { name })} onClose={onClose}>
      <form onSubmit={create} className="flex flex-col gap-4">
        <Field label={t("share.days")}>
          <Select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            {DAYS.map((count) => (
              <option key={count} value={count}>
                {t("share.dayCount", { count })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("share.password")} hint={t("share.passwordHint")}>
          <Input
            type="password"
            autoComplete="new-password"
            minLength={6}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {isAlbum && (
          <div>
            <Checkbox
              label={t("share.allowDownload")}
              checked={allowDownload}
              onChange={(event) => setAllowDownload(event.target.checked)}
            />
            <p className="text-caption text-text-muted">{t("share.locationHint")}</p>
          </div>
        )}
        {state === "failed" && <ErrorText>{t("common.failed")}</ErrorText>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={state === "pending"}>
            {t("share.create")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
