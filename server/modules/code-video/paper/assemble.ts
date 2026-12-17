import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { copyFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, extname, join, relative } from "node:path";
import type { User } from "../../../../shared/types.js";
import { VIDEO_GENRE_WORDS } from "../../../../shared/video-format.js";
import { dataDir } from "../../../env.js";
import { logger } from "../../../services/logger.js";
import {
  memeGapFor,
  MUSIC_UNDER_VOICE_MAX_DB,
  MUSIC_UNDER_VOICE_MIN_DB,
  NATURE_BED_MIN_MS,
  NATURE_BED_UNDER_VOICE_DB,
  RISER_BREATH_MS,
  RISER_MAX_MS,
  RISER_MIN_GAP_MS,
  RISER_MIN_MS,
  SFX_IN_PAUSE_UNDER_DB,
  SFX_MIN_GAP_MS,
  SFX_PEAK_IN_PAUSE_UNDER_DB,
  SFX_PEAK_UNDER_VOICE_PEAK_DB,
  SFX_TAIL_MS,
  SFX_UNDER_VOICE_DB,
  COMEDY_MAX_MS,
  SOUND_PLAYOUT_MAX_MS,
  sfxVolume,
  soundLevel,
  VOICE_GAIN_RANGE_DB,
  VOICE_PEAK_CEILING_DB,
  VOICE_TARGET_LUFS,
  voiceLoudness,
} from "../../edit-plan/audio-levels.js";
import { filmDir, type FilmManifest, type FilmSound } from "../../edit-plan/code-film/build.js";
import { integratedLufs, pausesBetween } from "../../edit-plan/music-bed.js";
import { findSystemSound, getSystemSoundLibrary, systemSoundPath } from "../../assets/sound-effects/system-catalog.js";
import { musicCueClips, musicCuesFor } from "../../edit-plan/music-cues.js";
import { loadPlanSetup } from "../../edit-plan/plan-setup.js";
import { soundPicksFor } from "../../edit-plan/sound-direction.js";
import { SOUND_MEANINGS, heardTonal, soundLibrary, type LibrarySound } from "../../edit-plan/sound-library.js";
import type { SoundMomentItem } from "../../edit-plan/tasks/pick-sounds.js";
import { isBuilt, loadState, clipFile, stillFile, type SceneState } from "./film.js";
import { paperDir } from "./kit.js";
import { ffmpeg, PAPER_FPS } from "./runtime.js";
import { LEAD_MS, sceneMs } from "./timing.js";

/**
 * The filmed scenes put together into the film "Dựng" opens (`edit-plan/code-film`): their clips joined, the voice on
 * them, Sunbee's effects on the moments the storyboard named, music where the script asks for it, the subtitles. The
 * place ambience is chosen when the plan is made (`withPlaceSound`). The film holds the unbroken run of filmed scenes
 * from the first one (scenes are made in order).
 */

/** Subtitles: Sunbee's Vietnamese cover font, in the lower band the scenes keep clear. */
const SUBTITLE: FilmManifest["subtitle"] = {
  fontId: "7267823191416902205",
  fontName: "ReadexPro-bold",
  size: 0.034,
  color: "#ffffff",
  strokeColor: "#1e1618",
  strokeWidth: 0.07,
  y: 0.83,
};

const rel = (file: string) => relative(dataDir(), file).split("\\").join("/");

