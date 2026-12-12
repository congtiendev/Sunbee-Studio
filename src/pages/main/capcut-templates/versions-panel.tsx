import { Spinner } from "@/components/ui/spinner";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { PanelTitle } from "@/pages/main/studio/steps/edit-plan/editor-ui";
import { cn } from "@/utils";
import type {
  CapcutTemplateVersion,
  CapcutTemplateWork,
} from "@shared/capcut-templates";
import { useEffect, useState } from "react";
import { sameWork } from "./work";

/**
 * The template's saved versions (4/12/2026, the user: "save versions too"): every "Lưu bản nháp" keeps the slots'
 * picks + the voice; "Dùng lại" puts one back in the editor (saved again only when the user saves).
 */
export function VersionsPanel({
  templateId,
  current,
  onRestore,
}: {
  templateId: string;
  current: CapcutTemplateWork;
  onRestore: (work: CapcutTemplateWork) => void;
}) {
  const t = useTranslations("capcutTemplates.versions");
  const [versions, setVersions] = useState<CapcutTemplateVersion[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient.capcutTemplates
      .versions(templateId)
      .then((list) => active && setVersions(list))
      .catch(
        (err) =>
          active && setError(err instanceof Error ? err.message : String(err)),
      );
    return () => {
      active = false;
    };
  }, [templateId]);

  if (versions !== null && versions.length === 0 && !error)
    return <p className="text-xs text-[#9A9A9A]">{t("empty")}</p>;
  return (
    <section className="space-y-2">
      <PanelTitle>{t("title")}</PanelTitle>
      {versions === null && !error ? <Spinner className="size-4" /> : null}
      {error ? <p className="text-xs text-red-400">{error}</p> : null}
      <ul className="custom-scrollbar max-h-48 space-y-1 overflow-y-auto">
        {(versions ?? []).map((v) => {
          const isCurrent = sameWork(v.work, current);
          const pictures = v.work.photoFileIds.filter(Boolean).length;
          const lines =
            v.work.voice?.lines.filter((l) => l.text.trim()).length ?? 0;
          return (
            <li
              key={v.id}
              className={cn(
                "flex items-center gap-2 rounded-lg border px-2.5 py-1.5",
                isCurrent
                  ? "border-[#2D8CEB]/60 bg-[#2D8CEB]/[0.06]"
                  : "border-[#2E2E2E] bg-[#1B1B1B]",
              )}
            >
              <span className="text-xs font-semibold text-white">
                V{v.number}
              </span>
              <span className="min-w-0 flex-1 truncate text-[11px] text-[#9A9A9A]">
                {new Date(v.createdAt).toLocaleString()} ·{" "}
                {t("summary", { pictures, lines })}
              </span>
              {isCurrent ? (
                <span className="text-[11px] text-[#4BA3FF]">
                  {t("current")}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => onRestore(v.work)}
                  className="cursor-pointer text-[11px] font-medium text-[#4BA3FF] hover:text-white"
                >
                  {t("restore")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
