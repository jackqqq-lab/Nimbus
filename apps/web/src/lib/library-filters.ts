"use client";

import { useRouter, useSearchParams } from "next/navigation";

/** Parameter di URL Library. Tanggal berasal dari Kenangan, area dari Peta. Yang lain diabaikan. */
const KEYS = ["from", "to", "bbox"] as const;
export type FilterKey = (typeof KEYS)[number];

/** URL jadi sumber kebenaran, tapi halamannya tetap sama: `router.replace` hanya mengganti query. */
export function useLibraryFilters() {
  const router = useRouter();
  const params = useSearchParams();

  const get = (name: FilterKey) => params.get(name) ?? "";
  const query = new URLSearchParams(KEYS.flatMap((key) => (params.get(key) ? [[key, params.get(key)!]] : []))).toString();

  const clear = (keys: readonly FilterKey[]) => {
    const next = new URLSearchParams(query);
    for (const key of keys) next.delete(key);
    const text = next.toString();
    router.replace(text ? `/?${text}` : "/", { scroll: false });
  };

  const set = (patch: Partial<Record<FilterKey, string>>) => {
    const next = new URLSearchParams(query);
    for (const [key, value] of Object.entries(patch)) next.set(key, value);
    router.replace(`/?${next}`, { scroll: false });
  };

  return { get, set, clear, query };
}
