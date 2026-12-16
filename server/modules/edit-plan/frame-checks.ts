import { DECOR_LAYER, transformAt, type Timeline, type VisualClip } from "../../../shared/timeline.js";
import type { Diag } from "./finish-plan.js";
import { textWidth } from "./build-timeline.js";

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
  /** All its clips (a sprite: one per frame), to follow it through the camera's moves. */
  clips: VisualClip[];
}

/** Hanging off the top or a side by more than this share of the frame (a deliberate edge cut bleeds ~1%). */
const OFF_FRAME = 0.06;
/** …and by this much it is an error (the picture is mostly not seen). */
const OFF_FRAME_ERROR = 0.25;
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
/** Two words on screen together this long, their boxes sharing more than this part of the smaller one: one hides the other. */
const TEXT_TOGETHER_MS = 200;
const TEXT_ON_TEXT = 0.25;
/** The library face's width against the plain estimate (Coiny reads 1.1×; see text-fonts.ts). */
const TEXT_FACE = 1.1;
/** How often a layer is looked at through its time, and how long it must hang out before it counts (an entrance or
 * exit sliding in from the edge lasts ≤ 233 ms; a push-in that carries words off the edge lasts the whole shot). */
const SAMPLE_MS = 100;
const OFF_FRAME_MS = 400;
/** A figure held on one drawing this long must move (a breath is ~2% in size); under these it is a statue. */
const HELD_MS = 900; // (1200 → 900 on 28/11/2026: "sprite chỉ dừng chuyển động ở giây cuối", a stand-still under 1.2 s still showed.)
const HELD_FIGURE_HEIGHT = 0.4;
const HELD_SCALE_PP = 0.012;
const HELD_YX_PP = 0.006;
/** A shot this long where nothing changes drawing and nothing moves more than these (scale share / ±1 units) is still. */
const STILL_SHOT_MS = 2500;
const STILL_SHOT_SCALE = 0.01;
const STILL_SHOT_SHIFT = 0.01;
/** A cutout shown bigger than its own pixels by more than this looks soft beside a sharp backdrop (`AST_UPSCALED`). */
const UPSCALE_MAX = 1.6;
/** A cutout of the shot going out still shown this long over the next shot's backdrop: two copies are seen. */
const DOUBLE_OVERLAP_MS = 60;
/** Words may not bleed at all: a letter cut by the edge reads wrong (a picture's deliberate bleed is OFF_FRAME). */
const TEXT_OFF_FRAME = 0.005;

