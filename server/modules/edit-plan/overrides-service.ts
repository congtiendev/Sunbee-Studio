import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { basename, extname, join, resolve, sep } from "node:path";
import type { CapcutDraftInfo, EditOp, PullResponse, SoundAnchor, StoredEditOp } from "../../../shared/edit-overrides.js";
import type { EditPlanResponse } from "../../../shared/edit-plan.js";
import type { OverlayLook } from "../../../shared/film-overlays.js";
import { dataDir, isInsideDir } from "../../env.js";
import { defaultCapcutDraftsRoot } from "../../services/capcut/paths.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { draftSavedAt, readDraft } from "../../services/capcut/reader.js";
import { SYNC_FILE, parseSnapshot } from "../../services/capcut/sync.js";
import { getFileForUser, saveFile } from "../../services/storage/files.js";
import { findSystemSound, systemSoundPath } from "../assets/sound-effects/system-catalog.js";
import { applyEdits } from "./apply-edits.js";
import { filmSoundChecks } from "./code-film/checks.js";
import { integratedLufs } from "./music-bed.js";
import { buildEditPlan, recheckFormat } from "./build-plan.js";
import { checkMix, type Diag } from "./finish-plan.js";
import { getVideo } from "../../services/db/videos-repo.js";
import { DEFAULT_VIDEO_FORMAT } from "../../../shared/video-format.js";
import type { SceneRange } from "./build-timeline.js";
import { diffDraft } from "./pull-changes.js";
import { addEditOps, listEditOps } from "./overrides-repo.js";

type Caller = { id: string; role: "user" | "admin" };

/** Checks run again on a timeline changed by hand (their old results describe the build before the edits). */
const RECHECKED = /^(?:AUD_MIX_|VIS_TOO_|GEO_(?:OFF_FRAME|LOW_BUST|HUGE_ITEM|SIZE_JUMP|COVERS_FRAME|TEXT_ON_SUBTITLE|SPARSE_ITEMS))/;

/**
 * The plan as built from the script, with the video's saved hand edits put on top. When edits were applied,
 * the whole mix and the picture pace are measured again on the edited timeline (reporting only: a sound
 * turned up by hand isn't turned back down); the layout and text checks still describe the build.
 */
export async function buildEditedPlan(caller: Caller, videoId: string, range: SceneRange = {}): Promise<EditPlanResponse> {
  const plan = await buildEditPlan(caller, videoId, range);
  const ops = listEditOps(videoId);
  // A film drawn outside the app is checked here, on the timeline as it is now (a sound moved by hand clears its fault).
  const checked = (p: EditPlanResponse): EditPlanResponse => (p.codeFilm ? { ...p, diagnostics: [...p.diagnostics, ...filmSoundChecks(p.timeline)] } : p);
  if (ops.length === 0) return checked(plan);
  const { timeline, report } = applyEdits(plan.timeline, ops);
  const edits = { ...report, total: ops.length };
  // A film drawn by code plays at the film's own levels: nothing is measured again or turned down after a hand edit.
  if (report.applied === 0 || plan.codeFilm) return checked({ ...plan, timeline, edits });
  const closing = plan.diagnostics.filter((d) => d.ruleId === "QA_EXPORT_UNVERIFIED");
  const diagnostics = plan.diagnostics.filter((d) => !RECHECKED.test(d.ruleId) && d.ruleId !== "QA_EXPORT_UNVERIFIED");
  const diag: Diag = (d) => diagnostics.push({ autoFixed: false, ...d });
  // (Effects running hot are still turned down when no edit set a sound's level by hand — the AI review's picture fixes
  // don't touch the sound; V33, 28/11/2026: the mix peaked at -0.1 dB because the fix was off after any edit.)
  const soundByHand = ops.some((op) => op.kind === "sfx.volume" || op.kind === "sfx.add" || op.kind.startsWith("music."));
  if (timeline.audio.length > 1 && timeline.durationMs > 0) await checkMix(timeline.audio, timeline.media, timeline.durationMs, diag, !soundByHand);
  const format = getVideo(caller.id, caller.role === "admin", videoId)?.videoFormat ?? DEFAULT_VIDEO_FORMAT;
  recheckFormat(format, timeline, diag);
  diag({
    ruleId: "QA_AFTER_EDITS",
    severity: "info",
    message: `Đã áp ${report.applied} chỉnh tay: bản trộn, nhịp hình và khung hình (GEO_*) được đo lại trên bản đã chỉnh. Vị trí/cỡ lớp kéo tay trong CapCut chưa được đọc về, nên kiểm khung hình vẫn theo vị trí của bản dựng.`,
    owner: "builder",
  });
  return { ...plan, timeline, edits, diagnostics: [...diagnostics, ...closing] };
}

