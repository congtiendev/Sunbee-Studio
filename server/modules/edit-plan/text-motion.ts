import type { CapcutRef, ClipTransform, TextClip, TextStyleRange, TimelineKeyframe } from "../../../shared/timeline.js";

/**
 * How on-screen words move — the calm rules of a readable explainer:
 * - a text block comes on whole, 2–4 frames before its words are said, so it
 *   is already readable when the voice gets there: 96% → 100% with a fade in
 *   5–7 frames (no bounce, spin, fly-in or shaking);
 * - ONE key word per block carries the accent colour, switched on as the voice
 *   says it (the highlight lands with the word);
 * - a hook/emphasis block the voice reads holds 0.4–0.7 s after its last word,
 *   then clears; labels and list lines stay with their picture;
 * - text leaving while the picture stays fades out in 4–6 frames; at a cut it
 *   just cuts.
 */

/** Words said closer together than this come on together (typewriter). */
export const MIN_WORD_STEP_MS = 90;
/** Text leaving mid-shot fades out over this long (~5 frames). */
export const OUTRO_MS = 170;
/** The key word of a text is this much bigger than the rest. */
export const EMPHASIS_SCALE = 1.1;
/** A spoken hook/emphasis block holds this long after its last word, then clears. */
export const HOLD_AFTER_SAID_MS = 550;
/** Said words that would clear less than this before their cut stay on to the cut instead. */
export const STAY_TO_CUT_MS = 1200;
/** …but is never on screen shorter than this. */
export const MIN_SAID_TEXT_MS = 1000;

/** A word of a text: a run of non-space characters (punctuation stays with its word), in code points. */
export interface WordSpan {
  start: number;
  end: number;
}

export function wordSpans(text: string): WordSpan[] {
  const spans: WordSpan[] = [];
  let i = 0;
  let start = -1;
  for (const ch of text) {
    const space = /\s/.test(ch);
    if (!space && start < 0) start = i;
    if (space && start >= 0) {
      spans.push({ start, end: i });
      start = -1;
    }
    i++;
  }
  if (start >= 0) spans.push({ start, end: i });
  return spans;
}

/** Relative luminance of "#rrggbb" (WCAG). */
export function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

