import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { pathParams, studioUrl } from "@/lib/paths";
import {
  FIX_STEP_ORDER,
  fixStepOf,
  type EditPlanDiagnostic,
  type FixStep,
} from "@shared/edit-plan";

const SHOWN_PER_STEP = 12;

/**
 * The builder's own check of the plan, so nobody has to review it by eye: every problem it found and could not fix
 * itself, grouped by the step that owns the fix (plan "tối ưu quy trình", giai đoạn 5) — the script, the shots, the
 * pictures, the edit — upstream first, each group with the way to its step. What it fixed on its own is folded away.
 */
export function PlanChecks({
  diagnostics,
  videoId,
  onOpenIssues,
}: {
  diagnostics: EditPlanDiagnostic[];
  videoId: string;
  /** Opens the box of problems (where pictures to make again are sent to step 2). */
  onOpenIssues?: () => void;
}) {
  const t = useTranslations("videoStudio.editPlan.checks");
  const open = diagnostics.filter((d) => !d.autoFixed && d.severity !== "info");
  const fixed = diagnostics.filter((d) => d.autoFixed);
  const where = (d: EditPlanDiagnostic) =>
    d.sceneIndex == null
      ? ""
      : d.shotOrder == null
        ? t("scene", { scene: d.sceneIndex })
        : t("sceneShot", { scene: d.sceneIndex, shot: d.shotOrder });
  /** A step of this video in a new tab (this one keeps the build), with what it should do. */
  const openStep = (step: string, params: Record<string, string> = {}) => {
    const url = new URL(studioUrl(videoId, step), window.location.origin);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    window.open(url.toString(), "_blank");
  };
  const scenesOf = (items: EditPlanDiagnostic[]) =>
    [...new Set(items.flatMap((d) => (d.sceneIndex == null ? [] : [d.sceneIndex])))].sort((a, b) => a - b);
  const actionOf = (step: FixStep, items: EditPlanDiagnostic[]) => {
    const scenes = scenesOf(items);
    switch (step) {
      case "script":
        return { label: t("actions.script"), run: () => openStep("script") };
      case "shots":
        return scenes.length
          ? { label: t("actions.shots", { scenes: scenes.join(", ") }), run: () => openStep("assets", { [pathParams.redoScenes]: scenes.join(",") }) }
          : null;
      case "picture":
        return onOpenIssues
          ? { label: t("actions.picture"), run: onOpenIssues }
          : { label: t("actions.pictureStep"), run: () => openStep("assets") };
      default:
        return null;
    }
  };

  if (open.length === 0) {
    return (
      <p className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
        {t("clean")}
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl bg-red-50 p-4 dark:bg-red-500/10">
      <p className="text-sm font-semibold text-red-700 dark:text-red-300">{t("title", { count: open.length })}</p>
      {FIX_STEP_ORDER.map((step) => {
        const items = open
          .filter((d) => fixStepOf(d.owner) === step)
          .sort((a, b) => (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0) || (a.shotOrder ?? 0) - (b.shotOrder ?? 0));
        if (items.length === 0) return null;
        const action = actionOf(step, items);
        return (
          <details key={step} open className="text-sm">
            <summary className="cursor-pointer font-medium text-red-700 dark:text-red-300">
              {t(`steps.${step}`, { count: items.length })}
            </summary>
            {action && (
              <Button type="button" variant="outline" size="sm" className="mt-2 ms-4 rounded-full" onClick={action.run}>
                {action.label}
              </Button>
            )}
            <ul className="mt-2 space-y-1 ps-4 text-xs text-gray-700 dark:text-gray-300">
              {items.slice(0, SHOWN_PER_STEP).map((d, i) => (
                <li key={i} className="list-disc">
                  {where(d) && <span className="font-medium text-gray-900 dark:text-white">{where(d)}: </span>}
                  {d.message}
                  <span className="ms-1 text-gray-400 dark:text-gray-500">({d.ruleId})</span>
                </li>
              ))}
              {items.length > SHOWN_PER_STEP && (
                <li className="list-none text-gray-500 dark:text-gray-400">
                  {t("andMore", { count: items.length - SHOWN_PER_STEP })}
                </li>
              )}
            </ul>
          </details>
        );
      })}
      {fixed.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-gray-600 dark:text-gray-400">{t("fixed", { count: fixed.length })}</summary>
          <ul className="mt-2 space-y-1 ps-4 text-gray-600 dark:text-gray-400">
            {fixed.slice(0, 40).map((d, i) => (
              <li key={i} className="list-disc">
                {where(d) && `${where(d)}: `}
                {d.message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
