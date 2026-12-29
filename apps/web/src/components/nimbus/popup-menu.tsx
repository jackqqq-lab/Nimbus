"use client";

import type { LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";

export type Point = { x: number; y: number };
export type MenuItem = { label: string; icon?: LucideIcon; danger?: boolean; /** The keyboard shortcut that actually applies, shown on the right. */ shortcut?: string; onClick: () => void };

type Props = {
  /** Where the menu sits on screen: the pointer for a right-click, or the corner of the "…" button. */
  point: Point;
  groups: MenuItem[][];
  /** Called when the menu closes by itself: Esc or a click outside. Choosing an item closes it through that item's own `onClick`. */
  onDismiss: () => void;
};

/** A small list of actions at a given point. Shared by right-click and the "…" button. */
export function PopupMenu({ point, groups, onDismiss }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const backdrop = useRef<HTMLDivElement>(null);

  // While the menu is open only the menu can be touched: a click outside closes it, and the page doesn't scroll.
  useEffect(() => {
    const layer = backdrop.current;
    if (!layer) return;
    const stop = (event: Event) => event.preventDefault();
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onDismiss();
    };
    layer.addEventListener("wheel", stop, { passive: false });
    layer.addEventListener("touchmove", stop, { passive: false });
    window.addEventListener("keydown", escape, true);
    return () => {
      layer.removeEventListener("wheel", stop);
      layer.removeEventListener("touchmove", stop);
      window.removeEventListener("keydown", escape, true);
    };
  }, [onDismiss]);

  useEffect(() => {
    const menu = element.current;
    if (!menu) return;
    // The covering layer is drawn first so it sits below the menu.
    backdrop.current?.showPopover();
    menu.showPopover();
    // Shift it so the menu doesn't leave the screen.
    const box = menu.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(point.x, innerWidth - box.width - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(point.y, innerHeight - box.height - 8))}px`;
    menu.querySelector<HTMLElement>("button")?.focus();
  }, [point]);

  return (
    <>
    <div
      ref={backdrop}
      popover="manual"
      aria-hidden
      onPointerDown={onDismiss}
      onContextMenu={(event) => {
        event.preventDefault();
        onDismiss();
      }}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none border-0 bg-transparent p-0"
    />
    <div
      ref={element}
      popover="manual"
      role="menu"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      className="panel fixed inset-auto m-0 w-56 rounded-lg p-1 text-text"
      style={{ left: point.x, top: point.y }}
    >
      {groups.map((group, index) => (
        <div key={index} role="group" className={index > 0 ? "mt-1 border-t border-border pt-1" : ""}>
          {group.map(({ label, icon: Icon, danger, shortcut, onClick }) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={onClick}
              className={`flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-small font-medium hover:bg-surface-muted focus-visible:bg-surface-muted ${
                danger ? "text-danger" : ""
              }`}
            >
              <span className="grid size-4 place-items-center">
                {Icon && <Icon className={`size-4 ${danger ? "" : "text-accent"}`} />}
              </span>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {shortcut && <kbd className="shrink-0 font-sans text-caption font-normal text-text-muted">{shortcut}</kbd>}
            </button>
          ))}
        </div>
      ))}
    </div>
    </>
  );
}
