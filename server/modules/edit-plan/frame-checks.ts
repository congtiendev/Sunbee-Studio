import type { Timeline, VisualClip } from "../../../shared/timeline.js";
import type { Diag } from "./finish-plan.js";

/**
 * Checks on the finished picture, frame by frame, of what a viewer would see wrong — whatever step caused it
 * (a shot plan's numbers, a picture's own margins, a hand edit). They only report: the fix belongs to the step
 * that owns the mistake (`owner`), so the next build is right without anyone reviewing it by eye.
 *
 * Units are the timeline's: ±1 = the frame's edges, y down.
 */

/** A layer of one shot: its clips (a sprite: one per frame) share the id up to the last "-<n>". */
interface Layer {
  key: string;
  clip: VisualClip;
  mediaIds: Set<string>;
  shot: string;
  sceneIndex?: number;
  shotOrder?: number;
  box: { left: number; right: number; top: number; bottom: number };
  /** A figure walking in or out of the frame. */
  walking?: boolean;
}

/** Hanging off the top or a side by more than this share of the frame (a deliberate edge cut bleeds ~1%). */
const OFF_FRAME = 0.06;
/** The same picture on the same backdrop growing or shrinking more than this at a cut, the camera unchanged. */
const SIZE_JUMP = 1.3;
/** A layer cut off at the bottom edge that is shorter than this share of the frame: the subtitles cover its top. */
const LOW_BUST = 0.32;
/** Not standing on the bottom edge yet taller than this share of the frame: a prop blown up. */
const HUGE_ITEM = 0.8;
/** The figure standing on the bottom edge changing height more than this at a cut on the same backdrop. */
const FIGURE_JUMP = 1.5;
/** Three or more items covering less than this share of the frame between them, none bigger than SPARSE_LARGEST: specks. */
const SPARSE_ITEMS = 0.06;
const SPARSE_LARGEST = 0.025;
/** A layer covering more than this share of the frame while other layers are on screen hides them. */
const COVERS = 0.55;

