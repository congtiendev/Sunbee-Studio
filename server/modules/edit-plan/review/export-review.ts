import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import type {
  EditPlanResponse,
  EditReviewExportResponse,
} from "../../../../shared/edit-plan.js";
import { filmFaultsOf, filmScore, type FilmCriterion } from "../../../../shared/film-standard.js";
import { VIDEO_GENRE_WORDS } from "../../../../shared/video-format.js";
import { dataDir } from "../../../env.js";
import {
  hasProviderKey,
  runTask,
  taskContextFor,
} from "../../../services/ai/task.js";
import { loadPlanSetup, type Caller } from "../plan-setup.js";
import { approvedScenesOf, BUILD_RULES_VERSION } from "../build-inputs.js";
import { VOICE_TARGET_LUFS } from "../audio-levels.js";
import { loadSavedPlan } from "../saved-plans.js";
import { editSkillRules } from "../../script/edit-skill-rules.js";
import {
  reviewExportTask,
  type ExportFinding,
  type ExportTile,
} from "../tasks/review-export.js";
import { findExport, exportSlug } from "./export-files.js";
import { beginLiveExportLook, type LiveExportLook } from "./export-review-live.js";
import {
  audioFacts,
  HOT_PEAK_DB,
  probeDuration,
  TILES_PER_SHEET,
  writeFrame,
  writeSheet,
} from "./export-media.js";
import { rulesAt } from "./fix-check.js";
import {
  issuesHandledByUser,
  resolveExportIssuesExcept,
  upsertIssue,
  type NewIssue,
} from "./issues-repo.js";
import { observedProblems } from "./observations.js";
import { shotsOf } from "./review-loop.js";
import { reviewId } from "./review-store.js";
import {
  clockLabel,
  exportSampleTimes,
  movingWindows,
  secOfLabel,
  settledMs,
  shotAt,
} from "./sampling.js";

/**
 * The AI's look at a video exported from CapCut (user 23/11/2026: "AI xem video đã xuất"): the same eyes as the
 * review inside the build — what each person sits or stands on, read by code from the AI's observations — on the
 * REAL video, which also shows what a still frame cannot: a number that changes between frames of one picture, a
 * crop that cuts the title off, subtitles over the words in a picture. The sound is measured by ffmpeg (silences,
 * loudness), not guessed. It changes nothing in the video: what it finds goes to the box of problems, matched to
 * scene and shot by time from the saved build.
 */

/** Pictures (4 frames each) per AI call. */
const SHEETS_PER_CALL = 6;
/** Silences shorter than this are breaths between lines, not holes; the last stretch of the video is let be. */
const SILENCE_ISSUE_SEC = 1.5;
const TAIL_SEC = 1.0;
/** Loudness further than this from the target (the voice's, `VOICE_TARGET_LUFS`) is a problem. */
const LOUDNESS_TARGET = VOICE_TARGET_LUFS;
const LOUDNESS_OFF = 4;
/** Two problems this close in time on the same shot are one. */
const SAME_SPOT_SEC = 1.6;

const running = new Set<string>();

export async function reviewExport(
  caller: Caller,
  videoId: string,
  fileName: string,
): Promise<Omit<EditReviewExportResponse, "box">> {
  if (running.has(videoId))
    throw new Error(
      "AI đang xem một video đã xuất của video này — đợi xong rồi bấm lại.",
    );
  running.add(videoId);
  const live = beginLiveExportLook(videoId, fileName);
  try {
    return await look(caller, videoId, fileName, live);
  } finally {
    live.finish();
    running.delete(videoId);
  }
}

const dataUrl = async (file: string) =>
  `data:image/jpeg;base64,${(await readFile(file)).toString("base64")}`;

