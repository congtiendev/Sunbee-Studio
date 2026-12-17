import { spawn } from "node:child_process";
import { fileMemo } from "../../services/file-memo.js";
import type { PlannedSound } from "../../../shared/types.js";
import type { SoundMeaning } from "./sound-library.js";

/**
 * Levels and spacing of the sound layers (voice, effects, beds, music, ambience, the mix) and the
 * measurements they're levelled by. Shared by every video format: the picture track differs, the sound
 * rules don't.
 */

/**
 * A sound effect is levelled by how loud it SOUNDS (its played part's mean level), not by its peak:
 * a soft sound with a low peak (a page turn) used to end up 17 dB under the voice and vanish, a click
 * with a sharp peak was squashed. It sits this far under the voice's loudness while the voice speaks…
 */
export const SFX_UNDER_VOICE_DB = 9;

/** …and this far in a pause (a comic accent after the line)… */
export const SFX_IN_PAUSE_UNDER_DB = 4;

/** …while its peak stays this far under the voice's own peak (speaking / in a pause); never louder than this volume. */
export const SFX_PEAK_UNDER_VOICE_PEAK_DB = 8;

export const SFX_PEAK_IN_PAUSE_UNDER_DB = 4;

export const SFX_MAX_VOLUME = 2;

/** The music bed sits this far under the voice's loudness while it speaks (whatever the recipe says, within this range). */
export const MUSIC_UNDER_VOICE_MIN_DB = 10;

export const MUSIC_UNDER_VOICE_MAX_DB = 16;

/** A scene bed running into a music cue keeps going this long into it, fading out (a hand-over, not a cut). */
export const BED_HANDOVER_MS = 750;

/** Plain reveal pops (an icon appearing, nothing more to say): not closer than this to each other. */
export const PLAIN_POP_GAP_MS = 5000;

/** The voice is brought to about this loudness (the mix is the voice), its true peak under this… */
export const VOICE_TARGET_LUFS = -14;

export const VOICE_PEAK_CEILING_DB = -2;

/** …by at most this much either way. */
export const VOICE_GAIN_RANGE_DB = 6;

/** A whoosh starts this long before the move it carries. */
export const WHOOSH_LEAD_MS = 80;

/** A hand-picked sound moves to the moment its thing appears, when that's this soon after the cut. */
export const PICKED_ALIGN_MS = 4000;

/** Meanings that say "this just happened" once: not again within this long (one ping per notification). */
export const ONCE_IN_A_WHILE = new Set<SoundMeaning>(["notify", "chapter", "thump", "impact", "drop", "warm", "idea", "money", "pop"]);

export const SAME_MEANING_GAP_MS = 5000;

/** Meme accents never closer than this, and never longer than this. */
export const COMEDY_GAP_MS = 8000;
/** …in a COMEDY video, meme sounds are the first choice (user, 22/11/2026: "video hài thì sound nên ưu tiên dùng sound meme"): this close. */
export const COMEDY_GENRE_GAP_MS = 3500;
/** The spacing of meme accents for a video of this genre. */
export const memeGapFor = (videoGenre: string | undefined | null): number => (videoGenre === "comedy" ? COMEDY_GENRE_GAP_MS : COMEDY_GAP_MS);

export const COMEDY_MAX_MS = 3000;
/** An effect plays to its own end (its sounding part + tail), up to this — never cut by a cut or the video's end. */
export const SOUND_PLAYOUT_MAX_MS = 8000;
/** The video ends this long after its last effect has rung out. */
export const END_AFTER_SOUND_MS = 200;

/** An effect plays this long past where it stops ringing (its tail). */
export const SFX_TAIL_MS = 250;

/**
 * A riser BUILDS into its moment: it ends a breath before it (then the hit lands), plays at most the last
 * few seconds of its build, and comes at most once in a while (anticipation that's always there isn't).
 */
export const RISER_BREATH_MS = 120;

export const RISER_MAX_MS = 3000;

export const RISER_MIN_MS = 600;

export const RISER_MIN_GAP_MS = 20_000;

/** A braam rings up to this long. */
export const BRAAM_MAX_MS = 6000;

/**
 * A bed under a scene (a drone, ticking) sits this far under the voice's loudness, plays at most this
 * long, fades in and out over this long; a short file loops with a cross-fade. Ticking starts this much
 * quieter and builds to full as time runs out, then stops dead.
 */
