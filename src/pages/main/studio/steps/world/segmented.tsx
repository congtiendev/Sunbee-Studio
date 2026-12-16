import { cn } from "@/utils";

/** Pills in one tray: the chosen one is raised. */
export function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; badge: number }[];
}) {
  return (
    <div
      role="group"
      className="inline-flex items-center gap-0.5 rounded-xl bg-gray-100 p-1 dark:bg-white/5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors",
            o.value === value
              ? "bg-white text-gray-900 shadow-theme-xs dark:bg-gray-800 dark:text-white"
              : "text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white",
          )}
        >
          {o.label}
          {o.badge > 0 && (
            <span className="rounded-full bg-red-500 px-1.5 text-[11px] text-white tabular-nums">
              {o.badge}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