/** A library sound kept beside the film (the manifest only names files of the data folder). */
async function keep(workDir: string, path: string): Promise<string> {
  const dir = join(workDir, "sounds");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${createHash("sha1").update(path).digest("hex").slice(0, 10)}-${basename(path, extname(path)).slice(0, 40)}${extname(path)}`);
  if (!existsSync(file)) await copyFile(path, file);
  return rel(file);
}

/**
 * The scenes as one continuous picture. Each scene was filmed with a quiet lead before its voice and a tail after it, so
 * laid end to end the words stopped for over a second at every cut. Here each clip loses most of that quiet and the
 * clips dissolve into each other (the next scene's picture arrives just before its first word), so the voice runs on
 * from one scene to the next with a breath between sentences. All lengths are whole frames.
 */
const FRAME_MS = 1000 / PAPER_FPS;
/** A page turns just before the new scene shows; a paper sound within this of the join counts as that page; the sound is at most this long. */
const PAPER_JOIN_LEAD_MS = 120;
const PAPER_JOIN_REACH_MS = 350;
const PAPER_JOIN_MAX_MS = 1300;
/** The page-turning sounds of the library, in the order they take turns (the default for a scene change). */
const PAPER_LEAVES = ["paper:page-flip", "paper:page-flip-02", "paper:page-turn", "paper:page-flip-03", "paper:page-flip-04", "paper:page-flip-sound-effect-no-copyrhgt-sound-effect-lnc"];
/** How often one library sound may be heard in a film before another of its meaning stands in. */
const MAX_SAME = 2;
/** Meanings a silent paper-world moment may be given from the library when the AI found no exact sound. */
const FILL_MEANINGS = new Set<string>(["pop", "tap", "paper", "rustle", "thump", "lock", "tick", "tear", "warm", "idea"]);
/** Moments that are real-world sounds the library may lack: left silent (and reported) rather than faked. */
const COUNT_WORDS: Record<string, number> = { hai: 2, ba: 3, bốn: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10 };
/** Each beat of a repeated action a little different, so the same sound doesn't sound pasted. */
const BEAT_GAIN = [1, 0.84, 0.94, 0.8, 0.9];

/**
 * When a sound note asks for a repeated action ("lặp đều cho T2–T6 tới 2.3 s", "bảy nhịp tới 3.6 s"): the times of its
 * beats, evenly from the moment to the time it names (seconds into the shot, as the storyboard counts), within the
 * shot. A note that names no repetition is one beat.
 */
export function beatsOf(what: string, atMs: number, shotStartMs: number, shotEndMs: number): number[] {
  const range = /T(\d)\s*[–-]\s*T(\d)/.exec(what);
  const counted = /(\d+|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)\s+nhịp/i.exec(what);
  const count = counted ? (COUNT_WORDS[counted[1]!.toLowerCase()] ?? Number(counted[1])) : range ? Number(range[2]) - Number(range[1]) + 1 : 1;
  const until = /tới\s*(\d+(?:[.,]\d+)?)\s*s\b/i.exec(what);
  if (count < 2 || !until || !/lặp|nhịp|mỗi|từng/i.test(what)) return [atMs];
  const endMs = Math.min(shotEndMs - 150, shotStartMs + Number(until[1]!.replace(",", ".")) * 1000);
  if (endMs <= atMs) return [atMs];
  const step = Math.max(200, (endMs - atMs) / (count - 1));
  return Array.from({ length: Math.min(count, 12) }, (_, n) => Math.round(atMs + n * step)).filter((t) => t <= endMs + 1);
}

/** The longest run of steps one walking moment gets (a few steps, ~2 a second). */
const FOOTSTEPS_MAX_MS = 3000;
const REAL_ONLY = /xe|máy|động cơ|còi|phanh|ga\b|ve sầu|chim|lá cây|lá sấu|xào xạc|gió|xích|giày|dép|bước chân|cửa sắt|thở|hít|phố|nắng/i;
/** A motion sound: short, and under the planned effects. */
const MOTION_MAX_MS = 700;
const MOTION_LEVEL = 0.7;

/** A slot for a missing sound: this long, silent. */
const SLOT_MS = 1500;
/** What a slot asks for, short enough to read on the timeline. */
const slotLabel = (what: string) => {
  const head = what.split(/\s+[—–-]\s+|[,;(]/)[0]!.replace(/["'“”]/g, "").trim();
  return head.length > 48 ? `${head.slice(0, 47).trim()}…` : head;
};
/** The silent file of a slot, named by what it asks for (the editor shows a sound by its file name). */
async function slotFile(workDir: string, name: string): Promise<string> {
  const dir = join(workDir, "sounds", "slots");
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${name.replace(/[\\/:*?"<>|]/g, "").slice(0, 90)}.wav`);
  if (!existsSync(file)) await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", String(SLOT_MS / 1000), "-c:a", "pcm_s16le", file]);
  return file;
}

/**
 * Where the picture moves (measured, not guessed): the mean frame-to-frame difference of a small copy of the film. A
 * one-frame jump is a cut; a stretch rising clearly above the second before it is something starting to move.
 */
async function motionEvents(picture: string, workDir: string): Promise<{ atMs: number; cut: boolean }[]> {
  const out = join(workDir, "motion.txt");
  const file = relative(process.cwd(), out).split("\\").join("/");
  try {
    await ffmpeg(["-i", picture, "-vf", `scale=108:192,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=${file}`, "-f", "null", "-"]);
  } catch {
    return [];
  }
  const v = [...(await readFile(out, "utf8").catch(() => "")).matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1]));
  const ms = (frame: number) => Math.round(((frame + 1) * 1000) / PAPER_FPS);
  const cuts: number[] = [];
  for (let i = 1; i < v.length - 1; i++) if (v[i]! > 18 && v[i]! > 3 * Math.max(v[i - 1]!, v[i + 1]!, 2)) cuts.push(i);
  const masked = new Set(cuts.flatMap((i) => [i - 1, i, i + 1]));
  const mean = (from: number, to: number) => {
    const s = v.slice(Math.max(0, from), to).filter((_, k) => !masked.has(Math.max(0, from) + k));
    return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0;
  };
  const starts: number[] = [];
  for (let i = 30, lastAt = -99; i < v.length - 9; i++) {
    const now = mean(i, i + 9);
    const before = mean(i - 24, i - 3);
    if (now > Math.max(5, before * 1.8) && now - before > 2.5 && i - lastAt > 45) {
      starts.push(i);
      lastAt = i;
    }
  }
  return [...cuts.map((i) => ({ atMs: ms(i), cut: true })), ...starts.map((i) => ({ atMs: ms(i), cut: false }))].sort((a, b) => a.atMs - b.atMs);
}

