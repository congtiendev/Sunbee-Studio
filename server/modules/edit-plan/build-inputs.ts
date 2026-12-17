import { createHash } from "node:crypto";
import type { User } from "../../../shared/types.js";
import { DEFAULT_VIDEO_FORMAT, GENRE_DEFAULT_VOICE } from "../../../shared/video-format.js";
import { installPreset } from "../../services/voice/presets.js";
import { listSceneResources } from "../assets/repo.js";
import { thumbnailsOf } from "../../../shared/shot-thumbnail.js";
import { generateNarration, listVoiceoverLines, sceneVoiceHash } from "../voiceover/narration.js";
import { getVoiceProfile, listVoiceProfiles } from "../voiceover/repo.js";
import { getApprovedScenes } from "../../services/db/videos-repo.js";
import { listEditOps } from "./overrides-repo.js";
import { loadPlanSetup, type Caller } from "./plan-setup.js";

/**
 * What a video's edit plan is built from, and the narration a build reads first.
 *
 * `planInputsKey` fingerprints every input (script, picked pictures, narration audio, hand edits, editing skill,
 * frame), so a saved plan knows when it is out of date: a picture changed in step 2 makes step 3 build again on
 * its own. `voiceMissing` / `voiceMissingScenes` find the scenes whose narration has no audio (or audio of
 * older words); an image video's build reads them aloud first, in the video's voice.
 */

/**
 * The version of the builder's own rules (`build-timeline.ts`, `finish-plan.ts`, `layout.ts`, `sprites.ts` and the
 * rules their AI tasks are given). It is part of every fingerprint, so changing a rule makes every saved plan out of
 * date: step 3 then builds again by itself, on the new rules, through the app — never a plan kept from the old ones.
 * BUMP IT with every change to how a plan is laid out or timed (22/11/2026: V4 kept showing a plan saved before the
 * pace and layout rules changed, because nothing in the fingerprint knew the rules had).
 */
export const BUILD_RULES_VERSION = 82;

const hash = (value: unknown) => createHash("sha1").update(JSON.stringify(value)).digest("hex").slice(0, 20);

export function planInputsKey(caller: Caller, videoId: string): string {
  const { video, version, editSkill, recipe, canvas } = loadPlanSetup(caller, videoId);
  return hash([
    BUILD_RULES_VERSION,
    version.id,
    version.scenes,
    listSceneResources(videoId),
    [...listVoiceoverLines(videoId).values()],
    listEditOps(videoId).map((op) => op.id),
    editSkill?.id ?? null,
    recipe,
    canvas,
    video.videoFormat ?? DEFAULT_VIDEO_FORMAT,
    video.videoGenre ?? null,
  ]);
}

/** Fingerprints of what a build used: the settings that touch every scene, and what each scene was made from. */
export interface BuildKeys {
  global: string;
  scenes: Record<number, string>;
}

/**
 * What each scene of the video is built from (its script, its picked pictures, its narration audio) and what all of
 * them share (editing skill and recipe, frame, format, genre, hand edits). Saved with a build: the next build knows
 * which scenes are as they were — their answers are reused, nothing asked again — and which changed.
 */
export function buildKeysOf(caller: Caller, videoId: string): BuildKeys {
  const { video, version, editSkill, recipe, canvas } = loadPlanSetup(caller, videoId);
  const picks = listSceneResources(videoId);
  const lines = listVoiceoverLines(videoId);
  const scenes: Record<number, string> = {};
  for (const scene of version.scenes) {
    // With its shots' scene thumbnails: a thumbnail picked or changed lays the scene out again.
    const ids = new Set([...scene.requiredAssets.map((a) => a.id), ...thumbnailsOf([scene]).map((t) => t.id)]);
    scenes[scene.index] = hash([scene, picks.filter((p) => ids.has(p.assetId)), lines.get(scene.index) ?? null]);
  }
  return {
    global: hash([BUILD_RULES_VERSION, editSkill?.id ?? null, recipe, canvas, video.videoFormat ?? DEFAULT_VIDEO_FORMAT, video.videoGenre ?? null, listEditOps(videoId).map((op) => op.id)]),
    scenes,
  };
}

