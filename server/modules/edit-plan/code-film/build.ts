import { statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { defaultRecipeFor } from "../../../../shared/edit-recipe.js";
import type { EditPlanResponse, EditPlanScene } from "../../../../shared/edit-plan.js";
import type { AudioClip, SubtitleCue, Timeline, TimelineMedia, VisualClip } from "../../../../shared/timeline.js";
import { dataDir, isInsideDir } from "../../../env.js";
import { ambienceClips, situationAmbience } from "../ambience.js";
import { AMBIENCE_NEAR_UNDER_VOICE_DB, AMBIENCE_UNDER_VOICE_DB, VOICE_TARGET_LUFS } from "../audio-levels.js";
import type { PlanSetup } from "../plan-setup.js";
import { loadSavedPlan } from "../saved-plans.js";

/**
 * The edit plan of a code video: its film is already drawn, so nothing is laid out here. The film's own manifest
 * (`data/cache/code-film/<video>/manifest.json`, written by the film's exporter) lists the picture without words, every
 * voice take, effect and ambience with its place and level, the words with their times and the shots; they become an
 * ordinary Timeline, and the hand edits go on top like on any plan (`buildEditedPlan`). The one thing not taken from
 * the film is the sound of each scene's place: the app chooses it by the scene's situation (`withPlaceSound`).
 *
 * Clip ids are numbered by scene and order in the manifest, so they are the same from build to build.
 */

/** A stretch of a sound file in the film's mix. `file` is relative to the data folder. */
export interface FilmSound {
  scene: number;
  file: string;
  atMs: number;
  inMs: number;
  durationMs: number;
  /** The whole file's length. */
  fileMs: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
}

export interface FilmManifest {
  version: 1;
  /** Which film maker wrote it (absent: a film made by hand with its own exporter). */
  engine?: "papercraft" | "cartoon";
  /** The film keeps only its own sound ("Giấy pop-up v2"): no place sound is added when the plan is made. */
  ownSound?: boolean;
  /** Background music on the stretches that need it: its files (relative to the data folder) and its clips as laid. */
  music?: { media: { id: string; file: string; durationMs: number }[]; clips: AudioClip[]; bed?: { name: string; lufs: number | null; targetLufs: number } };
  videoId: string;
  fps: number;
  width: number;
  height: number;
  durationMs: number;
  /** The film without words and without sound, relative to the data folder. */
  picture: string;
  pictureHasWords: boolean;
  scenes: { index: number; startMs: number; durationMs: number }[];
  shots: { scene: number; order: number; startMs: number; durationMs: number; still: string }[];
  voice: FilmSound[];
  sounds: (FilmSound & { kind: "sfx" | "ambience" })[];
  captions: { scene: number; startMs: number; durationMs: number; text: string }[];
  subtitle: { fontId: string; fontName: string; size: number; color: string; strokeColor: string; strokeWidth: number; y: number };
}

export const filmDir = (videoId: string) => join(dataDir(), "cache", "code-film", videoId.replace(/[^\w-]/g, ""));

/** The film's whole-film music track as the timeline's `musicBed`; older manifests have the clip but not its name, so it is read from the file name. */
function musicBedOf(manifest: FilmManifest): Pick<Timeline, "musicBed"> {
  const track = manifest.music?.media[0];
  if (!track) return {};
  const name = manifest.music?.bed?.name ?? basename(track.file).replace(/^[0-9a-f]{10}-/, "").replace(/\.[^.]+$/, "");
  return { musicBed: { name, path: inData(track.file), durationMs: track.durationMs, lufs: manifest.music?.bed?.lufs ?? null, targetLufs: manifest.music?.bed?.targetLufs ?? VOICE_TARGET_LUFS - 16 } };
}

/** A manifest path as a file of the data folder; anything pointing outside it is refused. */
function inData(path: string): string {
  const file = join(dataDir(), path);
  if (!isInsideDir(file, dataDir())) throw new Error("Bản phim có đường dẫn ngoài thư mục dữ liệu.");
  return file;
}

export async function loadFilmManifest(videoId: string): Promise<FilmManifest> {
  let manifest: FilmManifest;
  try {
    manifest = JSON.parse(await readFile(join(filmDir(videoId), "manifest.json"), "utf8")) as FilmManifest;
  } catch {
    throw new Error('Video này chưa có bản phim để dựng: quay cảnh ở bước "Giấy pop-up" trước.');
  }
  if (manifest.version !== 1 || manifest.videoId !== videoId) throw new Error("Bản phim không đúng video hoặc đã cũ: xuất lại bản phim.");
  return manifest;
}

/** The film as a plan. `art` are the drawings "Hình vẽ" lists, kept on the plan's media so a saved plan keeps them. */
export function filmPlan(manifest: FilmManifest, name: string, setup: Pick<PlanSetup, "videoId" | "video">, art: TimelineMedia[] = []): EditPlanResponse {
  const picture = inData(manifest.picture);
  const media: TimelineMedia[] = [];
  const visual: VisualClip[] = manifest.shots.map((shot) => {
    const id = `film-${shot.scene}-${shot.order}`;
    media.push({ id, kind: "video", path: picture, poster: inData(shot.still), width: manifest.width, height: manifest.height, durationMs: manifest.durationMs });
    return {
      id: `${id}-clip`,
      mediaId: id,
      role: "background",
      startMs: shot.startMs,
      durationMs: shot.durationMs,
      sourceStartMs: shot.startMs,
      layer: 0,
      fit: "cover",
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      origin: { sceneIndex: shot.scene, shotOrder: shot.order },
    };
  });

  const soundMedia = new Map<string, string>();
  const mediaOf = (sound: FilmSound) => {
    let id = soundMedia.get(sound.file);
    if (!id) {
      id = `a${soundMedia.size + 1}`;
      soundMedia.set(sound.file, id);
      media.push({ id, kind: "audio", path: inData(sound.file), durationMs: sound.fileMs });
    }
    return id;
  };
  const numbers = new Map<string, number>();
  const clip = (sound: FilmSound, kind: "voice" | "sfx" | "ambience"): AudioClip => {
    // A stretch asked longer than its file just ends with it (the film's fade starts where it did); an ambience loops.
    const over = kind === "ambience" ? 0 : Math.max(0, sound.durationMs - Math.max(0, sound.fileMs - sound.inMs));
    const durationMs = sound.durationMs - over;
    const fadeOutMs = Math.max(0, sound.fadeOutMs - over);
    const prefix = kind === "ambience" ? "amb" : kind;
    const n = (numbers.get(`${prefix}-${sound.scene}`) ?? 0) + 1;
    numbers.set(`${prefix}-${sound.scene}`, n);
    return {
      id: `${prefix}-${sound.scene}-${n}`,
      mediaId: mediaOf(sound),
      role: kind === "voice" ? "voice" : "sfx",
      startMs: sound.atMs,
      durationMs,
      sourceStartMs: sound.inMs,
      volume: sound.volume,
      ...(sound.fadeInMs ? { fadeInMs: sound.fadeInMs } : {}),
      ...(fadeOutMs ? { fadeOutMs } : {}),
      ...(kind === "ambience" ? { loop: true } : {}),
      origin: { sceneIndex: sound.scene },
    };
  };
  for (const track of manifest.music?.media ?? []) media.push({ id: track.id, kind: "audio", path: inData(track.file), durationMs: track.durationMs });
  const audio = [...manifest.voice.map((s) => clip(s, "voice")), ...manifest.sounds.map((s) => clip(s, s.kind)), ...(manifest.music?.clips ?? [])];

  const lineOf = new Map<number, number>();
  const subtitles: SubtitleCue[] = manifest.captions.map((cue) => {
    const n = (lineOf.get(cue.scene) ?? 0) + 1;
    lineOf.set(cue.scene, n);
    return { id: `s${cue.scene}-${n}`, startMs: cue.startMs, durationMs: cue.durationMs, text: cue.text, origin: { sceneIndex: cue.scene } };
  });

  const { fontId, fontName, size, color, strokeColor, strokeWidth, y } = manifest.subtitle;
  const timeline: Timeline = {
    version: 1,
    videoId: setup.videoId,
    name,
    canvas: { ratio: "16:9", width: manifest.width, height: manifest.height, fps: manifest.fps },
    durationMs: manifest.durationMs,
    media: [...media, ...art],
    visual,
    audio,
    subtitles,
    // Where the voice speaks, whatever the words are retimed to: sounds stay anchored on these.
    speech: subtitles.map((cue) => ({ ...cue })),
    // A track under the whole film is the timeline's music bed (the Dựng step draws its track and edits it from this).
    ...musicBedOf(manifest),
    subtitleStyle: {
      size,
      bold: false,
      color,
      strokeColor,
      strokeWidth,
      y,
      font: { key: `cover:${fontId}`, name: fontName, resourceId: fontId, effectId: fontId, durationMs: 0 },
    },
  };
  const scenes: EditPlanScene[] = manifest.scenes.map((scene) => {
    const shots = manifest.shots.filter((s) => s.scene === scene.index).length;
    return {
      sceneIndex: scene.index,
      startMs: scene.startMs,
      durationMs: scene.durationMs,
      shots,
      images: shots,
      imagesWanted: shots,
      subtitles: lineOf.get(scene.index) ?? 0,
    };
  });
  return {
    timeline,
    scenes,
    warnings: [],
    diagnostics: [],
    estimatedTiming: false,
    editSkill: null,
    recipe: defaultRecipeFor(setup.video.videoGenre),
    codeFilm: { pictureHasWords: manifest.pictureHasWords },
  };
}

/** A scene's hour (`SCENE_TIMES`) in the words the situation rule reads. */
const TIME_WORDS: Record<string, string> = {
  dawn: "rạng sáng",
  morning: "buổi sáng",
  noon: "ban ngày",
  afternoon: "ban ngày",
  golden: "buổi chiều",
  sunset: "buổi chiều",
  twilight: "chiều tối",
  night: "ban đêm",
};

/** Words that put a place's sound source close and crowded in the picture (audio-mix §10 "nguồn âm gần"). */
const NEAR_SOURCE = /giờ cao điểm|kẹt xe|tắc đường|chờ đèn|đèn đỏ|dòng xe|đoàn xe|chợ đông|đông nghịt|chen chúc/i;

/**
 * The film with the place sound the app's rule gives each scene (`audio-mix` §10) instead of the beds the film's
 * exporter laid: its effects and voice stay. A place the library has no recording of is reported.
 */
async function withPlaceSound(plan: EditPlanResponse, setup: Pick<PlanSetup, "version">): Promise<EditPlanResponse> {
  // Scenes whose place or picture puts its sound source close and crowded in the frame: their place sound is heard plainly.
  const near = new Set(
    plan.scenes
      .filter((s) => {
        const scene = setup.version.scenes.find((v) => v.index === s.sceneIndex);
        return NEAR_SOURCE.test(`${scene?.place ?? ""} ${scene?.visualDescription ?? ""}`);
      })
      .map((s) => s.sceneIndex),
  );
  const { segments, wanted, recordings } = await situationAmbience(
    plan.scenes.map((s) => {
      const scene = setup.version.scenes.find((v) => v.index === s.sceneIndex);
      // "" = the edit plan's abstract scene: no place, no sound of one. The scene's hour goes with its place, so the
      // situation rule knows a morning (`ambience-situation.ts` reads Vietnamese).
      const place = scene?.place ?? scene?.visualDescription ?? "";
      return { index: s.sceneIndex, startMs: s.startMs, durationMs: s.durationMs, setting: place && scene?.time ? `${place}, ${TIME_WORDS[scene.time] ?? ""}` : place, said: "" };
    }),
  );
  const beds = new Set(recordings.map((path) => resolve(path)));
  const dropped = new Set(plan.timeline.media.filter((m) => m.kind === "audio" && beds.has(resolve(m.path))).map((m) => m.id));
  const media = plan.timeline.media.filter((m) => !dropped.has(m.id));
  const audio = plan.timeline.audio.filter((c) => !dropped.has(c.mediaId));
  const ids = new Map<string, string>();
  for (const segment of segments) {
    let mediaId = ids.get(segment.path);
    if (!mediaId) {
      mediaId = `place${ids.size + 1}`;
      ids.set(segment.path, mediaId);
      media.push({ id: mediaId, kind: "audio", path: segment.path, durationMs: segment.durationMs });
    }
    const clips = ambienceClips(segment, mediaId, VOICE_TARGET_LUFS - (near.has(segment.scene) ? AMBIENCE_NEAR_UNDER_VOICE_DB : AMBIENCE_UNDER_VOICE_DB), segment.scene);
    audio.push(...clips.map((clip) => ({ ...clip, origin: { sceneIndex: segment.scene } })));
  }
  const diagnostics: EditPlanResponse["diagnostics"] = [
    ...plan.diagnostics,
    ...wanted.map(({ need, scenes }) => ({
      ruleId: "AUD_LIBRARY_GAP",
      severity: "warning" as const,
      message: `Thư viện chưa có âm nền hợp cho cảnh ${scenes.join(", ")}: cần ${need}. Thêm bản âm này vào Thư viện → Âm thanh (âm nền nơi chốn) rồi xuất lại.`,
      owner: "builder" as const,
      autoFixed: false,
    })),
  ];
  return { ...plan, timeline: { ...plan.timeline, media, audio }, diagnostics };
}

/** The builder of a code video (`build-plan.ts`): the whole film as it was drawn, under the app's own place sound. */
export async function buildCodePlan(setup: PlanSetup): Promise<EditPlanResponse> {
  const manifest = await loadFilmManifest(setup.videoId);
  const saved = await loadSavedPlan(setup.videoId);
  const art = saved?.plan.timeline.media.filter((m) => m.id.startsWith("art-")) ?? [];
  // Named as the saved plan is, so the exports are listed with the ones made before.
  const plan = filmPlan(manifest, saved?.plan.timeline.name ?? setup.video.name, setup, art);
  const made = statSync(join(filmDir(setup.videoId), "manifest.json")).mtime.toISOString();
  return { ...(manifest.ownSound ? plan : await withPlaceSound(plan, setup)), builtAt: made };
}