const HEAD_FRAMES = 5;
const OVERLAP_FRAMES = 7;
const KEEP_TAIL_FRAMES = 11;

interface Laid {
  trimHead: number;
  trimTail: number;
  /** Where the scene starts in the film, and how long it is before the next one dissolves in (ms). */
  startMs: number;
  durationMs: number;
}

function layScenes(run: { state: SceneState; durationMs: number }[]): Laid[] {
  const frames = (ms: number) => Math.round(ms / FRAME_MS);
  const laid: Laid[] = [];
  let at = 0;
  run.forEach((s, i) => {
    const last = i === run.length - 1;
    const total = frames(s.durationMs);
    const trimHead = i === 0 ? 0 : HEAD_FRAMES;
    const afterVoice = total - frames(LEAD_MS) - frames(s.state.voiceMs);
    const trimTail = last ? 0 : Math.max(0, afterVoice - KEEP_TAIL_FRAMES);
    const kept = total - trimHead - trimTail;
    const own = last ? kept : kept - OVERLAP_FRAMES;
    laid.push({ trimHead, trimTail, startMs: Math.round(at * FRAME_MS), durationMs: Math.round(own * FRAME_MS) });
    at += own;
  });
  return laid;
}

async function joinScenes(videoId: string, clips: string[], run: { durationMs: number }[], laid: Laid[], stamp: string): Promise<string> {
  const dir = paperDir(videoId);
  const out = join(dir, `picture-${createHash("sha1").update(`${stamp}|v3`).digest("hex").slice(0, 12)}.mp4`);
  if (!existsSync(out)) {
    const sec = (ms: number) => (ms / 1000).toFixed(4);
    const parts = clips.map((_, i) => `[${i}:v]trim=start=${sec(laid[i]!.trimHead * FRAME_MS)}:end=${sec(run[i]!.durationMs - laid[i]!.trimTail * FRAME_MS)},setpts=PTS-STARTPTS,fps=${PAPER_FPS},format=yuv420p[v${i}]`);
    let chain = "v0";
    for (let i = 1; i < clips.length; i++) {
      parts.push(`[${chain}][v${i}]xfade=transition=fade:duration=${sec(OVERLAP_FRAMES * FRAME_MS)}:offset=${sec(laid[i]!.startMs)}[x${i}]`);
      chain = `x${i}`;
    }
    // xfade hands on 4:4:4 (the picture was "High 4:4:4 Predictive": phones, TikTok and the browser's hardware decoder do not play it,
    // and "Dựng" lagged on it, 17/12/2026), so the chain is put back to 4:2:0, and a keyframe every second keeps seeking quick.
    parts.push(`[${chain}]format=yuv420p[vout]`);
    const args = clips.flatMap((c) => ["-i", c]);
    await ffmpeg([...args, "-filter_complex", parts.join(";"), "-map", "[vout]", "-an", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-profile:v", "high", "-g", "30", "-crf", "17", "-preset", "fast", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", `${out}.tmp.mp4`]);
    await rename(`${out}.tmp.mp4`, out);
  }
  for (const name of await readdir(dir)) {
    if (/^picture-\w+\.mp4$/.test(name) && join(dir, name) !== out) await rm(join(dir, name), { force: true }).catch(() => {});
  }
  return out;
}

