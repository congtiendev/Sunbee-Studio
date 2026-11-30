import type { ThreadsCardKind, ThreadsVideoCard } from "@shared/threads-video";

/**
 * The cards editor is a dark workspace whatever the app's theme, like the studio's edit step (`EDITOR_PANEL` there):
 * #121212 behind, #1B1B1B panels with a #2E2E2E line, #8A8A8A for what is quiet, #2D8CEB for what is picked.
 */
export const WORKSPACE =
  "dark overflow-hidden rounded-2xl border border-gray-200 bg-[#121212] text-[#E5E5E5] dark:border-gray-800";
export const PANEL =
  "flex min-h-0 flex-col overflow-hidden rounded-lg border border-[#2E2E2E] bg-[#1B1B1B]";
export const HEAD =
  "flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[#2E2E2E] px-3 text-[11px] font-semibold tracking-wide text-[#8A8A8A] uppercase";
export const ACCENT = "#2D8CEB";

/** What the length meter says: the cards fit, run over, or leave room. */
export type Fit = "fit" | "over" | "under";

/** A video shorter than its length is short (the user's rule, 29/11/2026: longer is fine, shorter is not). */
export const fitOf = (seconds: number, target: number): Fit =>
  seconds > target * 1.15 ? "over" : seconds < target - 0.5 ? "under" : "fit";

/** The light of each state of the meter. */
export const FIT_HEX: Record<Fit, string> = {
  fit: "#3FB950",
  over: "#F26B6B",
  under: "#F5B83D",
};

/** The colour of a kind of card (its dot, and the strip on its clip in the timeline). */
export const KIND_HEX: Record<ThreadsCardKind, string> = {
  post: "#2D8CEB",
  author: "#3FB950",
  comment: "#A78BFA",
};

export const KIND_RANK: Record<ThreadsCardKind, number> = {
  post: 0,
  author: 1,
  comment: 2,
};

/** The cards in the order they would play by themselves: the post, the author's parts as listed, the likes first. */
export function byPriority(cards: ThreadsVideoCard[]): ThreadsVideoCard[] {
  return [...cards].sort(
    (a, b) =>
      KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
      (a.kind === "comment"
        ? b.likes - a.likes
        : cards.indexOf(a) - cards.indexOf(b)),
  );
}
