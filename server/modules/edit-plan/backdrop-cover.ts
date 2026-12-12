import { transformAt, type Timeline, type TimelineKeyframe, type VisualClip } from "../../../shared/timeline.js";
import type { Diag } from "./finish-plan.js";

/** A backdrop showing less than this much empty canvas at its edge is fine (rounding). */
const GAP_TOLERANCE = 0.002;

/**
 * RULE (12/12/2026, V1 s3/2: the camera slid the backdrop until a black strip showed on the right — "dựng lỗi"): a
 * picture that covers the frame (`fit: "cover"`, the backdrop) covers it at every moment, whatever moved the camera.
 * Each moment it would leave a gap, the backdrop is slid back just enough, and every other picture of its shot is slid
 * by the same amount at that moment, so what stands on the backdrop stays on the same spot of it. Too small to cover
 * at all (scaled under the frame): reported, left alone. The one owner of "the backdrop's edge never shows".
 */
export function keepBackdropsCovering(timeline: Timeline, diag: Diag): void {
  const { canvas } = timeline;
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const shotOf = (c: VisualClip) => (c.origin ? `${c.origin.sceneIndex}/${c.origin.shotOrder}` : null);
  for (const bg of timeline.visual) {
    if (bg.fit !== "cover" || bg.role !== "background" || !bg.keyframes?.length) continue;
    const m = media.get(bg.mediaId);
    if (!m?.width || !m.height || m.kind !== "image") continue;
    const cover = Math.max(canvas.width / m.width, canvas.height / m.height);
    const unitW = (m.width * cover) / canvas.width;
    const unitH = (m.height * cover) / canvas.height;
    /** How far the backdrop must slide at a moment of it (0 when it covers). */
    const pushAt = (t: number) => {
      const at = transformAt(bg, t);
      const roomX = unitW * at.scale - 1;
      const roomY = unitH * at.scale - 1;
      if (roomX < -GAP_TOLERANCE || roomY < -GAP_TOLERANCE) return null;
      const clamp = (v: number, room: number) => Math.max(-Math.max(0, room), Math.min(Math.max(0, room), v));
      return { dx: clamp(at.x, roomX) - at.x, dy: clamp(at.y, roomY) - at.y };
    };
    const times = bg.keyframes.map((k) => k.atMs);
    const pushes = times.map(pushAt);
    if (pushes.some((p) => p === null)) {
      diag({
        ruleId: "CAM_BACKDROP_COVERS",
        severity: "warning",
        sceneIndex: bg.origin?.sceneIndex,
        shotOrder: bg.origin?.shotOrder,
        layerIds: [bg.id],
        message: "Ảnh nền bị thu nhỏ dưới cỡ khung — lộ mép: máy không được kéo ra xa hơn cỡ nền.",
        owner: "builder",
      });
      continue;
    }
    const worst = Math.max(...pushes.map((p) => Math.hypot(p!.dx, p!.dy)));
    if (worst <= GAP_TOLERANCE) continue;
    /** The slide at a moment of the timeline (between the backdrop's keyframes: straight in between). */
    const slideAt = (absMs: number) => {
      const t = absMs - bg.startMs;
      const k = times.findIndex((at) => at >= t);
      if (k <= 0) return pushes[k === -1 ? pushes.length - 1 : 0]!;
      const a = pushes[k - 1]!;
      const b = pushes[k]!;
      const f = (t - times[k - 1]!) / Math.max(1, times[k]! - times[k - 1]!);
      return { dx: a.dx + (b.dx - a.dx) * f, dy: a.dy + (b.dy - a.dy) * f };
    };
    const from = bg.startMs;
    const to = bg.startMs + bg.durationMs;
    const shot = shotOf(bg);
    const moved = timeline.visual.filter(
      (c) => c === bg || (shot !== null && shotOf(c) === shot && c.startMs < to && c.startMs + c.durationMs > from),
    );
    for (const c of moved) {
      const frames: TimelineKeyframe[] = c.keyframes?.length
        ? c.keyframes
        : [{ atMs: 0, x: c.transform.x, y: c.transform.y }, { atMs: c.durationMs, x: c.transform.x, y: c.transform.y }];
      // Keyframes at the backdrop's own moments inside the clip too, so the slide follows its shape.
      const extra = times.map((t) => t + from - c.startMs).filter((t) => t > 0 && t < c.durationMs && !frames.some((f) => f.atMs === t));
      const all = [...frames, ...extra.map((t) => ({ atMs: t, ...pick(transformAt({ ...c, keyframes: frames }, t)) }))].sort((a, b) => a.atMs - b.atMs);
      c.keyframes = all.map((f) => {
        const s = slideAt(c.startMs + f.atMs);
        const now = transformAt({ ...c, keyframes: frames }, f.atMs);
        return { ...f, x: round((f.x ?? now.x) + s.dx), y: round((f.y ?? now.y) + s.dy) };
      });
      const s0 = slideAt(c.startMs);
      c.transform = { ...c.transform, x: round(c.transform.x + s0.dx), y: round(c.transform.y + s0.dy) };
    }
    diag({
      ruleId: "CAM_BACKDROP_COVERS",
      severity: "info",
      sceneIndex: bg.origin?.sceneIndex,
      shotOrder: bg.origin?.shotOrder,
      layerIds: [bg.id],
      message: `Máy kéo nền lệch tới hở mép (${Math.round(worst * 50)}% khung): cả shot được kéo lại cho nền luôn phủ kín khung.`,
      owner: "builder",
      autoFixed: true,
    });
  }
}

const pick = (t: { x: number; y: number; scale: number }) => ({ x: t.x, y: t.y, scale: t.scale });
const round = (v: number) => Math.round(v * 10000) / 10000;