export function checkFrame(timeline: Timeline, diag: Diag): void {
  const { canvas } = timeline;
  const media = new Map(timeline.media.map((m) => [m.id, m]));
  const layers = new Map<string, Layer>();
  for (const clip of timeline.visual) {
    // Decoration over the whole picture (the swarm of cursors) flies through the edges on purpose.
    if (clip.layer >= DECOR_LAYER) continue;
    // (A person's contact shadow lies under their feet by design: not a picture of the shot.)
    if (clip.id.endsWith("-shadow")) continue;
    const key = `${clip.layer}:${clip.id.replace(/-\d+$/, "")}`;
    const known = layers.get(key);
    if (known) {
      known.mediaIds.add(clip.mediaId);
      known.clips.push(clip);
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
      clips: [clip],
      ...(clip.walking ? { walking: true } : {}),
    });
  }
  const all = [...layers.values()];
  const cutouts = all.filter((l) => l.clip.role === "cutout" && l.clip.fit === "contain");
  const where = (l: Layer) => ({ sceneIndex: l.sceneIndex, shotOrder: l.shotOrder, layerIds: [l.clip.id] });
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  // RULE (13/12/2026, the user's review of V2_code: "nhân vật mềm hơn background… ô sprite 362–443 px bị phóng thành nhân
  // vật lớn trong khung 1080p"): a picture shown bigger than its own pixels by more than UPSCALE_MAX looks soft next to
  // a sharp backdrop. The picture is too small for the shot: a bigger drawing (fewer cells on its sheet) at step 2.
  for (const l of cutouts) {
    const m = media.get(l.clip.mediaId);
    if (!m?.width || !m.height) continue;
    const contain = Math.min(canvas.width / m.width, canvas.height / m.height);
    const scales = l.clips.flatMap((c) => [c.transform.scale, ...(c.keyframes ?? []).map((k) => k.scale ?? c.transform.scale)]);
    const upscale = contain * Math.max(...scales);
    if (upscale <= UPSCALE_MAX) continue;
    diag({
      ruleId: "AST_UPSCALED",
      severity: "warning",
      ...where(l),
      message: `Ảnh hiện to gấp ${upscale.toFixed(1)} lần điểm ảnh gốc (${m.width}×${m.height} px) nên mềm, nhoè hơn nền: vẽ lại ở bước 2 cho người chiếm trọn chiều cao ô (sprite 8 khung 4×2 trên tấm ngang), hoặc chỉ vẽ phần cử động thành sprite riêng trên một thân ảnh đơn.`,
      owner: "asset",
      autoFixed: false,
    });
  }

  // RULE (13/12/2026, the user's review of V2_code: "hai điện thoại cùng lúc ở 9 s"): while two shots overlap (a
  // dissolve, a soft join) a cutout of the shot going out lies over the backdrop of the shot coming in — when that
  // backdrop has the same thing drawn in, it shows twice. A join over pictures is a cut; only a bare backdrop melts.
  const spanOf = (l: Layer) => ({
    from: Math.min(...l.clips.map((c) => c.startMs)),
    to: Math.max(...l.clips.map((c) => c.startMs + c.durationMs)),
  });
  const shotStart = new Map<string, number>();
  for (const l of all) shotStart.set(l.shot, Math.min(shotStart.get(l.shot) ?? Infinity, spanOf(l).from));
  const doubled = new Set<string>();
  for (const back of all.filter((l) => l.clip.role === "background")) {
    const b = spanOf(back);
    for (const cut of cutouts) {
      if (cut.shot === back.shot || doubled.has(`${cut.shot}>${back.shot}`)) continue;
      // The cutout's shot began before this backdrop's: it is the one going out.
      if ((shotStart.get(cut.shot) ?? 0) >= (shotStart.get(back.shot) ?? 0)) continue;
      const c = spanOf(cut);
      const overlap = Math.min(b.to, c.to) - Math.max(b.from, c.from);
      if (overlap < DOUBLE_OVERLAP_MS) continue;
      doubled.add(`${cut.shot}>${back.shot}`);
      diag({
        ruleId: "TRANS_DOUBLE_OBJECT",
        severity: "warning",
        ...where(cut),
        message: `Lớp ${cut.clip.id} của shot ${cut.shot} còn hiện ${Math.round(overlap)} ms trên nền của shot ${back.shot} khi chuyển cảnh: nền mới vẽ sẵn cùng vật thì người xem thấy hai bản. Nối có lớp đè phải là cắt thẳng.`,
        owner: "builder",
        autoFixed: false,
      });
    }
  }

  /**
   * How far a thing hangs out of the frame through its whole time — the camera's push-in and an entrance's overshoot
   * included, not only where it rests (V4 s14/3, 27/11/2026: "SỨC KHỎE" sat inside the frame at rest, the push-in
   * carried it off the right edge and nothing reported it). The worst overhang held for at least OFF_FRAME_MS, and on
   * which side.
   */
  const hangsOut = (
    clips: { startMs: number; durationMs: number; transform: VisualClip["transform"]; keyframes?: VisualClip["keyframes"] }[],
    half: (clip: (typeof clips)[number], scale: number) => { hw: number; hh: number },
    limit = OFF_FRAME,
  ) => {
    let heldMs = 0;
    let worst = 0;
    let side = "";
    for (const clip of clips) {
      for (let t = 0; t <= clip.durationMs; t += SAMPLE_MS) {
        const at = transformAt(clip as VisualClip, t);
        if (at.opacity < 0.5) continue;
        const { hw, hh } = half(clip, at.scale);
        const sides = { trái: -1 - (at.x - hw), phải: at.x + hw - 1, trên: -1 - (at.y - hh) };
        const [name, by] = Object.entries(sides).sort((a, b) => b[1] - a[1])[0]!;
        const over = by / 2;
        if (over <= limit) continue;
        heldMs += Math.min(SAMPLE_MS, clip.durationMs - t || SAMPLE_MS);
        if (over > worst) {
          worst = over;
          side = name;
        }
      }
    }
    return heldMs >= OFF_FRAME_MS ? { over: worst, side } : null;
  };

  for (const l of cutouts) {
    const { bottom, top } = l.box;
    // (A figure walking in or out is beyond the edge at the start or the end of its time: that is the walk.)
    // (A background's moving thing is part of the background: the frame cuts it as it cuts the wall behind it.)
    const out = l.walking || /-a\d+$/.test(l.clip.id.replace(/-\d+$/, ""))
      ? null
      : hangsOut(l.clips, (clip, scale) => {
          const m = media.get((clip as VisualClip).mediaId);
          if (!m?.width || !m.height) return { hw: 0, hh: 0 };
          const contain = Math.min(canvas.width / m.width, canvas.height / m.height);
          return { hw: ((m.width * contain) / canvas.width) * scale, hh: ((m.height * contain) / canvas.height) * scale };
        });
    if (out) {
      diag({
        ruleId: "GEO_OFF_FRAME",
        // RULE (12/12/2026, V1 s3/2: a server rack and waves laid 72%–189% outside the frame went out as warnings): a
        // picture mostly outside the frame is a broken shot, not a style choice — it blocks handover.
        severity: out.over >= OFF_FRAME_ERROR ? "error" : "warning",
        ...where(l),
        message: `Một lớp tràn ra ngoài khung ${pct(out.over)} (mép ${out.side}) — vị trí/cỡ của nó trong kế hoạch shot sai, hoặc máy đẩy vào mang nó ra ngoài: lên shot lại cảnh này.`,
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

  // A figure (a person standing or cut on the bottom edge) held on one drawing for a while must still move: a breath, a
  // sway (V4 27/11/2026, user: "sprite chuyển động không được đứng đơ"). Measured over each stretch of ≥ HELD_MS on the
  // same drawing, through its keyframes.
  for (const l of cutouts) {
    if (!l.clips.some((c) => c.person)) continue;
    if (!(l.box.bottom >= 0.9 && (l.box.bottom - l.box.top) / 2 >= HELD_FIGURE_HEIGHT)) continue;
    const sorted = [...l.clips].sort((a, b) => a.startMs - b.startMs);
    const runs: { from: number; to: number; clips: VisualClip[] }[] = [];
    for (const c of sorted) {
      const last = runs.at(-1);
      if (last && last.clips.at(-1)!.mediaId === c.mediaId && c.startMs - last.to <= 80) {
        last.to = c.startMs + c.durationMs;
        last.clips.push(c);
      } else runs.push({ from: c.startMs, to: c.startMs + c.durationMs, clips: [c] });
    }
    for (const run of runs) {
      if (run.to - run.from < HELD_MS) continue;
      const range = (key: "scale" | "x" | "y") => {
        let lo = Infinity;
        let hi = -Infinity;
        for (let at = run.from + 300; at <= run.to; at += SAMPLE_MS) {
          const clip = run.clips.find((c) => c.startMs <= at && at < c.startMs + c.durationMs) ?? run.clips.at(-1)!;
          const v = transformAt(clip, at - clip.startMs)[key];
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
        return Number.isFinite(lo) ? hi - lo : 0;
      };
      const scalePP = range("scale") / Math.max(0.01, l.clip.transform.scale);
      if (scalePP >= HELD_SCALE_PP || range("y") >= HELD_YX_PP || range("x") >= HELD_YX_PP) continue;
      diag({
        ruleId: "MOT_HELD_STILL",
        severity: "warning",
        ...where(l),
        message: `Nhân vật đứng yên ${((run.to - run.from) / 1000).toFixed(1)} s trên một khung hình mà gần như không nhúc nhích (thở ${pct(scalePP)}) — trông như tượng: cần nhịp thở/lắc nhẹ, hoặc sprite có khung nghỉ để chạy tiếp.`,
        owner: "builder",
      });
      break;
    }
  }

  // RULE (12/12/2026, the user: "bg có cảnh vật thì phải chuyển động không được để nó tĩnh"; V1 s4/1, a laptop shot of
  // 6 s with nothing moving): a shot held this long with no drawing changing (no sprite playing) and no layer or
  // backdrop moving is a photo, not a film. The fix is a moving thing in the picture (a fan, the screen, the hand on
  // the mouse) planned at the prompt step (image-assets §3).
  const shotKeys = [...new Set(all.map((l) => l.shot))];
  for (const shot of shotKeys) {
    if (shot.includes("?")) continue;
    const here = all.filter((l) => l.shot === shot);
    const from = Math.min(...here.flatMap((l) => l.clips.map((c) => c.startMs)));
    const to = Math.max(...here.flatMap((l) => l.clips.map((c) => c.startMs + c.durationMs)));
    if (to - from < STILL_SHOT_MS) continue;
    const moves = here.some((l) => {
      if (l.mediaIds.size > 1) return true;
      for (const key of ["scale", "x", "y"] as const) {
        let lo = Infinity;
        let hi = -Infinity;
        for (const c of l.clips)
          for (let t = 0; t <= c.durationMs; t += SAMPLE_MS * 3) {
            const v = transformAt(c, t)[key];
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        if (hi - lo >= (key === "scale" ? STILL_SHOT_SCALE : STILL_SHOT_SHIFT)) return true;
      }
      return false;
    });
    if (moves) continue;
    const first = here.find((l) => l.clip.role === "background") ?? here[0]!;
    diag({
      ruleId: "MOT_STILL_SHOT",
      severity: "warning",
      ...where(first),
      message: `Shot đứng yên ${((to - from) / 1000).toFixed(1)} s: không hình nào chuyển động, nền cũng không — như ảnh chụp. Ở bước 2 cho một thứ trong cảnh chuyển động (quạt quay, màn hình cuộn, tay lăn chuột, lá cây, khói…) thành sprite lặp riêng.`,
      owner: "scene-prompt",
    });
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

  // Two on-screen words on one spot at the same time: the one on top hides the middle of the other and its ends
  // stick out (V4 26/11/2026: "SỚM" laid over "NHIỀU" read "ISỚMI" in the export).
  const shownTexts = (timeline.texts ?? []).filter((t) => t.text.trim());
  const textBox = (t: (typeof shownTexts)[number]) => {
    const lines = t.text.split("\n");
    const hw = (Math.max(...lines.map(textWidth)) * TEXT_FACE * t.style.size * t.transform.scale * canvas.height) / canvas.width;
    const hh = lines.length * t.style.size * 1.1 * t.transform.scale;
    return { x: t.transform.x, y: t.transform.y, hw, hh };
  };
  // On-screen words cut by the frame's edge at any moment (the push-in counted).
  for (const t of shownTexts) {
    const lines = t.text.split("\n");
    const widest = Math.max(...lines.map(textWidth));
    const out = hangsOut([t], (_clip, scale) => ({
      hw: (widest * TEXT_FACE * t.style.size * scale * canvas.height) / canvas.width,
      hh: lines.length * t.style.size * 1.1 * scale,
    }), TEXT_OFF_FRAME);
    if (!out) continue;
    diag({
      ruleId: "GEO_OFF_FRAME",
      severity: "warning",
      sceneIndex: t.origin?.sceneIndex,
      shotOrder: t.origin?.shotOrder,
      layerIds: [t.id],
      message: `Chữ "${t.text.replace(/\n/g, " / ").slice(0, 30)}" bị mép ${out.side} khung cắt mất ${pct(out.over)} (kể cả lúc máy đẩy vào) — chữ phải nằm trọn trong khung.`,
      owner: "builder",
    });
  }
  const reported = new Set<string>();
  for (let i = 0; i < shownTexts.length; i++) {
    for (let j = i + 1; j < shownTexts.length; j++) {
      const a = shownTexts[i]!;
      const b = shownTexts[j]!;
      const together = Math.min(a.startMs + a.durationMs, b.startMs + b.durationMs) - Math.max(a.startMs, b.startMs);
      if (together < TEXT_TOGETHER_MS) continue;
      const ba = textBox(a);
      const bb = textBox(b);
      const ox = Math.min(ba.x + ba.hw, bb.x + bb.hw) - Math.max(ba.x - ba.hw, bb.x - bb.hw);
      const oy = Math.min(ba.y + ba.hh, bb.y + bb.hh) - Math.max(ba.y - ba.hh, bb.y - bb.hh);
      if (ox <= 0 || oy <= 0) continue;
      const smaller = Math.min(ba.hw * ba.hh, bb.hw * bb.hh) * 4;
      if ((ox * oy) / smaller < TEXT_ON_TEXT) continue;
      const key = `${b.origin?.sceneIndex}-${b.origin?.shotOrder}|${a.text}|${b.text}`;
      if (reported.has(key)) continue;
      reported.add(key);
      diag({
        ruleId: "GEO_TEXT_ON_TEXT",
        severity: "warning",
        sceneIndex: b.origin?.sceneIndex,
        shotOrder: b.origin?.shotOrder,
        layerIds: [a.id, b.id],
        message: `Chữ "${b.text.replace(/\n/g, " / ").slice(0, 30)}" nằm đè lên chữ "${a.text.replace(/\n/g, " / ").slice(0, 30)}" cùng lúc — hai chữ phải có chỗ riêng (xếp hàng hoặc mỗi chữ một dòng).`,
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