/** Writes the film's manifest from the filmed scenes. Returns how many scenes it holds, and what to tell the person. */
export async function assembleFilm(user: User, videoId: string, options: { musicBed?: string } = {}): Promise<{ scenes: number; notes: string[] }> {
  const setup = loadPlanSetup(user, videoId);
  const filmed: { index: number; state: SceneState; durationMs: number }[] = [];
  // Scenes the person asked to cut out of the film (`skip.json` beside the scenes): filmed and kept, just not in the film.
  const skipped: number[] = await readFile(join(paperDir(videoId), "skip.json"), "utf8").then((t) => (JSON.parse(t) as { scenes?: number[] }).scenes ?? [], () => []);
  for (const scene of setup.version.scenes) {
    const state = await loadState(videoId, scene.index);
    if (!isBuilt(videoId, scene, state)) break;
    if (skipped.includes(scene.index)) continue;
    filmed.push({ index: scene.index, state: state!, durationMs: sceneMs(state!.shots) });
  }
  if (filmed.length === 0) return { scenes: 0, notes: ["Cảnh đầu chưa quay xong: chưa ghép được phim (phim ghép lần lượt từ cảnh đầu)."] };
  const laid = layScenes(filmed);
  const picture = await joinScenes(videoId, filmed.map((s) => clipFile(videoId, s.index)), filmed, laid, filmed.map((s) => `${s.index}:${s.state.builtAt}:${Math.round(statSync(clipFile(videoId, s.index)).mtimeMs)}`).join("|"));
  const run: FilmRunScene[] = filmed.map((s, i) => {
    const l = laid[i]!;
    const head = l.trimHead * FRAME_MS;
    const placed = s.state.shots.flatMap((shot) => {
      const startMs = Math.max(0, Math.round(shot.startMs - head));
      const endMs = Math.min(l.durationMs, Math.round(shot.startMs + shot.durationMs - head));
      return endMs > startMs ? [{ ...shot, startMs, durationMs: endMs - startMs }] : [];
    });
    return { index: s.index, state: s.state, startMs: l.startMs, durationMs: l.durationMs, shiftMs: Math.round(head), placed };
  });
  const lead = (scene: number) => LEAD_MS - (run.find((s) => s.index === scene)?.shiftMs ?? 0);
  return composeFilm({
    user, videoId, setup, run, picture, engine: "papercraft", fps: PAPER_FPS, workDir: paperDir(videoId),
    leadMs: lead, stillOf: (scene, order) => stillFile(videoId, scene, order), ...(options.musicBed ? { musicBed: options.musicBed } : {}),
  });
}

/** A scene of a film to compose: where it sits, its voice take, subtitle lines and shots (each with the sounds it asks for). */
export interface FilmRunScene {
  index: number;
  state: Pick<SceneState, "voiceFile" | "voiceMs" | "lines" | "shots">;
  startMs: number;
  durationMs: number;
  /** The quiet cut from the start of the scene's clip (its sounds and shots were timed from the uncut clip). */
  shiftMs?: number;
  /** The scene's shots as laid in the film (relative to its start); absent: the shots of its state. */
  placed?: { order: number; startMs: number; durationMs: number }[];
}

export interface ComposeOptions {
  user: User;
  videoId: string;
  setup: ReturnType<typeof loadPlanSetup>;
  run: FilmRunScene[];
  /** The scenes' clips as one picture (without words and sound). */
  picture: string;
  engine: NonNullable<FilmManifest["engine"]>;
  fps: number;
  /** A folder of this video's film maker, where the library sounds are kept. */
  workDir: string;
  /** Where the voice starts in a scene. */
  leadMs: (scene: number) => number;
  /** The still picture of a shot. */
  stillOf: (scene: number, order: number) => string;
  /** A library music track laid under the whole film (a choice made for one video; the app's own rule keeps music to the stretches that need it). */
  musicBed?: string;
}

