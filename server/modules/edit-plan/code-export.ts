import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  HANDOVER_BLOCKED,
  type CodeMp4ExportRequest,
  type CodeMp4ExportResponse,
  type EditPlanResponse,
  type Mp4Resolution,
} from "../../../shared/edit-plan.js";
import type { Timeline } from "../../../shared/timeline.js";
import { shownTimeline } from "../../../shared/timeline.js";
import { dataDir } from "../../env.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { versionedDraftName } from "../../services/capcut/paths.js";
import { videosFolder } from "../../services/capcut/video-sync.js";
import { CAPCUT_SUPPORTED } from "../../services/capcut/support.js";
import { planInputsKey } from "./build-inputs.js";
import { ExportRefusedError } from "./capcut-export.js";
import { exportCodeFilm } from "./code-film/export.js";
import { renderTimeline } from "./code-render/render.js";
import { nextDraftVersion } from "./draft-versions.js";
import { readyNote, readyRange, skippedScenes } from "./export-gate.js";
import { buildEditedPlan, listCapcutDrafts, pullFromCapcut } from "./overrides-service.js";
import { pictureGatedRange } from "./picture-gate.js";
import type { Caller } from "./plan-setup.js";
import { handoverBlockers, listScores } from "./quality-score.js";
import { measureRenderDriftLater } from "./review/render-drift.js";
import { loadSavedPlan } from "./saved-plans.js";

/**
 * "Xuất MP4" drawn by Sunbee's own renderer (`code-render/`) instead of CapCut: the same gates and the same plan as a
 * CapCut export, the MP4 named like CapCut's exports of the video with "_code" at the end (so step 3 lists it, plays it
 * and the AI can look at it), compared with the plan afterwards like a CapCut export. CapCut is not opened. What the
 * renderer does not draw (CapCut's own animations, transitions, effects…) and hand edits still sitting in CapCut are
 * said in the answer: for those the CapCut export stays the one that shows everything.
 */

/** The short side of the picture for each quality. */
const SHORT_SIDE: Record<Mp4Resolution, number> = { "480P": 480, "720P": 720, "1080P": 1080, "2K": 1440, "4K": 2160 };

/** The file name a code render gets: a CapCut export's name with "_code" before ".mp4". */
export const CODE_EXPORT_SUFFIX = "_code";

/** Things in the Timeline only CapCut draws: counted, so the person knows what the code MP4 leaves out. */
export function capcutOnlyFeatures(timeline: Timeline): string[] {
  const count = (n: number, label: string) => (n > 0 ? [`${n} ${label}`] : []);
  const visual = timeline.visual;
  const texts = timeline.texts ?? [];
  const videoMedia = new Set(timeline.media.filter((m) => m.kind === "video").map((m) => m.id));
  return [
    ...count(visual.filter((c) => c.capcutIntro || c.capcutOutro || c.capcutCombo).length, "hiệu ứng vào/ra của hình (CapCut)"),
    ...count((timeline.transitions ?? []).length, "chuyển cảnh CapCut"),
    ...count((timeline.effects ?? []).length + visual.filter((c) => c.clipEffects?.length).length, "hiệu ứng hình CapCut"),
    ...count((timeline.filters ?? []).length + visual.filter((c) => c.filters?.length).length, "bộ lọc màu CapCut"),
    ...count(visual.filter((c) => c.mask).length, "mặt nạ"),
    ...count(visual.filter((c) => videoMedia.has(c.mediaId)).length, "đoạn video (chưa dựng bằng code)"),
    ...count(texts.filter((t) => t.capcutIntro || t.capcutOutro || t.capcutLoop || t.bubble || t.wordArt).length, "hiệu ứng chữ CapCut"),
    ...count((timeline.stickers ?? []).length, "nhãn dán CapCut"),
    ...count(timeline.audio.filter((a) => a.voiceEffects?.length).length, "hiệu ứng giọng CapCut"),
  ];
}

/** The saved plan when it is exactly this range's and nothing it was built from has changed (as the CapCut export does). */
async function savedPlanFor(caller: Caller, videoId: string, range: { fromScene: number; toScene: number }): Promise<EditPlanResponse | null> {
  const saved = await loadSavedPlan(videoId);
  if (!saved || saved.inputsKey !== planInputsKey(caller, videoId)) return null;
  const scenes = saved.plan.scenes.map((scene) => scene.sceneIndex);
  if (scenes.length === 0 || Math.min(...scenes) !== range.fromScene || Math.max(...scenes) !== range.toScene) return null;
  return saved.plan;
}

