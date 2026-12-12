import { FILM_CRITERIA, FILM_SPEC, type FilmCriterion, type FilmCriterionScore } from "@shared/film-standard";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";

/**
 * The "chuẩn phim" table as a row of chips (giai đoạn 7): ✓ a criterion nothing found a fault in, ✗ with how many the
 * build left open and how many the MP4 showed. `builder` alone (the score line) or a full table (after an MP4 review).
 */
export function FilmStandardChips({
  builder,
  table,
}: {
  builder?: Record<FilmCriterion, number>;
  table?: FilmCriterionScore[];
}) {
  const t = useTranslations("videoStudio.editPlan.film");
  const rows: FilmCriterionScore[] =
    table ?? (builder ? FILM_CRITERIA.map((key) => ({ key, builder: builder[key], pass: builder[key] === 0 })) : []);
  if (rows.length === 0) return null;
  const passed = rows.filter((r) => r.pass).length;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className={cn("font-semibold", passed === rows.length ? "text-emerald-600 dark:text-emerald-400" : "text-gray-800 dark:text-white/90")}>
        {t("title", { passed, total: rows.length })}
      </span>
      {rows.map((row) => (
        <span
          key={row.key}
          title={`${FILM_SPEC.get(row.key)?.vi ?? ""}\n${t("counts", { builder: row.builder, viewer: row.viewer ?? "—" })}`}
          className={cn(
            "rounded-full border px-2 py-0.5 text-[11px]",
            row.pass
              ? "border-emerald-300 text-emerald-700 dark:border-emerald-800 dark:text-emerald-400"
              : "border-red-300 text-red-600 dark:border-red-900 dark:text-red-400",
          )}
        >
          {row.pass ? "✓" : "✗"} {t(`criteria.${row.key}`)}
          {!row.pass && ` ${row.builder + (row.viewer ?? 0)}`}
        </span>
      ))}
    </span>
  );
}
