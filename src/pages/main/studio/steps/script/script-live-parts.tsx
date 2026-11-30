import type { ReactNode } from "react";

/** A titled box of the live screens. */
export function Card({
  title,
  children,
  className = "",
  mark,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  /** A name the cursors can find this box by (`data-live`). */
  mark?: string;
}) {
  return (
    <section
      data-live={mark}
      className={`flex min-h-0 shrink-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-white/[0.03] ${className}`}
    >
      <header className="border-b border-gray-200 px-3.5 py-2 text-[13px] font-semibold dark:border-gray-800">
        {title}
      </header>
      {children}
    </section>
  );
}

export type StepState = "done" | "active" | "waiting";

export function StepRow({
  state,
  label,
  note,
  mark,
}: {
  state: StepState;
  label: string;
  note?: string;
  mark?: string;
}) {
  return (
    <li data-live={mark} className="flex items-start gap-2.5 py-1.5 text-xs">
      <span
        className={`mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full ${
          state === "done"
            ? "bg-green-500"
            : state === "active"
              ? "border-2 border-brand-500"
              : "border-2 border-gray-300 dark:border-gray-700"
        }`}
      >
        {state === "done" && (
          <svg
            viewBox="0 0 12 12"
            className="size-2.5"
            fill="none"
            stroke="#fff"
            strokeWidth="2"
          >
            <path d="M2.5 6.5l2.3 2.3 4.7-5" />
          </svg>
        )}
        {state === "active" && (
          <span className="size-1.5 animate-pulse rounded-full bg-brand-500" />
        )}
      </span>
      <span className="min-w-0">
        <span
          className={
            state === "waiting"
              ? "text-gray-400 dark:text-gray-500"
              : "text-gray-800 dark:text-white/90"
          }
        >
          {label}
        </span>
        {note && (
          <span className="mt-0.5 block break-words text-gray-500 dark:text-gray-400">
            {note}
          </span>
        )}
      </span>
    </li>
  );
}

/** The frame both live views sit in: their screen, then a line with what is going on, the time, and the warning not to leave. */
export function LiveFrame({
  hint,
  clock,
  warning,
  overlay,
  children,
}: {
  hint: string;
  clock: string;
  warning: string;
  /** Drawn over the screen (the cursors of the agents at work). */
  overlay?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="absolute inset-0 flex flex-col bg-white text-gray-800 dark:bg-gray-900 dark:text-white/90"
    >
      {children}
      {overlay}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-gray-200 px-4 py-2 text-xs dark:border-white/10">
        <p className="min-w-0 flex-1 text-gray-600 dark:text-gray-300">
          {hint}
        </p>
        <p className="font-jetbrains-mono text-gray-500">{clock}</p>
        <p className="w-full text-amber-600 sm:w-auto dark:text-amber-400">
          {warning}
        </p>
      </div>
    </div>
  );
}
