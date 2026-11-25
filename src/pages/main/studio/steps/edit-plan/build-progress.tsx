import { Progress } from "@/components/ui/progress-bar";
import type { EditBuildProgress } from "@shared/edit-plan";

/** The bar and what the build is doing: "42% · AI đặt vị trí các lớp". */
export function BuildProgressBar({ progress, title }: { progress: EditBuildProgress; title: string }) {
  return (
    <div className="space-y-1.5 rounded-2xl bg-gray-50 px-4 py-3 dark:bg-white/[0.04]" role="status" aria-live="polite">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-gray-800 dark:text-white/90">{title}</p>
        <p className="text-sm font-semibold text-brand-600 tabular-nums dark:text-brand-400">{progress.percent}%</p>
      </div>
      <Progress value={progress.percent} />
      {progress.label && <p className="truncate text-xs text-gray-500 dark:text-gray-400">{progress.label}</p>}
    </div>
  );
}
