import type { AssetBox, CameraMovement } from "../../../shared/types.js";
import { SAFE_EDGE_BASE, TEXT_SAFE_EDGE_BASE } from "../../../shared/frame-zones.js";
import { ease, type ClipTransform, type TimelineKeyframe, type VisualClip } from "../../../shared/timeline.js";

/**
 * Where a cutout sits and how the camera moves — the numeric half of the
 * edit plan, derived from the analysis' words until an AI layout pass
 * replaces the guesses (positions stay editable in CapCut either way).
 *
 * Units are the timeline's: position ±1 = canvas edge (y down), scale 1 =
 * the media fitted by its clip's `fit`.
 */

export interface CutoutPlacement {
  x: number;
  y: number;
  /** Size of the subject as a share of the canvas, along `axis`. */
  size: number;
  axis: "width" | "height";
  /** The text gave a size; false = a default guess. */
  sized: boolean;
  /** "dưới dòng “X”": sits right under the element whose description quotes X (a column of text lines). */
  below?: string;
  /** "căn lề trái cùng cột": left edge lined up with the element it sits under. */
  alignLeft: boolean;
  /** "bên phải dòng “X”": right beside the element whose words quote X, on that side. */
  beside?: { words: string; side: "left" | "right" };
}

const WORD_SHARES: Record<string, number> = {
  "ba phần tư": 0.75,
  "hai phần ba": 2 / 3,
  "một nửa": 0.5,
  nửa: 0.5,
  "một phần ba": 1 / 3,
  "một phần tư": 0.25,
};

/** First match of any pattern, by position in the text (-1: none). */
function firstAt(text: string, patterns: RegExp[]): number {
  const hits = patterns.map((re) => text.search(re)).filter((i) => i >= 0);
  return hits.length ? Math.min(...hits) : -1;
}

/**
 * The subject's size: the first "1/3", "80%", "một nửa"… that is a size —
 * not "góc 3/4" (a three-quarter view) or "nửa dưới" (a position) — and the
 * axis named next to it ("chiều rộng" → width, else height).
 */
function parseSize(text: string): { size: number; axis: CutoutPlacement["axis"] } | null {
  const token = /(\d+(?:[.,]\d+)?)\s*%|(\d+)\s*\/\s*(\d+)|(ba phần tư|hai phần ba|một phần ba|một phần tư|một nửa|nửa)/g;
  for (const match of text.matchAll(token)) {
    const at = match.index;
    const before = text.slice(Math.max(0, at - 6), at);
    const after = text.slice(at + match[0].length, at + match[0].length + 30);
    if (/góc\s*$/.test(before)) continue; // "góc 3/4" = a three-quarter view
    // "mỗi bong bóng khoảng 1/6…": the size of each thing inside the picture, not of the picture.
    if (/mỗi\s+[^,;]{0,25}$/.test(text.slice(Math.max(0, at - 30), at))) continue;
    if (match[4] === "nửa" && /^\s*(trên|dưới|trái|phải|người|thân|mặt)/.test(after)) continue;
    const value = match[1]
      ? Number(match[1].replace(",", ".")) / 100
      : match[2]
        ? Number(match[2]) / Number(match[3])
        : WORD_SHARES[match[4]!]!;
    if (!(value > 0 && value <= 1)) continue;
    const near = text.slice(Math.max(0, at - 20), at + match[0].length + 25);
    const axis = /rộng|ngang/.test(after.slice(0, 25)) || (!/cao/.test(near) && /rộng|ngang/.test(near)) ? "width" : "height";
    return { size: value, axis };
  }
  return null;
}

/** Reads "ở góc trái…", "chiếm khoảng 1/3 chiều rộng khung"… out of a cutout's placement text. */
export function parsePlacement(text: string | undefined): CutoutPlacement {
  // Clauses about light and shadow ("bóng đổ về phía dưới trái") say nothing about position.
  const t = (text ?? "")
    .normalize("NFC")
    .toLowerCase()
    .split(/[,;.]/)
    .map((clause) => clause.trim())
    .filter((clause) => clause && !/bóng đổ|đổ bóng|nắng|ánh sáng|nguồn sáng/.test(clause))
    .join(", ");

  // Horizontal: whichever side is named first ("quay sang trái" is facing, not position);
  // "hơi lệch phải" is a nudge, and wins over a hand or prop mentioned later.
  const nudgeLeft = firstAt(t, [/lệch (sang )?trái/]);
  const nudgeRight = firstAt(t, [/lệch (sang )?phải/]);
  const left = firstAt(t, [/(bên|phía|góc|mép|nửa)( \S+)? trái/, /trái khung/]);
  const right = firstAt(t, [/(bên|phía|góc|mép|nửa)( \S+)? phải/, /phải khung/]);
  const x =
    nudgeLeft >= 0 || nudgeRight >= 0
      ? nudgeLeft >= 0 && (nudgeRight < 0 || nudgeLeft < nudgeRight)
        ? -0.15
        : 0.15
      : left >= 0 && (right < 0 || left < right)
        ? -0.45
        : right >= 0
          ? 0.45
          : 0;

  const sized = parseSize(t);
  const size =
    sized?.size ??
    (/phần lớn|gần kín|kín khung|khắp khung|toả ra (?:bốn phía|khắp)|về (?:các |bốn )?mép khung/.test(t) ? 0.8 : 0.45);
  const axis = sized?.axis ?? "height";

  // Vertical: an explicit top/bottom position, else centred, else resting a little low.
  const top = firstAt(t, [/phía trên khung|góc trên|nửa trên|trên cùng|mép trên|phía trên/]);
  const bottom = firstAt(t, [/nửa dưới|góc (\S+ )?dưới|phía dưới khung|dưới cùng/]);
  let y = 0.1;
  if (/giữa khung|chính giữa|trung tâm|căn giữa/.test(t)) y = 0;
  if (top >= 0 && (bottom < 0 || top < bottom)) y = -0.55;
  else if (bottom >= 0) y = 0.45;
  // "chân chạm mép dưới", "vai cắt ở mép dưới": the subject stands on the bottom edge.
  if (/(chân|vai|ngực|hông|thân).{0,25}(mép dưới|đáy)|mép dưới cắt|sát đáy|chạm (gần )?mép dưới/.test(t) && axis === "height") {
    y = Math.max(-1, 1 - size);
  }
  const below = /dưới (?:dòng|chữ|câu)\s*[“"]([^”"]+)[”"]/.exec(t)?.[1];
  const next = /(?:bên |phía |cạnh )?(phải|trái) (?:của )?(?:dòng|chữ|câu)\s*[“"]([^”"]+)[”"]/.exec(t);
  const beside = next ? { words: next[2]!, side: next[1] === "trái" ? ("left" as const) : ("right" as const) } : undefined;
  return { x, y, size, axis, sized: sized !== null, below, beside, alignLeft: /căn (?:lề )?trái/.test(t) };
}

