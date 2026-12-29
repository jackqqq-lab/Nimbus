import { Image as ImageIcon, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

type EmptyProps = { icon?: LucideIcon; title?: string; action?: ReactNode; children: ReactNode };

/** Satu ikon, judul pendek, satu kalimat petunjuk, paling banyak satu aksi. */
export const EmptyState = ({ icon: Icon = ImageIcon, title, action, children }: EmptyProps) => (
  <div className="mx-auto mt-16 flex max-w-sm flex-col items-center gap-2 p-6 text-center md:mt-24">
    <Icon className="size-16 text-accent" strokeWidth={1.25} aria-hidden />
    {title && <h2 className="pt-2 text-subtitle font-semibold">{title}</h2>}
    <p className="text-small text-text-muted">{children}</p>
    {action}
  </div>
);

type SkeletonProps = { count: number; className: string };

/** A gray box the size of the content being loaded. */
export const Skeletons = ({ count, className }: SkeletonProps) =>
  Array.from({ length: count }, (_, index) => (
    <div key={index} aria-hidden className={`animate-pulse bg-border ${className}`} />
  ));

/** One pulsing gray block. Decorative: screen readers get their text from `Loading`. */
export const Skeleton = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={`animate-pulse rounded-md bg-border ${className}`} />
);

/** A wrapper for an area being loaded: informs screen readers and keeps the height so the page doesn't jump. */
export function Loading({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** A settings card being loaded: a title, a few lines, and one button. */
export const CardSkeleton = ({ lines = 3 }: { lines?: number }) => (
  <div aria-hidden className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface p-5">
    <Skeleton className="h-6 w-1/3" />
    {Array.from({ length: lines }, (_, index) => (
      <Skeleton key={index} className={`h-4 ${index % 2 ? "w-2/3" : "w-full"}`} />
    ))}
    <Skeleton className="h-11 w-32 rounded-pill" />
  </div>
);

/** One list row: two lines of text on the left, a button on the right. */
export const RowSkeleton = () => (
  <div aria-hidden className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4">
    <div className="flex flex-1 flex-col gap-2">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-3 w-1/3" />
    </div>
    <Skeleton className="h-11 w-20 rounded-pill" />
  </div>
);

/** An album or person card: a square cover and two lines of text. */
export const TileCardSkeleton = ({ round = false }: { round?: boolean }) => (
  <div aria-hidden className="flex flex-col gap-2 p-2">
    <Skeleton className={`aspect-square w-full ${round ? "rounded-full" : "rounded-xl"}`} />
    <Skeleton className="mx-1 h-4 w-2/3" />
    <Skeleton className="mx-1 h-3 w-1/3" />
  </div>
);
