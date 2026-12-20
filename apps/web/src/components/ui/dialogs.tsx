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
      setError(conflict && cause instanceof ApiError && cause.status === 409 ? conflict : t("failed"));
      setPending(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose}>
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