/**
 * The scenes the user approved whose inputs are as they were when approved (script scene, picked pictures, narration):
 * the AI's review leaves them alone. A scene changed since is no longer approved.
 */
export function approvedScenesOf(caller: Caller, videoId: string): Set<number> {
  return stillApproved(getApprovedScenes(videoId), buildKeysOf(caller, videoId).scenes);
}

/** The approved scenes (scene → fingerprint when approved) whose fingerprint now is the same. */
export function stillApproved(approved: Record<number, string>, now: Record<number, string>): Set<number> {
  return new Set(Object.keys(approved).map(Number).filter((index) => now[index] !== undefined && now[index] === approved[index]));
}

/** Per scene up to the range's end: reused as built before, or to build now (new, changed, or the shared settings changed). */
export function buildStatusOf(
  caller: Caller,
  videoId: string,
  toScene: number,
  saved: { keys?: BuildKeys; sceneIndices: number[] } | null,
): { index: number; state: "reuse" | "build"; voiceMissing: boolean; approved: boolean }[] {
  const { version } = loadPlanSetup(caller, videoId);
  const now = buildKeysOf(caller, videoId);
  const missing = new Set(voiceMissingScenes(caller, videoId, { fromScene: version.scenes[0]?.index ?? 1, toScene }));
  const built = new Set(saved?.sceneIndices ?? []);
  const approved = approvedScenesOf(caller, videoId);
  return version.scenes
    .filter((scene) => scene.index <= toScene)
    .map((scene) => ({
      index: scene.index,
      state:
        saved?.keys && saved.keys.global === now.global && built.has(scene.index) && saved.keys.scenes[scene.index] === now.scenes[scene.index]
          ? ("reuse" as const)
          : ("build" as const),
      voiceMissing: missing.has(scene.index),
      approved: approved.has(scene.index),
    }));
}

/** Scenes in the range whose narration has words but no audio of those words yet. */
export function voiceMissingScenes(caller: Caller, videoId: string, range: { fromScene: number; toScene: number }): number[] {
  const { version } = loadPlanSetup(caller, videoId);
  const lines = listVoiceoverLines(videoId);
  return version.scenes
    .filter((scene) => scene.index >= range.fromScene && scene.index <= range.toScene)
    .filter((scene) => {
      const text = scene.narration?.trim() ?? "";
      return text !== "" && lines.get(scene.index)?.textHash !== sceneVoiceHash(scene);
    })
    .map((scene) => scene.index);
}

/** Whether a build reads missing narration aloud first: image videos do (the voice gives the timing). */
export function voicesOnBuild(caller: Caller, videoId: string): boolean {
  return (loadPlanSetup(caller, videoId).video.videoFormat ?? DEFAULT_VIDEO_FORMAT) === "image";
}

/**
 * Reads the missing narration of the range aloud: in the video's voice, else its genre's default voice (installed
 * from the catalog the first time), else the user's first voice. Returns a note when it couldn't (no voice at all).
 */
export async function voiceMissing(
  user: User,
  videoId: string,
  range: { fromScene: number; toScene: number },
  onProgress?: (done: number, total: number) => void,
): Promise<{ voiced: number[]; note?: string }> {
  const missing = voiceMissingScenes(user, videoId, range);
  if (missing.length === 0) return { voiced: [] };
  const { video } = loadPlanSetup(user, videoId);
  const genreVoice = video.videoGenre ? GENRE_DEFAULT_VOICE[video.videoGenre] : undefined;
  const own = video.voiceProfileId && getVoiceProfile(user.id, video.voiceProfileId) ? video.voiceProfileId : undefined;
  const voiceProfileId = own ?? (genreVoice ? (await installPreset(user.id, genreVoice)).id : listVoiceProfiles(user.id)[0]?.id);
  if (!voiceProfileId) return { voiced: [], note: "Chưa có giọng đọc nào để đọc lời cảnh — chọn một giọng trong Cài đặt dựng." };
  // Only the missing stretch; scenes whose words and voice are unchanged inside it keep their audio.
  const result = await generateNarration(user, videoId, {
    voiceProfileId,
    fromScene: Math.min(...missing),
    toScene: Math.max(...missing),
  }, onProgress);
  return { voiced: result.generated };
}
