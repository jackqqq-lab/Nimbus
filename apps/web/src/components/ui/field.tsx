import type { ComponentProps, ReactNode } from "react";

const CONTROL =
  "min-h-11 w-full rounded-sm border border-text-muted/60 bg-surface px-3 text-body font-normal text-text";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5 text-small font-semibold">
      {label}
      {children}
      {hint && <span className="text-caption font-normal text-text-muted">{hint}</span>}
    </label>
  );
}

export const Input = ({ className = "", ...props }: ComponentProps<"input">) => (
  <input className={`${CONTROL} ${className}`} {...props} />
);

export const Select = (props: ComponentProps<"select">) => <select className={CONTROL} {...props} />;

export function Checkbox({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-small font-semibold">
      <input type="checkbox" className="size-5 accent-accent" {...props} />
      {label}
    </label>
  );
}

export const ErrorText = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-small text-danger-text">
    {children}
  </p>
);
