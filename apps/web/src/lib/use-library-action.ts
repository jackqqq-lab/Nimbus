import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import type { LibraryAction } from "@nimbus/shared";
import { useToast } from "@/components/nimbus/toast";
import { postJson } from "./api";
import { refreshTimeline } from "./queries";

const UNDO: Partial<Record<LibraryAction, { action: LibraryAction; text: string }>> = {
  trash: { action: "restore", text: "actions.doneTrash" },
  archive: { action: "unarchive", text: "actions.doneArchive" },
};

type Request = { action: LibraryAction; ids: string[]; password?: string };

export function useLibraryAction() {
  const t = useTranslations();
  const client = useQueryClient();
  const toast = useToast();

  const { mutate, mutateAsync } = useMutation({
    mutationFn: (request: Request) => postJson<void>("/library/actions", request),
    onSuccess: (_, { action, ids }) => {
      const undo = UNDO[action];
      if (undo) toast({ text: t(undo.text, { count: ids.length }), undo: () => mutate({ action: undo.action, ids }) });
    },
    onError: () => toast({ text: t("common.failed"), kind: "danger" }),
    onSettled: () => refreshTimeline(client),
  });
  return { run: mutate, runAsync: mutateAsync };
}
