import { CloudOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function LoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("common");
  return (
    <div role="alert" className="grid min-h-[60dvh] place-content-center justify-items-center gap-4 p-6 text-center">
      <CloudOff className="size-12 text-text-muted" aria-hidden />
      <p className="max-w-sm">{t("loadError")}</p>
      <Button onClick={onRetry}>{t("retry")}</Button>
    </div>
  );
}
