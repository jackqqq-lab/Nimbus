import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { analysisQuery } from "@/lib/queries";

/** How to install the face models when they are missing. Analysis progress is shown in `ProcessPopup`. */
export function AnalysisNotice() {
  const t = useTranslations("people");
  const { data } = useQuery(analysisQuery);
  if (!data || data.installed) return null;
  return (
    <div className="my-2 flex flex-col gap-2 rounded-sm bg-accent-soft px-3 py-2 text-small">
      <p>{t("missing")}</p>
      <code className="font-mono text-caption">npm run models</code>
    </div>
  );
}