/**
 * The scale that shows an image of `image` pixels at `placement.size` of the
 * canvas, given it's fitted with "contain" at scale 1.
 */
export function placementScale(
  placement: CutoutPlacement,
  image: { width: number; height: number },
  canvas: { width: number; height: number },
): number {
  const contain = Math.min(canvas.width / image.width, canvas.height / image.height);
  const shown = placement.axis === "width" ? image.width * contain : image.height * contain;
  const wanted = placement.size * (placement.axis === "width" ? canvas.width : canvas.height);
  return wanted / shown;
}

/**
 * How far inside the frame's edge a layer is kept (in half-canvas units):
 * pictures keep ~3% of the frame clear, text ~5% (title-safe).
 */
export const SAFE_EDGE = SAFE_EDGE_BASE;
export const TEXT_SAFE_EDGE = TEXT_SAFE_EDGE_BASE;

/**
 * Keeps a "contain"-fitted layer entirely inside the frame: shrinks it when
 * it's bigger than the frame, then moves it in from any edge it crosses.
 * (A placement's position and size are read separately from words, so
 * "góc trên bên trái" + "80% chiều rộng" alone would hang off the side.)
 */
export function fitInside(
  base: ClipTransform,
  image: { width: number; height: number },
  canvas: { width: number; height: number },
  edge = SAFE_EDGE,
): ClipTransform {
  const contain = Math.min(canvas.width / image.width, canvas.height / image.height);
  // Half-extents at scale 1, in half-canvas units (±1 = edge).
  const halfW = (image.width * contain) / canvas.width;
  const halfH = (image.height * contain) / canvas.height;
  const largest = Math.max(halfW, halfH) * base.scale;
  const scale = largest > edge ? (base.scale * edge) / largest : base.scale;
  const roomX = Math.max(0, edge - halfW * scale);
  const roomY = Math.max(0, edge - halfH * scale);
  return {
    ...base,
    scale: round(scale),
    x: round(Math.min(roomX, Math.max(-roomX, base.x))),
    y: round(Math.min(roomY, Math.max(-roomY, base.y))),
  };
}

/** A layer's half-extents on screen in half-canvas units (= its full width/height as a share of the frame), "contain"-fitted at its scale. */
export function halfExtents(base: ClipTransform, image: { width: number; height: number }, canvas: { width: number; height: number }) {
  const contain = Math.min(canvas.width / image.width, canvas.height / image.height);
  return {
    hw: ((image.width * contain) / canvas.width) * base.scale,
    hh: ((image.height * contain) / canvas.height) * base.scale,
  };
}

/** Overlap of two boxes as a share of the smaller one (0 = apart, 1 = one inside the other). */
function overlapShare(
  a: { x: number; y: number; hw: number; hh: number },
  b: { x: number; y: number; hw: number; hh: number },
): number {
  const w = Math.min(a.x + a.hw, b.x + b.hw) - Math.max(a.x - a.hw, b.x - b.hw);
  const h = Math.min(a.y + a.hh, b.y + b.hh) - Math.max(a.y - a.hh, b.y - b.hh);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / Math.min(4 * a.hw * a.hh, 4 * b.hw * b.hh);
}

/**
 * Moves a shot's layers apart when they'd pile on each other (two text
 * cards both read as "bên trái"): each layer, in order, takes the position
 * — its own, or just below/above/beside one it collides with — that overlaps
 * the earlier ones least while staying inside the frame. Small overlaps
 * (a hand over a prop) are fine and left alone. A grounded layer (a character
 * standing on, or cut off at, the bottom edge) only ever moves sideways and
 * shrinks towards its feet, so it never ends up floating.
 */
