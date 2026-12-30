"use client";

import { CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Toast } from "@base-ui/react/toast";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Button, buttonStyle } from "@/components/ui/button";

/** Four tones: blue for normal, green for success, yellow for warning, red for failure or danger. */
export type Kind = "info" | "success" | "warning" | "danger";

/** The type name in Base UI. */
const TYPE: Record<Kind, string> = { info: "info", success: "success", warning: "warning", danger: "error" };
const KIND = Object.fromEntries(Object.entries(TYPE).map(([kind, type]) => [type, kind])) as Record<string, Kind>;

const TONES: Record<Kind, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "border-border bg-surface", icon: "text-accent", Icon: Info },
  success: { box: "border-success/40 bg-success-soft", icon: "text-success-text", Icon: CircleCheck },
  warning: { box: "border-warning/50 bg-warning-soft", icon: "text-warning-text", Icon: TriangleAlert },
  danger: { box: "border-danger/40 bg-danger-soft", icon: "text-danger-text", Icon: CircleAlert },
};

export type ToastAction = { label: string; onClick: () => void; danger?: boolean };

type CardProps = {
  kind?: Kind;
  /** Replace the tone's default icon, for example a spinner for a process. */
  icon?: ReactNode;
  children: ReactNode;
  /** 0 to 100. `null` means the process is running but its remainder isn't known. Without this there is no bar. */
  progress?: number | null;
  action?: ToastAction;
  /** The close button. */
  onClose?: () => void;
  /** Countdown: the bar shrinks over `ms`, then the card disappears via `onDone`. Pauses while the pointer is over the card. */
  countdown?: { ms: number; onDone: () => void };
  /** A process that may be hidden: the card shrinks to a bubble that can be reopened. */
  hideable?: boolean;
};