/** WCAG contrast ratio of two colours (1–21). */
export function contrastOf(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
/** An outline closer than this to its letters' colour blurs them into a blot. */
export const OUTLINE_MIN_CONTRAST = 2.2;

/** The accent of a text: one that stands apart from the text's own colour. */
export function accentFor(color: string): string {
  const c = color.toLowerCase();
  if (c === "#8b1a1a") return "#1f4e9c"; // title red → blue
  if (c === "#ffffff") return "#f2b705"; // white on dark → gold
  return "#8b1a1a"; // brown and the rest → title red
}

/**
 * The key word of a text — ONE: the chosen one (an exact substring, e.g.
 * picked by AI), else what it quotes, else its first number. A little bigger
 * and in the accent colour, so the eye lands there first.
 */
export function emphasisOf(
  text: string,
  look: { size: number; color: string; strokeColor?: string; strokeWidth?: number; accent?: string },
  font?: CapcutRef,
  /** The words to stress (exact substrings, e.g. chosen by AI); only the first that's found counts. */
  chosen?: string[],
): TextStyleRange[] {
  const joined = Array.from(text).join("");
  const toCodePoints = (index: number) => Array.from(joined.slice(0, index)).length;
  // The chosen word, where it is in the text (never the whole text: nothing would stand out).
  const lower = joined.toLocaleLowerCase("vi");
  const picked = (chosen ?? [])
    .map((word) => word.trim())
    .filter((word) => word.length > 0 && word.length < joined.trim().length)
    .flatMap((word) => {
      const at = lower.indexOf(word.toLocaleLowerCase("vi"));
      return at >= 0 ? [{ index: at, length: word.length }] : [];
    });
  const found = (re: RegExp) => [...joined.matchAll(re)].map((m) => ({ index: m.index, length: m[0].length }));
  const quoted = found(/[“"«]([^”"»\n]{2,40})[”"»]/g);
  const match = (chosen ? picked : quoted.length ? quoted : found(/\d[\d.,]*%?/g))[0];
  if (!match) return [];
  return [
    {
      start: toCodePoints(match.index),
      end: toCodePoints(match.index + match.length),
      size: look.size * EMPHASIS_SCALE,
      color: look.accent ?? accentFor(look.color),
      strokeColor: look.strokeColor,
      strokeWidth: look.strokeWidth,
      ...(font ? { font } : {}),
    },
  ];
}

type Key = keyof ClipTransform;
const KEYS: Key[] = ["x", "y", "scale", "rotation", "opacity"];

/** A property's value `t` ms into the clip: linear between its keyframes, the transform's when it has none. */
export function valueAt(clip: { transform: ClipTransform; keyframes?: TimelineKeyframe[] }, key: Key, t: number): number {
  const points = (clip.keyframes ?? []).filter((k) => k[key] !== undefined).sort((a, b) => a.atMs - b.atMs);
  if (points.length === 0) return clip.transform[key];
  if (t <= points[0]!.atMs) return points[0]![key]!;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (t <= b.atMs) return a[key]! + (b[key]! - a[key]!) * ((t - a.atMs) / Math.max(1, b.atMs - a.atMs));
  }
  return points.at(-1)![key]!;
}

/** The part [from, to) of a clip as a clip of its own: same look, motion re-timed and cut at the edges. */
export function sliceText(clip: TextClip, from: number, to: number, id: string): TextClip {
  const keys = KEYS.filter((key) => clip.keyframes?.some((k) => k[key] !== undefined));
  const transform = { ...clip.transform };
  for (const key of KEYS) transform[key] = valueAt(clip, key, from);
  let keyframes: TimelineKeyframe[] | undefined;
  if (keys.length) {
    const times = [...new Set([from, ...clip.keyframes!.map((k) => k.atMs).filter((t) => t > from && t < to), to])].sort((a, b) => a - b);
    keyframes = times.map((t) => {
      const frame: TimelineKeyframe = { atMs: t - from };
      for (const key of keys) frame[key] = Math.round(valueAt(clip, key, t) * 10000) / 10000;
      return frame;
    });
  }
  return { ...clip, id, startMs: clip.startMs + from, durationMs: to - from, transform, ...(keyframes ? { keyframes } : { keyframes: undefined }) };
}

export interface WordLook {
  color: string;
  strokeColor?: string;
  strokeWidth?: number;
  /** The text's key word (from {@link emphasisOf}): it keeps its size and colour once shown. */
  emphasis?: TextStyleRange[];
}

/**
 * The text built up step by step (a typewriter): one clip per step, each
 * holding the whole text — so every letter sits in its final place and nothing
 * reflows — with what's not typed yet invisible (no fill, no outline).
 * `times` are each span's moment, relative to the clip.
 */
export function revealByWord(
  clip: TextClip,
  times: number[],
  look: WordLook,
  spans: WordSpan[] = wordSpans(clip.text),
  minStep = MIN_WORD_STEP_MS,
): TextClip[] {
  const words = spans;
  if (words.length < 2 || times.length !== words.length) return [{ ...clip, ranges: look.emphasis }];
  // Steps: spans close together come on together; never past the clip's end.
  const steps: { at: number; upTo: number }[] = [];
  times.forEach((t, k) => {
    const at = Math.max(0, Math.min(clip.durationMs - minStep, Math.round(t)));
    const last = steps.at(-1);
    // Nothing shows before the first one is due.
    if (k === 0 && at >= minStep) steps.push({ at: 0, upTo: -1 }, { at, upTo: 0 });
    else if (k === 0) steps.push({ at: 0, upTo: 0 });
    else if (last && at - last.at < minStep) last.upTo = k;
    else steps.push({ at: Math.max(at, (last?.at ?? 0) + minStep), upTo: k });
  });
  const emphasisAt = (w: WordSpan) => look.emphasis?.find((r) => w.start >= r.start && w.start < r.end);
  const rangesFor = (upTo: number): TextStyleRange[] =>
    words.map((w, k) => {
      const emphasis = emphasisAt(w);
      const size = emphasis?.size;
      const font = emphasis?.font;
      if (k > upTo) return { start: w.start, end: w.end, alpha: 0, ...(size ? { size } : {}), ...(font ? { font } : {}) };
      return {
        start: w.start,
        end: w.end,
        color: emphasis?.color ?? look.color,
        strokeColor: look.strokeColor,
        strokeWidth: look.strokeWidth,
        ...(size ? { size } : {}),
        ...(font ? { font } : {}),
      };
    });
  return steps.map((step, s) => ({
    ...sliceText(clip, step.at, steps[s + 1]?.at ?? clip.durationMs, `${clip.id}-w${s + 1}`),
    ranges: rangesFor(step.upTo),
  }));
}

/**
 * The key word lights up as the voice says it: before `atMs` (relative to the
 * clip) it has its size but the text's own colour; from then on the accent.
 * Two clips — the size never changes, so nothing reflows.
 */
export function highlightWhenSaid(clip: TextClip, emphasis: TextStyleRange[], atMs: number, color: string): TextClip[] {
  const at = Math.round(atMs);
  if (emphasis.length === 0 || at <= 0 || at >= clip.durationMs - 100) return [{ ...clip, ranges: [...(clip.ranges ?? []), ...emphasis] }];
  const unlit = emphasis.map((r) => ({ ...r, color }));
  return [
    { ...sliceText(clip, 0, at, `${clip.id}-k1`), ranges: [...(clip.ranges ?? []), ...unlit] },
    { ...sliceText(clip, at, clip.durationMs, `${clip.id}-k2`), ranges: [...(clip.ranges ?? []), ...emphasis] },
  ];
}

/** A quick fade out over the clip's last {@link OUTRO_MS}, for text leaving while the picture stays — at a cut, text just cuts. */
export function withOutro(clip: TextClip): TextClip {
  if (clip.durationMs < OUTRO_MS * 2) return clip;
  const from = clip.durationMs - OUTRO_MS;
  const frames = [...(clip.keyframes ?? [])].filter((k) => k.atMs < from);
  const opacityAt = (t: number) => Math.round(valueAt(clip, "opacity", t) * 10000) / 10000;
  // Every existing keyframe keeps its other values; opacity is pinned so the fade starts from where it is.
  const merged: TimelineKeyframe[] = frames.map((k) => ({ ...k, opacity: opacityAt(k.atMs) }));
  const last = clip.keyframes?.length ? clip.keyframes.reduce((a, b) => (b.atMs > a.atMs ? b : a)) : undefined;
  const others = last ? Object.fromEntries(KEYS.filter((k) => k !== "opacity" && last[k] !== undefined).map((k) => [k, valueAt(clip, k, from)])) : {};
  merged.push({ ...others, atMs: from, opacity: opacityAt(from) });
  merged.push({ ...others, atMs: clip.durationMs, opacity: 0 });
  return { ...clip, keyframes: merged };
}

/**
 * The subtitle's key word: what the line quotes, else a number (with its
 * unit), else the longest run of 2–4 words it shares with the text on screen —
 * ONE per line, so a highlight still means something.
 */
export function subtitleKeys(line: string, onScreen: string[]): WordSpan[] {
  const chars = Array.from(line);
  const joined = chars.join("");
  const cp = (index: number) => Array.from(joined.slice(0, index)).length;
  const quoted = /[“"]([^”"\n]{2,40})[”"]/.exec(joined);
  if (quoted) return [{ start: cp(quoted.index), end: cp(quoted.index + quoted[0].length) }];
  const number = /\d[\d.,]*%?(?:\s(?:người|tuổi|năm|lần|ngày|tuần|tháng))?/.exec(joined);
  if (number) return [{ start: cp(number.index), end: cp(number.index + number[0].length) }];
  // Never most of the line (a line that only repeats the heading has nothing to point at).
  const norm = (s: string) => s.normalize("NFC").toLocaleLowerCase("vi").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const screen = onScreen.map(norm).filter(Boolean);
  if (!screen.length || screen.some((s) => ` ${s} `.includes(` ${norm(line)} `))) return [];
  const spans = wordSpans(line);
  const words = spans.map((s) => norm(chars.slice(s.start, s.end).join("")));
  let best: [number, number] | null = null;
  for (let a = 0; a < words.length; a++) {
    for (let b = a + 2; b <= words.length; b++) {
      const phrase = words.slice(a, b).join(" ");
      if (!phrase || !screen.some((s) => ` ${s} `.includes(` ${phrase} `))) break;
      if (b - a > MAX_KEY_WORDS || b - a > words.length * MAX_KEY_SHARE) break;
      if (!best || b - a > best[1] - best[0]) best = [a, b];
    }
  }
  if (!best) return [];
  // The last word's trailing punctuation stays out of the highlight.
  const last = spans[best[1] - 1]!;
  let end = last.end;
  while (end > last.start && !/[\p{L}\p{N}]/u.test(chars[end - 1]!)) end--;
  return [{ start: spans[best[0]]!.start, end }];
}

/** A subtitle highlight shared with the screen is at most this many words, and this share of its line. */
const MAX_KEY_WORDS = 4;
const MAX_KEY_SHARE = 0.6;

/** A text that ends this close to where the same words start again carries on (no exit, no second entrance). */
export const CONTINUE_GAP_MS = 150;
/** Subtitle key words: gold, readable on any picture with the subtitles' dark outline. */
export const SUBTITLE_KEY_COLOR = "#f2b705";

const sameWords = (a: string, b: string) =>
  a.normalize("NFC").toLocaleLowerCase("vi").replace(/[^\p{L}\p{N}]+/gu, " ").trim() ===
  b.normalize("NFC").toLocaleLowerCase("vi").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** How one text comes on (chosen per text, e.g. by AI, for its moment) — every one of them calm. */
export type TextEntrance = "settle" | "fade" | "typewriter";

export interface TextDirection {
  entrance: TextEntrance;
  /** Its key word (an exact substring): one at most. */
  emphasis: string[];
  /** Its number counts up to its value as the text comes on (a big figure, a result) — see {@link countUp}. */
  counter?: boolean;
}

/** What a text is for: a hook/emphasis block read out clears after it's said; labels and list lines stay. */
export type TextRole = "heading" | "keyword" | "label" | "list";

export interface FinishOptions {
  emphasisFont?: CapcutRef;
  /** The video's accent colour (the key word); light text on dark pictures takes gold. */
  accent?: string;
  /** Per text; a text without one settles in. */
  direction?: Map<TextClip, TextDirection>;
  /** Texts that come on fresh (the rest carry on from the shot before: no entrance). All, when absent. */
  fresh?: Set<TextClip>;
  /** Per text; a text without one is a label. */
  role?: Map<TextClip, TextRole>;
}

/**
 * The texts as they go out: each one's key word emphasised (lit as it's said);
 * each fresh one with its calm entrance; a hook/emphasis block the voice reads
 * (`words`: timeline ms per word) cleared {@link HOLD_AFTER_SAID_MS} after its
 * last word; and the ones that leave while the picture stays (not at a cut, not
 * carried on by the same words) given a quick fade out.
 */
export function finishTexts(
  texts: TextClip[],
  words: Map<TextClip, number[]>,
  visual: { role: string; startMs: number }[],
  endMs: number,
  options: FinishOptions = {},
): TextClip[] {
  const cuts = visual.filter((v) => v.role === "background").map((v) => v.startMs);
  const atCut = (t: number) => t >= endMs - 40 || cuts.some((c) => Math.abs(c - t) <= 60);
  const out: TextClip[] = [];
  /** Texts cleared once said — and the same words carried into the next shots, which go with them. */
  const cleared = new Set<TextClip>();
  for (const original of [...texts].sort((a, b) => a.startMs - b.startMs)) {
    // RULE: words that cleared once said don't come back in the next shot as the same block (a title that
    // blinks off and on at the cut): its continuation goes too.
    const before = [...cleared].find(
      (o) => Math.abs(o.startMs + o.durationMs - original.startMs) <= CONTINUE_GAP_MS && sameWords(o.text, original.text),
    );
    if (before) {
      cleared.add(original);
      continue;
    }
    const direction = options.direction?.get(original);
    const role = options.role?.get(original) ?? "label";
    const accent = luminance(original.style.color) > 0.6 ? "#f2b705" : (options.accent ?? accentFor(original.style.color));
    const look = {
      size: original.style.size,
      color: original.style.color,
      strokeColor: original.style.strokeColor,
      strokeWidth: original.style.strokeWidth,
      accent,
    };
    const emphasis = emphasisOf(original.text, look, options.emphasisFont, direction?.emphasis?.slice(0, 1));
    const said = words.get(original)?.map((t) => t - original.startMs);
    const fresh = options.fresh ? options.fresh.has(original) : true;
    let clip = original;
    // A hook/emphasis block that's read out clears once it has been said (and read).
    if (said?.length && (role === "heading" || role === "keyword")) {
      const end = Math.round(Math.max(MIN_SAID_TEXT_MS, said.at(-1)! + HOLD_AFTER_SAID_MS));
      // (…but not just before its cut: words gone, a beat of bare picture, then the cut read as broken off — V4
      // 27/11/2026, user: "đọc xong chữ biến mất thì chuyển cảnh cắt ngang như bị ngắt". Close to the cut, it stays.)
      if (end < clip.durationMs - OUTRO_MS && clip.durationMs - end > STAY_TO_CUT_MS) {
        clip = { ...clip, durationMs: end };
        cleared.add(original);
      }
    }
    const entrance = !fresh ? null : (direction?.entrance ?? "settle");
    if (entrance === "settle" || entrance === "fade") clip = withEntrance(clip, entrance);
    if (entrance === "typewriter") {
      out.push(...typeOut(clip, { ...look, emphasis }));
      continue;
    }
    // A figure that counts up to its value (a counter's steps hold their own look; the key word keeps its colour at the end).
    if (entrance !== null && direction?.counter) {
      const counted = countUp(clip, emphasis);
      if (counted) {
        out.push(...counted);
        continue;
      }
    }
    // The key word lights up when the voice says it (it has its size from the start: no reflow).
    const keyAt = said && emphasis[0] ? saidAtSpan(original.text, emphasis[0], said) : null;
    out.push(...(keyAt !== null ? highlightWhenSaid(clip, emphasis, keyAt, original.style.color) : [emphasis.length ? { ...clip, ranges: [...(clip.ranges ?? []), ...emphasis] } : clip]));
  }
  return out.map((clip) => {
    const end = clip.startMs + clip.durationMs;
    const goesOn = out.some((o) => o !== clip && Math.abs(o.startMs - end) <= CONTINUE_GAP_MS && sameWords(o.text, clip.text));
    return goesOn || atCut(end) ? clip : withOutro(clip);
  });
}

/** When the voice reaches a span of the text (relative ms), from each word's moment. */
function saidAtSpan(text: string, span: { start: number }, said: number[]): number | null {
  const spans = wordSpans(text);
  if (spans.length !== said.length) return null;
  const k = spans.findIndex((w) => span.start >= w.start && span.start < w.end);
  return k >= 0 ? said[k]! : null;
}

/** A subtitle line with its key word ({@link subtitleKeys}) in the key colour, outlined like the rest. */
export function withSubtitleKeys<C extends { startMs: number; durationMs: number; text: string; ranges?: TextStyleRange[] }>(
  cue: C,
  texts: TextClip[],
  style: { strokeColor?: string; strokeWidth?: number },
): C {
  const onScreen = texts.filter((t) => t.startMs < cue.startMs + cue.durationMs && t.startMs + t.durationMs > cue.startMs).map((t) => t.text);
  const keys = subtitleKeys(cue.text, onScreen);
  if (keys.length === 0) return cue;
  return {
    ...cue,
    ranges: keys.map((k) => ({ start: k.start, end: k.end, color: SUBTITLE_KEY_COLOR, strokeColor: style.strokeColor, strokeWidth: style.strokeWidth })),
  };
}

const round = (v: number) => Math.round(v * 10000) / 10000;

/** A whole text's entrance, over its first {@link ENTRANCE_MS} (6 frames). */
export type Entrance = "settle" | "fade" | "none";
export const ENTRANCE_MS = 200;
/** [share of the entrance, scale factor, opacity] per kind: 96% → 100% with a fade, or a fade alone. */
const ENTRANCE_SHAPES: Record<Exclude<Entrance, "none">, [number, number, number][]> = {
  settle: [
    [0, 0.96, 0],
    [0.35, 0.985, 0.6],
    [0.7, 0.997, 1],
    [1, 1, 1],
  ],
  fade: [
    [0, 1, 0],
    [0.5, 1, 0.65],
    [1, 1, 1],
  ],
};

/**
 * The clip with its entrance replaced: whatever it came on with over its first
 * {@link ENTRANCE_MS} is dropped and `kind` played instead, around where the
 * text settles (it keeps following the camera after). "none": just there.
 */
export function withEntrance(clip: TextClip, kind: Entrance): TextClip {
  const keep = (clip.keyframes ?? []).filter((k) => k.atMs >= ENTRANCE_MS);
  const settled = (t: number) => {
    const when = Math.max(t, ENTRANCE_MS);
    return { x: valueAt(clip, "x", when), y: valueAt(clip, "y", when), scale: valueAt(clip, "scale", when), rotation: valueAt(clip, "rotation", when) };
  };
  const shape = kind === "none" ? [] : ENTRANCE_SHAPES[kind];
  const frames: TimelineKeyframe[] = shape
    .map(([p, scale, opacity]) => {
      const t = Math.round(p * ENTRANCE_MS);
      const s = settled(t);
      return { atMs: t, x: round(s.x), y: round(s.y), scale: round(s.scale * scale), rotation: round(s.rotation), opacity };
    })
    .filter((f) => f.atMs <= clip.durationMs);
  const first = frames[0] ?? { ...settled(0), opacity: 1 };
  // Kept frames carry on from where the entrance leaves the text (fully there).
  const rest = keep.map((k) => ({ ...k, opacity: 1 }));
  const all = [...frames, ...rest];
  return {
    ...clip,
    transform: { ...clip.transform, x: first.x!, y: first.y!, scale: first.scale!, opacity: first.opacity ?? 1 },
    keyframes: all.length ? all : undefined,
  };
}

/** Typewriter: each letter comes on in turn, this far apart (whole text within about a second). */
const TYPE_MS = 45;
const TYPE_MAX_MS = 1100;
const MIN_TYPE_STEP_MS = 30;

/** Every letter (non-space character) of a text, as spans. */
export function letterSpans(text: string): WordSpan[] {
  return Array.from(text).flatMap((ch, i) => (/\s/.test(ch) ? [] : [{ start: i, end: i + 1 }]));
}

/** The text typed out letter by letter from its start (only for words typed on a screen). */
export function typeOut(clip: TextClip, look: WordLook): TextClip[] {
  const letters = letterSpans(clip.text);
  const step = Math.min(TYPE_MS, TYPE_MAX_MS / Math.max(1, letters.length));
  const base = withEntrance(clip, "none");
  return revealByWord(base, letters.map((_, i) => i * step), look, letters, MIN_TYPE_STEP_MS);
}

/** A number a text can count up to: Vietnamese style (`3.000.000`, `12,5`), or plain digits. */
export interface Countable {
  start: number;
  end: number;
  value: number;
  decimals: number;
  /** The thousands separator of the written number ("." or ""), put back when counting. */
  group: "." | "";
}

/** The first number of a text that is worth counting up to (10 or more), or null. */
export function countableIn(text: string): Countable | null {
  const grouped = /\d{1,3}(?:\.\d{3})+(?:,\d+)?/u.exec(text);
  const plain = /\d+(?:[.,]\d+)?/u.exec(text);
  const hit = grouped && plain && grouped.index <= plain.index ? grouped : plain;
  if (!hit) return null;
  const raw = hit[0];
  const isGrouped = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/u.test(raw);
  // The fraction: after the comma of a grouped number, after the comma or point of a plain one.
  const fraction = (isGrouped ? /,(\d+)$/u : /[.,](\d+)$/u).exec(raw);
  const decimals = fraction ? fraction[1]!.length : 0;
  const value = Number(raw.replace(/\./gu, isGrouped ? "" : ".").replace(",", "."));
  if (!Number.isFinite(value) || value < 10) return null;
  return { start: hit.index, end: hit.index + raw.length, value, decimals, group: isGrouped ? "." : "" };
}

/** `value` written the way the text writes its number. */
export function writeCount(value: number, how: Pick<Countable, "decimals" | "group">): string {
  const fixed = value.toFixed(how.decimals);
  const [whole = "0", fraction] = fixed.split(".");
  const body = how.group === "." ? whole.replace(/\B(?=(\d{3})+(?!\d))/gu, ".") : whole;
  return fraction ? `${body},${fraction}` : body;
}

/** How long a number counts up (the skill: about 2 s, a new number every 3 frames), and never more than this share of its clip. */
export const COUNT_MS = 2000;
export const COUNT_STEP_MS = 100;
const COUNT_MAX_SHARE = 0.6;

/**
 * The text's number counting up to its value: one clip every {@link COUNT_STEP_MS} (3 frames) over about two seconds, on
 * a cubic-out curve (quick, then settling into the real number), then the whole text as it is for the rest of its time.
 * null when the text has no number worth counting (or the clip is too short for it).
 */
export function countUp(clip: TextClip, emphasis: TextStyleRange[] = []): TextClip[] | null {
  const number = countableIn(clip.text);
  if (!number) return null;
  const total = Math.min(COUNT_MS, Math.floor(clip.durationMs * COUNT_MAX_SHARE));
  const steps = Math.floor(total / COUNT_STEP_MS);
  if (steps < 4) return null;
  const scale = 10 ** number.decimals;
  const shown: number[] = [];
  for (let k = 0; k < steps; k++) {
    const u = (k + 1) / (steps + 1);
    const eased = 1 - (1 - u) ** 3;
    const value = Math.round(number.value * scale * eased) / scale;
    if (shown.at(-1) !== value && value < number.value) shown.push(value);
  }
  if (shown.length < 3) return null;
  const out: TextClip[] = shown.map((value, k) => ({
    ...sliceText(clip, k * COUNT_STEP_MS, (k + 1) * COUNT_STEP_MS, `${clip.id}-n${k + 1}`),
    text: `${clip.text.slice(0, number.start)}${writeCount(value, number)}${clip.text.slice(number.end)}`,
    ranges: undefined,
  }));
  out.push({ ...sliceText(clip, shown.length * COUNT_STEP_MS, clip.durationMs, `${clip.id}-n${shown.length + 1}`), ranges: [...(clip.ranges ?? []), ...emphasis] });
  return out;
}

/** Words of a text for matching what's said: lower case, letters and digits only. */
export const speechText = (text: string) =>
  text.normalize("NFC").toLocaleLowerCase("vi").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** All capitals: a heading, not a sentence. */
export function isHeadingText(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return letters.length > 1 && letters === letters.toLocaleUpperCase("vi");
}
