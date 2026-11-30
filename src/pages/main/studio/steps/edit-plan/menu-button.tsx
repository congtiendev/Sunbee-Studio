import { cn } from "@/utils";
import { useEffect, useRef, useState } from "react";

export interface MenuItem {
  key: string;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** A count shown at the end of the row (problems still open…). */
  count?: number;
}

/**
 * A button of the editor's top bar that opens a small dark menu under it (drawn inside the scaled editor, like the
 * MP4 quality menu): the step's tools that don't need a place of their own.
 */
export function MenuButton({ label, title, badge, items, heading }: { label: string; title?: string; badge?: number; items: MenuItem[]; heading?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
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
          "flex h-[19px] cursor-pointer items-center gap-1 rounded-[3px] bg-[#2C2C2C] px-2 text-[10px] font-semibold text-[#E5E5E5] outline-none transition-colors hover:bg-[#383838] focus-visible:outline-1 focus-visible:outline-[#4BA3FF]",
          open && "bg-[#383838]",
        )}
      >
        {label}
        {badge ? <span className="rounded-full bg-[#E5484D] px-[5px] text-[8.5px] leading-[13px] font-bold text-white tabular-nums">{badge}</span> : null}
        <svg width={8} height={8} viewBox="0 0 10 10" aria-hidden className={cn("transition-transform", open && "rotate-180")}>
          <path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="menu" className="absolute end-0 top-[23px] z-50 w-[240px] rounded-[4px] border border-[#3A3A3A] bg-[#242424] p-1 shadow-[0_10px_28px_rgba(0,0,0,0.55)]">
          {heading && <p className="px-2 pt-1 pb-1.5 text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{heading}</p>}
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onClick();
              }}
              className="flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2 py-[6px] text-start text-[10.5px] text-[#E5E5E5] hover:bg-[#333] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="min-w-0 flex-1 truncate">{item.label}</span>
              {item.count ? <span className="rounded-full bg-[#E5484D]/20 px-1.5 text-[9px] font-semibold text-[#FF8A8E] tabular-nums">{item.count}</span> : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
