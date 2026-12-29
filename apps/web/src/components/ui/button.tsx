import type { LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";

/** The fill of a solid button. Its color comes from --tone. */
const SOLID =
  "bg-(--tone) text-accent-fg shadow-[inset_0_1px_0_var(--button-highlight),0_2px_8px_color-mix(in_oklab,var(--tone)_30%,transparent)] hover:brightness-110";

/** Blue for every action. Only two exceptions with a fixed meaning: green for accepting, red for deleting. */
const VARIANTS = {
  primary: `[--tone:var(--accent)] ${SOLID}`,
  success: `[--tone:var(--success)] ${SOLID}`,
  danger: `[--tone:var(--danger)] ${SOLID}`,
  secondary: "border border-border bg-surface hover:bg-surface-muted",
  soft: "bg-accent-soft text-accent-text hover:brightness-95",
  "danger-soft": "bg-danger-soft text-danger-text hover:brightness-95",
  ghost: "hover:bg-surface-muted in-[.panel-dark]:hover:bg-on-dark/15",
  overlay: "panel-dark hover:brightness-125",
};

type Variant = keyof typeof VARIANTS;

/** Button classes, also for `<a>`. All buttons are pill-shaped. */
export const buttonStyle = (variant: Variant = "secondary", className = "") =>
  `inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-pill px-4 text-small font-semibold transition active:brightness-90 disabled:opacity-60 pointer-fine:in-[.panel]:min-h-10 pointer-fine:in-[.panel]:min-w-10 ${VARIANTS[variant]} ${className}`;

type ButtonProps = ComponentProps<"button"> & { variant?: Variant };

export function Button({ variant, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonStyle(variant, className)} {...props} />;
}

type IconButtonProps = Omit<ButtonProps, "children"> & { label: string; icon: LucideIcon; iconClass?: string };

/** An icon button without text. `label` is read by screen readers and shown as a tooltip. */
export function IconButton({
  label,
  icon: Icon,
  iconClass = "size-5",
  variant = "ghost",
  className = "",
  ...props
}: IconButtonProps) {
  return (
    <Button variant={variant} className={`px-0 ${className}`} aria-label={label} title={label} {...props}>
      <Icon className={iconClass} aria-hidden />
    </Button>
  );
}