// ---------- reading a CapCut project back ----------

/** The folder of a draft, only when `folderName` is a plain folder name inside CapCut's draft store. */
function draftFolder(folderName: string): string {
  const root = defaultCapcutDraftsRoot();
  if (!root || !existsSync(root)) throw new Error("Không tìm thấy thư mục dự án của CapCut.");
  if (!folderName || folderName !== basename(folderName) || folderName.startsWith(".")) throw new Error("Tên dự án CapCut không hợp lệ.");
  const folder = resolve(root, folderName);
  if (!folder.startsWith(resolve(root) + sep)) throw new Error("Tên dự án CapCut không hợp lệ.");
  return folder;
}

/** The CapCut projects Sunbee wrote for this video, newest first. */
export async function listCapcutDrafts(videoId: string): Promise<CapcutDraftInfo[]> {
  const root = defaultCapcutDraftsRoot();
  if (!root || !existsSync(root)) return [];
  const out: CapcutDraftInfo[] = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    // (Any project Sunbee wrote carries its sync record — named "sunbee_…" before, "V3_canh1-5_…" now.)
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const sync = await readFile(join(root, entry.name, SYNC_FILE), "utf8").catch(() => null);
    const snapshot = sync ? parseSnapshot(sync) : null;
    if (!snapshot || snapshot.videoId !== videoId) continue;
    const saved = await draftSavedAt(join(root, entry.name));
    out.push({ folderName: entry.name, createdAt: snapshot.createdAt, savedAt: saved ? saved.toISOString() : null });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** What a person changed in one of this video's CapCut projects. */
export async function pullFromCapcut(videoId: string, folderName: string): Promise<PullResponse> {
  const folder = draftFolder(folderName);
  const sync = await readFile(join(folder, SYNC_FILE), "utf8").catch(() => null);
  const snapshot = sync ? parseSnapshot(sync) : null;
  if (!snapshot) throw new Error("Dự án này không do bản Sunbee mới ghi (thiếu sunbee-sync.json): dựng lại bản mới rồi sửa trong CapCut.");
  if (snapshot.videoId !== videoId) throw new Error("Dự án CapCut này thuộc video khác.");
  const draft = await readDraft(folder);
  if (!draft) throw new Error("Dự án này chưa được mở trong CapCut nên chưa có gì để lấy về.");
  return { folderName, savedAt: draft.savedAt.toISOString(), changes: diffDraft(snapshot, draft) };
}

// ---------- operations from the client ----------

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length < 2000;
const isAnchor = (v: unknown): v is SoundAnchor => {
  const a = v as SoundAnchor | null;
  return !!a && str(a.cueId) && num(a.offsetMs);
};
/** Absent, or a time of 0 ms or more (a fade, a start in a file). */
const optMs = (v: unknown): boolean => v === undefined || (num(v) && v >= 0 && v < 3_600_000);
const isTarget = (v: unknown): boolean => {
  const t = v as { path?: unknown; anchor?: unknown } | null;
  return !!t && str(t.path) && isAnchor(t.anchor);
};

/** An overlay's look from the client, every field a finite number (null: not one). */
function lookFrom(v: unknown): OverlayLook | null {
  const l = v as Record<string, unknown> | null;
  if (!l || typeof l !== "object") return null;
  const keys = ["startMs", "durationMs", "x", "y", "scale", "fadeInMs", "fadeOutMs"] as const;
  if (!keys.every((k) => num(l[k]))) return null;
  const look = Object.fromEntries(keys.map((k) => [k, l[k] as number])) as unknown as OverlayLook;
  return look.durationMs > 0 && look.scale > 0 && look.startMs >= 0 ? look : null;
}

/** Operations from the request body, checked field by field (never trust the client); throws on anything else. */
export function parseOps(value: unknown): EditOp[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 500) throw new Error("Danh sách chỉnh sửa không hợp lệ.");
  return value.map((raw): EditOp => {
    const op = raw as Record<string, unknown> | null;
    const bad = () => new Error(`Chỉnh sửa không hợp lệ: ${String(op?.kind)}`);
    if (!op || typeof op !== "object") throw bad();
    switch (op.kind) {
      case "sfx.add": {
        const sound = op.sound as { path?: unknown; name?: unknown; durationMs?: unknown } | null;
        if (!sound || !str(sound.path) || !str(sound.name) || !num(sound.durationMs) || !isAnchor(op.anchor) || !num(op.volume)) throw bad();
        if (op.durationMs !== undefined && !(num(op.durationMs) && op.durationMs > 0)) throw bad();
        if (!optMs(op.sourceStartMs) || !optMs(op.fadeInMs) || !optMs(op.fadeOutMs)) throw bad();
        return {
          kind: "sfx.add",
          sound: { path: sound.path, name: sound.name, durationMs: sound.durationMs },
          anchor: op.anchor as SoundAnchor,
          volume: op.volume,
          ...(op.ambience === true ? { ambience: true } : {}),
          ...(op.durationMs !== undefined ? { durationMs: op.durationMs as number } : {}),
          ...(op.sourceStartMs ? { sourceStartMs: op.sourceStartMs as number } : {}),
          ...(op.fadeInMs !== undefined ? { fadeInMs: op.fadeInMs as number } : {}),
          ...(op.fadeOutMs !== undefined ? { fadeOutMs: op.fadeOutMs as number } : {}),
          ...(op.music === true ? { music: true } : {}),
          ...(op.loop === true ? { loop: true } : {}),
          ...(op.leveled === true && op.music === true ? { leveled: true } : {}),
        };
      }
      case "sfx.remove":
        if (!isTarget(op.target)) throw bad();
        return { kind: "sfx.remove", target: op.target as never };
      case "sfx.move":
        if (!isTarget(op.target) || !isAnchor(op.anchor) || (op.durationMs !== undefined && !(num(op.durationMs) && op.durationMs > 0))) throw bad();
        if (op.sourceDeltaMs !== undefined && !num(op.sourceDeltaMs)) throw bad();
        return {
          kind: "sfx.move",
          target: op.target as never,
          anchor: op.anchor as SoundAnchor,
          ...(op.durationMs !== undefined ? { durationMs: op.durationMs as number } : {}),
          ...(op.sourceDeltaMs ? { sourceDeltaMs: op.sourceDeltaMs as number } : {}),
        };
      case "sfx.volume":
        if (!isTarget(op.target) || !num(op.volume) || !optMs(op.fadeInMs) || !optMs(op.fadeOutMs) || (op.loop !== undefined && typeof op.loop !== "boolean")) throw bad();
        return {
          kind: "sfx.volume",
          target: op.target as never,
          volume: op.volume,
          ...(op.fadeInMs !== undefined ? { fadeInMs: op.fadeInMs as number } : {}),
          ...(op.fadeOutMs !== undefined ? { fadeOutMs: op.fadeOutMs as number } : {}),
          ...(op.loop !== undefined ? { loop: op.loop as boolean } : {}),
        };
      case "music.set": {
        const sound = op.sound as { path?: unknown; name?: unknown; durationMs?: unknown } | undefined;
        if (sound !== undefined && (!sound || !str(sound.path) || !str(sound.name) || !num(sound.durationMs))) throw bad();
        if ((op.volume !== undefined && !num(op.volume)) || (op.off !== undefined && typeof op.off !== "boolean")) throw bad();
        return {
          kind: "music.set",
          ...(op.off !== undefined ? { off: op.off } : {}),
          ...(op.volume !== undefined ? { volume: op.volume as number } : {}),
          ...(sound ? { sound: { path: sound.path as string, name: sound.name as string, durationMs: sound.durationMs as number } } : {}),
        };
      }
      case "music.cue": {
        const sound = op.sound as { path?: unknown; name?: unknown; durationMs?: unknown } | undefined;
        if (!isAnchor(op.anchor)) throw bad();
        if (sound !== undefined && (!sound || !str(sound.path) || !str(sound.name) || !num(sound.durationMs))) throw bad();
        if ((op.volume !== undefined && !num(op.volume)) || (op.off !== undefined && typeof op.off !== "boolean")) throw bad();
        return {
          kind: "music.cue",
          anchor: op.anchor as SoundAnchor,
          ...(op.off !== undefined ? { off: op.off } : {}),
          ...(op.volume !== undefined ? { volume: op.volume as number } : {}),
          ...(sound ? { sound: { path: sound.path as string, name: sound.name as string, durationMs: sound.durationMs as number } } : {}),
        };
      }
      case "music.add": {
        const sound = op.sound as { path?: unknown; name?: unknown; durationMs?: unknown } | null;
        if (!sound || !str(sound.path) || !str(sound.name) || !num(sound.durationMs) || !isAnchor(op.from) || !isAnchor(op.to)) throw bad();
        if (op.volume !== undefined && !num(op.volume)) throw bad();
        return {
          kind: "music.add",
          from: op.from as SoundAnchor,
          to: op.to as SoundAnchor,
          sound: { path: sound.path as string, name: sound.name as string, durationMs: sound.durationMs as number },
          ...(op.volume !== undefined ? { volume: op.volume as number } : {}),
        };
      }
      case "visual.trim":
        if (!str(op.clipId) || !num(op.startDeltaMs) || !num(op.durationDeltaMs)) throw bad();
        return { kind: "visual.trim", clipId: op.clipId, startDeltaMs: op.startDeltaMs, durationDeltaMs: op.durationDeltaMs };
      case "visual.remove":
        if (!str(op.clipId)) throw bad();
        return { kind: "visual.remove", clipId: op.clipId };
      case "text.edit":
        if (!str(op.clipId) || (op.text !== undefined && typeof op.text !== "string") || (op.startDeltaMs !== undefined && !num(op.startDeltaMs)) || (op.durationDeltaMs !== undefined && !num(op.durationDeltaMs))) throw bad();
        return {
          kind: "text.edit",
          clipId: op.clipId,
          ...(op.text !== undefined ? { text: op.text as string } : {}),
          ...(op.startDeltaMs !== undefined ? { startDeltaMs: op.startDeltaMs as number } : {}),
          ...(op.durationDeltaMs !== undefined ? { durationDeltaMs: op.durationDeltaMs as number } : {}),
        };
      case "text.style": {
        const font = op.font as { id?: unknown; name?: unknown } | undefined;
        if (font !== undefined && (!font || !str(font.id) || !/^[\w-]+$/.test(font.id) || !str(font.name))) throw bad();
        if (op.size !== undefined && !num(op.size)) throw bad();
        if (op.y !== undefined && !num(op.y)) throw bad();
        return {
          kind: "text.style",
          ...(font ? { font: { id: font.id as string, name: font.name as string } } : {}),
          ...(op.size !== undefined ? { size: op.size as number } : {}),
          ...(op.y !== undefined ? { y: op.y as number } : {}),
        };
      }
      case "gap.set":
        if (!str(op.afterVoiceClip) || !num(op.ms) || op.ms < 0) throw bad();
        return { kind: "gap.set", afterVoiceClip: op.afterVoiceClip, ms: op.ms };
      case "layer.drop":
        if (!num(op.sceneIndex) || !str(op.assetId)) throw bad();
        return { kind: "layer.drop", sceneIndex: op.sceneIndex, assetId: op.assetId };
      case "overlay.add": {
        const image = op.image as Record<string, unknown> | null;
        const look = lookFrom(op.look);
        if (!image || !str(image.path) || !str(image.name) || !num(image.width) || !num(image.height) || image.width <= 0 || image.height <= 0 || !look) throw bad();
        return { kind: "overlay.add", image: { path: image.path, name: image.name, width: image.width, height: image.height }, look };
      }
      case "overlay.set": {
        const look = op.look === undefined ? undefined : lookFrom(op.look);
        if (!str(op.clipId) || look === null || (op.remove !== undefined && typeof op.remove !== "boolean") || (!look && op.remove !== true)) throw bad();
        return { kind: "overlay.set", clipId: op.clipId, ...(look ? { look } : {}), ...(op.remove === true ? { remove: true } : {}) };
      }
      default:
        throw bad();
    }
  });
}