export const BED_UNDER_VOICE_DB = 15;

export const BED_MAX_MS = 30_000;

export const BED_MIN_MS = 1500;

export const BED_FADE_MS = 1000;

export const BED_LOOP_CROSSFADE_MS = 800;

export const CLOCK_START_GAIN = 0.3;

/** A bed on something appearing (an hourglass, a countdown) plays at most this long. */
export const BED_ON_ITEM_MAX_MS = 6000;

/** Words of a scene about time running out: its bed is ticking, even without AI. */
export const TIME_PRESSURE = /đếm ngược|hạn chót|deadline|hết giờ|chỉ còn \d+ (?:giây|phút)|sắp hết thời gian/i;

/** Ambience sits this far under the voice's loudness: unnoticed until it's gone. */
// (22/11/2026: 24 dB under the voice was inaudible in a silent beat — "một số cảnh bị im lặng"; 20 dB is a room you can just hear.)
// (17/12/2026, Kẽm V14: "chưa nghe được âm nền" — at 20 dB it was in the MP4 but not heard on ordinary speakers; now 14 dB.
// "Dựng" also has a slider that moves every ambience clip at once.)
export const AMBIENCE_UNDER_VOICE_DB = 14;
/**
 * A place whose sound source fills the picture close by (a queue of motorbikes at the red light, a packed market):
 * heard plainly, not as a far bed (the user 16/12/2026, Khẩu trang V14 scene 10: "chỗ này có nhiều xe máy không nghe
 * tiếng gì cả" — the traffic in front of the camera sat 20 dB under the voice).
 */
export const AMBIENCE_NEAR_UNDER_VOICE_DB = 8;
/**
 * A place's nature heard through the whole scene (a far chorus of cicadas over a summer street): a bed, not an
 * accent, so it sits between the effects (9 dB under the voice) and the place ambience (20 dB): Khẩu trang V16,
 * where the chorus was dropped for landing with the scene's first accent.
 */
export const NATURE_BED_UNDER_VOICE_DB = 16;
/** A nature sound at least this long is a bed under the scene (a chorus), not a one-off (a leaf rustle). */
export const NATURE_BED_MIN_MS = 3000;

/** The whole mix: no 100 ms window above this sample peak (an effect making it run hotter is turned down by at most this much)… */
export const MIX_PEAK_CEILING_DB = -1;

export const MIX_MAX_CUT_DB = 6;

/** …and its loudness within this of the voice's target. */
export const MIX_LUFS_TOLERANCE = 2;

/** The whole mix under the target by more than this is lifted (every clip by one gain)… */
export const MIX_MAKEUP_MIN_DB = 0.5;
/** …by at most this… */
export const MIX_MAKEUP_MAX_DB = 6;
/** …keeping its true peak this far under MIX_PEAK_CEILING_DB. */
export const MIX_MAKEUP_MARGIN_DB = 0.3;

/** A moment a sound could go with, and what it would mean (null: only if the AI finds one). */
export interface SoundEvent {
  /** A device still ringing from an earlier shot: its meaning's own sound (never the AI's choice), until `untilMs`. */
  rings?: { untilMs: number };
  atMs: number;
  /** "planned": a sound the scene step's edit plan asked for (`planned` says what). */
  kind: "appear" | "punchline" | "chapter" | "hero" | "planned";
  meaning: SoundMeaning | null;
  about: string;
  sceneIndex: number;
  priority: number;
  planned?: PlannedSound;
  /** The sound of a held reaction (`shared/hold-reaction.ts`): never thinned, and reported when none fits — the shot has no words. */
  mustSound?: boolean;
}

/** A planned sound that is a comic accent (it may be a meme sound; it lands after the words it closes). */
export function comicPlanned(sound: PlannedSound | undefined): boolean {
  return Boolean(sound) && /hài|meme|comedy/i.test(`${sound!.fn} ${sound!.emotion}`);
}

const loudnessCache = new Map<string, Promise<{ integrated: number; truePeak: number } | null>>();

