"use client";

import { useTranslations } from "next-intl";
import { type PointerEvent, useEffect, useRef, useState } from "react";
import { useLivePress } from "@/lib/use-live-press";
import { LiveBadge } from "./live-badge";
import { LiveVideo } from "./live-video";

const MAX_SCALE = 5;
const SWIPE_DISTANCE = 60;
const WHEEL_COOLDOWN = 450;

type View = { scale: number; x: number; y: number };
type Point = { x: number; y: number };

const RESET: View = { scale: 1, x: 0, y: 0 };

type Props = {
  src: string;
  placeholder: string;
  alt: string;
  liveVideoId: string | null;
  /** Zoom mode: scrolling zooms in and out, hold the left button to pan. */
  zoomMode: boolean;
  /** The zoom level from the slider in the top bar, and reporting back when the zoom changes from scrolling or pinching. */
  zoom: number;
  onZoom: (scale: number) => void;
  onPrevious: () => void;
  onNext: () => void;
};

/**
 * The photo in the viewer: in zoom mode, scrolling zooms and holding the left button pans. Outside zoom mode, scrolling
 * moves to the previous or next photo. Pinching zooms on a touch screen, and swiping switches photos.
 * A Live Photo plays by holding the photo, or through the LIVE badge.
 */
export function ZoomableImage({ src, placeholder, alt, liveVideoId, zoomMode, zoom, onZoom, onPrevious, onNext }: Props) {
  const t = useTranslations("live");
  // A Live Photo plays when the pointer is over the photo (not over the LIVE badge), or when the photo is held on a touch screen.
  const live = useLivePress(liveVideoId !== null, { hover: true });
  const [progress, setProgress] = useState(0);
  const area = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const swipeStart = useRef<Point | null>(null);
  const [view, setView] = useState(RESET);
  const [touching, setTouching] = useState(false);

  function clamp(next: View): View {
    const scale = Math.min(MAX_SCALE, Math.max(1, next.scale));
    if (scale === 1) return RESET;
    const maxX = ((area.current?.clientWidth ?? 0) * (scale - 1)) / 2;
    const maxY = ((area.current?.clientHeight ?? 0) * (scale - 1)) / 2;
    return { scale, x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) };
  }

  /** Zoom with the point under the pointer staying in place. */
  function zoomAt(point: Point, factor: number) {
    const box = area.current?.getBoundingClientRect();
    if (!box) return;
    const px = point.x - box.left - box.width / 2;
    const py = point.y - box.top - box.height / 2;
    setView((current) => {
      const scale = Math.min(MAX_SCALE, Math.max(1, current.scale * factor));
      const ratio = scale / current.scale;
      return clamp({ scale, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio });
    });
  }

  // React attaches wheel listeners as passive, so preventDefault needs its own listener.
  const onWheel = useRef<(event: WheelEvent) => void>(undefined);
  const lastWheel = useRef(0);
  onWheel.current = (event) => {
    event.preventDefault();
    if (!zoomMode && view.scale === 1) {
      // One scroll gesture moves one photo. The pause absorbs the tail of a trackpad gesture that is still flowing.
      const now = Date.now();
      if (Math.abs(event.deltaY) < 4 || now - lastWheel.current < WHEEL_COOLDOWN) return;
      lastWheel.current = now;
      if (event.deltaY > 0) onNext();
      else onPrevious();
      return;
    }
    zoomAt({ x: event.clientX, y: event.clientY }, Math.exp(-event.deltaY / 300));
  };
  useEffect(() => {
    if (!zoomMode) setView(RESET);
  }, [zoomMode]);
  // The slider in the top bar sets the zoom, and conversely the zoom from scrolling is reported back to the slider.
  const reported = useRef(1);
  useEffect(() => {
    // A value we just reported ourselves comes back through the slider: ignore it, otherwise a fast scroll jumps back to the old value.
    if (Math.abs(reported.current - zoom) < 0.01) return;
    setView((current) =>
      Math.abs(current.scale - zoom) < 0.01
        ? current
        : clamp({ scale: zoom, x: (current.x * zoom) / current.scale, y: (current.y * zoom) / current.scale }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom]);
  useEffect(() => {
    reported.current = view.scale;
    onZoom(view.scale);
  }, [view.scale, onZoom]);
  useEffect(() => {
    const element = area.current;
    const listener = (event: WheelEvent) => onWheel.current?.(event);
    element?.addEventListener("wheel", listener, { passive: false });
    return () => element?.removeEventListener("wheel", listener);
  }, []);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    swipeStart.current =
      pointers.current.size === 1 && view.scale === 1 && !zoomMode ? { x: event.clientX, y: event.clientY } : null;
    setTouching(true);
    if (pointers.current.size === 1) live.handlers.onPointerDown(event);
    else live.stop();
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const before = pointers.current.get(event.pointerId);
    if (!before) return;
    live.handlers.onPointerMove(event);
    const now = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, now);

    if (other) {
      const distance = (point: Point) => Math.hypot(point.x - other.x, point.y - other.y);
      zoomAt({ x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }, distance(now) / Math.max(1, distance(before)));
    } else {
      setView((v) => (v.scale > 1 ? clamp({ ...v, x: v.x + now.x - before.x, y: v.y + now.y - before.y }) : v));
    }
  }

  function onPointerEnd(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    setTouching(pointers.current.size > 0);

    const start = swipeStart.current;
    swipeStart.current = null;
    live.stop();
    if (live.consumeHold() || !start || event.type === "pointercancel") return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
    if (dx > 0) onPrevious();
    else onNext();
  }

  return (
    <>
      <div
        ref={area}
        onContextMenu={live.handlers.onContextMenu}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerEnter={live.handlers.onPointerEnter}
        onPointerLeave={live.handlers.onPointerLeave}
        className={`absolute inset-0 touch-none select-none ${zoomMode || view.scale > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
      >
        <div
          className={`size-full ${touching ? "" : "transition-transform"}`}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          <img
            src={src}
            alt={alt}
            draggable={false}
            className="absolute inset-0 m-auto max-h-full max-w-full object-contain shadow-[0_6px_28px_rgba(0,0,0,0.3)]"
          />
          {liveVideoId && live.playing && (
            <LiveVideo videoId={liveVideoId} fit="contain" onEnded={live.stop} onProgress={setProgress} />
          )}
        </div>
      </div>
      {liveVideoId && (
        <LiveBadge
          aria-label={t("play")}
          onClick={live.play}
          className="absolute top-3 left-3"
        />
      )}
      {live.playing && (
        <div className="absolute inset-x-0 bottom-0 h-1">
          <div className="h-full origin-left bg-live" style={{ transform: `scaleX(${progress})` }} />
        </div>
      )}
    </>
  );
}