/**
 * Operations from the editor: a sound may be named by its id in the system library (`{ systemId }`), which is
 * resolved to its file here — the client never needs (or gets to choose) a path. A music track's loudness is
 * measured now, so laying it out later needs no ffmpeg.
 */
export async function prepareOps(value: unknown): Promise<EditOp[]> {
  if (Array.isArray(value)) {
    for (const raw of value as { kind?: unknown; sound?: Record<string, unknown> }[]) {
      const systemId = raw?.sound && typeof raw.sound.systemId === "string" ? raw.sound.systemId : null;
      if (!systemId) continue;
      const found = findSystemSound(systemId);
      if (!found) throw new Error("Không tìm thấy sound trong thư viện.");
      raw.sound = { path: systemSoundPath(found), name: found.name, durationMs: Math.round(found.duration * 1000) };
    }
  }
  const ops = parseOps(value);
  for (const op of ops) {
    if ((op.kind === "music.set" || op.kind === "music.cue") && op.sound) op.sound.lufs = await integratedLufs(op.sound.path, 300);
    if (op.kind === "music.add" || (op.kind === "sfx.add" && op.leveled)) op.sound.lufs = await integratedLufs(op.sound.path, 300);
  }
  return ops;
}

/** Whether a path is inside Sunbee's own data folder (system sounds, stored files). */
function insideData(path: string): boolean {
  return isInsideDir(path, dataDir());
}

