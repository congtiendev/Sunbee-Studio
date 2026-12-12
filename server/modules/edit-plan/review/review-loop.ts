import { mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  EditPlanDiagnostic,
  EditPlanResponse,
  EditReviewPictureNote,
  EditReviewState,
} from "../../../../shared/edit-plan.js";
import type {
  EditOp,
  SoundAnchor,
  StoredEditOp,
} from "../../../../shared/edit-overrides.js";
import { anchorAt } from "../../../../shared/edit-anchors.js";
import { VIDEO_GENRE_WORDS } from "../../../../shared/video-format.js";
import { dataDir } from "../../../env.js";
import {
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../../services/ai/task.js";
import { logger } from "../../../services/logger.js";
import { editSkillRules } from "../../script/edit-skill-rules.js";
import { addEditOps, deleteEditOp, listEditOps } from "../overrides-repo.js";
import { listSceneResources } from "../../assets/repo.js";
import { pickedThumbnails, thumbnailDataUrl, thumbnailKey } from "../../assets/thumbnails.js";
import { approvedScenesOf, BUILD_RULES_VERSION } from "../build-inputs.js";
import { isExpressiveDescription, isLimbDescription, textWidth } from "../build-timeline.js";

import { loadPlanSetup, type Caller } from "../plan-setup.js";
import {
  SOUND_MEANINGS,
  soundLibrary,
  type SoundMeaning,
} from "../sound-library.js";
import {
  reviewVideoTask,
  type ReviewFinding,
  type ReviewShotInput,
} from "../tasks/review-video.js";
import { boxWords, checkApplied, rulesAt } from "./fix-check.js";
import { observedProblems } from "./observations.js";
import {
  biggest,
  cropAround,
  extraFrames,
  movingWindows,
  settledMs,
  type Box,
} from "./sampling.js";
import { framesAsDataUrls, renderFrame, type FrameJob } from "./frames.js";
import {
  issuesHandledByUser,
  resolveByKeys,
  resolveIssuesNotFoundAgain,
  upsertIssue,
  type NewIssue,
} from "./issues-repo.js";
import {
  ideaKey,
  opKey,
  pictureView,
  proposalView,
  readReviewStore,
  reviewId,
  writeReviewStore,
  type PendingFix,
  type ReviewStore,
  type StoredPictureNote,
} from "./review-store.js";

/** The library face's width against the plain estimate (as frame-checks.ts / export-fix.ts read it). */
const TEXT_FACE = 1.1;

/**
 * The AI's own look at a build, and its fixes (user, 22/11/2026: "khi dựng video tôi muốn AI tự xem lại tìm điểm bất hợp
 * lí và tự sửa luôn cho đến khi ưng mới dừng"). After a build: a frame of every shot with its words, silences and sounds
 * goes to `editPlan.reviewVideo`; each problem it finds comes with one fix from a fixed list, turned into the video's
 * edit operations (source "ai-review") — the same ones a person's edits are — and the video is built again and looked
 * at again, up to `MAX_ROUNDS`. What only a new picture can fix is listed for the user. The plan returned is the last
 * build, with what each round found and did in its diagnostics.
 */

export const MAX_ROUNDS = 3;
/** Shots looked at in one AI call (a frame each). */
const SHOTS_PER_CALL = 5;
/** How many review calls run at the same time. */
const REVIEW_PARALLEL = 4;

const r2 = (v: number) => Math.round(v * 100) / 100;
/** A shot as the reviewer names it: "s6/1" (or "6/1"). */
export const SHOT_ID = /^s?(\d+)\s*\/\s*(\d+)$/i;
/** Two sounds at the same place: same line, this close. */
const SAME_SPOT_MS = 500;
/** A review's box may make a picture at most this much taller than it is now. */
const MAX_BOX_GROWTH = 1.08;

const fileOf = (path: string) =>
  path.replace(/\\/g, "/").split("/").pop() ?? path;

/** An earlier fix in words, for the reviewer (so it doesn't undo it or ask for it again). */
/** The builder's own checks that the AI reviewer is told about, shot by shot, as measured errors with a fix to choose. */
const MEASURED_RULES = new Set([
  "GEO_OFF_FRAME",
  "LAY_CUT_NOT_ON_EDGE",
  "LAY_STUB_FLOATING",
  "LAY_TWO_ITEMS_ONE_SIDE",
  "VIS_VOID",
  "PACE_CUT_MID_SPEECH",
  "LAY_OFF_THUMBNAIL",
  "TXT_SUBTITLE_OVER_READABLE",
  "LAY_BUBBLE_OFF_SPEAKER",
  "GEO_TEXT_ON_TEXT",
  "GEO_TEXT_ON_SUBTITLE",
]);

export function describeOp(op: StoredEditOp): string | null {
  switch (op.kind) {
    case "shot.drop":
      return `đã bỏ shot s${op.sceneIndex}/${op.shotOrder}`;
    case "layer.box":
      return `đã đặt lại khung một lớp ở shot s${op.sceneIndex}/${op.shotOrder}`;
    case "layer.flip":
      return `đã lật ngang một lớp ở shot s${op.sceneIndex}/${op.shotOrder}`;
    case "sfx.add":
      return `đã thêm âm ${fileOf(op.sound.path)} ở dòng ${op.anchor.cueId}`;
    case "sfx.remove":
      return `đã bỏ âm ${fileOf(op.target.path)} ở dòng ${op.target.anchor.cueId}`;
    case "sfx.move":
      return `đã dời âm ${fileOf(op.target.path)} tới dòng ${op.anchor.cueId}`;
    default:
      return null;
  }
}

const sameSpot = (a: SoundAnchor, b: SoundAnchor) =>
  a.cueId === b.cueId && Math.abs(a.offsetMs - b.offsetMs) <= SAME_SPOT_MS;
const samePath = (a: string, b: string) =>
  a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();

/**
 * How a new fix meets the fixes the review already made: a removal of a sound the review itself added takes that
 * addition back (instead of piling a remove on an add); the same fix again is skipped. "add" = save the op.
 */
export function against(
  op: EditOp,
  earlier: StoredEditOp[],
):
  | { kind: "add" }
  | { kind: "skip" }
  | { kind: "undo"; id: string }
  | { kind: "replace"; id: string } {
  if (
    earlier.some(
      (e) =>
        JSON.stringify({
          ...e,
          id: undefined,
          createdAt: undefined,
          source: undefined,
        }) ===
        JSON.stringify({
          ...op,
          id: undefined,
          createdAt: undefined,
          source: undefined,
        }),
    )
  )
    return { kind: "skip" };
  if (op.kind === "sfx.remove") {
    const added = earlier.find(
      (e) =>
        e.kind === "sfx.add" &&
        samePath(e.sound.path, op.target.path) &&
        sameSpot(e.anchor, op.target.anchor),
    );
    if (added) return { kind: "undo", id: added.id };
  }
  if (op.kind === "sfx.add") {
    const removed = earlier.find(
      (e) =>
        e.kind === "sfx.remove" &&
        samePath(e.target.path, op.sound.path) &&
        sameSpot(e.target.anchor, op.anchor),
    );
    if (removed) return { kind: "undo", id: removed.id };
  }
  // A new box for a picture the review boxed before replaces that box (one box per picture per shot, no dead rows).
  if (op.kind === "layer.box") {
    const boxed = earlier.find(
      (e) =>
        e.kind === "layer.box" &&
        e.sceneIndex === op.sceneIndex &&
        e.shotOrder === op.shotOrder &&
        e.assetId === op.assetId,
    );
    if (boxed) return { kind: "replace", id: boxed.id };
  }
  return { kind: "add" };
}

/** The shots of a built timeline, by the scene/shot each clip was laid for, in order. */
export function shotsOf(plan: EditPlanResponse) {
  const t = plan.timeline;
  const groups = new Map<
    string,
    { sceneIndex: number; shotOrder: number; startMs: number; endMs: number }
  >();
  for (const c of t.visual) {
    if (!c.origin || c.layer >= 100) continue;
    const key = `${c.origin.sceneIndex}/${c.origin.shotOrder ?? 1}`;
    const g = groups.get(key) ?? {
      sceneIndex: c.origin.sceneIndex,
      shotOrder: c.origin.shotOrder ?? 1,
      startMs: c.startMs,
      endMs: c.startMs + c.durationMs,
    };
    g.startMs = Math.min(g.startMs, c.startMs);
    g.endMs = Math.max(g.endMs, c.startMs + c.durationMs);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => a.startMs - b.startMs);
}

/** What the reviewer is shown for each shot, and the moment its frame is taken. */
export function describeShots(
  plan: EditPlanResponse,
  assetText: (sceneIndex: number, assetIndex: number | undefined) => string,
  isPerson: (
    sceneIndex: number,
    assetIndex: number | undefined,
  ) => boolean = () => false,
) {
  const t = plan.timeline;
  const W = t.canvas.width;
  const H = t.canvas.height;
  const media = new Map(t.media.map((m) => [m.id, m]));
  const voice = t.audio.filter((a) => a.role === "voice");
  // Frames are taken when nothing is mid-animation: a word half typed or a picture half in reads as a fault.
  const moving = movingWindows(t);
  // Where each picture got its place and what moved it after (giai đoạn 7): the reviewer sees which fix is the edit's.
  const SOURCE_WORDS: Record<NonNullable<EditPlanResponse["layoutTrace"]>[number]["source"], string> = {
    edit: "lệnh sửa (khoá)",
    thumbnail: "ảnh cảnh mẫu (khoá)",
    ai: "AI dàn khung",
    planner: "khung gợi ý của kế hoạch shot",
    none: "đoán từ câu chữ",
  };
  const placedBy = (clipId: string) => {
    const trace = plan.layoutTrace?.find((x) => clipId === x.layerId || clipId.startsWith(`${x.layerId}-`));
    if (!trace) return undefined;
    if (trace.drawing)
      return `đo bằng điểm ảnh trên ảnh cảnh mẫu, đặt đúng số đo (khoá: không đặt lại khung, không lật — chỗ sai là lỗi của ảnh, ghi để vẽ lại ở bước 2)`;
    return `${SOURCE_WORDS[trace.source]}${trace.aiRules?.length ? ` theo luật ${trace.aiRules.join(", ")}` : ""}${trace.moves.length ? `, rồi bộ dựng dời: ${trace.moves.join(" → ")}` : ""}`;
  };
  return shotsOf(plan).map((g) => {
    const durationMs = g.endMs - g.startMs;
    const frameMs = settledMs(
      moving,
      g.startMs + Math.max(0, Math.min(durationMs * 0.6, durationMs - 200)),
      g.startMs,
      g.endMs,
    );
    const overlap = (a: number, b: number) =>
      Math.max(0, Math.min(g.endMs, b) - Math.max(g.startMs, a));
    const spoken = voice.reduce(
      (sum, v) => sum + overlap(v.startMs, v.startMs + v.durationMs),
      0,
    );
    // One picture per layer: the clip showing at the frame's moment (a sprite has one clip per drawing).
    const byLayer = new Map<number, (typeof t.visual)[number]>();
    for (const c of t.visual) {
      if (
        c.origin?.sceneIndex !== g.sceneIndex ||
        (c.origin?.shotOrder ?? 1) !== g.shotOrder ||
        c.layer >= 100
      )
        continue;
      if (c.startMs <= frameMs && frameMs < c.startMs + c.durationMs)
        byLayer.set(c.layer, c);
    }
    const layers = [...byLayer.values()]
      .sort((a, b) => a.layer - b.layer)
      .map((c) => {
        const m = media.get(c.mediaId);
        const mw = m?.width ?? W;
        const mh = m?.height ?? H;
        const fit =
          c.fit === "cover"
            ? Math.max(W / mw, H / mh)
            : Math.min(W / mw, H / mh);
        const w = (mw * fit * c.transform.scale) / W;
        const h = (mh * fit * c.transform.scale) / H;
        const cx = (c.transform.x + 1) / 2;
        const cy = (c.transform.y + 1) / 2;
        return {
          clipId: c.id,
          what:
            c.role === "background"
              ? `NỀN — ${assetText(g.sceneIndex, c.origin?.assetIndex)}`
              : isExpressiveDescription(assetText(g.sceneIndex, c.origin?.assetIndex))
                ? `BIỂU CẢM (đặt cố ý sát/chạm đầu, chồng nhẹ lên mặt là ĐÚNG — không báo lỗi, không dời) — ${assetText(g.sceneIndex, c.origin?.assetIndex)}`
                : assetText(g.sceneIndex, c.origin?.assetIndex),
          ...(c.role !== "background" && placedBy(c.id) ? { placedBy: placedBy(c.id) } : {}),
          box: [r2(cx - w / 2), r2(cy - h / 2), r2(w), r2(h)] as [
            number,
            number,
            number,
            number,
          ],
        };
      });
    // Words on screen at that moment, with their own ids: the reviewer can move them (`layer.box` on the words).
    for (const x of t.texts ?? []) {
      if (
        x.origin?.sceneIndex !== g.sceneIndex ||
        (x.origin?.shotOrder ?? 1) !== g.shotOrder ||
        !x.text.trim() ||
        !(x.startMs <= frameMs && frameMs < x.startMs + x.durationMs)
      )
        continue;
      const lines = x.text.split("\n");
      const w =
        (Math.max(...lines.map(textWidth)) * TEXT_FACE * x.style.size * x.transform.scale * H) / W;
      const h = lines.length * x.style.size * 1.1 * x.transform.scale;
      const cx = (x.transform.x + 1) / 2;
      const cy = (x.transform.y + 1) / 2;
      layers.push({
        clipId: x.id,
        what: `CHỮ trên hình "${x.text.replace(/\n/g, " / ").slice(0, 40)}"`,
        box: [r2(cx - w / 2), r2(cy - h / 2), r2(w), r2(h)],
      });
    }
    const sounds = t.audio
      .filter(
        (a) =>
          a.role === "sfx" &&
          !a.id.startsWith("amb-") &&
          a.startMs >= g.startMs &&
          a.startMs < g.endMs,
      )
      .map((a) => {
        const path = (media.get(a.mediaId)?.path ?? "").replace(/\\/g, "/");
        const tail =
          path.split("/system-sounds/")[1] ?? path.split("/").pop() ?? "";
        return {
          clipId: a.id,
          atSec: r2(a.startMs / 1000),
          name: tail,
          meaning: tail.split("/")[0] ?? "",
        };
      });
    const said = t.subtitles
      .filter((s) => overlap(s.startMs, s.startMs + s.durationMs) > 150)
      .map((s) => s.text)
      .join(" ");
    const shot: ReviewShotInput = {
      id: `s${g.sceneIndex}/${g.shotOrder}`,
      startSec: r2(g.startMs / 1000),
      durationSec: r2(durationMs / 1000),
      said,
      silentSec: r2(Math.max(0, durationMs - spoken) / 1000),
      layers,
      sounds,
    };
    // More to look at: the start and end of the shot (motion), and enlarged parts around its people (contact).
    const extra = extraFrames(g.startMs, g.endMs, frameMs).map((e) => {
      const ms = settledMs(moving, e.ms, g.startMs, g.endMs);
      return ms === e.ms
        ? e
        : { ...e, ms, label: e.label.replace(/\([\d.]+ s\)/, `(${Math.round(ms / 100) / 10} s)`) };
    });
    const people = byLayerPeople(layers, byLayer, isPerson, g.sceneIndex);
    const crops = biggest(people).map((p) => ({
      label: `CẬN ${p.what.slice(0, 48)} (lớp ${p.clipId})`,
      ms: Math.round(frameMs),
      crop: cropAround(p.box),
    }));
    return { shot, frameMs, extra, crops };
  });
}

/** The layers of a shot that are people (to enlarge): their box and what they are. */
function byLayerPeople(
  layers: { clipId: string; what: string; box: Box }[],
  byLayer: Map<
    number,
    { id: string; role?: string; origin?: { assetIndex?: number } }
  >,
  isPerson: (sceneIndex: number, assetIndex: number | undefined) => boolean,
  sceneIndex: number,
): { clipId: string; what: string; box: Box }[] {
  const person = new Set(
    [...byLayer.values()]
      .filter(
        (c) =>
          c.role !== "background" && isPerson(sceneIndex, c.origin?.assetIndex),
      )
      .map((c) => c.id),
  );
  return layers.filter((l) => person.has(l.clipId));
}

/** The picture a finding names: the clip as written ("s6-1-c3-1"), one of its drawings ("s6-1-c3"), or short ("c3") within the finding's shot. */
export function clipOf(finding: ReviewFinding, plan: EditPlanResponse) {
  const id = finding.fix.clipId.trim();
  if (!id) return undefined;
  const shot = SHOT_ID.exec(finding.shot.trim());
  const short =
    shot && /^c\d+$/i.test(id)
      ? `s${shot[1]}-${shot[2]}-${id.toLowerCase()}`
      : id;
  return (
    plan.timeline.visual.find((c) => c.id === short) ??
    plan.timeline.visual.find((c) => c.id.startsWith(`${short}-`)) ??
    // Words on screen too (V4 s14/3: "SỨC KHỎE" cut by the edge was sent to step 2 as a picture to redo, because a
    // box for words named nothing the fix could move).
    (plan.timeline.texts ?? []).find((c) => c.id === short)
  );
}

/** A finding's fix as an edit operation of the video, or null (needs a new picture, or names nothing that exists). */
export async function opOf(
  finding: ReviewFinding,
  plan: EditPlanResponse,
  assetIdOf: (
    sceneIndex: number,
    assetIndex: number | undefined,
  ) => string | undefined,
): Promise<EditOp | null> {
  const t = plan.timeline;
  const fix = finding.fix;
  const cues = t.speech ?? t.subtitles;
  const pathOf = (mediaId: string) =>
    t.media.find((m) => m.id === mediaId)?.path;
  switch (fix.kind) {
    case "shot.drop": {
      const m = SHOT_ID.exec(finding.shot.trim());
      return m
        ? {
            kind: "shot.drop",
            sceneIndex: Number(m[1]),
            shotOrder: Number(m[2]),
          }
        : null;
    }
    case "layer.box": {
      const clip = clipOf(finding, plan);
      const assetId = clip?.origin
        ? assetIdOf(clip.origin.sceneIndex, clip.origin.assetIndex)
        : undefined;
      if (!clip?.origin || !assetId) return null;
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      let width = clamp(fix.width);
      let height = clamp(fix.height);
      if (width < 0.02 || height < 0.02) return null;
      let left = clamp(fix.left);
      let top = clamp(fix.top);
      // Words: boxed as asked (their size follows the box's height in the builder).
      if (!("mediaId" in clip))
        return {
          kind: "layer.box",
          sceneIndex: clip.origin.sceneIndex,
          shotOrder: clip.origin.shotOrder ?? 1,
          assetId,
          box: { left: r2(left), top: r2(top), width: r2(width), height: r2(height) },
        };
      if (clip.role === "background") return null;
      // A fix moves a picture; it may grow it only a little at a time (V4 test 22/11: the mother of s10/1 grew
      // 0.62 → 0.69 → 0.75 of the frame over three builds, each review boxing her a bit bigger than it found her).
      const m = t.media.find((x) => x.id === clip.mediaId);
      const fit =
        clip.fit === "cover"
          ? Math.max(
              t.canvas.width / (m?.width ?? 1),
              t.canvas.height / (m?.height ?? 1),
            )
          : Math.min(
              t.canvas.width / (m?.width ?? 1),
              t.canvas.height / (m?.height ?? 1),
            );
      const nowHeight =
        ((m?.height ?? t.canvas.height) * fit * clip.transform.scale) /
        t.canvas.height;
      if (nowHeight > 0 && height > nowHeight * MAX_BOX_GROWTH) {
        const k = (nowHeight * MAX_BOX_GROWTH) / height;
        const cx = left + width / 2;
        const bottom = top + height;
        width *= k;
        height *= k;
        // Kept on the same bottom line (feet, a seat), centred where it was asked.
        left = clamp(cx - width / 2);
        top = clamp(bottom - height);
      }
      return {
        kind: "layer.box",
        sceneIndex: clip.origin.sceneIndex,
        shotOrder: clip.origin.shotOrder ?? 1,
        assetId,
        box: {
          left: r2(left),
          top: r2(top),
          width: r2(width),
          height: r2(height),
        },
      };
    }
    case "layer.flip": {
      // A person turned the wrong way (their back to the table they sit at): mirrored, no new picture.
      const clip = clipOf(finding, plan);
      const assetId = clip?.origin
        ? assetIdOf(clip.origin.sceneIndex, clip.origin.assetIndex)
        : undefined;
      if (!clip?.origin || !assetId || !("mediaId" in clip) || clip.role === "background") return null;
      return {
        kind: "layer.flip",
        sceneIndex: clip.origin.sceneIndex,
        shotOrder: clip.origin.shotOrder ?? 1,
        assetId,
        flip: !clip.flip?.horizontal,
      };
    }
    case "sound.remove":
    case "sound.move": {
      const clip = t.audio.find((a) => a.id === fix.clipId && a.role === "sfx");
      const path = clip ? pathOf(clip.mediaId) : undefined;
      const anchor = clip ? anchorAt(cues, clip.startMs) : null;
      if (!clip || !path || !anchor) return null;
      if (fix.kind === "sound.remove")
        return { kind: "sfx.remove", target: { path, anchor } };
      const to = fix.atSec >= 0 ? anchorAt(cues, fix.atSec * 1000) : null;
      return to
        ? { kind: "sfx.move", target: { path, anchor }, anchor: to }
        : null;
    }
    case "sound.add": {
      if (!(fix.meaning in SOUND_MEANINGS) || fix.atSec < 0) return null;
      // A sound of that meaning not already playing nearby (else the same accent twice in a row), else one not used
      // in the video, else the first.
      const atMs = fix.atSec * 1000;
      const usedNear = new Set(
        t.audio
          .filter((a) => a.role === "sfx" && Math.abs(a.startMs - atMs) < 8000)
          .map((a) => pathOf(a.mediaId)),
      );
      const usedAll = new Set(
        t.audio.filter((a) => a.role === "sfx").map((a) => pathOf(a.mediaId)),
      );
      const options = (await soundLibrary()).filter((s) =>
        s.meanings.includes(fix.meaning as SoundMeaning),
      );
      const sound =
        options.find((s) => !usedAll.has(s.path)) ??
        options.find((s) => !usedNear.has(s.path)) ??
        options[0];
      const anchor = anchorAt(cues, atMs);
      if (!sound || !anchor) return null;
      const levels = t.audio
        .filter((a) => a.role === "sfx" && !a.id.startsWith("amb-"))
        .map((a) => a.volume)
        .sort((a, b) => a - b);
      const volume = levels.length
        ? levels[Math.floor(levels.length / 2)]!
        : 0.5;
      return {
        kind: "sfx.add",
        sound: {
          path: sound.path,
          name: sound.name,
          durationMs: sound.durationMs,
        },
        anchor,
        volume,
      };
    }
    default:
      return null;
  }
}

/** A fix in the user's words. */
export function fixWords(
  op: EditOp | null,
  finding: ReviewFinding,
  undoOnly: boolean,
): string {
  const at =
    finding.fix.atSec >= 0 ? ` (giây ${finding.fix.atSec.toFixed(1)})` : "";
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  if (undoOnly)
    return finding.fix.kind === "sound.add"
      ? "Trả lại âm AI đã bỏ trước đó"
      : "Bỏ âm AI đã thêm trước đó";
  switch (op?.kind) {
    case "shot.drop":
      return "Bỏ shot này";
    case "layer.box":
      return `Đặt lại khung hình: trái ${pct(op.box.left)}, trên ${pct(op.box.top)}, rộng ${pct(op.box.width)}, cao ${pct(op.box.height)}`;
    case "sfx.remove":
      return `Bỏ âm ${fileOf(op.target.path)}`;
    case "sfx.move":
      return `Dời âm ${fileOf(op.target.path)}${at}`;
    case "sfx.add":
      return `Thêm âm ${op.sound.name}${at}`;
    default:
      return finding.fix.kind;
  }
}

/** Saves the fixes as the video's edits (source "ai-review"), forgetting the earlier review edits they take back. */
export function applyFixes(
  caller: Caller,
  videoId: string,
  fixes: PendingFix[],
): void {
  for (const id of new Set(fixes.flatMap((f) => f.undo)))
    deleteEditOp(videoId, id);
  const ops = fixes.flatMap((f) => (f.op ? [f.op] : []));
  if (ops.length) addEditOps(caller.id, videoId, ops, "ai-review");
}

/** The shots' picked pictures now, for the notes (a note about a shot whose pictures changed is dropped). */
export function picksNow(caller: Caller, videoId: string) {
  const { video, version } = loadPlanSetup(caller, videoId);
  const sceneOf = new Map(version.scenes.map((s) => [s.index, s]));
  const picked = new Map(
    listSceneResources(videoId).map((p) => [p.assetId, p.candidate.url]),
  );
  // A note naming its picture follows that picture alone (a new background doesn't retire a note about a sprite —
  // test 23/11); one that doesn't, every picture of its shot.
  const picksOf = (sceneIndex: number, shotOrder: number, assetId?: string) =>
    assetId
      ? `asset:${picked.get(assetId) ?? ""}`
      : (sceneOf.get(sceneIndex)?.requiredAssets ?? [])
          .filter((a) => a.shot === shotOrder || a.shot === undefined)
          .map((a) => picked.get(a.id) ?? "")
          .sort()
          .join("|");
  const live = (n: StoredPictureNote) =>
    sceneOf.has(n.sceneIndex) &&
    n.picks === picksOf(n.sceneIndex, n.shotOrder, n.assetId);
  /** Roster names: a picture whose description names one is a person (to enlarge for a close look). */
  const names = (version.characterRoster ?? [])
    .map((c) => c.name.trim().toLowerCase())
    .filter(Boolean);
  const isPerson = (sceneIndex: number, assetIndex: number | undefined) => {
    const asset =
      assetIndex === undefined
        ? undefined
        : sceneOf.get(sceneIndex)?.requiredAssets[assetIndex];
    if (!asset || asset.type === "graphic") return false;
    const text = asset.description.toLowerCase();
    return names.some((name) => text.includes(name));
  };
  return { video, sceneOf, picksOf, live, isPerson };
}

export interface ReviewOptions {
  /** The scenes being built: kept with the proposals, so a yes builds the same ones again. */
  range: { fromScene: number; toScene: number };
  /** The round to start at: 1 for a build; after the user's yes, the round after the proposals'. */
  startRound?: number;
}

/**
 * Builds, looks, fixes, builds again — up to MAX_ROUNDS. `build` makes the plan with the video's edits applied (the
 * step's own build). With the video's switch "AI tự sửa" on, every fix found is applied and the video built and looked
 * at again; off, the round's fixes are kept as proposals for the user (`plan.review.proposals`) and nothing changes
 * until they say yes (`applyReview`). Never fails the build for the review: whatever goes wrong in it, the last good
 * build is returned with a note.
 */
export async function reviewedBuild(
  caller: Caller,
  videoId: string,
  build: () => Promise<EditPlanResponse>,
  report: ((percent: number, label: string) => void) | undefined,
  options: ReviewOptions,
): Promise<EditPlanResponse> {
  let plan = await build();
  const startRound = options.startRound ?? 1;
  const notes: Omit<EditPlanDiagnostic, "autoFixed">[] = [];
  let auto = false;
  // A round's note counts as "fixed on its own" only when it was (switch on); proposals wait for the user.
  const withNotes = (review?: EditReviewState): EditPlanResponse => ({
    ...plan,
    diagnostics: [
      ...plan.diagnostics,
      ...notes.map((n) => ({
        autoFixed: n.ruleId === "REVIEW_ROUND" && auto,
        ...n,
      })),
    ],
    ...(review ? { review } : {}),
  });
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude")) {
    notes.push({
      ruleId: "REVIEW_SKIPPED",
      severity: "info",
      message: "Chưa có API key Claude nên AI chưa xem lại bản dựng.",
      owner: "builder",
    });
    return withNotes();
  }
  let open: ReviewFinding[] = [];
  /** What this build found that the app could not put right: goes to the box of problems at the end. */
  const newIssues: NewIssue[] = [];
  /** Every shot the review looked at in this build (its problems that are not raised again are gone). */
  const lookedAt = new Set<string>();
  /** Picture notes from earlier builds the review looked at again and no longer saw (V4 24/11/2026: "12 → 3 → 12" stayed
   * in the box though the counter now runs 1 → 12 and holds — the review is told not to raise a kept note again, so a
   * kept note was never checked again). */
  const notesGone = new Set<string>();
  let store: ReviewStore = { pending: null, declined: [], pictures: [] };
  let proposals: PendingFix[] = [];
  /** The last round looked at (never past MAX_ROUNDS: after a yes to round 3, the plan says round 3). */
  let lastRound = Math.min(startRound, MAX_ROUNDS);
  let lastRoundFixed = false;
  try {
    const { video, sceneOf, picksOf, live, isPerson } = picksNow(
      caller,
      videoId,
    );
    auto = video.reviewAutoFix === true;
    // The scene thumbnails of the shots (28/11/2026): the reviewer sees each shot's target layout beside its frame.
    const shotThumbnails = pickedThumbnails(
      caller,
      new Map(listSceneResources(videoId).map((r) => [r.assetId, r])),
      loadPlanSetup(caller, videoId).version.scenes,
    );
    const approved = approvedScenesOf(caller, videoId);
    store = await readReviewStore(videoId);
    // A new build: proposals of an earlier one were about a plan that is gone.
    store.pending = null;
    const assetText = (sceneIndex: number, assetIndex: number | undefined) =>
      assetIndex === undefined
        ? ""
        : (
            sceneOf.get(sceneIndex)?.requiredAssets[assetIndex]?.description ??
            ""
          ).slice(0, 90);
    const assetIdOf = (sceneIndex: number, assetIndex: number | undefined) =>
      assetIndex === undefined
        ? undefined
        : sceneOf.get(sceneIndex)?.requiredAssets[assetIndex]?.id;
    const meanings = Object.entries(SOUND_MEANINGS).map(([key, m]) => ({
      key,
      vi: m.vi,
    }));
    const skillRules = editSkillRules("review") ?? undefined;
    // What the review already did on earlier builds of this video, too (V4 test 22/11: each new build started blank,
    // took back its own fixes and piled up operations).
    const earlier = () =>
      listEditOps(videoId).filter((op) => op.source === "ai-review");
    const history: string[] = earlier().flatMap((op) => describeOp(op) ?? []);
    history.push(
      ...store.declined.map(
        (d) => `người dùng KHÔNG muốn sửa (đừng đề xuất lại): ${d.text}`,
      ),
      // Problems the user marked done or skipped in the box: not raised again, in whatever words (user 26/11/2026).
      ...issuesHandledByUser(videoId).map(
        (h) =>
          `người dùng đã đánh dấu xử lý/bỏ qua (đừng báo lại, dù diễn đạt khác)${h.sceneIndex !== undefined ? ` ở s${h.sceneIndex}/${h.shotOrder ?? 1}` : ""}: ${h.problem}`,
      ),
    );
    // A no is to the fix's idea (this picture's box in this shot, this sound here), not only its exact numbers.
    const declinedOps = new Set(
      store.declined.map((d) => ideaKey(d.op)).filter(Boolean),
    );
    // Picture notes kept from earlier builds while the shot's pictures stay the same (a rebuild that didn't mention
    // them again doesn't make them go away — V4 test 22/11: "47 shows too early" vanished after a rebuild).
    store.pictures = store.pictures.filter(live);
    history.push(
      ...store.pictures.map(
        (n) =>
          `đã ghi cho người dùng (cần ảnh mới) ở s${n.sceneIndex}/${n.shotOrder}: ${n.problem}`,
      ),
    );
    const framesDir = join(dataDir(), "cache", "review-frames", videoId);
    await rm(framesDir, { recursive: true, force: true }).catch(
      () => undefined,
    );
    // After a yes to the last round's fixes: built, not looked at again.
    if (startRound > MAX_ROUNDS) lastRoundFixed = true;
    /** The shots the last round's fixes touched (null: the first round, which looks at all). */
    let focus: Set<string> | null = null;
    for (let round = startRound; round <= MAX_ROUNDS; round++) {
      report?.(97, `AI xem lại bản dựng, vòng ${round}/${MAX_ROUNDS}`);
      lastRound = round;
      // Scenes the user approved (and nothing they are made from changed since) are not looked at again: no frames,
      // no tokens.
      const all = describeShots(plan, assetText, isPerson);
      // After the first round only the shots the last round's fixes touched are looked at again: the rest was not changed
      // since the AI saw it (V4 28/11/2026: rounds 2 and 3 looked at all 30 scenes again — 16 of the 24 calls in a 63-minute build).
      const described = all.filter(
        (d) =>
          !approved.has(Number(SHOT_ID.exec(d.shot.id)?.[1])) &&
          (focus === null || focus.has(d.shot.id)),
      );
      if (round === startRound && described.length < all.length) {
        notes.push({
          ruleId: "REVIEW_SKIPPED",
          severity: "info",
          message: `AI bỏ qua ${[...approved].filter((n) => all.some((d) => SHOT_ID.exec(d.shot.id)?.[1] === String(n))).length} cảnh đã duyệt, chỉ xem lại ${described.length} shot còn lại.`,
          owner: "builder",
        });
      }
      if (described.length === 0) break;
      for (const d of described) lookedAt.add(d.shot.id);
      const findings: ReviewFinding[] = [];
      let drawn = 0;
      // The calls are independent (each has its own shots and frames): REVIEW_PARALLEL at a time, not one after the other.
      const reviewPart = async (from: number): Promise<void> => {
        const part = described.slice(from, from + SHOTS_PER_CALL);
        // Per shot: the main frame, its start and end, and enlarged parts around its people.
        const jobs: FrameJob[] = [];
        const owner: { shot: number; label?: string; ms?: number }[] = [];
        part.forEach((p, i) => {
          jobs.push({ ms: p.frameMs });
          owner.push({ shot: i });
          for (const e of p.extra) {
            jobs.push({ ms: e.ms });
            owner.push({ shot: i, label: e.label, ms: e.ms });
          }
          for (const c of p.crops) {
            jobs.push({ ms: c.ms, crop: c.crop });
            owner.push({ shot: i, label: c.label, ms: c.ms });
          }
        });
        const frames = await framesAsDataUrls(
          plan.timeline,
          jobs,
          join(framesDir, `r${round}-${from}`),
        );
        const images: string[] = [];
        const shots: ReviewShotInput[] = part.map((p) => ({
          ...p.shot,
          frameSec: Math.round(p.frameMs / 100) / 10,
        }));
        frames.forEach((frame, k) => {
          if (!frame) return;
          const o = owner[k]!;
          const shot = shots[o.shot]!;
          images.push(frame);
          if (o.label === undefined) shot.image = images.length - 1;
          else
            (shot.extras ??= []).push({
              label: o.label,
              image: images.length - 1,
              ...(o.ms !== undefined
                ? { atSec: Math.round(o.ms / 100) / 10 }
                : {}),
            });
        });
        for (const shot of shots) {
          const [scene, order] = shot.id.slice(1).split("/").map(Number);
          const thumb = shotThumbnails.get(thumbnailKey(scene!, order!));
          const image = thumb && shot.image !== undefined ? await thumbnailDataUrl(thumb).catch(() => null) : null;
          if (!image) continue;
          images.push(image);
          (shot.extras ??= []).push({
            label: "ẢNH CẢNH MẪU — bố cục ĐÍCH của shot (ảnh vẽ trước để tham chiếu, KHÔNG phải bản dựng): người, vật, chữ của bản dựng phải đúng chỗ, cỡ, hướng như ảnh này",
            image: images.length - 1,
          });
        }
        drawn += shots.filter((s) => s.image !== undefined).length;
        // No picture at all: the review would judge layout blind — it doesn't.
        if (shots.every((s) => s.image === undefined)) return;
        const base = {
          videoGenre: video.videoGenre
            ? VIDEO_GENRE_WORDS[video.videoGenre]
            : undefined,
          meanings,
          history,
          ...(skillRules ? { skillRules } : {}),
          provider: "claude" as const,
        };
        // The notes kept for these shots, looked at again (first round only: the frames are this build's).
        const recheck =
          round === startRound
            ? store.pictures
                .filter((n) =>
                  shots.some((s) => s.id === `s${n.sceneIndex}/${n.shotOrder}`),
                )
                .map((n) => ({
                  id: n.id,
                  shot: `s${n.sceneIndex}/${n.shotOrder}`,
                  problem: n.problem,
                }))
            : [];
        // What the builder MEASURED on these shots (text cut by the edge, a person not on the desk's edge, a hand floating,
        // two pictures on one side, a bubble far from its speaker): handed to the reviewer as errors to look at and fix —
        // it sees where to look and picks the fix (V4 27/11/2026: "sau này AI cũng có thể tự nhận ra lỗi này và fix").
        const measured = plan.diagnostics
          .filter(
            (d) =>
              MEASURED_RULES.has(d.ruleId) &&
              d.sceneIndex !== undefined &&
              shots.some((sh) => sh.id === `s${d.sceneIndex}/${d.shotOrder ?? 1}`),
          )
          .map((d) => ({ shot: `s${d.sceneIndex}/${d.shotOrder ?? 1}`, problem: `[đo bằng máy ${d.ruleId}] ${d.message}` }));
        // (The notes looked at again are left out of the history it reads, so the old words don't lead its eyes.)
        const out = await runTask(
          reviewVideoTask,
          {
            shots,
            images,
            ...base,
            ...(measured.length ? { mustFix: measured } : {}),
            ...(recheck.length
              ? {
                  recheck,
                  history: base.history.filter(
                    (h) => !recheck.some((r) => h.endsWith(r.problem)),
                  ),
                }
              : {}),
          },
          ctx,
        );
        for (const r of out.rechecked)
          if (!r.stillThere && recheck.some((x) => x.id === r.id))
            notesGone.add(r.id);
        if (recheck.length)
          logger.info("review recheck", {
            videoId,
            rechecked: out.rechecked.map(
              (r) =>
                `${r.id} ${r.stillThere ? "STILL" : "GONE"}: ${r.whatYouSee.slice(0, 160)}`,
            ),
          });
        findings.push(...out.findings);
        // What it SAW decides, not what it concluded: a person it observed on the table or in the air is an error
        // even when it said "nothing wrong" (V4 23/11, the night scene). Shots with such an error and no finding get
        // a second, short look that must come back with a fix.
        const said = new Set(out.findings.map((f) => f.shot.trim()));
        const forced = observedProblems(out.observations).filter(
          (x) => !said.has(x.shot),
        );
        if (forced.length > 0) {
          const forcedShots = new Set(forced.map((x) => x.shot));
          const again = shots.filter((s) => forcedShots.has(s.id));
          const againImages: string[] = [];
          const take = (index: number) => {
            againImages.push(images[index]!);
            return againImages.length - 1;
          };
          const againShots = again.map((s) => ({
            ...s,
            ...(s.image !== undefined ? { image: take(s.image) } : {}),
            ...(s.extras
              ? {
                  extras: s.extras.map((e) => ({ ...e, image: take(e.image) })),
                }
              : {}),
          }));
          const second = await runTask(
            reviewVideoTask,
            {
              shots: againShots,
              images: againImages,
              ...base,
              mustFix: forced,
            },
            ctx,
          );
          // The second look may overturn the first one's observation (feet over the coffee table in a slanted view
          // while the person sits on the cushion): re-observed with no error → not an error, nothing to move.
          const reSeen = new Set(second.observations.map((o) => o.shot.trim()));
          const reBad = new Set(
            observedProblems(second.observations).map((x) => x.shot),
          );
          const refuted = new Set(
            forced
              .filter((x) => reSeen.has(x.shot) && !reBad.has(x.shot))
              .map((x) => x.shot),
          );
          findings.push(
            ...second.findings.filter((f) => !refuted.has(f.shot.trim())),
          );
          const fixedShots = new Set(second.findings.map((f) => f.shot.trim()));
          for (const x of forced) {
            if (fixedShots.has(x.shot) || refuted.has(x.shot)) continue;
            // Seen and still no fix: nobody can act on it from the build — it goes to the box.
            const m = SHOT_ID.exec(x.shot);
            newIssues.push({
              key: `unfixed|${x.shot}|${x.problem.slice(0, 60)}`,
              kind: "unfixed",
              ...(m
                ? { sceneIndex: Number(m[1]), shotOrder: Number(m[2]) }
                : {}),
              problem: x.problem,
              tried:
                "AI quan sát thấy lỗi này nhưng không đề ra được cách sửa trong bản dựng.",
              rules: m
                ? rulesAt(plan.diagnostics, Number(m[1]), Number(m[2]))
                : [],
            });
          }
        }
      };
      const starts: number[] = [];
      for (let from = 0; from < described.length; from += SHOTS_PER_CALL) starts.push(from);
      for (let i = 0; i < starts.length; i += REVIEW_PARALLEL) await Promise.all(starts.slice(i, i + REVIEW_PARALLEL).map(reviewPart));
      if (drawn === 0) {
        notes.push({
          ruleId: "REVIEW_SKIPPED",
          severity: "warning",
          message:
            "Không vẽ được khung hình nào của bản dựng (ffmpeg) nên AI không xem lại.",
          owner: "builder",
        });
        break;
      }
      const fixes: PendingFix[] = [];
      open = [];
      const before = earlier();
      for (const f of findings) {
        const m = SHOT_ID.exec(f.shot.trim());
        // A feeling drawn by a head (a ?, sweat) is where it belongs, even touching the face: never a fault, never moved.
        const named = clipOf(f, plan);
        if (
          named?.origin &&
          isExpressiveDescription(assetText(named.origin.sceneIndex, named.origin.assetIndex))
        )
          continue;
        // A fault of the picture, the shots or the script is not covered by moving or mirroring: it goes back to its step
        // as a note (plan giai đoạn 5).
        if (f.owner && f.owner !== "edit" && f.fix.kind.startsWith("layer.")) f.fix = { ...f.fix, kind: "none" };
        // A picture measured on its scene thumbnail is where the thumbnail draws it (2/12/2026, "ghép cảnh ảnh phải chính xác
        // như ảnh mẫu"): the review does not box or mirror it by eye — what looks wrong there is the picture's or the
        // thumbnail's, a note for step 2 (draw it again), never a move.
        if ((f.fix.kind === "layer.box" || f.fix.kind === "layer.flip") && named && "mediaId" in named) {
          const trace = plan.layoutTrace?.find((x) => named.id === x.layerId || named.id.startsWith(`${x.layerId}-`));
          if (trace?.drawing) f.fix = { ...f.fix, kind: "none" };
        }
        const op = await opOf(f, plan, assetIdOf);
        if (!op) {
          if (f.fix.kind !== "none")
            logger.info("video review fix not applied", {
              shot: f.shot,
              fix: f.fix,
            });
          if (f.fix.kind === "none" && m) {
            // Needs a new picture: kept for the user from whichever round found it (not only the last), with the
            // picture to make again when the reviewer named it.
            const sceneIndex = Number(m[1]);
            const shotOrder = Number(m[2]);
            const clip = clipOf(f, plan);
            const assetId = clip?.origin
              ? assetIdOf(clip.origin.sceneIndex, clip.origin.assetIndex)
              : undefined;
            const asset = clip?.origin
              ? assetText(clip.origin.sceneIndex, clip.origin.assetIndex)
              : "";
            if (
              !store.pictures.some(
                (k) =>
                  k.sceneIndex === sceneIndex &&
                  k.shotOrder === shotOrder &&
                  k.problem === f.problem,
              )
            ) {
              store.pictures.push({
                id: reviewId(videoId, sceneIndex, shotOrder, f.problem),
                sceneIndex,
                shotOrder,
                problem: f.problem,
                severity: f.severity,
                ...(assetId ? { assetId } : {}),
                ...(asset ? { asset } : {}),
                // On its own (switch on): the serious ones go to step 2 to be made again.
                redo: auto && f.severity === "high" && Boolean(assetId),
                notedAt: new Date().toISOString(),
                picks: picksOf(sceneIndex, shotOrder, assetId),
              });
            }
          } else {
            open.push(f);
            newIssues.push({
              key: `not-applied|${f.shot.trim()}|${f.fix.kind}`,
              kind: "not-applied",
              ...(m
                ? { sceneIndex: Number(m[1]), shotOrder: Number(m[2]) }
                : {}),
              problem: f.problem,
              tried: `AI chọn cách sửa "${f.fix.kind}"${f.fix.clipId ? ` cho ${f.fix.clipId}` : ""} nhưng bản dựng không áp dụng được (không có hình hoặc âm đó trên shot, hoặc thiếu thông số).`,
              rules: m
                ? rulesAt(plan.diagnostics, Number(m[1]), Number(m[2]))
                : [],
            });
          }
          continue;
        }
        if (declinedOps.has(ideaKey(op))) continue;
        const meet = against(op, [
          ...before,
          ...fixes.flatMap((x) =>
            x.op
              ? [
                  {
                    ...x.op,
                    id: "",
                    createdAt: "",
                    source: "ai-review" as const,
                  },
                ]
              : [],
          ),
        ]);
        if (meet.kind === "skip") continue;
        // The review boxed this picture before and, seeing the result, wants it somewhere else again: its fix did not
        // settle the problem (V4 23/11: three rounds on the same shot).
        if (meet.kind === "replace" && op.kind === "layer.box" && m) {
          const prev = before.find((e) => e.id === meet.id);
          newIssues.push({
            key: `persists|${ideaKey(op)}`,
            kind: "persists",
            sceneIndex: Number(m[1]),
            shotOrder: Number(m[2]),
            problem: f.problem,
            tried:
              prev?.kind === "layer.box"
                ? `AI đã đặt khung (${boxWords(prev.box)}) rồi thấy vẫn lỗi, đặt lại (${boxWords(op.box)}).`
                : "AI đặt lại khung một hình đã đặt trước đó.",
            rules: rulesAt(plan.diagnostics, Number(m[1]), Number(m[2])),
          });
        }
        const undoOnly = meet.kind === "undo";
        fixes.push({
          id: reviewId(videoId, round, f.shot, f.problem, opKey(op)),
          shot: f.shot,
          ...(m ? { sceneIndex: Number(m[1]), shotOrder: Number(m[2]) } : {}),
          problem: f.problem,
          severity: f.severity,
          fix: fixWords(undoOnly ? null : op, f, undoOnly),
          op: undoOnly ? null : op,
          undo:
            meet.kind === "undo" || meet.kind === "replace" ? [meet.id] : [],
          history: `${f.shot}: ${f.problem} → ${f.fix.kind}`,
        });
      }
      const listed = fixes
        .map((x) => `${x.shot}: ${x.problem} → ${x.fix}`)
        .join("; ");
      notes.push({
        ruleId: "REVIEW_ROUND",
        severity: "info",
        message: !findings.length
          ? `AI xem lại vòng ${round}: không thấy chỗ nào bất hợp lý.`
          : auto
            ? `AI xem lại vòng ${round}: ${findings.length} chỗ, tự sửa ${fixes.length}.${fixes.length ? ` ${listed}` : ""}`
            : `AI xem lại vòng ${round}: ${findings.length} chỗ, đề xuất ${fixes.length} sửa — chờ xác nhận.${fixes.length ? ` ${listed}` : ""}`,
        owner: "builder",
      });
      // Every fix found counts, even on the round the reviewer calls the video fine.
      if (fixes.length === 0) break;
      if (!auto) {
        // Switch off: nothing changes until the user says which to fix.
        store.pending = {
          round,
          range: options.range,
          at: new Date().toISOString(),
          fixes,
        };
        proposals = fixes;
        break;
      }
      applyFixes(caller, videoId, fixes);
      focus = new Set(fixes.map((x) => x.shot.trim()));
      history.push(...fixes.map((x) => x.history));
      lastRoundFixed = round === MAX_ROUNDS;
      report?.(98, `Dựng lại sau khi sửa, vòng ${round}`);
      plan = await build();
    }
    // What the user answered while this build ran (a no, a picture sent to step 2) is kept, not written over.
    const meanwhile = await readReviewStore(videoId);
    const seen = new Set(store.declined.map((d) => d.text));
    store.declined.push(...meanwhile.declined.filter((d) => !seen.has(d.text)));
    // What the review looked at again and no longer saw is gone.
    store.pictures = store.pictures.filter((n) => !notesGone.has(n.id));
    store.pictures = store.pictures.map((n) => {
      const answered = meanwhile.pictures.find((m) => m.id === n.id);
      return answered
        ? {
            ...n,
            redo: answered.redo,
            ...(answered.answered ? { answered: true } : {}),
          }
        : n;
    });
    await writeReviewStore(videoId, store);
    // The fixes saved so far, checked against the plan built after them (did the build keep them?), and the box of
    // problems filled: with the builder's rules that touched each shot and the shot's frame.
    try {
      // Boxes the review once set for a feeling by a head (a ?) are not checked: the builder seats those round the head
      // by its own rule, which is right — they were never faults (user 27/11/2026).
      const expressiveIds = new Set(
        [...sceneOf.values()].flatMap((s) =>
          s.requiredAssets.filter((a) => isExpressiveDescription(a.description)).map((a) => a.id),
        ),
      );
      const ops = earlier();
      const onFeeling = (op: (typeof ops)[number]) =>
        op.kind === "layer.box" && expressiveIds.has(op.assetId);
      const limbIds = new Set(
        [...sceneOf.values()].flatMap((s) =>
          s.requiredAssets
            .filter((a) => a.layer === "cutout" && isLimbDescription(a.description))
            .map((a) => a.id),
        ),
      );
      const { held, ignored } = checkApplied(
        ops.filter((op) => !onFeeling(op)),
        plan.timeline,
        new Set(plan.scenes.map((s) => s.sceneIndex)),
        assetIdOf,
        (assetId) => limbIds.has(assetId),
      );
      held.push(...ops.filter(onFeeling));
      resolveByKeys(
        videoId,
        held.map((op) => `fix-ignored|${ideaKey(op)}`),
      );
      for (const f of ignored) {
        const rules = rulesAt(plan.diagnostics, f.sceneIndex, f.shotOrder);
        newIssues.push({
          key: f.key,
          kind: "fix-ignored",
          sceneIndex: f.sceneIndex,
          shotOrder: f.shotOrder,
          problem: f.problem,
          tried: f.tried,
          rules,
        });
        notes.push({
          ruleId: "REVIEW_FIX_IGNORED",
          severity: "warning",
          sceneIndex: f.sceneIndex,
          shotOrder: f.shotOrder,
          message: `${f.problem} ${f.tried}${rules.length ? ` Luật có thể đã ghi đè: ${rules.join(", ")}.` : ""} Đã ghi vào "Lỗi AI chưa sửa được".`,
          owner: "builder",
        });
      }
      const issues = [
        ...new Map(newIssues.map((issue) => [issue.key, issue])).values(),
      ];
      if (issues.length > 0) {
        const frames = new Map(
          describeShots(plan, assetText).map((d) => [d.shot.id, d.frameMs]),
        );
        for (const issue of issues) {
          const at =
            issue.sceneIndex !== undefined && issue.shotOrder !== undefined
              ? frames.get(`s${issue.sceneIndex}/${issue.shotOrder}`)
              : undefined;
          if (at !== undefined) {
            const file = join(
              dataDir(),
              "cache",
              "review-issues",
              videoId.replace(/[^\w-]/g, ""),
              `${reviewId(issue.key)}.jpg`,
            );
            await mkdir(dirname(file), { recursive: true });
            if (await renderFrame(plan.timeline, at, file))
              issue.framePath = file;
          }
          upsertIssue(caller.id, videoId, issue, BUILD_RULES_VERSION);
        }
      }
      // What the review looked at again and did not find again is no longer a problem.
      resolveIssuesNotFoundAgain(
        videoId,
        lookedAt,
        new Set(issues.map((issue) => issue.key)),
      );
    } catch (err) {
      logger.warn("review issues", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } catch (err) {
    logger.warn("video review", {
      error: err instanceof Error ? err.message : String(err),
    });
    notes.push({
      ruleId: "REVIEW_SKIPPED",
      severity: "info",
      message: `AI chưa xem lại xong bản dựng: ${err instanceof Error ? err.message : String(err)}`,
      owner: "builder",
    });
  }
  if (lastRoundFixed) {
    notes.push({
      ruleId: "REVIEW_UNCHECKED",
      severity: "info",
      message: `Các sửa ở vòng ${MAX_ROUNDS} chưa được AI xem lại — lần dựng sau sẽ xem.`,
      owner: "builder",
    });
  }
  // What only a new picture can fix: for the user, kept until the picture changes.
  for (const n of store.pictures) {
    notes.push({
      ruleId: "REVIEW_OPEN",
      severity: n.severity === "high" ? "warning" : "info",
      sceneIndex: n.sceneIndex,
      shotOrder: n.shotOrder,
      message: `AI xem lại (cần ảnh mới${n.redo ? ", đã gửi sang bước 2" : ""}): ${n.problem}`,
      owner: "asset",
    });
  }
  // A fix it chose but couldn't apply.
  for (const f of open) {
    const m = SHOT_ID.exec(f.shot.trim());
    notes.push({
      ruleId: "REVIEW_OPEN",
      severity: f.severity === "high" ? "warning" : "info",
      ...(m ? { sceneIndex: Number(m[1]), shotOrder: Number(m[2]) } : {}),
      message: `AI xem lại: ${f.problem}`,
      owner: "builder",
    });
  }
  return withNotes({
    auto,
    round: lastRound,
    maxRounds: MAX_ROUNDS,
    proposals: proposals.map(proposalView),
    pictures: store.pictures.map(pictureView),
  });
}

/** Thrown when the proposals answered are no longer waiting (built again since, or answered already). */
export class ReviewGoneError extends Error {}

/**
 * The user's answer to the proposals: the accepted ones become the video's edits, the others are remembered as "no"
 * (never proposed again). Returns how many were fixed, and the round and scenes to build and look at next.
 */
export async function applyReview(
  caller: Caller,
  videoId: string,
  accept: string[],
) {
  const store = await readReviewStore(videoId);
  const pending = store.pending;
  if (!pending)
    throw new ReviewGoneError(
      "Các đề xuất này không còn (video đã được dựng lại) — hãy dựng lại để AI xem lần nữa.",
    );
  const yes = pending.fixes.filter((f) => accept.includes(f.id));
  const no = pending.fixes.filter((f) => !accept.includes(f.id));
  applyFixes(caller, videoId, yes);
  store.declined.push(
    ...no.map((f) => ({
      text: `${f.shot}: ${f.problem} (${f.fix})`,
      op: f.op,
    })),
  );
  store.pending = null;
  await writeReviewStore(videoId, store);
  return { applied: yes.length, round: pending.round, range: pending.range };
}

/** What waits for the user now: the proposals still open and the picture notes still about the pictures picked. */
export async function currentReview(
  caller: Caller,
  videoId: string,
): Promise<Pick<EditReviewState, "proposals" | "pictures">> {
  const store = await readReviewStore(videoId);
  let live: (n: StoredPictureNote) => boolean = () => true;
  try {
    live = picksNow(caller, videoId).live;
  } catch {
    // No analysed script: every note stays as it is.
  }
  return {
    proposals: (store.pending?.fixes ?? []).map(proposalView),
    pictures: store.pictures.filter(live).map(pictureView),
  };
}

/**
 * Deletes picture notes the user says are wrong (user 24/11/2026: V4 s3/1 "the whole sprite sheet shows" was the
 * builder's fault, fixed by cutting the sheet — not a picture to make again). A later review that sees the problem
 * again notes it anew.
 */
export async function dismissPictureNotes(videoId: string, ids: string[]): Promise<number> {
  const store = await readReviewStore(videoId);
  const before = store.pictures.length;
  store.pictures = store.pictures.filter((n) => !ids.includes(n.id));
  if (store.pictures.length !== before) await writeReviewStore(videoId, store);
  return before - store.pictures.length;
}

/** Sends picture notes to step 2 to be made again (`redo` true), or takes them back. Only notes naming their picture can go. */
export async function setPictureRedo(
  videoId: string,
  ids: string[],
  redo: boolean,
): Promise<EditReviewPictureNote[]> {
  const store = await readReviewStore(videoId);
  // Answered: the user's choice is kept (a serious note they unticked isn't ticked again by default).
  store.pictures = store.pictures.map((n) =>
    ids.includes(n.id) && (n.assetId || !redo)
      ? { ...n, redo, answered: true }
      : n,
  );
  await writeReviewStore(videoId, store);
  return store.pictures.map(pictureView);
}