export function avoidOverlap(
  layers: {
    base: ClipTransform;
    size: { width: number; height: number };
    pinned?: boolean;
    grounded?: boolean;
    edge?: number;
  }[],
  canvas: { width: number; height: number },
): ClipTransform[] {
  const placed: { x: number; y: number; hw: number; hh: number }[] = [];
  return layers.map(({ base, size, pinned, grounded, edge = SAFE_EDGE }) => {
    const { hw, hh } = halfExtents(base, size, canvas);
    // Placed deliberately relative to another element (a line in a column): stays put.
    if (pinned) {
      placed.push({ x: base.x, y: base.y, hw, hh });
      return base;
    }
    // Try moving it next to what it collides with, or shrinking it (up to
    // twice): whatever overlaps least, counting moving far and shrinking a lot
    // as costs too — a title over a presenter's head is fixed by making the
    // presenter a little smaller, not by shoving them into a corner.
    let shrink = 1;
    let best = { x: base.x, y: base.y, cost: Infinity, shrink };
    let bestScore = Infinity;
    for (let attempt = 0; attempt < 3; attempt++, shrink *= 0.8) {
      const w = hw * shrink;
      const h = hh * shrink;
      const rx = Math.max(0, edge - w);
      const ry = Math.max(0, edge - h);
      // Grounded: the bottom edge stays where it was as it shrinks.
      const groundY = base.y + hh - h;
      const cost = (x: number, y: number) =>
        placed.reduce((sum, other) => sum + overlapShare({ x, y, hw: w, hh: h }, other), 0);
      const own: [number, number] = [
        Math.max(-rx, Math.min(rx, base.x)),
        grounded ? groundY : Math.max(-ry, Math.min(ry, base.y)),
      ];
      const candidates: [number, number][] = [own];
      // Either side of the frame: two people in a shot stand apart.
      candidates.push([-rx, own[1]], [rx, own[1]]);
      for (const other of placed) {
        candidates.push(
          [other.x + other.hw + w + 0.02, own[1]],
          [other.x - other.hw - w - 0.02, own[1]],
        );
        if (!grounded) {
          candidates.push([base.x, other.y + other.hh + h + 0.02], [base.x, other.y - other.hh - h - 0.02]);
        }
      }
      for (const [x, y] of candidates) {
        if (Math.abs(x) > rx + 1e-6 || (!grounded && Math.abs(y) > ry + 1e-6)) continue;
        const c = cost(x, y);
        const score = (c <= 0.1 ? 0 : c) + 0.3 * Math.hypot(x - base.x, y - base.y) + 0.6 * (1 - shrink);
        if (score < bestScore) {
          bestScore = score;
          best = { x, y, cost: c, shrink };
        }
      }
      if (best.cost <= 0.1 && best.shrink === 1 && best.x === own[0] && best.y === own[1]) break;
    }
    placed.push({ x: best.x, y: best.y, hw: hw * best.shrink, hh: hh * best.shrink });
    return { ...base, scale: round(base.scale * best.shrink), x: round(best.x), y: round(best.y) };
  });
}

/** On-screen area of a layer (half-canvas units²) — to tell the main subject from small props. */
export function screenArea(
  base: ClipTransform,
  image: { width: number; height: number },
  canvas: { width: number; height: number },
): number {
  const { hw, hh } = halfExtents(base, image, canvas);
  return hw * hh;
}

/** A slow push-in over a shot that would otherwise hold perfectly still. */
export function driftKnots(durationMs: number, gain: number): CameraKnot[] {
  return [
    { atMs: 0, s: 1, cx: 0, cy: 0 },
    { atMs: durationMs, s: 1 + gain, cx: 0, cy: 0 },
  ];
}

/**
 * A push-in toward a point (the shot's subject): fast at first, easing out by
 * `pushMs`, then a slow creep to the end — the "zoom in on the Earth" before
 * anything else comes on. The point stays where it is on screen while the
 * frame grows around it (and the frame stays covered: the point is inside it).
 */
export function pushInKnots(
  durationMs: number,
  target: { x: number; y: number },
  gain: number,
  pushMs: number,
): CameraKnot[] {
  const at = (s: number) => ({ s, cx: target.x * (1 - s), cy: target.y * (1 - s) });
  const push = Math.min(durationMs, pushMs);
  return [
    { atMs: 0, ...at(1) },
    { atMs: Math.round(push * 0.45), ...at(1 + gain * 0.75) },
    { atMs: push, ...at(1 + gain) },
    ...(push < durationMs ? [{ atMs: durationMs, ...at(1 + gain * 1.04) }] : []),
  ];
}

/**
 * Two camera moves one after the other: `extra` seen through `base` (x' = s2·(s1·x + cx1) + cx2). The result is
 * sampled at every time either has a knot.
 */
export function composeKnots(base: CameraKnot[], extra: CameraKnot[]): CameraKnot[] {
  const times = [...new Set([...base.map((k) => k.atMs), ...extra.map((k) => k.atMs)])].sort((a, b) => a - b);
  return times.map((atMs) => {
    const a = cameraAt(base, atMs);
    const b = cameraAt(extra, atMs);
    return { atMs, s: a.s * b.s, cx: b.s * a.cx + b.cx, cy: b.s * a.cy + b.cy };
  });
}

/**
 * Fades out the pictures and words that end exactly at `atMs` (the cut into a shot that shares their backdrop), over
 * the last `fadeMs` of their time. The backdrop stays; the new shot's pictures fade in right after (a dissolve
 * through the set: two clips on one layer may not overlap, so the old ones leave before the new ones come).
 * Backgrounds (layer 0) are left alone. Mutates the clips.
 */