/** Operations a client sends by hand may only name files Sunbee holds itself — never any file on disk. */
export function assertDataPaths(ops: EditOp[]): void {
  for (const op of ops) {
    if (op.kind === "overlay.add") {
      if (!insideData(op.image.path)) throw new Error("Chỉ dùng được ảnh đã tải lên Sunbee.");
      continue;
    }
    const paths =
      op.kind === "sfx.add" || op.kind === "music.add"
        ? [op.sound.path]
        : op.kind === "music.set" || op.kind === "music.cue"
          ? op.sound
            ? [op.sound.path]
            : []
          : "target" in op
            ? [op.target.path]
            : [];
    for (const path of paths) if (!insideData(path)) throw new Error("Chỉ dùng được sound trong thư viện Sunbee.");
  }
}

/**
 * Sounds found in a CapCut project (a file dropped in there by hand) are copied into the user's file
 * store before an edit refers to them, so it keeps working after the project folder is gone. Only
 * operations the server itself read from a project come here — the paths are CapCut's, not the client's.
 */
async function importSounds(caller: Caller, ops: EditOp[]): Promise<EditOp[]> {
  const out: EditOp[] = [];
  for (const op of ops) {
    if (op.kind !== "sfx.add" || insideData(op.sound.path)) {
      out.push(op);
      continue;
    }
    if (!existsSync(op.sound.path)) throw new Error(`Không tìm thấy file sound: ${op.sound.name}`);
    const probed = await probeMedia(op.sound.path);
    if (!probed.durationMs) throw new Error(`Không đọc được độ dài sound: ${op.sound.name}`);
    const mime = { ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4a": "audio/mp4", ".mpeg": "audio/mpeg" }[extname(op.sound.path).toLowerCase()] ?? "application/octet-stream";
    const stored = await saveFile(caller.id, "asset", await readFile(op.sound.path), op.sound.name, mime);
    const file = getFileForUser(caller.id, caller.role === "admin", stored.id);
    if (!file) throw new Error("Không lưu được file sound.");
    out.push({ ...op, sound: { ...op.sound, path: file.absolutePath, durationMs: probed.durationMs } });
  }
  return out;
}

/**
 * Saves the changes a person picked from a pull. The project is read again here and the operations come
 * from that read (by change id), never from what the client sends back.
 */
export async function applyPulledChanges(caller: Caller, videoId: string, folderName: string, changeIds: string[]): Promise<StoredEditOp[]> {
  const pulled = await pullFromCapcut(videoId, folderName);
  const picked = new Set(changeIds);
  const ops = pulled.changes.filter((c) => c.supported && picked.has(c.id)).map((c) => c.op);
  if (ops.length === 0) throw new Error("Không có thay đổi nào được chọn (hoặc chưa hỗ trợ).");
  return addEditOps(caller.id, videoId, await importSounds(caller, ops), "capcut");
}

export type { StoredEditOp };
