import { Image as ImageIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyProps = { icon?: LucideIcon; action?: ReactNode; children: ReactNode };

/** Satu ikon, satu kalimat, paling banyak satu aksi. */
export const EmptyState = ({ icon: Icon = ImageIcon, action, children }: EmptyProps) => (
  <div className="grid min-h-[50dvh] place-content-center justify-items-center gap-4 p-6 text-center">
    <Icon className="size-12 text-accent" strokeWidth={1.5} aria-hidden />
    <p className="max-w-sm">{children}</p>
    {action}
  </div>
);

type SkeletonProps = { count: number; className: string };

/** Kotak abu-abu seukuran konten yang sedang dimuat. */
export const Skeletons = ({ count, className }: SkeletonProps) =>
  Array.from({ length: count }, (_, index) => (
    <div key={index} aria-hidden className={`animate-pulse bg-border ${className}`} />
  ));
