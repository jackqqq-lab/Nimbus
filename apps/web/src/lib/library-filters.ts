"use client";

import { useRouter, useSearchParams } from "next/navigation";

/** Parameters in the Library URL. The date comes from Memories, the area from Map. Anything else is ignored. */
const KEYS = ["from", "to", "bbox"] as const;
export type FilterKey = (typeof KEYS)[number];

/** The URL is the source of truth, but the page stays the same: `router.replace` only changes the query. */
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
