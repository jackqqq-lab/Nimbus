"use client";

import { useSyncExternalStore } from "react";

const CHANGED = "nimbus:preference-changed";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Pilihan pengguna yang disimpan di browser ini. Nilai pertama dipakai kalau belum pernah dipilih. */
function preference<T extends string>(name: string, values: readonly [T, ...T[]]) {
  const key = `nimbus:${name}`;
  const read = () => values.find((value) => value === localStorage.getItem(key)) ?? values[0];
  return {
    use: () => useSyncExternalStore(subscribe, read, () => values[0]),
    set: (value: T) => {
      localStorage.setItem(key, value);
      window.dispatchEvent(new Event(CHANGED));
    },
  };
}

/** Apakah Live Photo diputar saat kursor diarahkan ke foto. */
export const liveAutoplay = preference("live-autoplay", ["on", "off"]);

/** Jenis isi Library: semua, foto biasa, Live Photo, atau video. Nilainya sama dengan parameter `kind` di API. */
export const KINDS = ["all", "photo", "live", "video"] as const;
export type Kind = (typeof KINDS)[number];
export const kindFilter = preference("kind", KINDS);

export const ZOOMS = ["day", "month", "year", "all"] as const;
export type Zoom = (typeof ZOOMS)[number];
export const timelineZoom = preference("zoom", ZOOMS);

/** Ukuran thumbnail di Library, 1 terkecil sampai 5 terbesar. */
export const GRID_SIZES = ["3", "1", "2", "4", "5"] as const;
export const gridSize = preference("grid-size", GRID_SIZES);