/** Hand edits in the video's newest CapCut project not pulled into Sunbee yet: how many, and how many Sunbee cannot take. */
async function capcutHandEdits(videoId: string): Promise<{ folderName: string; pending: number; unsupported: number } | null> {
  try {
    const [newest] = await listCapcutDrafts(videoId);
    if (!newest?.savedAt) return null;
    const pulled = await pullFromCapcut(videoId, newest.folderName);
    if (pulled.changes.length === 0) return null;
    return { folderName: newest.folderName, pending: pulled.changes.length, unsupported: pulled.changes.filter((c) => !c.supported).length };
  } catch {
    return null;
  }
}

/** One code render at a time: they use every core. */
let queue: Promise<unknown> = Promise.resolve();

export function exportCodeMp4(caller: Caller, videoId: string, request: Omit<CodeMp4ExportRequest, "videoId">): Promise<CodeMp4ExportResponse> {
  const run = queue.then(() => exportNow(caller, videoId, request));
  queue = run.catch(() => undefined);
  return run;
}

async function exportNow(caller: Caller, videoId: string, request: Omit<CodeMp4ExportRequest, "videoId">): Promise<CodeMp4ExportResponse> {
  const { fromScene, toScene, mp4Resolution, force } = request;
  // A code video's film is drawn already: only its sound is mixed again (and its words drawn in, when asked).
  if (getVideo(caller.id, caller.role === "admin", videoId)?.videoFormat === "code") return exportCodeFilm(caller, videoId, request.burnSubtitles === true);
  // The same handover gate as a CapCut export.
  if (!force) {
    const [current, previous] = listScores(videoId, 2);
    const blockers = current ? handoverBlockers(current, previous) : [];
    if (blockers.length) throw new ExportRefusedError(`${HANDOVER_BLOCKED}${blockers.join(" ")}`, blockers);
  }
  const gated = pictureGatedRange(caller, videoId, { fromScene, toScene });
  const fromSaved = await savedPlanFor(caller, videoId, gated.range);
  const asked = fromSaved ?? (await buildEditedPlan(caller, videoId, gated.range));
  const range = readyRange(asked);
  if (!range) throw new ExportRefusedError("Chưa có cảnh nào sẵn sàng để xuất: cần hình cho mọi shot (bước Tài nguyên).");
  const note = readyNote(asked, range);
  const plan = skippedScenes(asked, range).length > 0 ? await buildEditedPlan(caller, videoId, range) : asked;
  // The video's subtitle switch: what's drawn and compared leaves them out, the saved plan keeps them.
  const timeline = shownTimeline(plan.timeline, getVideo(caller.id, caller.role === "admin", videoId)?.subtitlesOff);

  // Named like the CapCut export this build would be ("V7_canh1-5_<video>"), with "_code": listed beside them.
  const version = await nextDraftVersion(videoId);
  const name = `${versionedDraftName(timeline.name, version, { from: range.fromScene, to: range.toScene })}${CODE_EXPORT_SUFFIX}.mp4`;
  const folder = videosFolder();
  await mkdir(folder, { recursive: true });
  const short = Math.min(timeline.canvas.width, timeline.canvas.height);
  const scale = SHORT_SIDE[mp4Resolution ?? "1080P"] / short;

  const result = await renderTimeline(timeline, {
    outFile: join(folder, name),
    cacheDir: join(dataDir(), "cache", "code-render", videoId.replace(/[^\w-]/g, "")),
    scale,
  });
  measureRenderDriftLater(videoId, { ...plan, timeline }, result.file);

  const leftOut = capcutOnlyFeatures(timeline);
  const hand = CAPCUT_SUPPORTED ? await capcutHandEdits(videoId) : null;
  const notes = [
    note,
    leftOut.length ? `Bản dựng bằng code chưa có: ${leftOut.join(", ")}${CAPCUT_SUPPORTED ? " — xuất bằng CapCut để có đủ" : ""}.` : "",
    hand
      ? hand.unsupported > 0
        ? `CapCut (${hand.folderName}) còn ${hand.pending} chỉnh tay chưa kéo về, ${hand.unsupported} trong đó Sunbee không đọc được: bản này không có chúng — với video này hãy xuất bằng CapCut.`
        : `CapCut (${hand.folderName}) còn ${hand.pending} chỉnh tay chưa kéo về Sunbee: kéo về ở bước 3 rồi xuất lại để bản code có chúng.`
      : "",
  ].filter(Boolean);
  return {
    file: result.file,
    name,
    durationMs: Math.round((result.frames / timeline.canvas.fps) * 1000),
    width: result.width,
    height: result.height,
    encoder: result.encoder,
    parts: result.parts,
    seconds: Math.round(result.seconds * 10) / 10,
    capcutOnly: leftOut,
    warnings: plan.warnings,
    ...(notes.length ? { note: notes.join(" ") } : {}),
  };
}