export function fadeOutEndingAt(clips: VisualClip[], atMs: number, fadeMs: number): number {
  let faded = 0;
  for (const clip of clips) {
    if (clip.layer <= 0 || Math.abs(clip.startMs + clip.durationMs - atMs) > 2) continue;
    const dur = clip.durationMs;
    const f = Math.min(fadeMs, Math.max(1, dur - 1));
    const from = dur - f;
    const given = clip.keyframes?.length
      ? clip.keyframes
      : [{ atMs: 0, x: clip.transform.x, y: clip.transform.y, scale: clip.transform.scale, opacity: clip.transform.opacity }];
    /** The clip's own values `t` ms in (between its keyframes). */
    const at = (t: number) => {
      const next = given.findIndex((k) => k.atMs >= t);
      const a = next === -1 ? given.at(-1)! : next === 0 ? given[0]! : given[next - 1]!;
      const b = next === -1 ? a : given[next]!;
      const u = b.atMs === a.atMs ? 0 : (t - a.atMs) / (b.atMs - a.atMs);
      const lerp = (x: number | undefined, y: number | undefined, d: number) => (x ?? d) + ((y ?? x ?? d) - (x ?? d)) * u;
      return {
        x: round(lerp(a.x, b.x, clip.transform.x)),
        y: round(lerp(a.y, b.y, clip.transform.y)),
        scale: round(lerp(a.scale, b.scale, clip.transform.scale)),
        opacity: round(lerp(a.opacity, b.opacity, clip.transform.opacity)),
      };
    };
    const keep = given.filter((k) => k.atMs < from).map((k) => ({ ...k, opacity: k.opacity ?? clip.transform.opacity }));
    clip.keyframes = [...keep, { atMs: from, ...at(from) }, { atMs: dur, ...at(dur), opacity: 0 }];
    faded++;
  }
  return faded;
}

/**
 * The layer an outgoing picture is lifted by while it dissolves into the next shot: clear of every layer a shot uses
 * (the words go up past 50 — 50 collided with a text layer and the CapCut export refused the timeline, 28/11/2026) and
 * below `DECOR_LAYER` (300), so the previews, checks and the AI review still see the lifted pictures as part of their shot.
 */
export const CROSSFADE_LIFT = 100;
/** How many lift tiers a dissolve may use (100, 200) before the layers reach `DECOR_LAYER` (300). */
export const CROSSFADE_TIERS = 3;

/**
 * A true cross-dissolve of the pictures and words that end exactly at `atMs`: each stays on for `ms` more, fading out
 * while the next shot's come in over the same stretch. Two clips on one layer may not overlap, so the outgoing ones are
 * moved to a layer of their own (`CROSSFADE_LIFT` above — one tier higher still when that layer is taken over the stretch:
 * two one-shot scenes dissolving into each other lifted the first one's tail onto the layer the second, itself lifted by
 * its own dissolve, already stood on, and the CapCut export refused the timeline, 28/11/2026). Backgrounds (layer 0) are
 * left alone. Mutates the clips.
 */
export function crossfadeEndingAt(clips: VisualClip[], atMs: number, ms: number): number {
  let moved = 0;
  for (const clip of clips) {
    if (clip.layer <= 0 || clip.layer >= CROSSFADE_LIFT || Math.abs(clip.startMs + clip.durationMs - atMs) > 2) continue;
    const from = clip.startMs;
    const to = clip.startMs + clip.durationMs + ms;
    let tier = 1;
    while (
      tier < CROSSFADE_TIERS &&
      clips.some((o) => o !== clip && o.layer === clip.layer + tier * CROSSFADE_LIFT && o.startMs < to && o.startMs + o.durationMs > from)
    )
      tier++;
    const dur = clip.durationMs;
    const hold = clip.keyframes?.length
      ? clip.keyframes
      : [{ atMs: 0, x: clip.transform.x, y: clip.transform.y, scale: clip.transform.scale, opacity: clip.transform.opacity }];
    const last = hold.at(-1)!;
    const end = {
      x: last.x ?? clip.transform.x,
      y: last.y ?? clip.transform.y,
      scale: last.scale ?? clip.transform.scale,
      opacity: last.opacity ?? clip.transform.opacity,
    };
    clip.layer += tier * CROSSFADE_LIFT;
    clip.durationMs = dur + ms;
    // Still where it was at the cut, then fading out over the stretch it stays.
    clip.keyframes = [
      ...hold.filter((k) => k.atMs < dur).map((k) => ({ ...k, opacity: k.opacity ?? clip.transform.opacity })),
      { atMs: dur, ...end },
      { atMs: dur + ms, ...end, opacity: 0 },
    ];
    moved++;
  }
  return moved;
}

/** How long a figure takes to walk into or out of the frame, and how much of a shot that may be at most. */
export const WALK_MS = 900;
export const WALK_MAX_SHARE = 0.4;

/**
 * The figure walks out of the frame as the shot ends (`shot-design` §8: "rời khung, khung trống"): over the last `ms` of
 * the shot (ending at `atMs`) it moves `distance` sideways (canvas units; pass enough to clear the edge), speeding up like
 * someone leaving — the opposite of the entrance. Each of the clips (a sprite has one per frame) that plays in that window
 * takes its part. Mutates the clips; returns how many.
 */
