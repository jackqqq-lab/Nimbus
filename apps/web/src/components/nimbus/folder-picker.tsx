import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Folder } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { DriveNode } from "@nimbus/shared";
import { Button } from "@/components/ui/button";
import { ErrorText } from "@/components/ui/field";
import { Modal } from "@/components/ui/modal";
import { ApiError } from "@/lib/api";
import { driveFolderQuery } from "@/lib/queries";

type Props = { node: DriveNode; onPick: (parentId: string | null) => Promise<unknown>; onClose: () => void };

export function FolderPicker({ node, onPick, onClose }: Props) {
  const t = useTranslations("drive");
  const common = useTranslations("common");
  const [folderId, setFolderId] = useState<string | null>(node.parentId);
  const [error, setError] = useState<string | null>(null);
  const { data } = useQuery(driveFolderQuery(folderId));
  const folders = data?.nodes.filter((item) => item.isFolder && item.id !== node.id);

  const pick = () =>
    onPick(folderId).then(onClose, (cause) =>
      setError(cause instanceof ApiError && cause.status === 409 ? t("taken") : common("failed")),
    );

  return (
    <Modal title={`${t("move")}: ${node.name}`} onClose={onClose}>
      <div className="flex items-center gap-1 text-small font-semibold">
        {folderId && (
          <Button
            variant="ghost"
            className="px-0"
            aria-label={t("root")}
            onClick={() => setFolderId(data?.trail.at(-2)?.id ?? null)}
          >
            <ArrowLeft className="size-5" aria-hidden />
          </Button>
        )}
        {data?.trail.at(-1)?.name ?? t("root")}
      </div>
      <ul className="-mx-2 flex max-h-[40dvh] min-h-24 flex-col overflow-y-auto">
        {folders?.map(({ id, name }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => setFolderId(id)}
              className="flex min-h-11 w-full items-center gap-3 rounded-sm px-3 text-left text-small font-semibold hover:bg-surface-muted"
            >
              <Folder className="size-5 shrink-0 fill-accent/20 text-accent" aria-hidden />
              <span className="truncate">{name}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorText>{error}</ErrorText>}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>{common("cancel")}</Button>
        <Button variant="primary" disabled={folderId === node.parentId} onClick={pick}>
          {t("moveTo")}
        </Button>
      </div>
    </Modal>
  );
}
