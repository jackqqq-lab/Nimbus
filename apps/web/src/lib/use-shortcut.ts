import { useEffect, useRef } from "react";

/** Pintasan satu tombol. Diam saat pengguna sedang mengetik atau ada dialog yang terbuka. */
export function useShortcut(key: string, run: () => void) {
  const latest = useRef(run);
  latest.current = run;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== key || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      const typing = event.target instanceof Element && event.target.closest("input, textarea, select");
      if (typing || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      latest.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [key]);
}
