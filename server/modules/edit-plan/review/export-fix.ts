import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type {
  EditExportFixOutcome,
  EditPlanResponse,
} from "../../../../shared/edit-plan.js";
import type { EditOp } from "../../../../shared/edit-overrides.js";
import { VIDEO_GENRE_WORDS } from "../../../../shared/video-format.js";
import { dataDir } from "../../../env.js";
import {
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../../services/ai/task.js";
import { logger } from "../../../services/logger.js";
import { listEditOps } from "../overrides-repo.js";
import type { Caller } from "../plan-setup.js";
import { loadSavedPlan } from "../saved-plans.js";
import { SOUND_MEANINGS } from "../sound-library.js";
import { textWidth } from "../build-timeline.js";
import {
  reviewVideoTask,
  type ReviewFinding,
  type ReviewShotInput,
} from "../tasks/review-video.js";
import { framesAsDataUrls, type FrameJob } from "./frames.js";
import { movingWindows, settledMs } from "./sampling.js";
import { listIssues, resolveIssues } from "./issues-repo.js";
import {
  against,
  applyFixes,
  clipOf,
  describeOp,
  describeShots,
  fixWords,
  opOf,
  picksNow,
  SHOT_ID,
} from "./review-loop.js";
import {
  opKey,
  readReviewStore,
  reviewId,
  writeReviewStore,
  type PendingFix,
} from "./review-store.js";

/**
 * "AI tự sửa" for the problems the AI saw in an EXPORTED video (user 26/11/2026). The export can't be changed: each
 * problem is looked at again on the latest build — its shot's frames, plus the export's own frame where it was seen —
 * by the build's reviewer (`editPlan.reviewVideo`, "must fix" list), and put right the way the build's own review does:
 * an edit of the video (a picture's or a word's box, a shot left out, a sound added/moved/removed — saved as the
 * video's edits, source "ai-review", so the next build keeps it), a picture to make again (sent to step 2), or nothing
 * when it is not there (a misreading of the export, or a build since then already fixed it). Applied on the next build.
 */

/** Shots looked at in one AI call (as the build's review). */
const SHOTS_PER_CALL = 5;
/** The library face's width against the plain estimate (Coiny reads 1.1×; see text-fonts.ts). */
const TEXT_FACE = 1.1;

const r2 = (v: number) => Math.round(v * 100) / 100;
const dataUrl = async (file: string) =>
  `data:image/jpeg;base64,${(await readFile(file)).toString("base64")}`;
/** The second of the export where the problem was seen (from "… thấy lỗi ở giây 102.2."). */
const secondOf = (tried: string) => {
  const m = /giây (\d+(?:\.\d+)?)/.exec(tried);
  return m ? Number(m[1]) : undefined;
};

const running = new Set<string>();

export async function fixExportIssues(
  caller: Caller,
  videoId: string,
  ids: string[],
): Promise<{ outcomes: EditExportFixOutcome[]; rebuild: boolean }> {
  if (running.has(videoId))
    throw new Error("AI đang sửa lỗi video đã xuất của video này — đợi xong rồi bấm lại.");
  running.add(videoId);
  try {
    return await fix(caller, videoId, ids);
  } finally {
    running.delete(videoId);
  }
}

async function fix(
  caller: Caller,
  videoId: string,
  ids: string[],
): Promise<{ outcomes: EditExportFixOutcome[]; rebuild: boolean }> {
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude"))
    throw new Error("Chưa có API key Claude nên AI chưa sửa được.");
  const saved = await loadSavedPlan(videoId);
  if (!saved) throw new Error("Chưa có bản dựng đã lưu — dựng ở bước 3 trước.");
  const plan: EditPlanResponse = saved.plan;
  const wanted = new Set(ids);
  const issues = listIssues(videoId).filter(
    (i) => wanted.has(i.id) && i.kind === "export",
  );
  if (issues.length === 0) throw new Error("Không còn lỗi nào để sửa.");

  const { video, sceneOf, picksOf, isPerson } = picksNow(caller, videoId);
  const assetText = (sceneIndex: number, assetIndex: number | undefined) =>
    assetIndex === undefined
      ? ""
      : (sceneOf.get(sceneIndex)?.requiredAssets[assetIndex]?.description ?? "").slice(0, 90);
  const assetIdOf = (sceneIndex: number, assetIndex: number | undefined) =>
    assetIndex === undefined
      ? undefined
      : sceneOf.get(sceneIndex)?.requiredAssets[assetIndex]?.id;

  const outcomes: EditExportFixOutcome[] = [];
  const outcome = (
    issue: (typeof issues)[number],
    result: EditExportFixOutcome["result"],
    note: string,
  ) =>
    outcomes.push({
      id: issue.id,
      ...(issue.sceneIndex !== undefined ? { sceneIndex: issue.sceneIndex } : {}),
      ...(issue.shotOrder !== undefined ? { shotOrder: issue.shotOrder } : {}),
      problem: issue.problem,
      result,
      note,
    });

  // The shots the problems are on, as the build's review sees them — with the on-screen words as layers too, so a
  // word laid over a word can be moved.
  const all = describeShots(plan, assetText, isPerson);
  const byShot = new Map<string, typeof issues>();
  for (const issue of issues) {
    const shot = all.find(
      (d) => d.shot.id === `s${issue.sceneIndex}/${issue.shotOrder ?? 1}`,
    );
    if (issue.sceneIndex === undefined || !shot) {
      outcome(
        issue,
        "noShot",
        issue.sceneIndex === undefined
          ? "Lỗi của cả video (độ to tổng) — không gắn với shot nào: chỉnh mức âm khi dựng lại."
          : "Shot này không còn trong bản dựng mới nhất — có thể đã đổi; dựng lại rồi xuất để xem.",
      );
      continue;
    }
    byShot.set(shot.shot.id, [...(byShot.get(shot.shot.id) ?? []), issue]);
  }
  const described = all.filter((d) => byShot.has(d.shot.id));
  const t = plan.timeline;
  /** A word on screen: its box (shares of the frame), and the picture it was laid for. */
  const textLayers = (sceneIndex: number, shotOrder: number) =>
    (t.texts ?? [])
      .filter(
        (x) =>
          x.origin?.sceneIndex === sceneIndex &&
          (x.origin?.shotOrder ?? 1) === shotOrder &&
          x.text.trim(),
      )
      .map((x) => {
        const lines = x.text.split("\n");
        const w =
          (Math.max(...lines.map(textWidth)) * TEXT_FACE * x.style.size * x.transform.scale * t.canvas.height) /
          t.canvas.width;
        const h = lines.length * x.style.size * 1.1 * x.transform.scale;
        const cx = (x.transform.x + 1) / 2;
        const cy = (x.transform.y + 1) / 2;
        return {
          clipId: x.id,
          what: `CHỮ trên hình "${x.text.replace(/\n/g, " / ").slice(0, 40)}" (${(x.startMs / 1000).toFixed(1)}–${((x.startMs + x.durationMs) / 1000).toFixed(1)} s)`,
          box: [r2(cx - w / 2), r2(cy - h / 2), r2(w), r2(h)] as [number, number, number, number],
          text: x.text,
        };
      });
  /** A word's picture (the scene's asset with those words): the word is moved by boxing it. */
  const textAssetOf = (sceneIndex: number, shotOrder: number, text: string) => {
    const words = text.trim().toLowerCase();
    const assets = (sceneOf.get(sceneIndex)?.requiredAssets ?? []).filter(
      (a) => (a.text ?? "").trim().toLowerCase() === words,
    );
    return (assets.find((a) => a.shot === shotOrder) ?? assets[0])?.id;
  };

  const meanings = Object.entries(SOUND_MEANINGS).map(([key, m]) => ({ key, vi: m.vi }));
  const earlier = () => listEditOps(videoId).filter((op) => op.source === "ai-review");
  const history = earlier().flatMap((op) => describeOp(op) ?? []);
  const moving = movingWindows(plan.timeline);
  const framesDir = join(dataDir(), "cache", "review-frames", `${videoId}-export-fix`);
  await rm(framesDir, { recursive: true, force: true }).catch(() => undefined);
  const findings: ReviewFinding[] = [];
  const looked = new Set<string>();
  for (let from = 0; from < described.length; from += SHOTS_PER_CALL) {
    const part = described.slice(from, from + SHOTS_PER_CALL);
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
      // The moment the export showed it, on this build.
      for (const issue of byShot.get(p.shot.id) ?? []) {
        const sec = secondOf(issue.tried);
        const g = { from: p.shot.startSec * 1000, to: (p.shot.startSec + p.shot.durationSec) * 1000 };
        if (sec === undefined || sec * 1000 < g.from || sec * 1000 >= g.to) continue;
        // Near that moment, once nothing is mid-animation (the export's frame may have caught a word half typed).
        const ms = settledMs(moving, sec * 1000, g.from, g.to);
        jobs.push({ ms });
        owner.push({ shot: i, label: `lúc ${(ms / 1000).toFixed(1)} s — gần chỗ video xuất thấy lỗi, đã đứng yên, trên bản dựng HIỆN TẠI`, ms });
      }
    });
    const frames = await framesAsDataUrls(t, jobs, join(framesDir, `p${from}`));
    const images: string[] = [];
    const shots: ReviewShotInput[] = part.map((p) => {
      const [scene, shot] = (SHOT_ID.exec(p.shot.id) ?? []).slice(1).map(Number);
      return {
        ...p.shot,
        layers: [
          ...p.shot.layers,
          ...(scene !== undefined && shot !== undefined
            ? textLayers(scene, shot).map(({ clipId, what, box }) => ({ clipId, what, box }))
            : []),
        ],
        frameSec: Math.round(p.frameMs / 100) / 10,
      };
    });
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
          ...(o.ms !== undefined ? { atSec: Math.round(o.ms / 100) / 10 } : {}),
        });
    });
    // The export's own frame where the problem was seen: what to look for (an older video than this build).
    for (const [i, p] of part.entries()) {
      for (const issue of byShot.get(p.shot.id) ?? []) {
        if (!issue.framePath) continue;
        const image = await dataUrl(issue.framePath).catch(() => null);
        if (!image) continue;
        images.push(image);
        (shots[i]!.extras ??= []).push({
          label: "ẢNH TỪ VIDEO ĐÃ XUẤT nơi thấy lỗi (bản xuất CŨ — chỉ để biết lỗi ở đâu; xét lỗi trên các ảnh của bản dựng HIỆN TẠI)",
          image: images.length - 1,
        });
      }
    }
    if (shots.every((s) => s.image === undefined)) continue;
    const out = await runTask(
      reviewVideoTask,
      {
        shots,
        images,
        videoGenre: video.videoGenre ? VIDEO_GENRE_WORDS[video.videoGenre] : undefined,
        meanings,
        history,
        mustFix: part.flatMap((p) =>
          (byShot.get(p.shot.id) ?? []).map((issue) => ({
            shot: p.shot.id,
            problem: `${issue.problem} (thấy trong video đã xuất; nếu ảnh bản dựng hiện tại KHÔNG còn lỗi này, đây là đọc nhầm, hoặc khung video xuất chụp đúng lúc hiệu ứng đang chạy (chữ đang hiện/gõ dần, hình đang vào, đang chuyển cảnh) mà lúc đứng yên thì đúng, thì không tạo finding. Chữ đè chữ: dời MỘT chữ bằng layer.box với clipId của chữ đó, sang chỗ trống, không đè người/chữ khác)`,
          })),
        ),
        provider: "claude",
      },
      ctx,
    );
    for (const p of part) looked.add(p.shot.id);
    findings.push(...out.findings.filter((f) => byShot.has(`s${SHOT_ID.exec(f.shot.trim())?.slice(1).join("/")}`)));
  }

  // Each finding as an edit (or a picture to make again), the way the build's review does.
  const before = earlier();
  const fixes: PendingFix[] = [];
  const store = await readReviewStore(videoId);
  const shotResult = new Map<string, { result: EditExportFixOutcome["result"]; note: string }[]>();
  const note = (shot: string, result: EditExportFixOutcome["result"], words: string) =>
    shotResult.set(shot, [...(shotResult.get(shot) ?? []), { result, note: words }]);
  for (const f of findings) {
    const m = SHOT_ID.exec(f.shot.trim());
    if (!m) continue;
    const shotId = `s${m[1]}/${m[2]}`;
    const sceneIndex = Number(m[1]);
    const shotOrder = Number(m[2]);
    let op: EditOp | null = null;
    // A word: boxed through its picture.
    const word = f.fix.kind === "layer.box" ? (t.texts ?? []).find((x) => x.id === f.fix.clipId.trim()) : undefined;
    if (word) {
      const assetId = textAssetOf(sceneIndex, shotOrder, word.text);
      const clamp = (v: number) => Math.max(0, Math.min(1, v));
      if (assetId && f.fix.width > 0.01 && f.fix.height > 0.01)
        op = {
          kind: "layer.box",
          sceneIndex,
          shotOrder,
          assetId,
          box: {
            left: r2(clamp(f.fix.left)),
            top: r2(clamp(f.fix.top)),
            width: r2(clamp(f.fix.width)),
            height: r2(clamp(f.fix.height)),
          },
        };
    } else op = await opOf(f, plan, assetIdOf);
    if (!op) {
      const clip = f.fix.kind === "none" ? clipOf(f, plan) : undefined;
      const assetId = clip?.origin ? assetIdOf(clip.origin.sceneIndex, clip.origin.assetIndex) : undefined;
      if (f.fix.kind === "none" && !assetId) {
        // No picture named: not something a new picture fixes (subtitles split mid-quote, the words' rules…) —
        // kept open for whoever fixes the builder's rules (test 26/11: a subtitle break was sent to step 2).
        note(shotId, "rule", `Không sửa được bằng một lần chỉnh hay ảnh mới — lỗi của luật dựng: ${f.problem}`);
      } else if (f.fix.kind === "none") {
        // Only a new picture puts it right: to step 2, with what the new one must do differently.
        const asset = clip?.origin ? assetText(clip.origin.sceneIndex, clip.origin.assetIndex) : "";
        if (!store.pictures.some((k) => k.sceneIndex === sceneIndex && k.shotOrder === shotOrder && k.problem === f.problem))
          store.pictures.push({
            id: reviewId(videoId, sceneIndex, shotOrder, f.problem),
            sceneIndex,
            shotOrder,
            problem: f.problem,
            severity: f.severity,
            ...(assetId ? { assetId } : {}),
            ...(asset ? { asset } : {}),
            redo: true,
            answered: true,
            notedAt: new Date().toISOString(),
            picks: picksOf(sceneIndex, shotOrder, assetId),
          });
        note(shotId, "picture", `Chỉ ảnh mới sửa được: ${f.problem} — đã đưa vào danh sách ảnh cần tạo lại (bước 2).`);
      } else {
        logger.info("export fix not applied", { shot: f.shot, fix: f.fix });
        note(shotId, "failed", `AI chọn cách sửa "${f.fix.kind}" nhưng bản dựng không áp dụng được (không thấy lớp/âm đó).`);
      }
      continue;
    }
    const meet = against(op, [
      ...before,
      ...fixes.flatMap((x) => (x.op ? [{ ...x.op, id: "", createdAt: "", source: "ai-review" as const }] : [])),
    ]);
    if (meet.kind === "skip") {
      note(shotId, "fixed", "Cách sửa này đã có từ trước — dựng lại là thấy.");
      continue;
    }
    const undoOnly = meet.kind === "undo";
    const words = word && op.kind === "layer.box"
      ? `Dời chữ "${word.text.slice(0, 30)}" tới trái ${Math.round(op.box.left * 100)}%, trên ${Math.round(op.box.top * 100)}%`
      : fixWords(undoOnly ? null : op, f, undoOnly);
    fixes.push({
      id: reviewId(videoId, "export", f.shot, f.problem, opKey(op)),
      shot: f.shot,
      sceneIndex,
      shotOrder,
      problem: f.problem,
      severity: f.severity,
      fix: words,
      op: undoOnly ? null : op,
      undo: meet.kind === "undo" || meet.kind === "replace" ? [meet.id] : [],
      history: `${f.shot}: ${f.problem} → ${f.fix.kind}`,
    });
    note(shotId, "fixed", words);
  }
  if (fixes.length) applyFixes(caller, videoId, fixes);
  await writeReviewStore(videoId, store);

  // Per problem: what happened on its shot. Looked at with nothing found: not on the latest build (or misread).
  const done: string[] = [];
  for (const [shotId, list] of byShot) {
    const results = shotResult.get(shotId);
    for (const issue of list) {
      if (!looked.has(shotId)) {
        outcome(issue, "failed", "Không vẽ được khung hình của shot này để AI xem.");
        continue;
      }
      if (!results?.length) {
        outcome(issue, "notThere", "AI xem lại bản dựng hiện tại không thấy lỗi này (đọc nhầm ở video xuất, hoặc bản dựng mới đã sửa) — đã đóng.");
        done.push(issue.id);
        continue;
      }
      const best = results.find((r) => r.result === "fixed") ?? results.find((r) => r.result === "picture") ?? results[0]!;
      outcome(issue, best.result, results.map((r) => r.note).join(" · "));
      if (best.result === "fixed" || best.result === "picture") done.push(issue.id);
    }
  }
  resolveIssues(videoId, done, true);
  return { outcomes, rebuild: fixes.some((x) => x.op || x.undo.length) };
}