async function look(
  caller: Caller,
  videoId: string,
  fileName: string,
  live: LiveExportLook,
): Promise<Omit<EditReviewExportResponse, "box">> {
  const ctx = taskContextFor(caller.id);
  if (!hasProviderKey(ctx, "claude"))
    throw new Error("Chưa có API key Claude nên AI chưa xem được video.");
  const saved = await loadSavedPlan(videoId);
  if (!saved)
    throw new Error(
      "Chưa có bản dựng đã lưu — dựng ở bước 3 trước, rồi xuất CapCut.",
    );
  const plan: EditPlanResponse = saved.plan;
  const file = await findExport(exportSlug(plan.timeline.name), fileName);
  if (!file)
    throw new Error(
      "Không thấy video đã xuất đó (chỉ xem được file V<n>_… của video này trong thư mục videos/ hoặc CapCut).",
    );
  const durationSec = await probeDuration(file.path);
  if (!durationSec) throw new Error("Không đọc được video đã xuất (ffprobe).");

  // The shots of the saved build, by time: what the exported video is matched against.
  const shots = shotsOf(plan).map((g) => ({
    id: `s${g.sceneIndex}/${g.shotOrder}`,
    startMs: g.startMs,
    endMs: g.endMs,
    sceneIndex: g.sceneIndex,
    shotOrder: g.shotOrder,
  }));
  // Each frame at a moment when nothing is mid-animation (a word half typed or a picture half in reads as a fault).
  const moving = movingWindows(plan.timeline);
  // Approved scenes (unchanged since) are not looked at again (user 26/11/2026: "cảnh nào đã duyệt thì không quét lại
  // lỗi") — no frames of theirs go to the AI, and no silence of theirs is raised.
  const approved = approvedScenesOf(caller, videoId);
  const times = exportSampleTimes(
    shots.filter((s) => !approved.has(s.sceneIndex)),
    durationSec,
  ).map((t) => {
    const shot = shots.find((s) => s.id === t.shot);
    return shot
      ? { ...t, sec: Math.round(settledMs(moving, t.sec * 1000, shot.startMs, shot.endMs) / 100) / 10 }
      : t;
  });
  if (times.length === 0)
    throw new Error(
      approved.size > 0
        ? "Mọi cảnh của bản dựng đã duyệt — không còn cảnh nào để AI xem."
        : "Bản dựng đã lưu không có shot nào để đối chiếu.",
    );
  const said = (sec: number) =>
    plan.timeline.subtitles
      .filter(
        (s) => s.startMs <= sec * 1000 && sec * 1000 < s.startMs + s.durationMs,
      )
      .map((s) => s.text)
      .join(" ");

  // The frames, four to a picture, each captioned with its time and shot.
  const dir = join(
    dataDir(),
    "cache",
    "review-export",
    videoId.replace(/[^\w-]/g, ""),
  );
  await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  live.frames(Math.ceil(times.length / TILES_PER_SHEET));
  const sheets: { image: string; tiles: ExportTile[] }[] = [];
  for (let from = 0; from < times.length; from += TILES_PER_SHEET) {
    const chunk = times.slice(from, from + TILES_PER_SHEET);
    const tiles = chunk.map((t) => ({
      label: `${clockLabel(t.sec)} · ${t.shot}`,
      said: said(t.sec),
    }));
    const out = join(dir, `sheet${from / TILES_PER_SHEET}.jpg`);
    if (
      await writeSheet(
        file.path,
        chunk.map((t, i) => ({ sec: t.sec, caption: tiles[i]!.label })),
        out,
      )
    ) {
      sheets.push({ image: await dataUrl(out), tiles });
      live.sheet(from / TILES_PER_SHEET, tiles.map((tile) => tile.label));
    }
  }
  if (sheets.length === 0)
    throw new Error("Không tách được khung hình nào từ video (ffmpeg).");
  live.sound();
  const audio = await audioFacts(file.path, durationSec);
  live.measured(audio.loudnessLufs, audio.silences.length);
  live.calls(SHEETS_PER_CALL);

  const { video } = loadPlanSetup(caller, videoId);
  // What the user already marked done or skipped: the AI is told not to raise it again (user 26/11/2026).
  const handled = issuesHandledByUser(videoId)
    .filter((h) => h.sceneIndex === undefined || !approved.has(h.sceneIndex))
    .map((h) => `${h.sceneIndex !== undefined ? `s${h.sceneIndex}/${h.shotOrder ?? 1}` : "cả video"}: ${h.problem}`);
  const findings: ExportFinding[] = [];
  const observations = [];
  /** Faults seen in the MP4 per "chuẩn phim" criterion (the AI's findings, the sound measured). */
  const viewer: Partial<Record<FilmCriterion, number>> = {};
  const count = (key: FilmCriterion) => (viewer[key] = (viewer[key] ?? 0) + 1);
  for (let i = 0; i < sheets.length; i += SHEETS_PER_CALL) {
    live.callStarted(i / SHEETS_PER_CALL);
    const out = await runTask(
      reviewExportTask,
      {
        sheets: sheets.slice(i, i + SHEETS_PER_CALL),
        videoGenre: video.videoGenre
          ? VIDEO_GENRE_WORDS[video.videoGenre]
          : undefined,
        durationSec,
        audio,
        ...(handled.length ? { handled } : {}),
        ...(video.videoFormat === "image" ? { skillRules: editSkillRules("review") ?? undefined } : {}),
        provider: "claude",
      },
      ctx,
    );
    findings.push(...out.findings);
    observations.push(...out.observations);
    live.callDone(i / SHEETS_PER_CALL, out.findings.length);
  }
  live.saving();

  // What was seen: the AI's findings, and the errors the code reads from its observations when no finding says so.
  for (const f of findings) if (f.criterion && f.criterion !== "none") count(f.criterion);
  const seen: { at: number; problem: string }[] = findings.map((f) => ({
    at: f.at,
    problem: f.problem,
  }));
  for (const x of observedProblems(observations)) {
    const at = secOfLabel(x.shot);
    if (at === null) continue;
    const here = shotAt(shots, at)?.id;
    if (
      seen.some(
        (s) =>
          shotAt(shots, s.at)?.id === here ||
          Math.abs(s.at - at) <= SAME_SPOT_SEC,
      )
    )
      continue;
    seen.push({ at, problem: x.problem });
  }

  const issues: NewIssue[] = [];
  const add = (at: number, problem: string, tried: string, key: string) => {
    const shot = shotAt(shots, at);
    issues.push({
      key,
      kind: "export",
      ...(shot
        ? { sceneIndex: shot.sceneIndex, shotOrder: shot.shotOrder }
        : {}),
      problem,
      tried,
      rules: shot
        ? rulesAt(plan.diagnostics, shot.sceneIndex, shot.shotOrder)
        : [],
    });
    return shot;
  };
  const at = (sec: number) => `giây ${sec.toFixed(1)}`;
  for (const s of seen) {
    const shot = shotAt(shots, s.at);
    add(
      s.at,
      s.problem,
      `AI xem video đã xuất ${file.name} (${durationSec.toFixed(0)} s) và thấy lỗi ở ${at(s.at)}.`,
      `export|${shot?.id ?? `t${Math.round(s.at)}`}|${s.problem.slice(0, 50)}`,
    );
  }
  // The sound, measured: long silences (not the tail) and a loudness far from the target.
  for (const q of audio.silences) {
    if (
      q.toSec - q.fromSec < SILENCE_ISSUE_SEC ||
      q.fromSec > durationSec - TAIL_SEC
    )
      continue;
    const quietShot = shotAt(shots, q.fromSec + 0.1);
    if (quietShot && approved.has(quietShot.sceneIndex)) continue;
    count("sound");
    add(
      q.fromSec + 0.1,
      `Im lặng ${(q.toSec - q.fromSec).toFixed(1)} s (${at(q.fromSec)}–${q.toSec.toFixed(1)}): không lời, không âm.`,
      `Máy đo âm thanh của ${file.name}.`,
      `export|audio-silence|${Math.round(q.fromSec)}`,
    );
  }
  if (
    audio.loudnessLufs !== undefined &&
    Math.abs(audio.loudnessLufs - LOUDNESS_TARGET) > LOUDNESS_OFF
  ) {
    count("sound");
    add(
      0,
      `Độ to tổng ${audio.loudnessLufs.toFixed(1)} LUFS, lệch xa đích ${LOUDNESS_TARGET} LUFS.`,
      `Máy đo âm thanh của ${file.name}.`,
      "export|audio-loudness",
    );
  }

  // RULE (V37 review, 28/11/2026: true peak −0.04 dBTP, the loudest at 02:38.87, though the plan's own mix check passed):
  // the exported file itself is measured — each spot above the house ceiling is a problem with the sounds playing there
  // (CapCut's render can run hotter than the plan's mix).
  if (audio.truePeakDb !== undefined && audio.truePeakDb > HOT_PEAK_DB && audio.hot?.length) {
    const spots: { atSec: number; peakDb: number }[] = [];
    for (const h of [...audio.hot].sort((a, b) => a.atSec - b.atSec)) {
      const last = spots.at(-1);
      if (last && h.atSec - last.atSec < 1) last.peakDb = Math.max(last.peakDb, h.peakDb);
      else spots.push({ ...h });
    }
    const nameOf = (mediaId: string) =>
      (plan.timeline.media.find((m) => m.id === mediaId)?.path ?? mediaId).split(/[\\/]/).at(-1)!.replace(/\.[^.]+$/, "");
    count("sound");
    for (const spot of spots.sort((a, b) => b.peakDb - a.peakDb).slice(0, 4)) {
      const ms = spot.atSec * 1000;
      const playing = plan.timeline.audio
        .filter((c) => c.role !== "voice" && c.startMs <= ms + 100 && ms - 100 <= c.startMs + c.durationMs)
        .map((c) => `${c.role} “${nameOf(c.mediaId)}”`);
      add(
        spot.atSec,
        `Âm sát trần ${spot.peakDb.toFixed(1)} dBFS ở ${at(spot.atSec)} (true peak cả video ${audio.truePeakDb.toFixed(1)} dBTP, trần ${HOT_PEAK_DB} dBTP)${playing.length ? ` — đang phát: ${playing.join(", ")}; hạ âm đó` : ""}.`,
        `Máy đo âm thanh của ${file.name}.`,
        `export|audio-peak|${Math.round(spot.atSec)}`,
      );
    }
  }

  // Each problem with the frame where it is seen; the latest export's problems replace the earlier ones'.
  const unique = [...new Map(issues.map((i) => [i.key, i])).values()];
  const frameAt = new Map<string, number>();
  for (const s of seen)
    frameAt.set(
      `export|${shotAt(shots, s.at)?.id ?? `t${Math.round(s.at)}`}|${s.problem.slice(0, 50)}`,
      s.at,
    );
  for (const q of audio.silences)
    frameAt.set(
      `export|audio-silence|${Math.round(q.fromSec)}`,
      q.fromSec + 0.1,
    );
  for (const issue of unique) {
    const sec = frameAt.get(issue.key);
    if (sec === undefined) continue;
    const out = join(dir, "issues", `${reviewId(issue.key)}.jpg`);
    if (await writeFrame(file.path, sec, out)) issue.framePath = out;
  }
  resolveExportIssuesExcept(
    videoId,
    unique.map((i) => i.key),
  );
  for (const issue of unique)
    upsertIssue(caller.id, videoId, issue, BUILD_RULES_VERSION);

  return {
    name: file.name,
    durationSec,
    framesRead: times.length,
    found: unique.length,
    ...(audio.loudnessLufs !== undefined
      ? { loudnessLufs: audio.loudnessLufs }
      : {}),
    silences: audio.silences,
    standard: filmScore(filmFaultsOf(plan.diagnostics), viewer),
    planNewer: Boolean(
      plan.builtAt &&
      new Date(plan.builtAt).getTime() > new Date(file.modifiedAt).getTime(),
    ),
  };
}
