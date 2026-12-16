import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { HANDOVER_BLOCKED, type CapcutExportRequest, type CapcutExportResponse, type EditPlanResponse } from "../../../shared/edit-plan.js";
import { shownTimeline } from "../../../shared/timeline.js";
import { versionedDraftName } from "../../services/capcut/paths.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { writeCapcutDraft } from "../../services/capcut/writer.js";
import { planInputsKey } from "./build-inputs.js";
import { openDraftInCapcut, type CapcutOpenResult } from "./capcut-launch.js";
import { nextDraftVersion, recordDraftVersion, removeOlderDrafts } from "./draft-versions.js";
import { readyNote, readyRange, skippedScenes } from "./export-gate.js";
import { buildEditedPlan } from "./overrides-service.js";
import { pictureGatedRange } from "./picture-gate.js";
import type { Caller } from "./plan-setup.js";
import { QA_REPORT_FILE, qaReportMarkdown } from "./qa-report.js";
import { handoverBlockers, listScores } from "./quality-score.js";
import { measureRenderDriftLater } from "./review/render-drift.js";
import { loadSavedPlan, savePlan } from "./saved-plans.js";

/** An export that must not happen as asked (answered 409): the handover gate, or no scene ready yet. */
export class ExportRefusedError extends Error {
  blockers: string[];
  constructor(message: string, blockers: string[] = []) {
    super(message);
    this.blockers = blockers;
  }
}

/**
 * The saved plan, when it is the plan of exactly these scenes and what it was built from is as it was (same fingerprint):
 * then it IS what a build now would give, so the export can use it. Null: build.
 */
async function savedPlanFor(caller: Caller, videoId: string, range: { fromScene: number; toScene: number }): Promise<EditPlanResponse | null> {
  const saved = await loadSavedPlan(videoId);
  if (!saved || saved.inputsKey !== planInputsKey(caller, videoId)) return null;
  const scenes = saved.plan.scenes.map((scene) => scene.sceneIndex);
  if (scenes.length === 0 || Math.min(...scenes) !== range.fromScene || Math.max(...scenes) !== range.toScene) return null;
  return saved.plan;
}

/**
 * Writes the video's plan as a new CapCut project (every format: the format's builder made the timeline), the video's
 * next version, opened — and exported to MP4 — in CapCut when asked. Throws `ExportRefusedError` /
 * `PicturesNotReadyError` for what the person must fix first.
 */
export async function exportToCapcut(caller: Caller, videoId: string, request: Omit<CapcutExportRequest, "videoId">): Promise<CapcutExportResponse> {
  const { fromScene, toScene, restartCapcut: restart, renderMp4, mp4Resolution, force } = request;
  // The gate before handing a build over (plan "tối ưu quy trình", giai đoạn 6): a build worse than the last, with an
  // edit error left or rules fighting without an order, is not exported unless the person says so.
  if (!force) {
    const [current, previous] = listScores(videoId, 2);
    const blockers = current ? handoverBlockers(current, previous) : [];
    if (blockers.length) throw new ExportRefusedError(`${HANDOVER_BLOCKED}${blockers.join(" ")}`, blockers);
  }
  // Made in order: never past the unbroken run of scenes with all their pictures (a code video: its film).
  const gated = pictureGatedRange(caller, videoId, { fromScene, toScene });
  // The plan just built for these very scenes, when nothing it was made from has changed since: written as it is,
  // not built a second time (the build itself is most of the work).
  const fromSaved = await savedPlanFor(caller, videoId, gated.range);
  const asked = fromSaved ?? (await buildEditedPlan(caller, videoId, gated.range));
  // Scenes with a picture for every shot become a CapCut project (voiced or not): the first run of them.
  const range = readyRange(asked);
  if (!range) throw new ExportRefusedError("Chưa có cảnh nào sẵn sàng để xuất: cần hình cho mọi shot (bước Tài nguyên).");
  const note = readyNote(asked, range);
  const plan = skippedScenes(asked, range).length > 0 ? await buildEditedPlan(caller, videoId, range) : asked;
  // Each export is the video's next version, named so CapCut's list shows it: "V3_canh1-5_<video>".
  const version = await nextDraftVersion(videoId);
  // The video's subtitle switch: what's written and compared leaves them out, the saved plan keeps them.
  const timeline = shownTimeline(plan.timeline, getVideo(caller.id, caller.role === "admin", videoId)?.subtitlesOff);
  const draft = await writeCapcutDraft(timeline, {
    folderName: versionedDraftName(plan.timeline.name, version, { from: range.fromScene, to: range.toScene }),
  });
  await recordDraftVersion(videoId, version);
  // The saved build now has its CapCut draft: opening the step again exports nothing until something changes.
  if (fromSaved && plan === asked) {
    const saved = await loadSavedPlan(videoId);
    if (saved && saved.inputsKey === planInputsKey(caller, videoId)) await savePlan(videoId, { ...saved, exportedKey: saved.inputsKey });
  }
  // The QA report goes into the new project folder (CapCut ignores it).
  await writeFile(join(draft.folderPath, QA_REPORT_FILE), qaReportMarkdown(plan, { folderName: draft.folderName, builtAt: new Date() }));
  // The older versions of this video go (one project per video in CapCut), but never one with hand changes not
  // pulled in yet.
  const cleanup = await removeOlderDrafts(videoId, draft.folderName);
  // The new draft opened in CapCut (in the background) — and exported to MP4 when asked — only when no older project
  // of this video is left with changes not read back yet (opening it closes the project open in CapCut).
  const opened: { note: string; mp4?: CapcutOpenResult["mp4"] } =
    restart === true || renderMp4 === true
      ? cleanup.kept.length > 0
        ? { note: "Không mở bản nháp trong CapCut: còn bản cũ có chỉnh tay chưa kéo về Sunbee." }
        : await openDraftInCapcut(draft.folderPath, draft.folderName, {
            exportMp4: renderMp4 === true,
            expectedMs: draft.durationMs,
            ...(mp4Resolution ? { resolution: mp4Resolution } : {}),
          })
      : { note: "" };
  // The MP4 CapCut made, compared with the plan shot by shot (no AI): kept with this build's score.
  if (opened.mp4) measureRenderDriftLater(videoId, { ...plan, timeline }, opened.mp4.file);
  const notes = [
    note,
    opened.note,
    cleanup.removed.length ? `Đã xoá ${cleanup.removed.length} bản cũ của video này trong CapCut.` : "",
    cleanup.kept.length
      ? `Giữ lại ${cleanup.kept.join(", ")}: có chỉnh tay trong CapCut chưa kéo về Sunbee (hoặc CapCut đang mở dự án đó) — kéo về ở bước 3 rồi lần xuất sau sẽ xoá.`
      : "",
  ].filter(Boolean);
  return {
    folderName: draft.folderName,
    folderPath: draft.folderPath,
    durationMs: draft.durationMs,
    warnings: plan.warnings,
    ...(notes.length ? { note: notes.join(" ") } : {}),
    ...(opened.mp4 ? { mp4: opened.mp4 } : {}),
  };
}