export function walkOutEnding(clips: VisualClip[], atMs: number, ms: number, distance: number): number {
  let moved = 0;
  const windowStart = atMs - ms;
  for (const clip of clips) {
    const end = clip.startMs + clip.durationMs;
    if (end <= windowStart || clip.startMs >= atMs) continue;
    const given = clip.keyframes?.length
      ? clip.keyframes
      : [{ atMs: 0, x: clip.transform.x, y: clip.transform.y, scale: clip.transform.scale, opacity: clip.transform.opacity }];
    /** The clip's own values `t` ms in (between its keyframes). */
    const at = (t: number) => {
      const next = given.findIndex((k) => k.atMs >= t);
      const a = next === -1 ? given.at(-1)! : next === 0 ? given[0]! : given[next - 1]!;
      const b = next === -1 ? a : given[next]!;
      const u = b.atMs === a.atMs ? 0 : (t - a.atMs) / (b.atMs - a.atMs);
      const lerp = (x: number | undefined, y: number | undefined, d: number) => (x ?? d) + ((y ?? x ?? d) - (x ?? d)) * u;
      return {
        x: lerp(a.x, b.x, clip.transform.x),
        y: round(lerp(a.y, b.y, clip.transform.y)),
        scale: round(lerp(a.scale, b.scale, clip.transform.scale)),
        opacity: lerp(a.opacity, b.opacity, clip.transform.opacity),
      };
    };
    const from = Math.max(0, windowStart - clip.startMs);
    const last = Math.min(clip.durationMs, atMs - clip.startMs);
    const times = [...new Set([from, ...WALK_SAMPLES.map((p) => Math.round(windowStart + ms * p) - clip.startMs).filter((t) => t > from && t < last), last])].sort((a, b) => a - b);
    const walking = times.map((t) => {
      const p = Math.min(1, Math.max(0, (clip.startMs + t - windowStart) / ms));
      const v = at(t);
      return { atMs: t, x: round(v.x + distance * ease("easeIn", p)), y: v.y, scale: v.scale, opacity: v.opacity };
    });
    clip.keyframes = [...given.filter((k) => k.atMs < from).map((k) => ({ ...k })), ...walking];
    moved++;
  }
  return moved;
}

/** How a transition between two shots that share a backdrop shows on the WHOLE frame (every layer moves as one picture). */
export interface WholeFrameLook {
  /** A camera move at the start of the shot (crash zoom, whip pan). */
  camera?: CameraKnot[];
  /** The new shot's pictures and words fade in over this long (a dissolve through the set, a dip). */
  fadeMs?: number;
  /** The old pictures stay and fade out WHILE the new ones fade in over `fadeMs` (a cross-dissolve), not before them. */
  cross?: boolean;
  /** The new shot's pictures and words slide in from the side (`distance`: canvas units, signed) over `ms` — a wipe or a page turn. */
  slide?: { ms: number; distance: number };
}

/**
 * The whole-frame look of a planned transition (`transitionIn`), for shots whose backdrop does not change — the case
 * a CapCut template on the background track cannot show. The numbers are the skill's (`transitions.md` §3): a crash
 * zoom 4–8 frames, a whip pan 6–10 frames (alternating sides so two in a row do not repeat), a dissolve 12–24 frames,
 * a morph 1.2–3 s, a fade through black 15–30 frames, a wipe or page turn 6–20 frames. null: a cut (or not a
 * visible transition).
 */
export function wholeFrameLook(type: string, shotOrder: number): WholeFrameLook | null {
  switch (type) {
    case "crashZoom":
      // Punches in at 112% (the house limit) and settles back in 7 frames (cubic out).
      return { camera: [{ atMs: 0, s: 1.12, cx: 0, cy: 0 }, { atMs: 70, s: 1.055, cx: 0, cy: 0 }, { atMs: 150, s: 1.015, cx: 0, cy: 0 }, { atMs: 233, s: 1, cx: 0, cy: 0 }] };
    case "whipPan": {
      // The frame is slid in from one side at 112% (so no edge shows, and within the house limit) and lands in 8 frames.
      const side = shotOrder % 2 === 0 ? 1 : -1;
      return { camera: [{ atMs: 0, s: 1.12, cx: 0.12 * side, cy: 0 }, { atMs: 110, s: 1.06, cx: 0.04 * side, cy: 0 }, { atMs: 267, s: 1, cx: 0, cy: 0 }] };
    }
    case "dissolve":
      return { fadeMs: 500, cross: true };
    case "morph":
      return { fadeMs: 900, cross: true };
    case "fadeBlack":
      return { fadeMs: 600 };
    case "maskWipe": {
      // A wipe: the new shot's pictures sweep in from alternating sides in 12 frames.
      const side = shotOrder % 2 === 0 ? 1 : -1;
      return { slide: { ms: 400, distance: 0.4 * side } };
    }
    case "paperWipe": {
      // A page turn: a shorter, shorter-travelling sweep (8 frames).
      const side = shotOrder % 2 === 0 ? 1 : -1;
      return { slide: { ms: 267, distance: 0.3 * side } };
    }
    default:
      return null;
  }
}

