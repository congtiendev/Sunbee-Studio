import { cn } from "@/utils";
import { MP4_RESOLUTIONS, type Mp4Resolution } from "@shared/edit-plan";
import { useEffect, useRef, useState } from "react";
import type { Mp4Engine } from "./mp4-resolution";

/**
 * "Xuất MP4 | 1080P ▾" for the editor's top bar: the button exports, the chip beside it picks the quality from a small
 * menu drawn like the editor's own (dark, inside the scaled editor — a native select would draw outside it). The menu also
 * picks who draws the MP4: CapCut, or Sunbee's own renderer (`code-render/`, no CapCut).
 */
export function Mp4ExportButton({
  value,
  onChange,
  onExport,
  disabled,
  title,
  autoReview,
  onAutoReview,
  engine,
  onEngine,
  engines,
  words,
}: {
  value: Mp4Resolution;
  onChange: (value: Mp4Resolution) => void;
  /** Exports, drawn by `engine` (the main button uses the remembered one; the menu rows name theirs). */
  onExport: (engine: Mp4Engine) => void;
  disabled?: boolean;
  title?: string;
  /** The AI looks at the MP4 once it is exported. */
  autoReview: boolean;
  onAutoReview: (on: boolean) => void;
  engine: Mp4Engine;
  onEngine: (engine: Mp4Engine) => void;
  /** The renderers this machine has, as the menu lists them. */
  engines: readonly Mp4Engine[];
  words: {
    export: string;
    quality: string;
    recommended: string;
    hints: Record<Mp4Resolution, string>;
    autoReview: string;
    autoReviewHint: string;
    engine: string;
    engineShort: Record<Mp4Engine, string>;
    engines: Record<Mp4Engine, string>;
    engineHints: Record<Mp4Engine, string>;
  };
}) {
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

  const part = "flex h-[19px] cursor-pointer items-center text-[10px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div ref={box} className="relative flex">
      <button type="button" disabled={disabled} title={title} onClick={() => onExport(engine)} className={cn(part, "gap-1 rounded-s-[3px] bg-[#2C2C2C] ps-2 pe-1.5 text-[#E5E5E5] hover:bg-[#383838]")}>
        {words.export}
        <span className="font-normal text-[#8A8A8A]">· {words.engineShort[engine]}</span>
      </button>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={words.quality}
        title={words.quality}
        onClick={() => setOpen((o) => !o)}
        className={cn(part, "gap-1 rounded-e-[3px] border-s border-[#1A1A1A] bg-[#2C2C2C] ps-1.5 pe-1.5 text-[#4BA3FF] hover:bg-[#383838]", open && "bg-[#383838]")}
      >
        {value}
        <svg width={8} height={8} viewBox="0 0 10 10" aria-hidden className={cn("transition-transform", open && "rotate-180")}>
          <path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div role="listbox" aria-label={words.quality} className="absolute end-0 top-[23px] z-50 w-[210px] rounded-[4px] border border-[#3A3A3A] bg-[#242424] p-1 shadow-[0_10px_28px_rgba(0,0,0,0.55)]">
          <p className="px-2 pt-1 pb-1.5 text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{words.quality}</p>
          {MP4_RESOLUTIONS.map((r) => {
            const active = r === value;
            return (
              <button
                key={r}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(r);
                  setOpen(false);
                }}
                className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2 py-[5px] text-start hover:bg-[#333]", active && "bg-[#2D8CEB]/15")}
              >
                <span className="w-3 text-[10px] text-[#4BA3FF]">{active ? "✓" : ""}</span>
                <span className={cn("w-9 text-[10.5px] font-semibold", active ? "text-[#4BA3FF]" : "text-[#E5E5E5]")}>{r}</span>
                <span className="flex-1 truncate text-[9.5px] text-[#8A8A8A]">{words.hints[r]}</span>
                {r === "1080P" && <span className="rounded-[2px] bg-[#3FB950]/20 px-1 text-[8.5px] font-semibold text-[#3FB950]">{words.recommended}</span>}
              </button>
            );
          })}
          <div className="mx-1 my-1 border-t border-[#333]" />
          <p className="px-2 pt-0.5 pb-1 text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{words.engine}</p>
          {engines.map((e) => {
            const active = e === engine;
            return (
              <button
                key={e}
                type="button"
                role="option"
                aria-selected={active}
                title={words.engineHints[e]}
                disabled={disabled}
                onClick={() => {
                  onEngine(e);
                  setOpen(false);
                  onExport(e);
                }}
                className={cn("flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2 py-[5px] text-start hover:bg-[#333] disabled:cursor-not-allowed disabled:opacity-40", active && "bg-[#2D8CEB]/15")}
              >
                <span className="w-3 text-[10px] text-[#4BA3FF]">{active ? "✓" : ""}</span>
                <span className={cn("flex-1 truncate text-[10px] font-semibold", active ? "text-[#4BA3FF]" : "text-[#E5E5E5]")}>{words.engines[e]}</span>
              </button>
            );
          })}
          <div className="mx-1 my-1 border-t border-[#333]" />
          <button
            type="button"
            role="switch"
            aria-checked={autoReview}
            title={words.autoReviewHint}
            onClick={() => onAutoReview(!autoReview)}
            className="flex w-full cursor-pointer items-center gap-2 rounded-[3px] px-2 py-[5px] text-start hover:bg-[#333]"
          >
            <span className="flex-1 text-[10px] font-semibold text-[#E5E5E5]">{words.autoReview}</span>
            <span className={cn("relative h-[12px] w-[22px] rounded-full transition-colors", autoReview ? "bg-[#2D8CEB]" : "bg-[#4A4A4A]")}>
              <span className={cn("absolute top-[2px] size-[8px] rounded-full bg-white transition-all", autoReview ? "left-[12px]" : "left-[2px]")} />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
