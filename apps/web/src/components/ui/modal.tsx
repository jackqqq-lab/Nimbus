import { type LucideIcon, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useId, useRef } from "react";

type Props = {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** The icon in a soft circle before the title. Its color follows `tone`. */
  icon?: LucideIcon;
  tone?: "accent" | "danger";
};

const TONE = { accent: "bg-accent-soft text-accent-text", danger: "bg-danger-soft text-danger-text" };

export function Modal({ title, onClose, children, icon: Icon, tone = "accent" }: Props) {
  const t = useTranslations("common");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="m-auto max-h-[85dvh] w-[min(420px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-border bg-surface text-text shadow-2xl backdrop:bg-black/50"
    >
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          {Icon && (
            <span className={`grid size-10 shrink-0 place-items-center rounded-full ${TONE[tone]}`}>
              <Icon className="size-5" aria-hidden />
            </span>
          )}
          <h2 id={titleId} className="min-w-0 flex-1 self-center text-subtitle font-semibold break-words">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            title={t("close")}
            className="-m-2 grid size-10 shrink-0 place-items-center rounded-pill hover:bg-surface-muted"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
