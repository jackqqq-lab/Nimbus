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

/** Kotak abu-abu seukuran konten yang sedang dimuat. */
export const Skeletons = ({ count, className }: SkeletonProps) =>
  Array.from({ length: count }, (_, index) => (
    <div key={index} aria-hidden className={`animate-pulse bg-border ${className}`} />
  ));

/** Satu balok abu-abu berdenyut. Dekoratif: pembaca layar mendapat teks dari `Loading`. */
export const Skeleton = ({ className = "" }: { className?: string }) => (
  <div aria-hidden className={`animate-pulse rounded-md bg-border ${className}`} />
);

/** Pembungkus area yang sedang dimuat: memberi tahu pembaca layar dan menjaga tinggi supaya halaman tidak melompat. */
export function Loading({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Kartu pengaturan yang sedang dimuat: judul, beberapa baris, dan satu tombol. */
export const CardSkeleton = ({ lines = 3 }: { lines?: number }) => (
  <div aria-hidden className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface p-5">
    <Skeleton className="h-6 w-1/3" />
    {Array.from({ length: lines }, (_, index) => (
      <Skeleton key={index} className={`h-4 ${index % 2 ? "w-2/3" : "w-full"}`} />
    ))}
    <Skeleton className="h-11 w-32 rounded-pill" />
  </div>
);

/** Satu baris daftar: teks dua baris di kiri, tombol di kanan. */
export const RowSkeleton = () => (
  <div aria-hidden className="flex items-center gap-3 rounded-lg border border-border bg-surface p-4">
    <div className="flex flex-1 flex-col gap-2">
      <Skeleton className="h-4 w-1/2" />
      <Skeleton className="h-3 w-1/3" />
    </div>
    <Skeleton className="h-11 w-20 rounded-pill" />
  </div>
);

/** Kartu album atau orang: sampul persegi dan dua baris teks. */
export const TileCardSkeleton = ({ round = false }: { round?: boolean }) => (
  <div aria-hidden className="flex flex-col gap-2 p-2">
    <Skeleton className={`aspect-square w-full ${round ? "rounded-full" : "rounded-xl"}`} />
    <Skeleton className="mx-1 h-4 w-2/3" />
    <Skeleton className="mx-1 h-3 w-1/3" />
  </div>
);