/** A voice file's integrated loudness (LUFS) and true peak (dBTP), from ffmpeg's EBU R128 scanner. */
export function voiceLoudness(path: string): Promise<{ integrated: number; truePeak: number } | null> {
  let cached = loudnessCache.get(path);
  if (!cached) {
    cached = fileMemo("loudness", path, "", () => new Promise<{ integrated: number; truePeak: number } | null>((resolve) => {
      const child = spawn("ffmpeg", ["-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"]);
      let err = "";
      child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
      child.on("error", () => resolve(null));
      child.on("close", () => {
        const summary = err.slice(err.lastIndexOf("Summary:"));
        const integrated = /I:\s*(-?[\d.]+) LUFS/.exec(summary);
        const peak = /True peak:\s*Peak:\s*(-?[\d.]+) dBFS/.exec(summary);
        resolve(integrated && peak ? { integrated: Number(integrated[1]), truePeak: Number(peak[1]) } : null);
      });
    }), (value) => value !== null);
    loudnessCache.set(path, cached);
  }
  return cached;
}

const levelCache = new Map<string, Promise<{ mean: number; max: number } | null>>();

/**
 * A sound's mean level (dBFS) and peak over the part an effect plays (from `startMs`, `activeMs` long —
 * its silence and long tail don't count), measured with ffmpeg.
 */
export function soundLevel(path: string, startMs = 0, activeMs = SFX_MAX_MS): Promise<{ mean: number; max: number } | null> {
  const window = [Math.max(0, startMs), Math.max(100, Math.min(activeMs, SFX_MAX_MS))] as const;
  const key = `${path}|${window[0]}|${window[1]}`;
  let cached = levelCache.get(key);
  if (!cached) {
    cached = fileMemo("level", path, `${window[0]}|${window[1]}`, () => new Promise<{ mean: number; max: number } | null>((resolve) => {
      const child = spawn("ffmpeg", ["-hide_banner", "-nostats", "-ss", String(window[0] / 1000), "-t", String(window[1] / 1000), "-i", path, "-af", "volumedetect", "-f", "null", "-"]);
      let err = "";
      child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
      child.on("error", () => resolve(null));
      child.on("close", () => {
        const mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(err);
        const max = /max_volume:\s*(-?[\d.]+) dB/.exec(err);
        resolve(mean && max ? { mean: Number(mean[1]), max: Number(max[1]) } : null);
      });
    }), (value) => value !== null);
    levelCache.set(key, cached);
  }
  return cached;
}

/**
 * A sound that keeps going (a breath, a sigh, a rustle, 2 s of hiss) is judged by its mean like a click, but the ear
 * adds up its whole length: at 9 dB under the voice a 2.3 s sigh sounded like a vacuum cleaner (the user, 17/12/2026, a
 * "thở dài bằng mũi" in scene 3 of the Noel set). Each doubling of its length past 0.8 s sits this much further
 * under the voice (up to MAX).
 */
export const SUSTAINED_FROM_MS = 800;
export const SUSTAINED_DB_PER_DOUBLING = 5;
export const SUSTAINED_MAX_EXTRA_DB = 10;
export function sustainedExtraDb(playMs: number): number {
  if (playMs <= SUSTAINED_FROM_MS) return 0;
  return Math.min(SUSTAINED_MAX_EXTRA_DB, SUSTAINED_DB_PER_DOUBLING * Math.log2(playMs / SUSTAINED_FROM_MS));
}

/**
 * The volume that puts an effect at `loudnessUnderDb` under the voice's loudness (judged by its played
 * part's mean level) without its peak passing `peakUnderDb` under the voice's peak.
 */
export function sfxVolume(level: { mean: number; max: number }, voicePeakDb: number, loudnessUnderDb: number, peakUnderDb: number, playMs = 0): number {
  const gainDb = Math.min(VOICE_TARGET_LUFS - loudnessUnderDb - sustainedExtraDb(playMs) - level.mean, voicePeakDb - peakUnderDb - level.max);
  return Math.round(Math.min(SFX_MAX_VOLUME, 10 ** (gainDb / 20)) * 1000) / 1000;
}

/** Sound effects never closer than this. */
export const SFX_MIN_GAP_MS = 600;

/** A sound effect is cut to at most this long (they're accents, not beds). */
export const SFX_MAX_MS = 2500;

/** A sound picked for a scene by hand plays whole, up to this long, at least this loud. */
export const PICKED_SFX_MAX_MS = 8000;

export const PICKED_SFX_VOLUME = 0.6;
