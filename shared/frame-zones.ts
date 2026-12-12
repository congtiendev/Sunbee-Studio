/**
 * The zones of the video frame, in one place (plan "tối ưu quy trình", giai đoạn 1, 28/11/2026). Before this they were
 * spread over the builder in two units — "base" units (−1…1 from the middle, as a clip's transform: y = 1 is the
 * frame's bottom) and shares of the frame (0…1 from the top-left) — and four rules said "above the subtitles" with four
 * numbers (0.82, 0.63, 0.78, 0.88), one of them by mistake (V39: a share read as base units pushed phones up to 63%).
 *
 * Every zone is named here with its unit in its name: `…_SHARE` is a share of the frame, `…_BASE` is in base units.
 * Convert with `toShare` / `toBase`.
 */

/** Base units (−1…1, from the middle) → share of the frame (0…1, from the top/left). */
export const toShare = (base: number): number => (base + 1) / 2;
/** Share of the frame (0…1) → base units (−1…1). */
export const toBase = (share: number): number => share * 2 - 1;

/** Where the subtitles' band starts (the subtitles sit at about 82% of the frame's height). */
export const SUBTITLE_TOP_SHARE = 0.82;
/** The same line in base units (written out: 0.82 × 2 − 1 in floating point is 0.6399999…). */
export const SUBTITLE_TOP_BASE = 0.64;

/**
 * The lowest a label under a picture may end (a little above the subtitles, so the two never touch).
 * (One of the four "above the subtitles" lines; merging them is a measured change of its own.)
 */
export const LABEL_BOTTOM_SHARE = 0.78;

/** Where a whole figure stands on a backdrop with no floor (paper): just above the subtitles. Base units. */
export const PLAIN_FLOOR_BASE = 0.76;

/** The safe area for words and things to read (video-craft §2): 6% in from the left, right and top edges, 7% from the bottom. */
export const SAFE_SIDE_SHARE = 0.06;
export const SAFE_TOP_SHARE = 0.06;
export const SAFE_BOTTOM_SHARE = 0.07;

/** The safe area's half-width for pictures placed by rules: 6% in from the left/right edges. Base units. */
export const SAFE_X_BASE = 0.88;

/** How far inside the frame's edge a layer is kept, in base units: pictures keep ~3% of the frame clear, text ~5%. */
export const SAFE_EDGE_BASE = 0.94;
export const TEXT_SAFE_EDGE_BASE = 0.9;
