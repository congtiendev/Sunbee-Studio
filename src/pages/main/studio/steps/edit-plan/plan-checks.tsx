import { useTranslations } from "@/i18n";
import type { EditPlanDiagnostic } from "@shared/edit-plan";

/** Fixed first: what a person must redo upstream, then what the builder only notes. */
const OWNER_ORDER: EditPlanDiagnostic["owner"][] = [
  "scene-prompt",
  "image-prompt",
  "asset",
  "builder",
];
const SHOWN_PER_OWNER = 12;

/**
 * The builder's own check of the plan, so nobody has to review it by eye: every problem it found and could not
 * fix itself, grouped by the step that owns the fix (re-plan the shots, rewrite a prompt, redo a picture), each
 * with its scene and shot. What it fixed on its own is folded away underneath.
 */
export function PlanChecks({
  diagnostics,
}: {
  diagnostics: EditPlanDiagnostic[];
}) {
  const t = useTranslations("videoStudio.editPlan.checks");
  const open = diagnostics.filter(
    (d) => !d.autoFixed && d.severity !== "info",
  );
  const fixed = diagnostics.filter((d) => d.autoFixed);
  const where = (d: EditPlanDiagnostic) =>
    d.sceneIndex == null
      ? ""
      : d.shotOrder == null
        ? t("scene", { scene: d.sceneIndex })
        : t("sceneShot", { scene: d.sceneIndex, shot: d.shotOrder });

  if (open.length === 0) {
    return (
      <p className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300">
        {t("clean")}
      </p>
    );
  }
  return (
    <div className="space-y-3 rounded-2xl bg-red-50 p-4 dark:bg-red-500/10">
      <p className="text-sm font-semibold text-red-700 dark:text-red-300">
        {t("title", { count: open.length })}
      </p>
      {OWNER_ORDER.map((owner) => {
        const items = open
          .filter((d) => d.owner === owner)
          .sort(
            (a, b) =>
              (a.sceneIndex ?? 0) - (b.sceneIndex ?? 0) ||
              (a.shotOrder ?? 0) - (b.shotOrder ?? 0),
          );
        if (items.length === 0) return null;
        return (
          <details key={owner} open className="text-sm">
            <summary className="cursor-pointer font-medium text-red-700 dark:text-red-300">
              {t(`owners.${owner}`, { count: items.length })}
            </summary>
            <ul className="mt-2 space-y-1 ps-4 text-xs text-gray-700 dark:text-gray-300">
              {items.slice(0, SHOWN_PER_OWNER).map((d, i) => (
                <li key={i} className="list-disc">
                  {where(d) && (
                    <span className="font-medium text-gray-900 dark:text-white">
                      {where(d)}:{" "}
                    </span>
                  )}
                  {d.message}
                  <span className="ms-1 text-gray-400 dark:text-gray-500">
                    ({d.ruleId})
                  </span>
                </li>
              ))}
              {items.length > SHOWN_PER_OWNER && (
                <li className="list-none text-gray-500 dark:text-gray-400">
                  {t("andMore", { count: items.length - SHOWN_PER_OWNER })}
                </li>
              )}
            </ul>
          </details>
        );
      })}
      {fixed.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-gray-600 dark:text-gray-400">
            {t("fixed", { count: fixed.length })}
          </summary>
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
