/**
 * Which of a scene's planned shots make it onto the timeline (user, 22/11/2026: "khoảng lặng lâu thì chuyển cảnh luôn,
 * đánh giá xem cảnh nào dư thì bỏ đi"). A still picture held with nobody speaking is dead air, so a scene lasts about as
 * long as its voice, and the shots it can't give a real look are left out — never squeezed into flashes:
 *  1. a shot that shows again exactly the pictures of an earlier shot of the scene adds nothing (V4 scene 1: the phone,
 *     the father, then the same phone again);
 *  2. a scene has room for one shot per stretch of voice between the reader's real pauses (a cut lands only on a pause)
 *     that is at least `minMs` long. Over that, the shot that is nearly the one before it goes first — the same people
 *     one size closer or wider (V4 scene 2: the family wide, then the family medium — the cut "như bị vấp") — else the
 *     last one (the silent beat after the words).
 * The first shot always stays. A scene's held reaction (`hold`, `shared/hold-reaction.ts`: the last shot, a reaction held
 * after a punchline or a shock) that the voice has no room for plays AFTER the words: it is not dropped for that
 * (2/12/2026, "Nếu - Thì" s4/3 — the joke's held reaction was dropped as "the silent shot at the scene's end").
 * Pure, so it can be tested.
 */

export interface TrimShot {
  order: number;
  /** What it shows: its own pictures' descriptions, sorted and joined ("" = nothing of its own, e.g. a camera move). */
  signature: string;
  /** The plan's words for what's in it. */
  subject: string;
  shotSize: string;
  /** The scene's held reaction (played after the words). */
  hold?: boolean;
}

export interface Trimmed {
  keep: number[];
  /** The held reaction kept after the words (its order). */
  held?: number;
  dropped: { order: number; why: string }[];
}

const SIZES = ["extremeWide", "wide", "medium", "closeUp", "extremeCloseUp"];
/** Shots sharing this share of their subject's words show the same thing. */
const SAME_SUBJECT = 0.3;

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
export function subjectOverlap(a: string, b: string): number {
  const x = wordsOf(a);
  const y = wordsOf(b);
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.max(1, new Set([...x, ...y]).size);
}

/** How many shots the voice can carry: 1 + the real pauses that each leave `minMs` of picture before and after them. */
export function roomForShots(voiceSpanMs: number, pauseEndsMs: number[], minMs: number): number {
  let cuts = 0;
  let last = 0;
  for (const at of [...pauseEndsMs].sort((a, b) => a - b)) {
    if (at - last >= minMs && voiceSpanMs - at >= minMs) {
      cuts++;
      last = at;
    }
  }
  return 1 + cuts;
}

export function shotsToKeep(shots: TrimShot[], voiceSpanMs: number | null, minMs: number, pauseEndsMs?: number[]): Trimmed {
  const dropped: Trimmed["dropped"] = [];
  const kept: TrimShot[] = [];
  for (const shot of shots) {
    const earlier = shot.signature ? kept.find((k) => k.signature === shot.signature) : undefined;
    if (earlier && kept.length > 0) dropped.push({ order: shot.order, why: `lặp lại đúng hình của shot ${earlier.order}` });
    else kept.push(shot);
  }
  // The held reaction the voice has no room for goes after the words: out of the count, back at the end. (One the voice
  // carries stays where it is, inside the words — nothing changes for it.)
  const last = kept[kept.length - 1];
  const hold =
    last?.hold === true && kept.length > 1 && voiceSpanMs !== null && !shotsToKeep(kept.map((k) => ({ ...k, hold: false })), voiceSpanMs, minMs, pauseEndsMs).keep.includes(last.order)
      ? kept.pop()
      : undefined;
  if (voiceSpanMs !== null) {
    const byLength = Math.max(1, Math.floor(voiceSpanMs / minMs));
    const room = pauseEndsMs ? Math.min(byLength, roomForShots(voiceSpanMs, pauseEndsMs, minMs)) : byLength;
    const sec = (ms: number) => (ms / 1000).toFixed(1).replace(".", ",");
    while (kept.length > room) {
      // The shot nearest the one before it: same subject, one size closer or wider.
      const near = kept
        .map((shot, i) => ({ shot, i, overlap: i > 0 ? subjectOverlap(shot.subject, kept[i - 1]!.subject) : 0 }))
        .filter(({ shot, i, overlap }) => i > 0 && overlap >= SAME_SUBJECT && Math.abs(SIZES.indexOf(shot.shotSize) - SIZES.indexOf(kept[i - 1]!.shotSize)) <= 1)
        .sort((a, b) => b.overlap - a.overlap)[0];
      const gone = near ? kept.splice(near.i, 1)[0]! : kept.pop()!;
      dropped.push({
        order: gone.order,
        why: near
          ? `gần giống shot ${kept[near.i - 1]!.order} ngay trước (cùng người, chỉ khác cỡ một nấc) — lời đọc ${sec(voiceSpanMs)} s chỉ có chỗ cho ${room} shot`
          : `lời đọc ${sec(voiceSpanMs)} s chỉ có chỗ cho ${room} shot (cắt ở chỗ nghỉ, mỗi shot ≥ ${sec(minMs)} s) — shot câm cuối cảnh`,
      });
    }
  }
  if (hold) kept.push(hold);
  return {
    keep: kept.map((s) => s.order),
    ...(hold ? { held: hold.order } : {}),
    dropped: dropped.sort((a, b) => a.order - b.order),
  };
}