export function checkFrame(timeline: Timeline, diag: Diag): void {
  const { canvas } = timeline;
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const layers = new Map<string, Layer>();
  for (const clip of timeline.visual) {
    const key = `${clip.layer}:${clip.id.replace(/-\d+$/, "")}`;
    const known = layers.get(key);
    if (known) {
      known.mediaIds.add(clip.mediaId);
      if (clip.walking) known.walking = true;
      continue;
    }
    const m = media.get(clip.mediaId);
    if (!m?.width || !m.height || m.kind !== "image") continue;
    // Half-extents in ±1 units, as the writers size it (contain at scale 1).
    const contain = Math.min(canvas.width / m.width, canvas.height / m.height);
    const hw = ((m.width * contain) / canvas.width) * clip.transform.scale;
    const hh = ((m.height * contain) / canvas.height) * clip.transform.scale;
    const { x, y } = clip.transform;
    layers.set(key, {
      key,
      clip,
      mediaIds: new Set([clip.mediaId]),
      shot: `${clip.origin?.sceneIndex ?? "?"}-${clip.origin?.shotOrder ?? "?"}`,
      sceneIndex: clip.origin?.sceneIndex,
      shotOrder: clip.origin?.shotOrder,
      box: { left: x - hw, right: x + hw, top: y - hh, bottom: y + hh },
      ...(clip.walking ? { walking: true } : {}),
    });
  }
  const all = [...layers.values()];
  const cutouts = all.filter((l) => l.clip.role === "cutout" && l.clip.fit === "contain");
  const where = (l: Layer) => ({ sceneIndex: l.sceneIndex, shotOrder: l.shotOrder, layerIds: [l.clip.id] });
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  for (const l of cutouts) {
    const { left, right, top, bottom } = l.box;
    const over = Math.max(-1 - left, right - 1, -1 - top) / 2;
    // (A figure walking in or out is beyond the edge at the start or the end of its time: that is the walk.)
    if (over > OFF_FRAME && !l.walking) {
      diag({
        ruleId: "GEO_OFF_FRAME",
        severity: "warning",
        ...where(l),
        message: `Một lớp tràn ra ngoài khung ${pct(over)} (mép ${-1 - top > Math.max(-1 - left, right - 1) ? "trên" : right - 1 > -1 - left ? "phải" : "trái"}) — vị trí/cỡ của nó trong kế hoạch shot sai: lên shot lại cảnh này.`,
        owner: "scene-prompt",
      });
    }
    const height = (bottom - top) / 2;
    // Not resting on the bottom edge and nearly as tall as the frame: a prop blown up over everything.
    if (bottom < 0.95 && height > HUGE_ITEM) {
      diag({
        ruleId: "GEO_HUGE_ITEM",
        severity: "warning",
        ...where(l),
        message: `Một lớp lơ lửng cao ${pct(height)} khung — vật cầm/đặt bị phóng quá cỡ: ghi đúng khung (box) của nó trong kế hoạch shot.`,
        owner: "scene-prompt",
      });
    }
    if (bottom >= 0.97 && height < LOW_BUST) {
      diag({
        ruleId: "GEO_LOW_BUST",
        severity: "warning",
        ...where(l),
        message: `Lớp cắt ở mép dưới chỉ cao ${pct(height)} khung — phụ đề nằm đè lên phần trên của nó (mặt). Cận/trung cận cần cao ≥ 60% khung: lên shot lại cảnh này.`,
        owner: "scene-prompt",
      });
    }
  }

  // At each cut: the same picture on the same backdrop changing size (the camera didn't move: a jump).
  const shotsInOrder = [...new Set(all.map((l) => l.shot))];
  const backdropOf = (shot: string) => all.find((l) => l.shot === shot && l.clip.layer === 0)?.mediaIds;
  for (let k = 1; k < shotsInOrder.length; k++) {
    const before = shotsInOrder[k - 1]!;
    const after = shotsInOrder[k]!;
    const bgA = backdropOf(before);
    const bgB = backdropOf(after);
    if (!bgA || !bgB || ![...bgB].some((id) => bgA.has(id))) continue;
    for (const b of cutouts.filter((l) => l.shot === after)) {
      const a = cutouts.find((l) => l.shot === before && [...b.mediaIds].some((id) => l.mediaIds.has(id)));
      if (!a) continue;
      const ratio = (b.box.bottom - b.box.top) / (a.box.bottom - a.box.top);
      if (ratio > SIZE_JUMP || ratio < 1 / SIZE_JUMP) {
        diag({
          ruleId: "GEO_SIZE_JUMP",
          severity: "warning",
          ...where(b),
          message: `Cùng một hình trên cùng nền ${ratio > 1 ? "to vọt" : "nhỏ đi"} ×${(ratio > 1 ? ratio : 1 / ratio).toFixed(1)} ngay cú cắt — giữ cùng khung (box) hoặc đổi cỡ cảnh có chủ ý: lên shot lại cảnh này.`,
          owner: "scene-prompt",
        });
      }
    }
  }

  // The figure on the bottom edge (a person standing or cut at the waist — a different sprite of them, so not
  // the same picture) jumping in size at a cut on the same backdrop, the shot size unchanged in the plan.
  const figureOf = (shot: string) => {
    const standing = cutouts.filter((l) => l.shot === shot && l.box.bottom >= 0.97 && (l.box.bottom - l.box.top) / 2 >= 0.4);
    return standing.length === 1 ? standing[0]! : null;
  };
  for (let k = 1; k < shotsInOrder.length; k++) {
    const bgA = backdropOf(shotsInOrder[k - 1]!);
    const bgB = backdropOf(shotsInOrder[k]!);
    if (!bgA || !bgB || ![...bgB].some((id) => bgA.has(id))) continue;
    const a = figureOf(shotsInOrder[k - 1]!);
    const b = figureOf(shotsInOrder[k]!);
    if (!a || !b || [...b.mediaIds].some((id) => a.mediaIds.has(id))) continue;
    const ratio = (b.box.bottom - b.box.top) / (a.box.bottom - a.box.top);
    if (ratio > FIGURE_JUMP || ratio < 1 / FIGURE_JUMP) {
      diag({
        ruleId: "GEO_SIZE_JUMP",
        severity: "warning",
        ...where(b),
        message: `Nhân vật đứng ở đáy khung ${ratio > 1 ? "to vọt" : "nhỏ đi"} ×${(ratio > 1 ? ratio : 1 / ratio).toFixed(1)} ngay cú cắt, cùng nền — nếu không cố ý đổi cỡ cảnh thì giữ cùng khung (box): lên shot lại.`,
        owner: "scene-prompt",
      });
    }
  }

  // A layer covering most of the frame while others are on screen hides them.
  for (const shot of shotsInOrder) {
    const here = cutouts.filter((l) => l.shot === shot);
    if (here.length < 3) continue;
    for (const l of here) {
      const w = Math.min(1, l.box.right) - Math.max(-1, l.box.left);
      const h = Math.min(1, l.box.bottom) - Math.max(-1, l.box.top);
      const share = (Math.max(0, w) * Math.max(0, h)) / 4;
      if (share > COVERS) {
        diag({
          ruleId: "GEO_COVERS_FRAME",
          severity: "warning",
          ...where(l),
          message: `Một lớp phủ ${pct(share)} khung trong khi shot còn ${here.length - 1} lớp khác — nó che chúng: thu nhỏ trong kế hoạch shot (box) hoặc tách thành shot riêng.`,
          owner: "scene-prompt",
        });
      }
    }
  }

  // Several small items in a frame that's mostly empty: they read as specks (the user: "3 item minh họa quá nhỏ
  // trong khi màn hình còn trống nhiều"). Counted without the people — the items and their words.
  for (const shot of shotsInOrder) {
    const items = cutouts.filter((l) => l.shot === shot && !(l.box.bottom >= 0.97 && (l.box.bottom - l.box.top) / 2 >= 0.4));
    if (items.length < 3) continue;
    const area = (l: Layer) => ((l.box.right - l.box.left) / 2) * ((l.box.bottom - l.box.top) / 2);
    const shown = items.reduce((sum, l) => sum + area(l), 0);
    const largest = Math.max(...items.map(area));
    if (shown < SPARSE_ITEMS && largest < SPARSE_LARGEST) {
      diag({
        ruleId: "GEO_SPARSE_ITEMS",
        severity: "warning",
        ...where(items[0]!),
        message: `${items.length} hình minh hoạ chỉ phủ ${pct(shown)} khung (lớn nhất ${pct(largest)}) trong khi khung còn trống — phóng to cho lấp phía trống (luật bố cục: item to 1,4–3 lần, danh sách rộng 40–55% khung).`,
        owner: "builder",
      });
    }
  }

  // On-screen words sinking into the subtitles while a subtitle shows.
  const sub = timeline.subtitleStyle;
  const subtitleTop = sub.y - sub.size * 1.3;
  for (const text of timeline.texts ?? []) {
    const lines = text.text.split("\n").length;
    const bottom = text.transform.y + lines * text.style.size * 1.2 * text.transform.scale;
    if (bottom <= subtitleTop) continue;
    const clash = timeline.subtitles.some((s) => s.startMs < text.startMs + text.durationMs && text.startMs < s.startMs + s.durationMs);
    if (!clash) continue;
    diag({
      ruleId: "GEO_TEXT_ON_SUBTITLE",
      severity: "warning",
      sceneIndex: text.origin?.sceneIndex,
      shotOrder: text.origin?.shotOrder,
      layerIds: [text.id],
      message: `Chữ "${text.text.replace(/\n/g, " / ").slice(0, 40)}" nằm đè dải phụ đề — đặt cao hơn (đáy box ≤ 0,8) trong kế hoạch shot.`,
      owner: "scene-prompt",
    });
  }
}