/** A full-frame image whose shape is far from the canvas' (a 3:1 strip on 16:9): cropping it to cover would cut it apart. */
export function badCoverFit(image: { width: number; height: number }, canvas: { width: number; height: number }): boolean {
  return Math.abs(Math.log(image.width / image.height / (canvas.width / canvas.height))) > Math.log(1.3);
}

// ---------- camera ----------

/** The camera at one moment: everything in frame is scaled by `s` about the centre, then shifted by (cx, cy). */
export interface CameraKnot {
  atMs: number;
  s: number;
  cx: number;
  cy: number;
}

/**
 * How much of the recipe's camera move a shot of this size gets (skill `shot-design` §2, §9): a detail shot keeps its real
 * size — the object is drawn to fill about a third of the frame, so a push in makes it look cropped — and a close-up holds
 * the face steady; wider shots carry the full move, since the place is what they show.
 */
export function cameraGainFor(shotSize: string | undefined): number {
  switch (shotSize) {
    case "extremeCloseUp":
      return 0.4;
    case "closeUp":
      return 0.7;
    default:
      return 1;
  }
}

/**
 * A shot's camera move as knots (linear between them). Gentle by default:
 * zoom grows with the shot's length up to 10%, and a pan/tilt only travels
 * within the room that zoom gives, so a full-frame background never shows
 * its edge. `seed` varies direction from shot to shot.
 */
export function cameraKnots(
  movement: CameraMovement,
  durationMs: number,
  seed: number,
  intensity = 1,
): CameraKnot[] {
  if (intensity <= 0) return [];
  const sec = durationMs / 1000;
  // Gentle: 3–5% over a shot (a move that big guides the eye; more reads as the layout changing).
  const a = Math.min(0.05, 0.02 + 0.006 * sec) * intensity;
  const dir = seed % 2 === 0 ? 1 : -1;
  const travel = a * 0.6 * dir;
  const end = durationMs;
  switch (movement) {
    case "zoom":
      return [
        { atMs: 0, s: 1, cx: 0, cy: 0 },
        { atMs: end, s: 1 + a, cx: 0, cy: 0 },
      ];
    case "pan":
      return [
        { atMs: 0, s: 1 + a, cx: travel, cy: 0 },
        { atMs: end, s: 1 + a, cx: -travel, cy: 0 },
      ];
    case "tilt":
      return [
        { atMs: 0, s: 1 + a, cx: 0, cy: travel },
        { atMs: end, s: 1 + a, cx: 0, cy: -travel },
      ];
    case "tracking":
      return [
        { atMs: 0, s: 1 + a / 2, cx: travel / 2, cy: 0 },
        { atMs: end, s: 1 + a, cx: -travel, cy: 0 },
      ];
    case "handheld": {
      // A slow, small wobble inside a 4% zoom.
      const wobble = [0, 0.006, -0.004, 0.005, -0.006, 0.003];
      const steps = Math.max(2, Math.round(sec * 1.5));
      return Array.from({ length: steps + 1 }, (_, i) => ({
        atMs: Math.round((end * i) / steps),
        s: 1.04,
        cx: wobble[(i + seed) % wobble.length]!,
        cy: wobble[(i + seed + 2) % wobble.length]!,
      }));
    }
    default:
      return [];
  }
}

function cameraAt(knots: CameraKnot[], atMs: number): CameraKnot {
  if (knots.length === 0) return { atMs, s: 1, cx: 0, cy: 0 };
  const next = knots.findIndex((k) => k.atMs >= atMs);
  if (next === -1) return { ...knots.at(-1)!, atMs };
  if (next === 0) return { ...knots[0]!, atMs };
  const a = knots[next - 1]!;
  const b = knots[next]!;
  const t = (atMs - a.atMs) / Math.max(1, b.atMs - a.atMs);
  return { atMs, s: a.s + (b.s - a.s) * t, cx: a.cx + (b.cx - a.cx) * t, cy: a.cy + (b.cy - a.cy) * t };
}

/**
 * A person breathing on top of the shot's camera: a slow swell (~2%), a faint rise and sway, anchored at
 * their feet (or the frame's bottom for a bust), phase-shifted per person so two people don't
 * breathe in step. Returns the camera knots with the breath composed in, sampled every quarter
 * breath — what keeps a held drawing from looking pasted on.
 */
export function withBreath(
  knots: CameraKnot[],
  durationMs: number,
  anchor: { x: number; y: number },
  phaseMs: number,
  // (0.012 was ~1% of a figure's height: not seen once exported, a held sprite looked like a statue — V4 27/11/2026.)
  amount = 0.022,
  periodMs = 3400,
): CameraKnot[] {
  const step = periodMs / 4;
  const out: CameraKnot[] = [];
  for (let t = 0; t <= durationMs + 1; t += step) {
    const at = Math.min(durationMs, Math.round(t));
    const b = 1 + amount * 0.5 * (1 - Math.cos((2 * Math.PI * (at + phaseMs)) / periodMs));
    // Breath about the anchor: (p - a)·b + a  ⇒  scale b, shift a·(1 − b).
    const cam = cameraAt(knots, at);
    // A faint side sway (about 0.5% of the width, a slower beat than the breath): the weight shifting from side to side.
    const sway = 0.01 * Math.sin((2 * Math.PI * (at + phaseMs)) / (periodMs * 1.7));
    out.push({ atMs: at, s: cam.s * b, cx: cam.s * anchor.x * (1 - b) + cam.cx + sway, cy: cam.s * anchor.y * (1 - b) + cam.cy });
    if (at >= durationMs) break;
  }
  return out;
}

