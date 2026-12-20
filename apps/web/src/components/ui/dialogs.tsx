import { CircleHelp, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, type ReactNode, useState } from "react";
import { ApiError } from "@/lib/api";
import { Button } from "./button";
import { ErrorText, Field, Input } from "./field";
import { Modal } from "./modal";

type SubmitProps = {
  title: string;
  action: string;
  danger?: boolean;
  /** Pesan untuk error 409, misalnya nama yang sudah dipakai. */
  conflict?: string;
  onSubmit: () => Promise<unknown>;
  onClose: () => void;
  children: ReactNode;
};

function SubmitDialog({ title, action, danger, conflict, onSubmit, onClose, children }: SubmitProps) {
  const t = useTranslations("common");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    try {
      await onSubmit();
      onClose();
    } catch (cause) {
      setError(conflict && cause instanceof ApiError && (cause.status === 409 || cause.status === 401) ? conflict : t("failed"));
      setPending(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} icon={danger ? TriangleAlert : CircleHelp} tone={danger ? "danger" : "accent"}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {children}
        {error && <ErrorText>{error}</ErrorText>}
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant={danger ? "danger" : "primary"} disabled={pending}>
            {action}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

type ConfirmProps = Omit<SubmitProps, "children" | "danger"> & { text: string };

export const ConfirmDialog = ({ text, ...props }: ConfirmProps) => (
  <SubmitDialog danger {...props}>
    <p className="text-small">{text}</p>
  </SubmitDialog>
);

type AskProps = Omit<SubmitProps, "children" | "danger"> & { text: string };

/** Konfirmasi biasa, tombolnya biru. */
export const AskDialog = ({ text, ...props }: AskProps) => (
  <SubmitDialog {...props}>
    <p className="text-small">{text}</p>
  </SubmitDialog>
);

type NameProps = Omit<SubmitProps, "children" | "danger" | "onSubmit"> & {
  label: string;
  hint?: string;
  initial?: string;
  onSubmit: (name: string) => Promise<unknown>;
};

export function NameDialog({ label, hint, initial = "", onSubmit, ...props }: NameProps) {
  const [name, setName] = useState(initial);
  return (
    <SubmitDialog {...props} onSubmit={() => onSubmit(name)}>
      <Field label={label} hint={hint}>
        <Input value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} autoFocus />
      </Field>
    </SubmitDialog>
  );
}

type TrashProps = { count: number; onSubmit: () => Promise<unknown>; onClose: () => void };

/** Penghapusan biasa: item masuk Sampah dan dihapus permanen setelah 30 hari. */
export function TrashDialog({ count, onSubmit, onClose }: TrashProps) {
  const t = useTranslations("actions");
  return (
    <ConfirmDialog title={t("trashTitle")} text={t("trashConfirm", { count })} action={t("trash")} onSubmit={onSubmit} onClose={onClose} />
  );
}

type PurgeProps = {
  count: number;
  /** Kosongkan seluruh Sampah, bukan item tertentu. */
  all?: boolean;
  onSubmit: (password: string) => Promise<unknown>;
  onClose: () => void;
};

/** Hapus permanen selalu meminta password akun, dan servernya ikut memeriksa. */
export function PurgeDialog({ count, all, onSubmit, onClose }: PurgeProps) {
  const t = useTranslations();
  const [password, setPassword] = useState("");
  return (
    <SubmitDialog
      danger
      title={t(all ? "actions.emptyTrash" : "actions.purge")}
      action={t("actions.purge")}
      conflict={t("lock.wrong")}
      onSubmit={() => onSubmit(password)}
      onClose={onClose}
    >
      <p className="text-small">{t(all ? "actions.emptyTrashHint" : "actions.purgeHint", { count })}</p>
      <Field label={t("lock.password")}>
        <Input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoFocus autoComplete="current-password" />
      </Field>
    </SubmitDialog>
  );
}
