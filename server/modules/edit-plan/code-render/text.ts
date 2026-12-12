import type { FrameWord } from "../../../../shared/frame-at.js";

/**
 * Words on screen as the rasteriser wants them: lines of runs (a stretch in one colour, size, font and outline), already
 * in pixels of the output frame, plus the shadow. The sizes follow what was measured on CapCut's own renders.
 */

/** CapCut sets a text's em at this many times its size (see `review/frames.ts`). */
export const EM_PER_SIZE = 1.07;
/** A subtitle's outline, in pixels, per pixel of its size × its `strokeWidth` (measured on a CapCut export: thin). */
export const SUBTITLE_STROKE_PER_SIZE = 0.5;
/** A pop-up text's outline reads thicker in CapCut than a subtitle's with the same number. */
export const POPUP_STROKE_PER_SIZE = 1.5;
/** A text shadow's `distance` unit, in pixels on a 1080-high frame (7 measured as ≈ 8 px). */
export const SHADOW_PX_PER_UNIT = 1.1;
/** A soft shadow's blur radius as a share of the text size when `smoothing` is 1. */
const SHADOW_BLUR_PER_SIZE = 0.1;

export interface WordRun {
  text: string;
  color: string;
  stroke: string;
  strokeW: number;
  size: number;
  font?: string;
}

export interface WordItem {
  lines: WordRun[][];
  x: number;
  y: number;
  op: number;
  shadow?: { dx: number; dy: number; color: string; alpha: number; blur: number };
}

/** Where the fonts are: a CapCut font's key → its file, and the file for subtitles that name none. */
export interface FontFiles {
  fileOf(key: string): string | undefined;
  subtitle?: string | undefined;
}

export function wordItems(words: readonly FrameWord[], height: number, fonts: FontFiles): WordItem[] {
  return words.map((word) => {
    const base = word.style;
    const strokePerSize = word.kind === "text" ? POPUP_STROKE_PER_SIZE : SUBTITLE_STROKE_PER_SIZE;
    const fallbackFont = word.kind === "subtitle" ? fonts.subtitle : undefined;
    const lines: WordRun[][] = [[]];
    // oxlint-disable-next-line typescript/no-misused-spread -- key-word ranges count code points, as CapCut's do
    [...word.text].forEach((ch, i) => {
      if (ch === "\n") {
        lines.push([]);
        return;
      }
      const range = word.ranges?.find((r) => i >= r.start && i < r.end);
      const look = { ...base, ...(range ?? {}) };
      const size = Math.max(6, Math.round(EM_PER_SIZE * look.size * height * word.scale));
      const font = (look.font && fonts.fileOf(look.font.key)) || (base.font && fonts.fileOf(base.font.key)) || fallbackFont;
      const run: WordRun = {
        text: ch,
        color: look.color,
        stroke: look.strokeColor ?? "#000000",
        strokeW: Math.round((look.strokeWidth ?? 0.08) * size * strokePerSize),
        size,
        ...(font ? { font } : {}),
      };
      const line = lines[lines.length - 1]!;
      const last = line[line.length - 1];
      if (last && last.color === run.color && last.size === run.size && last.font === run.font && last.strokeW === run.strokeW && last.stroke === run.stroke) last.text += ch;
      else line.push(run);
    });
    const item: WordItem = { lines, x: word.x, y: word.y, op: word.opacity };
    const shadow = base.shadow;
    if (shadow) {
      const distance = (shadow.distance ?? 5) * SHADOW_PX_PER_UNIT * (height / 1080);
      const angle = ((shadow.angle ?? -45) * Math.PI) / 180;
      const size = Math.round(EM_PER_SIZE * base.size * height * word.scale);
      item.shadow = {
        dx: Math.round(distance * Math.cos(angle) * 10) / 10,
        dy: Math.round(-distance * Math.sin(angle) * 10) / 10,
        color: shadow.color,
        alpha: shadow.alpha ?? 0.9,
        blur: Math.round((shadow.smoothing ?? 0.45) * size * SHADOW_BLUR_PER_SIZE * 10) / 10,
      };
    }
    return item;
  });
}