const apply = (camera: CameraKnot, base: ClipTransform): Omit<ClipTransform, "rotation" | "opacity"> => ({
  x: camera.s * base.x + camera.cx,
  y: camera.s * base.y + camera.cy,
  scale: camera.s * base.scale,
});

const round = (v: number) => Math.round(v * 10000) / 10000;

/** How a layer comes on screen, starting at the clip's first frame. */
export interface LayerIntro {
  kind: "pop" | "fade" | "rise" | "settle" | "slide" | "walk";
  durationMs: number;
  /**
   * "rise": how far below its place it starts (canvas units, y down); a small step, never a line.
   * "slide": how far to the side it starts (canvas units, x right; negative = from the left), landing on a cubic-out curve.
   * "walk": the same, but a figure walking in from beyond the frame's edge — fully visible all the way (no fade), slowing
   * into its place (`shot-design` §8: a person steps into the frame).
   */
  distance?: number;
}

/**
 * Points of an intro (share of its time) where it's sampled into keyframes. An entrance is a cubic-out curve and the
 * CapCut draft holds straight segments, so it is sampled finely where the curve bends most (early) — what keeps it
 * from looking like a linear ramp (`motion.md`: never linear for something coming on).
 */
const RISE_SAMPLES = [0.12, 0.25, 0.42, 0.62, 0.82, 1];
const POP_SAMPLES = [0.2, 0.4, 0.6, 2 / 3, 0.8, 0.9, 1];
/** A walk is long (about a second), so it is sampled evenly enough to stay smooth in straight segments. */
const WALK_SAMPLES = [0.1, 0.2, 0.3, 0.42, 0.55, 0.68, 0.8, 0.9, 1];
/** Where every entrance starts (share of full size) and the most it may overshoot: calm, never bouncy. */
// A pop (an illustration coming on) must READ as an entrance: 0.94 → 1.03 over ~130 ms was +10% in 4–6 frames and the
// user saw "no animation" in the CapCut render of V4 (27/11/2026). Words never pop (they settle: see `entranceOf`).
const POP_FROM = 0.65;
const POP_OVERSHOOT = 1.07;
const SETTLE_FROM = 0.96;
/** A "rise" travels at most this far (canvas units ≈ 1.5% of the frame's height). */
const RISE_MAX = 0.03;

/**
 * The intro's effect `t` ms into it: size factor and opacity. Entrances are
 * short (5–7 frames, an illustration's pop overshoots 7% at most): a pop grows 65% → 107% → 100%
 * while fading in; a settle 96% → 100% while fading in; a rise slides up a
 * step and fades in, no overshoot; a fade only ramps opacity.
 */
function introAt(intro: LayerIntro | undefined, t: number): { scale: number; opacity: number; dy: number; dx: number } {
  if (!intro || intro.durationMs <= 0 || t >= intro.durationMs) return { scale: 1, opacity: 1, dy: 0, dx: 0 };
  const p = Math.max(0, t / intro.durationMs);
  const easeOut = ease("cubicOut", p);
  if (intro.kind === "walk") return { scale: 1, opacity: 1, dy: 0, dx: (intro.distance ?? 0.3) * (1 - ease("easeOut", p)) };
  if (intro.kind === "slide") return { scale: 1, opacity: Math.min(1, p / 0.5), dy: 0, dx: (intro.distance ?? 0.3) * (1 - easeOut) };
  if (intro.kind === "fade") return { scale: 1, opacity: p, dy: 0, dx: 0 };
  if (intro.kind === "settle") return { scale: SETTLE_FROM + (1 - SETTLE_FROM) * easeOut, opacity: Math.min(1, p / 0.7), dy: 0, dx: 0 };
  if (intro.kind === "rise") {
    const d = Math.min(RISE_MAX, intro.distance ?? RISE_MAX);
    return { scale: 1, opacity: Math.min(1, p / 0.7), dy: d * (1 - easeOut), dx: 0 };
  }
  // A pop: grows to 103% on a cubic-out curve while fading in, then eases back to 100% (never bouncier than that).
  const peak = 2 / 3;
  return p <= peak
    ? { scale: POP_FROM + (POP_OVERSHOOT - POP_FROM) * ease("cubicOut", p / peak), opacity: Math.min(1, p / peak), dy: 0, dx: 0 }
    : { scale: POP_OVERSHOOT - (POP_OVERSHOOT - 1) * ease("easeInOut", (p - peak) / (1 - peak)), opacity: 1, dy: 0, dx: 0 };
}

/**
 * A layer during [fromMs, toMs) of its shot — seen through the shot's camera
 * (the same for every layer, so background and cutouts move as one picture)
 * and, when it has one, playing its intro from the clip's first frame. Gives
 * the starting transform and keyframes (relative to the clip).
 */
