import { useCapcutSupport } from "@/hooks/use-capcut-support";
import { useEffect, useState } from "react";
import { useTranslations } from "@/i18n";
import { apiClient } from "@/lib/api-client";
import { cn } from "@/utils";
import { FilmStandardChips } from "./film-standard";

type Score = Awaited<ReturnType<typeof apiClient.editPlan.scores>>["scores"][number];

/**
 * The build's score beside the last one (plan "tối ưu quy trình", giai đoạn 6): golden shots matched, open faults per
 * step, rules fighting — so a build is seen at a glance to be better or worse than the one before.
 */
export function BuildScoreLine({ videoId, builtAt }: { videoId: string; builtAt?: string }) {
  const t = useTranslations("videoStudio.editPlan.score");
  const capcut = useCapcutSupport() === true;
  const [scores, setScores] = useState<Score[] | null>(null);
  useEffect(() => {
    let active = true;
    apiClient.editPlan
      .scores(videoId)
      .then(({ scores: list }) => {
        if (active) setScores(list);
      })
      .catch(() => {
        // Without them the step works as before.
      });
    return () => {
      active = false;
    };
  }, [videoId, builtAt]);
  const [now, before] = scores ?? [];
  if (!now) return null;
  const faults = (s: Score) => s.openByStep.script + s.openByStep.shots + s.openByStep.picture + s.openByStep.edit;
  const trend = before ? faults(now) - faults(before) : 0;
  const goldenDropped = Boolean(now.golden && before?.golden && now.golden.matching < before.golden.matching);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-gray-200 px-4 py-3 text-xs text-gray-600 dark:border-gray-800 dark:text-gray-400">
      <span className="font-semibold text-gray-800 dark:text-white/90">{t("title")}</span>
      <span className={cn(goldenDropped && "font-semibold text-red-500 dark:text-red-400")}>
        {now.golden ? t("golden", { matching: now.golden.matching, total: now.golden.total }) : t("noGolden")}
      </span>
      <span>
        {t("faults", {
          script: now.openByStep.script,
          shots: now.openByStep.shots,
          picture: now.openByStep.picture,
          edit: now.openByStep.edit,
        })}
      </span>
      {now.film && <FilmStandardChips builder={now.film} />}
      {now.ruleConflicts > 0 &&<span>{t("conflicts", { count: now.ruleConflicts })}</span>}
      {now.renderDrift && (
        <span
          className={cn(now.renderDrift.matching < now.renderDrift.total && "text-amber-600 dark:text-amber-400")}
          title={now.renderDrift.worst.join(", ")}
        >
          {t(capcut ? "render" : "renderCodeOnly", { matching: now.renderDrift.matching, total: now.renderDrift.total })}
          {now.renderDrift.worst.length > 0 && ` — ${t("renderWorst", { shots: now.renderDrift.worst.slice(0, 3).join(", ") })}`}
        </span>
      )}
      {before && (
        <span
          className={cn(
            "font-medium",
            trend < 0 && "text-emerald-600 dark:text-emerald-400",
            trend > 0 && "text-red-500 dark:text-red-400",
          )}
        >
          {trend === 0 ? t("same") : trend < 0 ? t("better", { count: -trend }) : t("worse", { count: trend })}
        </span>
      )}
    </div>
  );
}
