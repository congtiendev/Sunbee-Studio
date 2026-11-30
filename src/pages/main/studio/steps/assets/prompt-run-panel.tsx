import { CheckIcon } from "@/icons";
import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import { useEffect, useRef, useState } from "react";

/** One line of a run's log: a round of shot planning or of prompt writing, as it starts and ends. */
export interface RunLogEntry {
  id: number;
  text: string;
  /** What the round gave ("12 shot · 18 ảnh"). */
  detail?: string;
  state: "working" | "done" | "error";
  at: number;
  doneAt?: number;
}

const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The prompt dialog's run, live in the workflow column: a ring for the share done, what is being done now, the time
 * it has taken, and the log of its rounds (each round of planning or writing as it starts and ends, with what it
 * gave). Everything is what the dialog really did — nothing here moves on its own.
 */
export function PromptRunPanel({
  running,
  title,
  subtitle,
  done,
  total,
  since,
  log,
}: {
  running: boolean;
  title: string;
  subtitle: string;
  done: number;
  total: number;
  since: number | null;
  log: RunLogEntry[];
}) {
  const t = useTranslations("videoStudio.assets.batchPrompt.live");
  const share = total > 0 ? Math.min(1, done / total) : 0;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [running]);
  const last = log.at(-1);
  const elapsed = since
    ? (running ? now : (last?.doneAt ?? last?.at ?? now)) - since
    : 0;
  const box = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [log.length]);

  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border bg-[#181818] transition-colors duration-500",
        running
          ? "border-[#2D8CEB]/40 shadow-[0_0_24px_rgba(45,140,235,0.12)]"
          : "border-[#2A2A2A]",
      )}
    >
      {running && (
        <div className="h-0.5 animate-shimmer bg-[linear-gradient(90deg,transparent,#4BA3FF,transparent)] bg-[length:45%_100%] bg-no-repeat" />
      )}
      <div className="flex items-center gap-3 p-3">
        {/* The ring: the share of the run done */}
        <div className="relative size-14 shrink-0">
          <svg viewBox="0 0 56 56" className="size-full -rotate-90">
            <circle
              cx="28"
              cy="28"
              r={R}
              fill="none"
              stroke="#2A2A2A"
              strokeWidth="5"
            />
            <circle
              cx="28"
              cy="28"
              r={R}
              fill="none"
              stroke={running ? "#2D8CEB" : "#3FB950"}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={C}
              strokeDashoffset={C * (1 - (running ? share : 1))}
              className="transition-[stroke-dashoffset,stroke] duration-700 ease-out"
            />
          </svg>
          {running && (
            <span className="absolute inset-0 animate-ping rounded-full bg-[#2D8CEB]/10 [animation-duration:2.4s]" />
          )}
          <span
            key={running ? Math.round(share * 100) : "done"}
            className="absolute inset-0 flex animate-in items-center justify-center text-[13px] font-bold text-[#F2F2F2] tabular-nums duration-300 zoom-in-110"
          >
            {running ? (
              `${Math.round(share * 100)}%`
            ) : (
              <CheckIcon className="size-5 text-[#3FB950]" />
            )}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <p
            data-live="plan-progress"
            className="truncate text-[13px] font-semibold text-[#F2F2F2]"
          >
            {title}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-[#9A9A9A]">
            {subtitle}
          </p>
          <p className="mt-1 flex items-center gap-2 text-[11px] text-[#8A8A8A] tabular-nums">
            <span className="font-jetbrains-mono">{clock(elapsed)}</span>
            <span>·</span>
            <span>
              <span className="text-[#E5E5E5]">{done}</span>/{total}
            </span>
          </p>
        </div>
      </div>

      {log.length > 0 && (
        <div className="border-t border-[#262626]">
          <p className="px-3 pt-2 text-[10px] font-semibold tracking-wide text-[#6E6E6E] uppercase">
            {t(running ? "logTitle" : "lastRun")}
          </p>
          <ol
            ref={box}
            className="custom-scrollbar max-h-44 space-y-0.5 overflow-y-auto px-2 pt-1 pb-2"
          >
            {log.map((entry) => (
              <li
                key={entry.id}
                className="flex animate-in items-start gap-2 rounded-md px-1.5 py-1 text-[11.5px] duration-300 fade-in-0 slide-in-from-bottom-1"
              >
                <span className="mt-[3px] flex size-3.5 shrink-0 items-center justify-center">
                  {entry.state === "working" ? (
                    <span className="size-3 animate-spin rounded-full border-[1.5px] border-[#4BA3FF] border-t-transparent" />
                  ) : entry.state === "done" ? (
                    <CheckIcon className="size-3.5 animate-in text-[#3FB950] duration-300 zoom-in-50" />
                  ) : (
                    <span className="text-[11px] font-bold text-[#FF8A8E]">
                      !
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={
                      entry.state === "working"
                        ? "text-[#E5E5E5]"
                        : "text-[#B5B5B5]"
                    }
                  >
                    {entry.text}
                  </span>
                  {entry.detail && (
                    <span className="block animate-in text-[10.5px] text-[#6FD37E] duration-300 fade-in-0">
                      {entry.detail}
                    </span>
                  )}
                </span>
                <span className="shrink-0 font-jetbrains-mono text-[10px] text-[#6E6E6E]">
                  {clock((entry.doneAt ?? now) - entry.at)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
