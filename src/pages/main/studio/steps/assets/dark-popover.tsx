import { cn } from "@/utils";
import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * A button of step 2's dark top bar that opens a panel under it (a menu, the real-photo switches…). Closes on a press
 * outside or Escape; `keepOpen` keeps it open while the panel's own controls are used.
 */
export function DarkPopover({
  label,
  badge,
  busy,
  title,
  align = "end",
  width = 260,
  children,
}: {
  label: ReactNode;
  /** A count on the button (problems, pictures missing). */
  badge?: number;
  busy?: boolean;
  title?: string;
  align?: "start" | "end";
  width?: number;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      // A dialog or select opened from the panel lives outside it: leave the panel open.
      const target = e.target as HTMLElement;
      if (!box.current?.contains(target) && !target.closest("[role=dialog],[role=listbox]")) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        title={title}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-[#2A2A2A] px-2.5 text-xs font-semibold text-[#E5E5E5] outline-none transition-colors hover:bg-[#353535] focus-visible:ring-1 focus-visible:ring-[#4BA3FF]",
          open && "bg-[#353535]",
        )}
      >
        {busy && <span className="size-3 animate-spin rounded-full border-[1.5px] border-[#4BA3FF] border-t-transparent" />}
        {label}
        {badge ? <span className="rounded-full bg-[#E5484D] px-1.5 text-[10px] leading-4 font-bold text-white tabular-nums">{badge}</span> : null}
        <svg width={9} height={9} viewBox="0 0 10 10" aria-hidden className={cn("opacity-70 transition-transform", open && "rotate-180")}>
          <path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute top-[calc(100%+6px)] z-40 rounded-lg border border-[#3A3A3A] bg-[#232323] p-1.5 text-[#E5E5E5] shadow-[0_14px_36px_rgba(0,0,0,0.55)]",
            align === "end" ? "end-0" : "start-0",
          )}
          style={{ width }}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

/** One row of a dark menu. */
export function DarkMenuItem({
  children,
  onClick,
  disabled,
  checked,
  hint,
  count,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  checked?: boolean;
  hint?: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      title={hint}
      onClick={onClick}
      className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-start text-xs text-[#E5E5E5] hover:bg-[#333] disabled:cursor-not-allowed disabled:opacity-40"
    >
      {checked !== undefined && <span className="w-3 text-[11px] text-[#4BA3FF]">{checked ? "✓" : ""}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {count ? <span className="rounded-full bg-[#E5484D]/20 px-1.5 text-[10px] font-semibold text-[#FF8A8E] tabular-nums">{count}</span> : null}
    </button>
  );
}