export function animateLayer(
  knots: CameraKnot[],
  base: ClipTransform,
  fromMs: number,
  toMs: number,
  intro?: LayerIntro,
): { transform: ClipTransform; keyframes?: TimelineKeyframe[] } {
  const at = (t: number) => {
    const camera = apply(cameraAt(knots, t), base);
    const effect = introAt(intro, t - fromMs);
    return {
      x: round(camera.x + effect.dx),
      y: round(camera.y + effect.dy),
      scale: round(camera.scale * effect.scale),
      opacity: round(base.opacity * effect.opacity),
    };
  };
  const first = at(fromMs);
  const transform = { ...base, ...first };
  const introTimes =
    intro && intro.durationMs > 0
      ? (intro.kind === "pop" ? POP_SAMPLES : intro.kind === "walk" ? WALK_SAMPLES : RISE_SAMPLES).map((p) => fromMs + Math.round(intro.durationMs * p)).filter((t) => t < toMs)
      : [];
  if (knots.length === 0 && introTimes.length === 0) return { transform };
  const times = [
    ...new Set([fromMs, ...introTimes, ...knots.map((k) => k.atMs).filter((t) => t > fromMs && t < toMs), toMs]),
  ].sort((a, b) => a - b);
  const keyframes = times.map((t) => {
    const value = at(t);
    return {
      atMs: t - fromMs,
      x: value.x,
      y: value.y,
      scale: value.scale,
      // Opacity keyframes only when something fades.
      ...(introTimes.length ? { opacity: value.opacity } : {}),
    };
  });
  return { transform, keyframes };
}

/**
 * Where a layer goes from the shot plan's numbers (`RequiredAsset.box`): the picture fitted inside the box
 * ("contain"), centred across it and sitting on its bottom (`rest: "bottom"`: a person on a chair, a laptop on a
 * desk, a bust cut at the frame's edge) or centred in it (`"centre"`: a line of words). No words to misread —
 * "mép trên nắp…" (the top of a lid) or "~68% bề ngang" (a position) can't turn into a size or an edge.
 */
export function placementFromBox(
  box: AssetBox,
  image: { width: number; height: number },
  canvas: { width: number; height: number },
  rest: "bottom" | "centre" = "bottom",
): CutoutPlacement & { bottom: number | null } {
  const wide = image.width / image.height > (box.width * canvas.width) / (box.height * canvas.height);
  // The picture's height on screen, as a share of the frame's.
  const shownHeight = wide ? (box.width * canvas.width * image.height) / image.width / canvas.height : box.height;
  const bottom = box.top + box.height;
  const centreY = rest === "bottom" ? bottom - shownHeight / 2 : box.top + box.height / 2;
  return {
    x: round((box.left + box.width / 2) * 2 - 1),
    y: round(centreY * 2 - 1),
    size: wide ? box.width : box.height,
    axis: wide ? "width" : "height",
    sized: true,
    alignLeft: false,
    bottom: rest === "bottom" ? bottom : null,
  };
}

/** Moves a layer so its bottom edge sits at `bottom` (share of the frame's height, 0–1). */
export function restOn(
  base: ClipTransform,
  bottom: number,
  image: { width: number; height: number },
  canvas: { width: number; height: number },
): ClipTransform {
  const { hh } = halfExtents(base, image, canvas);
  return { ...base, y: round(bottom * 2 - 1 - hh) };
}

/** Transitions that show two pictures at once, one melting into the other. */
const MELTS = new Set(["dissolve", "morph"]);

/** What a transition's reason says when it marks a change of TIME or a memory (a melt means something there). */
const TIME_CHANGE = /(?<!\p{L})(?:sau\s+đó|phút\s+sau|giờ\s+sau|hôm\s+sau|ngày\s+sau|năm\s+sau|tối\s+đó|đêm\s+đó|sáng\s+hôm|thời\s+gian\s+trôi|hồi\s+tưởng|ký\s+ức|kí\s+ức|nhớ\s+lại|giấc\s+mơ|mơ\s+thấy|tưởng\s+tượng|flashback|time\s*skip|ngày\s+xưa|hồi\s+đó|trước\s+đây)(?!\p{L})/iu;

/** The place a background shows, from its words: the set names, else its first words without the framing ("Nền cận xoá phông …"). */
function placeOf(background: { description: string; sets?: string[] }): { sets: string[]; words: string } {
  const words = background.description
    .normalize("NFC")
    .toLowerCase()
    .replace(/^\s*(?:ảnh\s+)?nền\s+(?:(?:cận|toàn|trung)\s+(?:cảnh\s+)?)?(?:xoá|xóa)?\s*(?:phông)?\s*/u, "")
    .split(/[,.;:(]/u)[0]!
    .trim()
    .split(/\s+/u)
    .slice(0, 5)
    .join(" ");
  return { sets: background.sets ?? [], words };
}

/** Two backgrounds of the same place (a set name in common, or the same place words): a change of angle, not of place. */
export function samePlace(
  a: { description: string; sets?: string[] } | undefined,
  b: { description: string; sets?: string[] } | undefined,
): boolean {
  if (!a || !b) return false;
  const pa = placeOf(a);
  const pb = placeOf(b);
  if (pa.sets.some((s) => pb.sets.includes(s))) return true;
  return pa.words.length >= 8 && pa.words === pb.words;
}

/**
 * RULE (V37 review, 28/11/2026: a close-up of the father still see-through over the family's wide shot at 00:05, two
 * presenters of different sizes at 01:03, the man's close-up over the café at 02:28): a change of angle in the same place
 * or the same talk is a straight CUT — a melt there shows two faces at once. A melt stays only for a change of time, a
 * memory, or another place.
 */
export function cutInsteadOfMelt(type: string, reason: string, sameMoment: boolean): boolean {
  return MELTS.has(type) && sameMoment && !TIME_CHANGE.test(reason);
}
