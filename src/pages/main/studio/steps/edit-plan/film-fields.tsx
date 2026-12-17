import { useTranslations } from "@/i18n";
import { cn } from "@/utils";
import { COVER_FONTS, coverFontLabel, type CoverFont } from "@shared/cover-styles";
import type { Timeline } from "@shared/timeline";
import { useState } from "react";
import { PanelButton, Row } from "./clip-inspector";
import { filmFontFamily, useFilmFonts } from "./film-fonts";
import type { SoundEdits } from "./use-sound-edits";

/** The fonts that write every Vietnamese letter themselves. */
const SUBTITLE_FONTS = Object.values(COVER_FONTS as Record<string, CoverFont>)
  .filter((f) => !f.standIn)
  .sort((a, b) => coverFontLabel(a).localeCompare(coverFontLabel(b)));

/** Seconds typed or nudged by a tenth; kept when the field is left or Enter is pressed. */
export function SecondsField({ label, ms, changed, onChange }: { label: string; ms: number; changed?: boolean; onChange: (ms: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const commit = () => {
    const value = typed === null ? NaN : Number(typed.replace(",", "."));
    setTyped(null);
    if (Number.isFinite(value) && value >= 0) onChange(Math.round(value * 1000));
  };
  return (
    <Row label={label}>
      <PanelButton title="−0.1" onClick={() => onChange(ms - 100)}>
        −
      </PanelButton>
      <input
        inputMode="decimal"
        aria-label={label}
        value={typed ?? (ms / 1000).toFixed(2)}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        className={cn("w-16 rounded-[3px] border bg-[#151515] px-1.5 py-[3px] text-center text-[10.5px] text-[#F2F2F2] tabular-nums outline-none focus:border-[#4BA3FF]", changed ? "border-[#F5B83D]" : "border-[#3A3A3A]")}
      />
      <PanelButton title="+0.1" onClick={() => onChange(ms + 100)}>
        +
      </PanelButton>
      <span className="text-[#8A8A8A]">s</span>
    </Row>
  );
}

/** The most a place sound can be raised to (the level slider of a film's sounds stops at 300 %). */
const AMBIENCE_MAX_VOLUME = 3;

/** All the place-sound clips of a film at once: how far above or under the level they were built at. */
export function AmbienceLevelFields({ timeline, edits }: { timeline: Timeline; edits: SoundEdits }) {
  const t = useTranslations("agentEditor.film");
  const clips = timeline.audio.filter((c) => c.id.startsWith("amb-") && !edits.staged.sfx[c.id]?.remove);
  if (clips.length === 0) return null;
  // The shift now: from the first clip with a level staged (the slider sets every clip alike); none staged = as built.
  const first = clips.find((c) => edits.staged.sfx[c.id]?.volume !== undefined);
  const db = first && first.volume > 0 ? Math.round(20 * Math.log10((edits.staged.sfx[first.id]!.volume ?? first.volume) / first.volume)) : 0;
  return (
    <section className="space-y-1.5 border-t border-[#333] pt-2.5">
      <div className="flex items-center gap-2">
        <p className="me-auto text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("ambienceAllTitle")}</p>
        {db !== 0 && <PanelButton onClick={() => edits.setAmbienceDb(clips, 0, AMBIENCE_MAX_VOLUME)}>{t("reset")}</PanelButton>}
      </div>
      <p className="text-[10px] leading-snug text-[#8A8A8A]">{t("ambienceAll", { count: clips.length })}</p>
      <Row label={t("ambienceAllLevel")}>
        <input
          type="range"
          min={-12}
          max={18}
          step={1}
          aria-label={t("ambienceAllLevel")}
          value={db}
          onChange={(e) => edits.setAmbienceDb(clips, Number(e.target.value), AMBIENCE_MAX_VOLUME)}
          className="h-1 flex-1 cursor-pointer accent-[#4BA3FF]"
        />
        <span className="w-10 text-end text-[#4BA3FF] tabular-nums">{db > 0 ? `+${db}` : db} dB</span>
      </Row>
    </section>
  );
}

/** The font and size of all the subtitles of a film. */
export function SubtitleStyleFields({ timeline, edits }: { timeline: Timeline; edits: SoundEdits }) {
  const t = useTranslations("agentEditor.film");
  const style = timeline.subtitleStyle;
  const font = edits.staged.style?.font?.id ?? style.font?.resourceId ?? "";
  const size = edits.staged.style?.size ?? style.size;
  /** Shown as the share of the frame from its top (CapCut's position slider reads the same way). */
  const y = edits.staged.style?.y ?? style.y;
  const ready = useFilmFonts(SUBTITLE_FONTS.map((f) => f.resourceId));
  return (
    <section className="space-y-1.5 border-t border-[#333] pt-2.5">
      <div className="flex items-center gap-2">
        <p className="me-auto text-[9px] font-semibold tracking-wide text-[#8A8A8A] uppercase">{t("subtitleStyle")}</p>
        {edits.staged.style && <PanelButton onClick={edits.undoStyle}>{t("reset")}</PanelButton>}
      </div>
      <p className="text-[10px] leading-snug text-[#8A8A8A]">{t("subtitleStyleAll", { count: timeline.subtitles.length })}</p>
      <Row label={t("size")}>
        <input
          type="range"
          min={36}
          max={104}
          step={2}
          aria-label={t("size")}
          value={Math.round(size * timeline.canvas.height)}
          onChange={(e) => edits.setStyle({ size: Number(e.target.value) / timeline.canvas.height })}
          className="h-1 flex-1 cursor-pointer accent-[#4BA3FF]"
        />
        <span className="w-7 text-end text-[#4BA3FF] tabular-nums">{Math.round(size * timeline.canvas.height)}</span>
      </Row>
      <Row label={t("position")}>
        <input
          type="range"
          min={5}
          max={95}
          step={1}
          aria-label={t("position")}
          title={t("positionHint")}
          value={Math.round(((y + 1) / 2) * 100)}
          onChange={(e) => edits.setStyle({ y: (Number(e.target.value) / 100) * 2 - 1 })}
          className="h-1 flex-1 cursor-pointer accent-[#4BA3FF]"
        />
        <span className="w-7 text-end text-[#4BA3FF] tabular-nums">{Math.round(((y + 1) / 2) * 100)}%</span>
      </Row>
      <ul className="max-h-40 custom-scrollbar space-y-0.5 overflow-y-auto rounded-[3px] bg-[#151515] p-1" aria-label={t("font")}>
        {SUBTITLE_FONTS.filter((f) => ready.has(f.resourceId)).map((f) => (
          <li key={f.resourceId}>
            <button
              type="button"
              aria-pressed={f.resourceId === font}
              onClick={() => edits.setStyle({ font: { id: f.resourceId, name: f.name } })}
              style={{ fontFamily: `"${filmFontFamily(f.resourceId)}"` }}
              className={cn("w-full cursor-pointer truncate rounded-[2px] px-1.5 py-0.5 text-start text-[12px] hover:bg-[#333]", f.resourceId === font ? "bg-[#2D8CEB]/25 text-[#4BA3FF]" : "text-[#E5E5E5]")}
            >
              {coverFontLabel(f)} · Đời thật
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
