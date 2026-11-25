import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/utils";
import type { ComponentProps, ReactNode } from "react";

/** The editor is a dark workspace whatever the app's theme (as video editors are): its parts share these looks. */
export const EDITOR_PANEL = "border-[#2c2c31] bg-[#1a1a1d] text-gray-200";

/** A round icon button with a tooltip (`title`), the editor's basic control; `active` lights it up like a selected chip. */
export function IconButton({
  title,
  active,
  className,
  children,
  ...props
}: { title: string; active?: boolean; children: ReactNode } & Omit<
  ComponentProps<"button">,
  "title"
>) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={title}
            className={cn(
              "inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-gray-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent",
              active &&
                "bg-white text-gray-900 hover:bg-gray-200 hover:text-gray-900",
              className,
            )}
            {...props}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </Tooltip>
  );
}

/** A pill text button for the toolbar: `primary` is the cyan call to action. */
export function BarButton({
  primary,
  className,
  children,
  ...props
}: { primary?: boolean } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40",
        primary
          ? "bg-cyan-400 text-black hover:bg-cyan-300"
          : "bg-white/[0.08] text-gray-100 hover:bg-white/[0.12]",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

/** A small dark number/text field. */
export function EdInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <Input
      className={cn(
        "h-8 rounded-lg border-white/[0.06] bg-white/[0.06] px-2.5 text-xs text-gray-100 shadow-none placeholder:text-gray-500 focus-visible:border-cyan-400 focus-visible:ring-0",
        className,
      )}
      {...props}
    />
  );
}

export function PanelTitle({ children }: { children: ReactNode }) {
  return (
    <p className="text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
      {children}
    </p>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <p className="text-xs text-gray-500">{label}</p>
      {children}
    </div>
  );
}

/** −0.2 / −0.1 / +0.1 / +0.2 s. */
export function Nudge({ onNudge }: { onNudge: (deltaMs: number) => void }) {
  return (
    <div className="flex gap-1">
      {[-200, -100, 100, 200].map((d) => (
        <button
          key={d}
          type="button"
          className="h-7 flex-1 cursor-pointer rounded-full bg-white/[0.08] text-[11px] text-gray-200 tabular-nums transition-colors hover:bg-white/[0.12]"
          onClick={() => onNudge(d)}
        >
          {d > 0 ? "+" : "−"}
          {Math.abs(d) / 1000}
        </button>
      ))}
    </div>
  );
}