/** The film's manifest from filmed scenes: voice (house loudness), the sound step's effects, music, subtitles. */
export async function composeFilm(opts: ComposeOptions): Promise<{ scenes: number; notes: string[] }> {
  const { user, videoId, setup, run, picture, engine, fps, workDir, leadMs, stillOf, musicBed } = opts;
  const notes: string[] = [];
  const durationMs = run.reduce((sum, s) => sum + s.durationMs, 0);

  const voice: FilmSound[] = [];
  const captions: FilmManifest["captions"] = [];
  for (const s of run) {
    if (!s.state.voiceFile) continue;
    const heard = await voiceLoudness(s.state.voiceFile);
    // Brought to the house loudness; the few peaks this lifts over the ceiling are held by the film's limiter at export
    // (holding the gain back instead left the MP4 2 dB quiet).
    const gain = heard ? Math.max(-VOICE_GAIN_RANGE_DB, Math.min(VOICE_GAIN_RANGE_DB, VOICE_TARGET_LUFS - heard.integrated)) : 0;
    voice.push({
      scene: s.index, file: rel(s.state.voiceFile), atMs: s.startMs + leadMs(s.index), inMs: 0, durationMs: s.state.voiceMs, fileMs: s.state.voiceMs,
      volume: Math.round(10 ** (gain / 20) * 1000) / 1000, fadeInMs: 15, fadeOutMs: 15,
    });
    for (const line of s.state.lines) captions.push({ scene: s.index, startMs: s.startMs + leadMs(s.index) + line.fromMs, durationMs: line.toMs - line.fromMs, text: line.text });
  }
  const speech = captions.map((c) => ({ startMs: c.startMs, endMs: c.startMs + c.durationMs }));
  const speaking = (from: number, to: number) => speech.find((c) => c.startMs < to && c.endMs > from);
  const genre = setup.video.videoGenre;

  // ---- effects: the moments the storyboard named, each given a library sound by the app's sound step
  const moments: (SoundMomentItem & { atMs: number; scene: number; shotEndMs: number; sceneEndMs: number; shotStartMs: number })[] = run.flatMap((s) =>
    s.state.shots.flatMap((shot) =>
      shot.sounds.map((sound, n) => {
        const atMs = Math.max(s.startMs, Math.round(s.startMs + shot.startMs + Math.min(Math.max(0, sound.at * 1000), Math.max(0, shot.durationMs - 100)) - (s.shiftMs ?? 0)));
        return {
          id: `m${s.index}-${shot.order}-${n + 1}`,
          kind: "planned" as const,
          atSec: Math.round(atMs / 100) / 10,
          what: sound.what,
          said: captions.filter((c) => c.startMs < atMs + 1500 && c.startMs + c.durationMs > atMs - 1500).map((c) => c.text).join(" "),
          sceneRole: setup.version.scenes.find((v) => v.index === s.index)?.narrativeRole ?? "",
          atMs,
          scene: s.index,
          shotEndMs: Math.round(s.startMs + shot.startMs + shot.durationMs - (s.shiftMs ?? 0)),
          sceneEndMs: s.startMs + s.durationMs,
          shotStartMs: Math.round(s.startMs + shot.startMs - (s.shiftMs ?? 0)),
        };
      }),
    ),
  );
  const sounds: FilmManifest["sounds"] = [];
  if (moments.length) {
    const library = await soundLibrary();
    const chosen = await soundPicksFor(
      user,
      moments.map(({ atMs: _atMs, scene: _scene, shotEndMs: _end, sceneEndMs: _sceneEnd, shotStartMs: _shotStart, ...m }) => m),
      library,
      new Map(moments.map((m) => [m.id, { sceneIndex: m.scene, startSec: (run.find((s) => s.index === m.scene)?.startMs ?? 0) / 1000 }])),
      genre ? VIDEO_GENRE_WORDS[genre] : undefined,
      memeGapFor(genre),
      "code",
    );
    if (chosen.note) notes.push(chosen.note);
    if (chosen.wanted.length) notes.push(`Thư viện âm còn thiếu: ${chosen.wanted.join("; ")}`);
    const byId = new Map(library.map((sound) => [sound.id, sound]));
    const paperAt: number[] = [];
    const place = async (sound: LibrarySound, scene: number, atMs: number, inMs: number, length: number, fadeInMs: number, fadeOutMs: number, bed = false) => {
      const level = await soundLevel(sound.path, inMs, length);
      // A window with nothing in it (the library's start point fell before the real click: mouse-click-hd played 330 ms of
      // silence at volume 2 in scene 7) is no sound: leave it out and say so.
      if (level !== null && level.max < -60) {
        notes.push(`Bỏ sound "${sound.id}" ở cảnh ${scene}: đoạn phát im lặng (điểm vào ${inMs} ms nằm trước tiếng thật).`);
        return;
      }
      const over = speaking(atMs, atMs + Math.min(length, 800));
      if (sound.id.startsWith("paper:")) paperAt.push(atMs);
      const under = bed ? NATURE_BED_UNDER_VOICE_DB : over ? SFX_UNDER_VOICE_DB : SFX_IN_PAUSE_UNDER_DB;
      sounds.push({
        kind: "sfx", scene, file: await keep(workDir, sound.path), atMs, inMs, durationMs: length, fileMs: sound.durationMs, fadeInMs, fadeOutMs,
        volume: level === null ? 0.3 : sfxVolume(level, VOICE_PEAK_CEILING_DB, under, bed || over ? SFX_PEAK_UNDER_VOICE_PEAK_DB : SFX_PEAK_IN_PAUSE_UNDER_DB, bed ? 0 : length),
      });
    };
    // Variety (the user, 16/12/2026: "sound effect chọn chán quá"): one sound is heard at most MAX_SAME times a film,
    // then the least-used library sound of the same meaning stands in.
    const used = new Map<string, number>();
    const alternative = (meaning: string, avoid?: string): LibrarySound | undefined =>
      library
        .filter((s) => s.meanings.includes(meaning as never) && !s.meme && s.id !== avoid && !PAPER_LEAVES.includes(s.id))
        .sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0) || a.id.localeCompare(b.id))[0];
    const fresh = (sound: LibrarySound, meaning: string): LibrarySound => {
      if ((used.get(sound.id) ?? 0) < MAX_SAME) return sound;
      const other = alternative(meaning, sound.id);
      return other && (used.get(other.id) ?? 0) < (used.get(sound.id) ?? 0) ? other : sound;
    };
    const take = (sound: LibrarySound) => used.set(sound.id, (used.get(sound.id) ?? 0) + 1);
    let filled = 0;
    const missing: { scene: number; atMs: number; what: string }[] = [];
    let last = -Infinity;
    let lastRiser = -Infinity;
    for (const moment of [...moments].sort((a, b) => a.atMs - b.atMs)) {
      const pick = chosen.picks.get(moment.id);
      if (!pick) continue;
      let sound = pick.soundId ? byId.get(pick.soundId) : undefined;
      // A moment the AI left silent only because the library lacks the real sound gets the library's sound of the same
      // meaning when it is a paper-world action (a card snapping up, cloth set down, a tick) — never for real things
      // the library doesn't have (engines, horns, birds, steps, breath): those are reported as missing instead. A
      // silence the AI chose (no `need`: audio-mix §7 "chọn cả chỗ im", e.g. the pocket before a main moment) or one the
      // skill review dropped stays silent.
      if (!sound && pick.lacking && FILL_MEANINGS.has(pick.meaning) && !REAL_ONLY.test(moment.what)) {
        sound = alternative(pick.meaning);
        if (sound) filled++;
      }
      if (!sound) {
        if (pick.lacking) missing.push({ scene: moment.scene, atMs: moment.atMs, what: moment.what });
        continue;
      }
      sound = fresh(sound, pick.meaning);
      const comedy = SOUND_MEANINGS[pick.meaning].comedy;
      let atMs = moment.atMs;
      // A comic accent answers the words, it doesn't talk over them (audio-mix: it lands after the line).
      if (comedy || sound.meme) {
        const over = speaking(atMs, atMs + 300);
        if (over) atMs = over.endMs;
      }
      // A nature bed (a far cicada chorus) runs under the scene, not as an accent: the gap between accents doesn't
      // drop it, and it doesn't push the next accent away (Khẩu trang V16: the chorus lost to the scene's first "ting").
      const bed = pick.meaning === "nature" && sound.activeMs >= NATURE_BED_MIN_MS;
      if ((!bed && atMs - last < SFX_MIN_GAP_MS) || atMs >= durationMs - 200) continue;
      if (bed) {
        const length = Math.min(sound.durationMs - sound.startMs, moment.sceneEndMs - atMs, durationMs - atMs);
        if (length >= 400) await place(sound, moment.scene, atMs, sound.startMs, length, 600, Math.min(800, Math.floor(length / 3)), true);
        take(sound);
        continue;
      }
      const lead = pick.leadInId ? byId.get(pick.leadInId) : undefined;
      if (lead && atMs - lastRiser >= RISER_MIN_GAP_MS) {
        const end = atMs - RISER_BREATH_MS;
        const length = Math.min(lead.activeMs, RISER_MAX_MS, end);
        if (length >= RISER_MIN_MS) {
          await place(lead, moment.scene, end - length, Math.max(0, lead.startMs + lead.activeMs - length), length, Math.min(250, Math.floor(length / 3)), 20);
          lastRiser = atMs;
        }
      }
      const whole = Math.min(sound.activeMs + SFX_TAIL_MS, sound.durationMs - sound.startMs, comedy ? COMEDY_MAX_MS : SOUND_PLAYOUT_MAX_MS);
      // Steps sound only while someone walks in the picture (audio-mix §7, the user 16/12/2026: "tiếng giày bước đi như
      // trong phim"): a walking or pedalling file is a long loop, so it stops with the shot that shows it, a few steps
      // at most; the place's nature (cicadas, leaves) stops with its scene. Never carried into the next scene.
      const walk =
        pick.meaning === "footsteps" || pick.meaning === "bicycle"
          ? Math.max(400, Math.min(FOOTSTEPS_MAX_MS, moment.shotEndMs - atMs))
          : pick.meaning === "nature"
            ? Math.max(400, moment.sceneEndMs - atMs)
            : Infinity;
      const length = Math.min(whole, walk, durationMs - atMs);
      // An action done again and again (each weekday ticked off, each colour shown): one sound on every beat, the same
      // sound a little quieter or louder each time (audio-mix §7; the user 16/12/2026: "nhiều hành động nên lồng sound
      // vào mỗi hành động"). One beat: the moment alone.
      const at = beatsOf(moment.what, atMs, moment.shotStartMs, moment.shotEndMs);
      for (const [n, beat] of at.entries()) {
        if (beat >= durationMs - 200) break;
        const beatLength = Math.min(length, durationMs - beat, at.length > 1 ? Math.max(200, (at[n + 1] ?? beat + length) - beat + SFX_TAIL_MS) : length);
        await place(sound, moment.scene, beat, sound.startMs, beatLength, 0, beatLength < whole ? Math.min(300, Math.floor(beatLength / 3)) : 0);
        const laid = sounds[sounds.length - 1]!;
        laid.volume = Math.round(laid.volume * BEAT_GAIN[n % BEAT_GAIN.length]! * 1000) / 1000;
        last = beat;
      }
      take(sound);
    }
    if (filled) notes.push(`Âm: điền ${filled} chỗ AI để trống bằng âm cùng nghĩa trong thư viện.`);

    // A moment the library has no sound for gets a silent, named slot on the effects track (the user, 16/12/2026: "chỗ
    // nào thiếu âm thanh thì báo lại và chèn sẵn khung chèn sound vào đó"): Dựng shows it as "CHÈN ÂM – …", and its
    // "replace" puts the real sound in. Two asks alike within 1.5 s of one scene are one slot.
    const slots: typeof missing = [];
    for (const m of missing.sort((a, b) => a.atMs - b.atMs)) {
      const label = slotLabel(m.what);
      if (slots.some((s) => s.scene === m.scene && Math.abs(s.atMs - m.atMs) < 1500 && slotLabel(s.what) === label)) continue;
      slots.push(m);
    }
    for (const m of slots) {
      const file = await slotFile(workDir, `CHÈN ÂM c${m.scene} – ${slotLabel(m.what)}`);
      const length = Math.min(SLOT_MS, Math.max(300, durationMs - m.atMs));
      sounds.push({ kind: "sfx", scene: m.scene, file: rel(file), atMs: m.atMs, inMs: 0, durationMs: length, fileMs: SLOT_MS, fadeInMs: 0, fadeOutMs: 0, volume: 1 });
    }
    if (slots.length) {
      notes.push(
        `Thiếu âm ở ${slots.length} chỗ — đã đặt khung "CHÈN ÂM" trên dòng hiệu ứng ở bước Dựng, bấm vào khung rồi thay bằng âm thật: ` +
          slots.map((m) => `cảnh ${m.scene} ${(m.atMs / 1000).toFixed(1)} s: ${slotLabel(m.what)}`).join("; "),
      );
    }

    // What moves on screen with no sound under it (a shot cut inside a scene, cards popping, a person moving), found
    // by measuring the picture: a soft paper sound there. Scene joins have their page turn below.
    const joinsAt = run.slice(1).map((s) => s.startMs);
    const heard = () => sounds.map((s) => s.atMs);
    let added = 0;
    for (const event of await motionEvents(picture, workDir)) {
      if (joinsAt.some((j) => Math.abs(j - event.atMs) < 600)) continue;
      if (heard().some((at) => Math.abs(at - event.atMs) < (event.cut ? 700 : 1000))) continue;
      if (event.atMs >= durationMs - 400) continue;
      const scene = [...run].reverse().find((s) => s.startMs <= event.atMs)?.index ?? run[0]!.index;
      const sound = alternative(event.cut ? "whoosh" : added % 2 ? "rustle" : "pop");
      if (!sound) continue;
      const length = Math.min(sound.activeMs + SFX_TAIL_MS, sound.durationMs - sound.startMs, MOTION_MAX_MS);
      await place(sound, scene, Math.max(0, event.atMs - (event.cut ? 80 : 0)), sound.startMs, length, 0, 40);
      sounds[sounds.length - 1]!.volume = Math.round(sounds[sounds.length - 1]!.volume * MOTION_LEVEL * 1000) / 1000;
      take(sound);
      added++;
    }
    if (added) notes.push(`Âm: thêm ${added} tiếng giấy nhỏ ở chỗ hình chuyển động/cắt shot mà chưa có âm.`);

    // Paper: every scene change is a page turning, so it always has a paper sound (the default), whatever else the sound
    // step put there (its own sounds stay). One already there within the join's reach is not doubled. The leaves rotate.
    const joins = run.filter((s, n) => n > 0 && s.startMs < durationMs - 600);
    let leaf = -1;
    for (const s of joins) {
      const at = Math.max(0, s.startMs - PAPER_JOIN_LEAD_MS);
      if (paperAt.some((x) => Math.abs(x - at) <= PAPER_JOIN_REACH_MS)) continue;
      // (A "page flip" the listener hears as a bell or a sting is no page: PAPER_LEAVES is a list of names.)
      const has = PAPER_LEAVES.filter((id) => byId.has(id) && !heardTonal(byId.get(id)!));
      if (!has.length) {
        notes.push("Thư viện chưa có âm giấy (lật trang) cho chỗ chuyển cảnh.");
        break;
      }
      leaf = (leaf + 1) % has.length;
      const sound = byId.get(has[leaf]!)!;
      await place(sound, s.index, at, sound.startMs, Math.min(sound.activeMs + SFX_TAIL_MS, sound.durationMs - sound.startMs, PAPER_JOIN_MAX_MS), 0, 40);
    }
  }

  // ---- music: only on the stretches that need it (the script's marks, else the app's music step), never under it all
  let music: FilmManifest["music"];
  if (musicBed && voice.length > 0) {
    // One track under the whole film, well under the voice and swelling a little in its pauses; in at the first frame, out slowly.
    const track = getSystemSoundLibrary().sounds.find((t) => t.id === musicBed && t.category === "music");
    const found = track && findSystemSound(track.id);
    if (!track || !found) notes.push(`Không thấy bài nhạc nền ${musicBed} trong thư viện.`);
    else {
      const path = systemSoundPath(found);
      const trackMs = Math.round(track.duration * 1000);
      const endMs = Math.min(durationMs, trackMs);
      const under = Math.min(MUSIC_UNDER_VOICE_MAX_DB, Math.max(MUSIC_UNDER_VOICE_MIN_DB, 20));
      const cue = {
        name: track.name, path, durationMs: trackMs, lufs: await integratedLufs(path, Math.min(track.duration, 60), 0), targetLufs: VOICE_TARGET_LUFS - under,
        startMs: 0, endMs, sourceStartMs: 0, fadeInMs: 1500, fadeOutMs: 3000, need: "một lớp nhạc nhẹ liền mạch giữa các cảnh", mood: "nhẹ, đều",
      };
      music = { media: [{ id: "mus1", file: await keep(workDir, path), durationMs: trackMs }], clips: musicCueClips(cue, "mus1", pausesBetween(speech, durationMs), [], 1), bed: { name: track.name, lufs: cue.lufs, targetLufs: cue.targetLufs } };
      notes.push(`Nhạc nền chạy suốt phim: ${track.name}${endMs < durationMs ? " (bài ngắn hơn phim: dừng trước cuối)" : ""}.`);
    }
  } else if (setup.recipe.music.enabled && setup.recipe.music.volumeDb > -40 && voice.length > 0) {
    const under = Math.min(MUSIC_UNDER_VOICE_MAX_DB, Math.max(MUSIC_UNDER_VOICE_MIN_DB, -setup.recipe.music.volumeDb));
    try {
      const picked = await musicCuesFor(
        user,
        run.map((s) => {
          const scene = setup.version.scenes.find((v) => v.index === s.index);
          return {
            index: s.index,
            startMs: s.startMs,
            durationMs: s.durationMs,
            said: scene?.narration ?? "",
            setting: scene?.visualDescription ?? "",
            drone: false,
            ...(scene?.music ? { music: scene.music } : {}),
          };
        }),
        speech,
        durationMs,
        VOICE_TARGET_LUFS - under,
        genre ? VIDEO_GENRE_WORDS[genre] : undefined,
        "code",
      );
      if (picked.note) notes.push(picked.note);
      const pauses = pausesBetween(speech, durationMs);
      const media: NonNullable<FilmManifest["music"]>["media"] = [];
      const clips: NonNullable<FilmManifest["music"]>["clips"] = [];
      for (const [n, cue] of picked.cues.entries()) {
        const id = `mus${n + 1}`;
        media.push({ id, file: await keep(workDir, cue.path), durationMs: cue.durationMs });
        clips.push(...musicCueClips(cue, id, pauses, [], n + 1));
      }
      if (clips.length) music = { media, clips };
    } catch (err) {
      logger.warn("paper film music", { videoId, error: err instanceof Error ? err.message : String(err) });
      notes.push("Chưa chọn được nhạc nền cho phim.");
    }
  }

  const manifest: FilmManifest = {
    version: 1,
    engine,
    videoId,
    fps,
    width: setup.canvas.width,
    height: setup.canvas.height,
    durationMs,
    picture: rel(picture),
    pictureHasWords: false,
    scenes: run.map((s) => ({ index: s.index, startMs: s.startMs, durationMs: s.durationMs })),
    shots: run.flatMap((s) =>
      (s.placed ?? s.state.shots).map((shot) => ({ scene: s.index, order: shot.order, startMs: s.startMs + shot.startMs, durationMs: shot.durationMs, still: rel(stillOf(s.index, shot.order)) })),
    ),
    voice,
    sounds,
    captions,
    subtitle: SUBTITLE,
    ...(music ? { music } : {}),
  };
  const dir = filmDir(videoId);
  await mkdir(dir, { recursive: true });
  const file = join(dir, "manifest.json");
  // A film made another way is kept beside, never lost.
  const before = await readFile(file, "utf8").catch(() => null);
  if (before && (JSON.parse(before) as FilmManifest).engine !== engine) {
    await writeFile(join(dir, `manifest.before-${engine}.json`), before);
    notes.push(`Video này đã có bản phim làm cách khác: đã giữ lại ở manifest.before-${engine}.json. Các chỉnh tay cũ ở bước Dựng có thể không còn khớp.`);
  }
  await writeFile(`${file}.tmp`, JSON.stringify(manifest, null, 1));
  await rename(`${file}.tmp`, file);
  return { scenes: run.length, notes };
}

/** How many scenes the paper film on disk holds (0: none yet; a film made another way is not one). */
export async function filmScenes(videoId: string): Promise<number> {
  const manifest = await readFile(join(filmDir(videoId), "manifest.json"), "utf8").catch(() => null);
  if (!manifest) return 0;
  const film = JSON.parse(manifest) as FilmManifest;
  return film.engine === "papercraft" ? film.scenes.length : 0;
}
