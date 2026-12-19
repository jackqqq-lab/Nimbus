import type { ComponentProps } from "react";

const VARIANTS = {
  primary: "bg-accent text-accent-fg shadow-[inset_0_1px_0_rgba(255,255,255,.45)] hover:brightness-110",
  secondary: "border border-border bg-surface hover:bg-surface-muted",
  ghost: "hover:bg-surface-muted",
  glass: "glass-dark hover:brightness-125",
};

type ButtonProps = ComponentProps<"button"> & { variant?: keyof typeof VARIANTS };

export function Button({ variant = "secondary", className = "", type = "button", ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-pill px-4 text-small font-semibold transition disabled:opacity-60 ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}
