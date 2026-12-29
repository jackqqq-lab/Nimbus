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

/** The user's choices, stored in this browser. The first value is used when nothing has been chosen yet. */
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

/** Whether a Live Photo plays when the pointer is over the photo. */
export const liveAutoplay = preference("live-autoplay", ["on", "off"]);

/** The kind of Library content: all, regular photos, Live Photos, or videos. The value matches the `kind` parameter in the API. */
export const KINDS = ["all", "photo", "live", "video"] as const;
export type Kind = (typeof KINDS)[number];
export const kindFilter = preference("kind", KINDS);

export const ZOOMS = ["day", "month", "year", "all"] as const;
export type Zoom = (typeof ZOOMS)[number];
export const timelineZoom = preference("zoom", ZOOMS);

/** The thumbnail size in the Library, 1 smallest to 5 largest. */
export const GRID_SIZES = ["3", "1", "2", "4", "5"] as const;
export const gridSize = preference("grid-size", GRID_SIZES);
