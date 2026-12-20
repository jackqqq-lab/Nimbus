import { useTranslations } from "next-intl";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const DURATION = 6000;

type Toast = { text: string; undo?: () => void };

const ToastContext = createContext<(toast: Toast) => void>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("common");
  const [toast, setToast] = useState<Toast | null>(null);
  const show = useCallback((next: Toast) => setToast(next), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), DURATION);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext value={show}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 flex md:bottom-20 md:left-24 lg:left-[260px]"
      >
        {toast && (
          <div className="panel pointer-events-auto flex min-h-12 items-center gap-2 rounded-xl py-1 pr-1 pl-4 text-small font-semibold">
            <span className="py-2">{toast.text}</span>
            {toast.undo && (
              <Button
                variant="ghost"
                className="text-accent-text"
                onClick={() => {
                  toast.undo?.();
                  setToast(null);
                }}
              >
                {t("undo")}
              </Button>
            )}
          </div>
        )}
      </div>
    </ToastContext>
  );
}
