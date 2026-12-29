import { type MouseEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import { liveAutoplay } from "./preference";

const DELAY = 400;
const MOVE_TOLERANCE = 10;

/**
 * Plays a Live Photo when the pointer rests over the photo (mouse), or when the photo is long-pressed (touch).
 * Attach `handlers` to the photo's element.
 */
export function useLivePress(enabled: boolean, { hover }: { hover: boolean }) {
  const autoplay = liveAutoplay.use() === "on";
  const timer = useRef<number>(undefined);
  const start = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const [playing, setPlaying] = useState(false);

  const stop = useCallback(() => {
    window.clearTimeout(timer.current);
    setPlaying(false);
  }, []);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const startLater = (onStart?: () => void) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      onStart?.();
      setPlaying(true);
    }, DELAY);
  };

  const canHover = () => hover && enabled && autoplay && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return {
    playing: enabled && playing,
    play: () => setPlaying(true),
    stop,
    handlers: {
      onPointerEnter: (event: PointerEvent) => {
        if (event.pointerType === "mouse" && canHover()) startLater();
      },
      onPointerLeave: stop,
      onPointerDown: (event: PointerEvent) => {
        held.current = false;
        start.current = { x: event.clientX, y: event.clientY };
        if (!enabled || (hover && event.pointerType === "mouse")) return;
        startLater(() => {
          held.current = true;
        });
      },
      onPointerMove: (event: PointerEvent) => {
        if (event.pointerType === "mouse" && hover) return;
        const moved = Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y);
        if (moved > MOVE_TOLERANCE && !held.current) window.clearTimeout(timer.current);
      },
      onPointerUp: (event: PointerEvent) => {
        if (event.pointerType !== "mouse" || !hover) stop();
      },
      onPointerCancel: stop,
      onContextMenu: (event: MouseEvent) => {
        // A long press on a phone must not bring up the image's default menu.
        if (held.current) event.preventDefault();
      },
    },
    /** True if this click is actually the end of a long press. */
    consumeHold: () => {
      const wasHeld = held.current;
      held.current = false;
      return wasHeld;
    },
  };
}