/** One card shape for all notifications and processes, so size, spacing, and color are the same. */
export function ToastCard({ kind = "info", icon, children, progress, action, onClose, hideable, countdown }: CardProps) {
  const t = useTranslations("common");
  const [hidden, setHidden] = useState(false);
  const { box, icon: iconTone, Icon } = TONES[kind];
  const glyph = icon ?? <Icon className="size-5" aria-hidden />;

  if (hidden)
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        aria-label={t("showProgress")}
        title={t("showProgress")}
        className={`panel pointer-events-auto grid size-11 place-items-center self-end rounded-full ${iconTone}`}
      >
        {glyph}
      </button>
    );

  return (
    <section className={`group/toast panel pointer-events-auto flex w-full flex-col gap-2 rounded-xl border p-3 text-small ${box}`}>
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 shrink-0 ${iconTone}`}>{glyph}</span>
        <div className="min-w-0 flex-1 py-0.5 font-semibold [overflow-wrap:anywhere]">{children}</div>
        {(hideable || onClose) && (
          <button
            type="button"
            onClick={hideable ? () => setHidden(true) : onClose}
            aria-label={hideable ? t("hideProgress") : t("close")}
            title={hideable ? t("hideProgress") : t("close")}
            className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-text-muted hover:bg-text/10"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
      </div>
      {progress !== undefined && (
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress === null ? undefined : Math.round(progress)}
          className="h-1.5 overflow-hidden rounded-pill bg-text/10"
        >
          <div
            className={`h-full rounded-pill bg-accent ${progress === null ? "w-1/3 animate-[slide_1.2s_ease-in-out_infinite]" : "origin-left transition-transform"}`}
            style={progress === null ? undefined : { transform: `scaleX(${progress / 100})`, width: "100%" }}
          />
        </div>
      )}
      {countdown && (
        <div className="h-1 overflow-hidden rounded-pill bg-text/10" aria-hidden>
          <div
            className="h-full origin-left rounded-pill bg-current opacity-50 [animation-name:drain] [animation-timing-function:linear] [animation-fill-mode:forwards] group-hover/toast:[animation-play-state:paused]"
            style={{ animationDuration: `${countdown.ms}ms` }}
            onAnimationEnd={countdown.onDone}
          />
        </div>
      )}
      {action && (
        <Button variant={action.danger ? "danger" : "primary"} className="self-end" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </section>
  );
}

/** A spinner icon for a running process. */
export const Spinner = () => <LoaderCircle className="size-5 animate-spin" aria-hidden />;

type ToastInput = { text: string; kind?: Kind; undo?: () => void };

export const DURATION: Record<Kind, number> = { info: 6000, success: 4000, warning: 7000, danger: 7000 };
const MAX = 4;

const ToastContext = createContext<(toast: ToastInput) => void>(() => {});
export const useToast = () => useContext(ToastContext);

/** One notification: stacked and shifted by Base UI, shown in the same card shape as the process cards. */
function Stack() {
  const t = useTranslations("common");
  const { toasts, close } = Toast.useToastManager();
  return (
    <>
      {toasts.map((toast) => {
        const kind = KIND[toast.type ?? "info"] ?? "info";
        const { box, icon, Icon } = TONES[kind];
        return (
          <Toast.Root
            key={toast.id}
            toast={toast}
            swipeDirection={["right", "down"]}
            className={`group/toast absolute right-0 bottom-0 z-[calc(100-var(--toast-index))] h-(--toast-calc-height) w-full origin-bottom rounded-xl border select-none ${box} panel pointer-events-auto text-small [--toast-calc-height:var(--toast-frontmost-height,var(--toast-height))] [--toast-gap:--spacing(3)] [--toast-peek:--spacing(3)] [--toast-scale:calc(max(0,1-(var(--toast-index)*.1)))] [--toast-shrink:calc(1-var(--toast-scale))] [transition:transform_.45s_cubic-bezier(.22,1,.36,1),opacity_.45s,height_.15s] transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*var(--toast-peek))-(var(--toast-shrink)*var(--toast-calc-height))))_scale(var(--toast-scale))] after:absolute after:bottom-full after:left-0 after:h-[calc(var(--toast-gap)+1px)] after:w-full data-expanded:h-(--toast-height) data-expanded:transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-offset-y)*-1+var(--toast-index)*var(--toast-gap)*-1+var(--toast-swipe-movement-y)))] data-limited:opacity-0 data-starting-style:transform-[translateY(calc(100%+16px))] data-ending-style:opacity-0 data-ending-style:transform-[translateY(calc(100%+16px))] data-[swipe-direction=right]:data-ending-style:transform-[translateX(calc(var(--toast-swipe-movement-x)+100%+16px))]`}
          >
            <Toast.Content className="flex flex-col gap-2 overflow-hidden p-3 transition-opacity duration-200 data-behind:not-data-expanded:opacity-0 data-expanded:opacity-100">
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 shrink-0 ${icon}`}>
                  <Icon className="size-5" aria-hidden />
                </span>
                <Toast.Title className="min-w-0 flex-1 py-0.5 font-semibold [overflow-wrap:anywhere]" />
                {toast.actionProps && (
                  <Toast.Action
                    className={buttonStyle("primary", "min-h-9 shrink-0 px-3")}
                    onClick={() => close(toast.id)}
                  />
                )}
                <Toast.Close
                  aria-label={t("close")}
                  className="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-text-muted hover:bg-text/10"
                >
                  <X className="size-4" aria-hidden />
                </Toast.Close>
              </div>
              {toast.timeout ? (
                <div className="h-1 overflow-hidden rounded-pill bg-text/10" aria-hidden>
                  <div
                    className="h-full origin-left rounded-pill bg-current opacity-50 [animation-fill-mode:forwards] [animation-name:drain] [animation-timing-function:linear] group-hover/toast:[animation-play-state:paused]"
                    style={{ animationDuration: `${toast.timeout}ms` }}
                  />
                </div>
              ) : null}
            </Toast.Content>
          </Toast.Root>
        );
      })}
    </>
  );
}

function Provider({ children, dock }: { children: ReactNode; dock?: ReactNode }) {
  const t = useTranslations("common");
  const { add } = Toast.useToastManager();
  const dockBox = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const show = useCallback(
    ({ text, kind = "info", undo }: ToastInput) => {
      add({
        title: text,
        type: TYPE[kind],
        timeout: DURATION[kind],
        actionProps: undo ? { children: t("undo"), onClick: undo } : undefined,
      });
    },
    [add, t],
  );
  // The process card sits at the bottom, and the notification stack sits right above it.
  useEffect(() => {
    const element = dockBox.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setDockHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <ToastContext value={show}>
      {children}
      <div
        ref={dockBox}
        aria-live="polite"
        className="pointer-events-none fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 flex w-[min(24rem,calc(100vw-24px))] flex-col gap-2 md:bottom-3"
      >
        {dock}
      </div>
      <Toast.Portal>
        <Toast.Viewport
          className="pointer-events-none fixed right-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 h-0 w-[min(24rem,calc(100vw-24px))] md:bottom-3"
          style={{ marginBottom: dockHeight ? dockHeight + 8 : 0 }}
        >
          <Stack />
        </Toast.Viewport>
      </Toast.Portal>
    </ToastContext>
  );
}

/** The bottom-right corner: the process card (`dock`) at the base, stacked notifications above it. */
export function ToastProvider({ children, dock }: { children: ReactNode; dock?: ReactNode }) {
  return (
    <Toast.Provider limit={MAX}>
      <Provider dock={dock}>{children}</Provider>
    </Toast.Provider>
  );
}
