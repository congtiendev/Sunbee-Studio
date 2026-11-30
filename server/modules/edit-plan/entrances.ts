import type { RevealAnimation } from "../../../shared/edit-recipe.js";
import type { VideoGenre } from "../../../shared/video-format.js";
import type { ElementRole, FEELS } from "./tasks/tag-elements.js";

/**
 * How a picture or a piece of text comes on screen, chosen by what it IS, by what it MEANS and by the video's
 * character — the `capcut-editing` skill (`motion.md` §1 "cách chọn", §4 "thời lượng và easing theo vai trò"), not one
 * animation for everything. The house rule that rules over them all (`SKILL.md` §9): an entrance is 5–7 frames
 * (167–233 ms), 94/96 → 100% with a fade, at most 103%, never a hard bounce, a spin or a shake; and the same kind of
 * entrance is not used for a profile, a warning, a joke and a conclusion.
 *
 * So what differs between elements is the KIND of entrance (a pop, a settle, a rise, a fade) and how quick within those
 * seven frames; the tone (playful, calm, serious, premium, fast — from the genre) sets how much presence it has: a
 * joke video pops, a documentary only fades, an ad slides up without bouncing. Words never pop (`text.md` §3: settle
 * or fade, no bounce).
 */

export type Tone = "playful" | "calm" | "serious" | "premium" | "fast";

/** The video's character, from its genre (playful when it has none). */
export function toneOf(genre: VideoGenre | null | undefined): Tone {
  switch (genre) {
    case "storytelling":
      return "calm";
    case "documentary":
      return "serious";
    case "ad":
      return "premium";
    case "vlog":
      return "fast";
    default:
      return "playful";
  }
}

export interface Entrance {
  animation: RevealAnimation;
  durationMs: number;
}

/** 5 and 7 frames at 30 fps: the house range of an entrance (`SKILL.md` §9). */
export const ENTRANCE_MIN_MS = 167;
export const ENTRANCE_MAX_MS = 233;
/** The shortest a pop plays (an alert's 167 ms is too short to read as a movement). */
const POP_MIN_MS = 200;

/** What an element is, for how it comes on. */
type Kind = "person" | "hero" | "small" | "print" | "text";

const KIND: Partial<Record<ElementRole, Kind>> = {
  presenter: "person",
  character: "person",
  group: "person",
  hero: "hero",
  expressive: "small",
  symbol: "small",
  connector: "small",
  sound: "small",
  photo: "print",
  portrait: "print",
  unknownPortrait: "print",
  text: "text",
};

const E = (animation: RevealAnimation, durationMs: number): Entrance => ({ animation, durationMs });

const TABLE: Record<Tone, Record<Kind, Entrance>> = {
  // Playful: the hero and the small things pop (never past 103%); people settle; words settle.
  playful: { person: E("settle", 233), hero: E("pop", 200), small: E("pop", 167), print: E("settle", 233), text: E("settle", 200) },
  // Calm: nothing bounces; things settle or fade in.
  calm: { person: E("fade", 233), hero: E("settle", 233), small: E("settle", 200), print: E("fade", 233), text: E("settle", 233) },
  // Serious: only fades, never a movement that draws attention to itself.
  serious: { person: E("fade", 233), hero: E("fade", 233), small: E("fade", 200), print: E("fade", 233), text: E("fade", 233) },
  // Premium: slide up and fade, slowing as it lands, no bounce (the skill's "êm–cao cấp").
  premium: { person: E("settle", 233), hero: E("rise", 233), small: E("rise", 200), print: E("rise", 233), text: E("rise", 233) },
  // Fast: quick and light.
  fast: { person: E("settle", 167), hero: E("pop", 167), small: E("pop", 167), print: E("settle", 167), text: E("settle", 167) },
};

/** What an element means when it comes on (see `FEELS`). */
export type Feel = (typeof FEELS)[number];

/**
 * How an element that MEANS something comes on, over how its role would (`motion.md` §1 ①: what the viewer must do with
 * it): a reveal gets presence and the full seven frames to land, an alert is quick and direct, a joke is light,
 * information just fades up to be read. Never a slam or a shake. Kept per tone so a documentary still only fades.
 */
const BY_FEEL: Record<Exclude<Feel, "neutral">, Record<Tone, Entrance>> = {
  reveal: { playful: E("pop", 233), calm: E("settle", 233), serious: E("fade", 233), premium: E("rise", 233), fast: E("pop", 200) },
  alert: { playful: E("pop", 167), calm: E("fade", 167), serious: E("fade", 200), premium: E("settle", 167), fast: E("pop", 167) },
  joke: { playful: E("pop", 200), calm: E("settle", 200), serious: E("fade", 233), premium: E("rise", 200), fast: E("pop", 167) },
  // (An illustration that only faded up read as "no entrance at all" over a presenter — V4 27/11/2026, user: "item cần
  // hiện khớp theo lời đọc kèm hiệu ứng xuất hiện". It pops like the other things it stands beside; words still settle.)
  info: { playful: E("pop", 233), calm: E("settle", 233), serious: E("fade", 233), premium: E("rise", 200), fast: E("pop", 167) },
};

/**
 * How an element comes on: by its role (`text`: words the editor writes), in the video's tone — and, for a picture or words
 * that mean something (`feel`), by that meaning. People always follow their role; words never pop.
 */
export function entranceOf(tone: Tone, role: ElementRole | undefined, isText: boolean, feel: Feel = "neutral"): Entrance {
  const kind: Kind = isText ? "text" : (role ? KIND[role] : undefined) ?? "small";
  const chosen = feel !== "neutral" && kind !== "person" ? BY_FEEL[feel][tone] : TABLE[tone][kind];
  if (isText && chosen.animation === "pop") return { animation: "settle", durationMs: chosen.durationMs };
  // A pop lasts at least 200 ms: shorter, its size change is over in a few frames and isn't seen.
  return chosen.animation === "pop" ? { animation: "pop", durationMs: Math.max(chosen.durationMs, POP_MIN_MS) } : chosen;
}
