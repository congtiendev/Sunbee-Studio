import { CAPCUT_SUPPORTED } from "../../services/capcut/support.js";
import type { EditPlanDiagnostic, EditPlanResponse, EditPlanScene, EditPlanWarning } from "../../../shared/edit-plan.js";
import type { EditRecipe } from "../../../shared/edit-recipe.js";
import {
  DEFAULT_SUBTITLE_STYLE,
  TIMELINE_VERSION,
  type AudioClip,
  type SubtitleCue,
  type TextClip,
  type Timeline,
  type TimelineMedia,
  type VisualClip,
} from "../../../shared/timeline.js";
import type { ScriptAnalysisRecord, StyleTemplate, User, VideoSummary } from "../../../shared/types.js";
import { graphicsSkillOf } from "../script/context-loader.js";
import { ambienceClips, ambienceFor } from "./ambience.js";
import { deadAir } from "./dead-air.js";
import { memeMeaningFor } from "./meme-sounds.js";
import {
  AMBIENCE_UNDER_VOICE_DB,
  BED_FADE_MS,
  BED_HANDOVER_MS,
  BED_LOOP_CROSSFADE_MS,
  BED_MAX_MS,
  BED_MIN_MS,
  BED_ON_ITEM_MAX_MS,
  BED_UNDER_VOICE_DB,
  BRAAM_MAX_MS,
  CLOCK_START_GAIN,
  memeGapFor,
  END_AFTER_SOUND_MS,
  SOUND_PLAYOUT_MAX_MS,
  MIX_LUFS_TOLERANCE,
  MIX_MAKEUP_MARGIN_DB,
  MIX_MAKEUP_MAX_DB,
  MIX_MAKEUP_MIN_DB,
  MIX_MAX_CUT_DB,
  MIX_PEAK_CEILING_DB,
  MUSIC_UNDER_VOICE_MAX_DB,
  MUSIC_UNDER_VOICE_MIN_DB,
  ONCE_IN_A_WHILE,
  PICKED_ALIGN_MS,
  PICKED_SFX_MAX_MS,
  PICKED_SFX_VOLUME,
  PLAIN_POP_GAP_MS,
  RISER_BREATH_MS,
  RISER_MAX_MS,
  RISER_MIN_GAP_MS,
  RISER_MIN_MS,
  SAME_MEANING_GAP_MS,
  SFX_IN_PAUSE_UNDER_DB,
  SFX_MAX_MS,
  SFX_MIN_GAP_MS,
  SFX_PEAK_IN_PAUSE_UNDER_DB,
  SFX_PEAK_UNDER_VOICE_PEAK_DB,
  SFX_TAIL_MS,
  SFX_UNDER_VOICE_DB,
  sfxVolume,
  type SoundEvent,
  soundLevel,
  TIME_PRESSURE,
  VOICE_GAIN_RANGE_DB,
  VOICE_PEAK_CEILING_DB,
  VOICE_TARGET_LUFS,
  voiceLoudness,
  WHOOSH_LEAD_MS,
  comicPlanned,
} from "./audio-levels.js";
import { measureMix } from "./mix-check.js";
import { effectDips, pausesBetween } from "./music-bed.js";
import { musicCueClips, musicCuesFor } from "./music-cues.js";
import { soundPicksFor, type MomentScene } from "./sound-direction.js";
import { VIDEO_GENRE_WORDS } from "../../../shared/video-format.js";
import { BED_MEANINGS, LEAD_IN_MEANINGS, ONCE_PER_VIDEO, SOUND_MEANINGS, soundForMeaning, soundLibrary, type LibrarySound, type SoundMeaning } from "./sound-library.js";
import { textDirectionFor } from "./text-direction.js";
import type { TextFonts } from "./text-fonts.js";
import { finishTexts, isHeadingText, speechText, withSubtitleKeys, type TextRole } from "./text-motion.js";
import { reportBuild } from "./fresh-build.js";
import { addSwarmCursors } from "./swarm-cursors.js";
import { emitBuildDone, emitNewAudio, emitTexts } from "./build-events.js";

/**
 * The part of an edit plan every video format shares, once its picture track is laid: the voice levelled,
 * the sound effects, beds, music and ambience placed and levelled, the whole mix measured, the on-screen
 * texts' motion finished, the subtitles a headline replaces hidden — then the timeline assembled.
 * A format's builder (image today; clip later) fills the context and hands over.
 */

type Caller = Pick<User, "id" | "role">;

/** Adds a diagnostic (not auto-fixed unless it says so). */
export type Diag = (d: Omit<EditPlanDiagnostic, "autoFixed"> & { autoFixed?: boolean }) => void;

/** A sound picked for a scene by hand (Assets step): always played, whole, on the moment it belongs to. */
export interface PickedSound {
  atMs: number;
  path: string;
  durationMs: number;
  label: string;
  meaning: SoundMeaning | null;
}

export interface FinishContext {
  caller: Caller;
  admin: boolean;
  video: VideoSummary;
  version: ScriptAnalysisRecord;
  videoId: string;
  recipe: EditRecipe;
  editSkill: StyleTemplate | null;
  canvas: Timeline["canvas"];
  fonts: TextFonts;
  /** Shared with the format builder: ids are handed out as `m${media.size + 1}`. */
  media: Map<string, TimelineMedia>;
  visual: VisualClip[];
  texts: TextClip[];
  /** The subtitles shown (a headline may still hide some). */
  subtitles: SubtitleCue[];
  /** Where the voice speaks, every line, shown or not: what effects, music and text timing follow. */
  speech: SubtitleCue[];
  scenes: EditPlanScene[];
  /** Voice clips, ids `vo-…`; keyword texts end in `-t<n>` (the text roles rely on it). */
  voiceClips: AudioClip[];
  pickedSfx: PickedSound[];
  sfxEvents: SoundEvent[];
  transitions: NonNullable<Timeline["transitions"]>;
  effects: NonNullable<Timeline["effects"]>;
  warnings: EditPlanWarning[];
  diagnostics: EditPlanDiagnostic[];
  diag: Diag;
  freshTexts: Set<TextClip>;
  textWords: Map<TextClip, number[]>;
  /** Where the timeline ends. */
  cursor: number;
  /** Scenes with narration but no voice yet (timing is estimated while any are left). */
  unvoiced: number;
  /** The format's own checks, run once the texts are final, right before the timeline is assembled. */
  beforeAssemble?: () => void;
}

export async function finishPlan(ctx: FinishContext): Promise<EditPlanResponse> {
  const {
    caller,
    video,
    version,
    videoId,
    recipe,
    editSkill,
    canvas,
    fonts,
    media,
    visual,
    texts,
    subtitles,
    speech,
    scenes,
    voiceClips,
    pickedSfx,
    sfxEvents,
    transitions,
    effects,
    warnings,
    diagnostics,
    diag,
    freshTexts,
    textWords,
    cursor: builtEnd,
    unvoiced,
  } = ctx;
  /** Where the video ends: the build's end, pushed later when the last sound effect still rings past it. */
  let cursor = builtEnd;
  const audio: AudioClip[] = [...voiceClips];
  /** Step 3's editor view hears of each sound, music and ambience clip once, as its stage adds it. */
  const sentAudio = new Set<string>();
  // The recipe's effect level is how far under the voice's loudness an effect sits while it speaks (default 9 dB).
  const underVoiceDb = Math.max(SFX_IN_PAUSE_UNDER_DB, -recipe.sfx.volumeDb || SFX_UNDER_VOICE_DB);
  // ---- the voice: about −14 LUFS with its true peak under −2 dBTP (room for the effects) ----
  let voicePeakDb = -Infinity;
  const voiceGains: number[] = [];
  for (const clip of voiceClips) {
    const path = [...media.values()].find((m) => m.id === clip.mediaId)?.path;
    const loud = path ? await voiceLoudness(path) : null;
    if (!loud || !Number.isFinite(loud.integrated)) continue;
    const gainDb = Math.max(-VOICE_GAIN_RANGE_DB, Math.min(VOICE_GAIN_RANGE_DB, VOICE_TARGET_LUFS - loud.integrated, VOICE_PEAK_CEILING_DB - loud.truePeak));
    clip.volume = Math.round(10 ** (gainDb / 20) * 1000) / 1000;
    voiceGains.push(gainDb);
    voicePeakDb = Math.max(voicePeakDb, loud.truePeak + gainDb);
  }
  if (!Number.isFinite(voicePeakDb)) voicePeakDb = VOICE_PEAK_CEILING_DB;
  if (voiceGains.length) {
    const avg = voiceGains.reduce((a, b) => a + b, 0) / voiceGains.length;
    diag({
      ruleId: "AUD_VOICE_LEVEL",
      severity: "info",
      message: `Giọng đưa về ~${VOICE_TARGET_LUFS} LUFS, đỉnh ≤ ${VOICE_PEAK_CEILING_DB} dBTP (chỉnh trung bình ${avg >= 0 ? "+" : ""}${avg.toFixed(1)} dB).`,
      owner: "builder",
      autoFixed: true,
    });
  }

  // ---- sounds picked by hand in the Assets step: always played, whole — on the moment they belong to ----
  // A hand-picked sound for something that appears (a phone's "ting") sounds when that thing lands
  // in its shot, not at the shot's cut; the automatic sound for the same moment then goes.
  for (const sound of pickedSfx) {
    const meaning = sound.meaning;
    if (!meaning) continue;
    const at = sfxEvents.findIndex((e) => e.kind === "appear" && e.meaning === meaning && e.atMs >= sound.atMs && e.atMs - sound.atMs <= PICKED_ALIGN_MS);
    if (at < 0) continue;
    sound.atMs = sfxEvents[at]!.atMs;
    sfxEvents.splice(at, 1);
  }
  for (const [n, sound] of pickedSfx.entries()) {
    let mediaId = media.get(sound.path)?.id;
    if (!mediaId) {
      mediaId = `m${media.size + 1}`;
      media.set(sound.path, { id: mediaId, kind: "audio", path: sound.path, durationMs: sound.durationMs });
    }
    const length = Math.min(sound.durationMs, PICKED_SFX_MAX_MS);
    const level = await soundLevel(sound.path, 0, length);
    const overVoice = speech.some((c) => c.startMs < sound.atMs + Math.min(length, 800) && c.startMs + c.durationMs > sound.atMs);
    audio.push({
      id: `sfx-pick-${n + 1}`,
      mediaId,
      role: "sfx",
      startMs: sound.atMs,
      durationMs: length,
      sourceStartMs: 0,
      // A sound the story asked for is meant to be heard — still under the voice.
      volume:
        level === null
          ? PICKED_SFX_VOLUME
          : sfxVolume(level, voicePeakDb, overVoice ? underVoiceDb : SFX_IN_PAUSE_UNDER_DB, overVoice ? SFX_PEAK_UNDER_VOICE_PEAK_DB : SFX_PEAK_IN_PAUSE_UNDER_DB, length),
      fadeOutMs: length < sound.durationMs ? Math.min(300, Math.floor(length / 3)) : undefined,
    });
  }

  // ---- sound effects: ≥ 0.6 s apart, the more meaningful winning a clash (hit > meaning > chapter >
  // plain reveal); then each one's sound by MEANING — chosen by AI for the moment (meme sounds on
  // comedic beats), else the rules — one sound per meaning, one meaning per sound.
  // Hand-picked sounds count as already there: an automatic one never lands on top of them.
  if (recipe.sfx.enabled && recipe.sfx.maxPerMinute > 0 && (sfxEvents.length > 0 || scenes.length > 0)) {
    const byPriority = [...sfxEvents].sort((a, b) => b.priority - a.priority || a.atMs - b.atMs);
    const kept: SoundEvent[] = [];
    for (const event of byPriority) {
      const tooClose =
        kept.some((k) => Math.abs(k.atMs - event.atMs) < SFX_MIN_GAP_MS) ||
        pickedSfx.some((p) => Math.abs(p.atMs - event.atMs) < SFX_MIN_GAP_MS);
      const inMinute = kept.filter((k) => Math.abs(k.atMs - event.atMs) < 30_000).length;
      // A plain reveal pop says nothing (the picture already shows it): one every few seconds at most, and
      // never right next to a sound that does say something — eighteen identical pops are noise, not design.
      const crowdedPop =
        event.priority === 0 && kept.some((k) => (k.priority === 0 ? Math.abs(k.atMs - event.atMs) < PLAIN_POP_GAP_MS : Math.abs(k.atMs - event.atMs) < 1500));
      // (A held reaction's sound is never thinned: the shot has no words, its sound is all there is — 2/12/2026.)
      if (event.mustSound || (!tooClose && !crowdedPop && inMinute < recipe.sfx.maxPerMinute)) kept.push(event);
    }
    kept.sort((a, b) => a.atMs - b.atMs);
    let library: LibrarySound[] = [];
    try {
      library = await soundLibrary();
    } catch (err) {
      warnings.push({ code: "sfxMissing", detail: err instanceof Error ? err.message : String(err) });
    }
    const roleOf = new Map(version.scenes.map((sc) => [sc.index, sc.narrativeRole ?? ""]));
    const moments = kept.flatMap((event, n) => event.rings ? [] : [{
      id: `m${n + 1}`,
      kind: event.kind,
      atSec: Math.round(event.atMs / 100) / 10,
      what: event.about,
      said: speech
        .filter((c) => c.startMs < event.atMs + 1500 && c.startMs + c.durationMs > event.atMs - 1500)
        .map((c) => c.text)
        .join(" ")
        .slice(0, 300),
      sceneRole: roleOf.get(event.sceneIndex) ?? "",
      ...(event.meaning ? { hint: event.meaning } : {}),
    }]);
    // Each scene as a whole, for a bed under it: a drone under a tense scene, ticking under a deadline.
    const plannedBed = (sceneIndex: number) => version.scenes.find((v) => v.index === sceneIndex)?.bed;
    const moodMoments = scenes.filter((s) => plannedBed(s.sceneIndex) !== "none").map((s) => {
      const bed = plannedBed(s.sceneIndex);
      const said = speech
        .filter((c) => c.startMs < s.startMs + s.durationMs && c.startMs + c.durationMs > s.startMs)
        .map((c) => c.text)
        .join(" ");
      return {
        id: `s${s.sceneIndex}`,
        kind: "mood" as const,
        atSec: Math.round(s.startMs / 100) / 10,
        durationSec: Math.round(s.durationMs / 100) / 10,
        what: (version.scenes.find((v) => v.index === s.sceneIndex)?.visualDescription ?? "").slice(0, 200),
        said: said.slice(0, 300),
        sceneRole: roleOf.get(s.sceneIndex) ?? "",
        ...(bed === "tension" ? { hint: "drone" } : bed === "ticking" || (bed === undefined && TIME_PRESSURE.test(said)) ? { hint: "clock" } : {}),
      };
    });
    const momentScene = new Map<string, MomentScene>();
    const sceneStart = new Map(scenes.map((s) => [s.sceneIndex, Math.round(s.startMs / 100) / 10]));
    kept.forEach((event, n) => momentScene.set(`m${n + 1}`, { sceneIndex: event.sceneIndex, startSec: sceneStart.get(event.sceneIndex) ?? 0 }));
    for (const s of scenes) momentScene.set(`s${s.sceneIndex}`, { sceneIndex: s.sceneIndex, startSec: sceneStart.get(s.sceneIndex) ?? 0 });
    reportBuild(78, "AI chọn hiệu ứng âm thanh");
    const ai = await soundPicksFor(
      caller,
      [...moments, ...moodMoments],
      library,
      momentScene,
      video.videoGenre ? VIDEO_GENRE_WORDS[video.videoGenre] : undefined,
      memeGapFor(video.videoGenre),
      video.videoFormat,
    );
    if (ai.note) {
      diag({ ruleId: ai.picks.size ? "AUD_SFX_PICKED" : "AUD_SFX_RULES", severity: ai.picks.size ? "info" : "warning", message: ai.note, owner: "builder" });
      if (ai.wanted.length > 0)
        diag({
          ruleId: "AUD_LIBRARY_GAP",
          severity: "warning",
          message: `Thư viện chưa có âm hợp cho ${ai.wanted.length} khoảnh khắc nên đang để im: ${ai.wanted.join("; ")}. Thêm các âm này vào Thư viện → Âm thanh rồi dựng lại.`,
          owner: "builder",
          autoFixed: false,
        });
    }
    const byId = new Map(library.map((sound) => [sound.id, sound]));
    /** The meaning each sound serves, and each meaning's sound (one family per meaning). */
    const owner = new Map<string, SoundMeaning>();
    const family = new Map<SoundMeaning, LibrarySound>();
    const soundFor = (meaning: SoundMeaning) =>
      family.get(meaning) ?? soundForMeaning(library, meaning, new Set(owner.keys()));
    let lastComedyAt = -Infinity;
    const lastOf = new Map<SoundMeaning, number>();
    const usedOnce = new Set<SoundMeaning>();
    const mediaIdOf = (sound: LibrarySound) => {
      let id = media.get(sound.path)?.id;
      if (!id) {
        id = `m${media.size + 1}`;
        media.set(sound.path, { id, kind: "audio", path: sound.path, durationMs: sound.durationMs });
      }
      return id;
    };
    /** A sound's volume at `atMs`: by how loud it sounds, under the voice while it speaks, closer in a pause. */
    const accentVolume = async (sound: LibrarySound, from: number, length: number, atMs: number, ringsMs: number) => {
      const overVoice = speech.some((c) => c.startMs < atMs + ringsMs && c.startMs + c.durationMs > atMs);
      const level = await soundLevel(sound.path, from, length);
      return level === null
        ? 0.3
        : sfxVolume(level, voicePeakDb, overVoice ? underVoiceDb : SFX_IN_PAUSE_UNDER_DB, overVoice ? SFX_PEAK_UNDER_VOICE_PEAK_DB : SFX_PEAK_IN_PAUSE_UNDER_DB, length);
    };
    // A riser builds INTO its moment: the last seconds of its build (its loudest part), ending a breath
    // before the moment — not starting on it, when the moment has already come.
    let lastRiserAt = -Infinity;
    const placeLeadIn = async (sound: LibrarySound, atMs: number, tag: string): Promise<boolean> => {
      if (atMs - lastRiserAt < RISER_MIN_GAP_MS) return false;
      const end = atMs - RISER_BREATH_MS;
      const length = Math.min(sound.activeMs, RISER_MAX_MS, end);
      if (length < RISER_MIN_MS) return false;
      const from = Math.max(0, sound.startMs + sound.activeMs - length);
      audio.push({
        id: `sfx-lead-${tag}`,
        mediaId: mediaIdOf(sound),
        role: "sfx",
        startMs: end - length,
        durationMs: length,
        sourceStartMs: from,
        volume: await accentVolume(sound, from, length, end - length, length),
        fadeInMs: Math.min(250, Math.floor(length / 3)),
        // It stops dead: the breath of silence before the hit is the point.
        fadeOutMs: 20,
      });
      lastRiserAt = atMs;
      return true;
    };
    // A bed lies under a stretch (a scene, a countdown on screen): quiet, faded in and out, a short file
    // looping with a cross-fade. Ticking runs up to where its time ends, louder and louder, then stops dead.
    const placeBed = async (sound: LibrarySound, meaning: SoundMeaning, startMs: number, maxMs: number, tag: string, endsBy?: number) => {
      const clock = meaning === "clock";
      const from = Math.max(0, sound.startMs - 10);
      const pass = Math.max(BED_MIN_MS, sound.durationMs - from);
      let length = Math.min(maxMs, Math.max(0, cursor - startMs));
      if (clock) length = Math.min(length, pass);
      if (length < BED_MIN_MS) return;
      const begin = clock && endsBy !== undefined ? endsBy - length : startMs;
      const level = await soundLevel(sound.path, sound.startMs, Math.min(sound.activeMs, SFX_MAX_MS));
      const volume = level === null ? 0.15 : sfxVolume(level, voicePeakDb, BED_UNDER_VOICE_DB, BED_UNDER_VOICE_DB);
      const mediaId = mediaIdOf(sound);
      for (let at = 0, k = 1; at < length; k++) {
        const last = at + pass >= length;
        const len = last ? length - at : pass;
        audio.push({
          id: `bed-${tag}-${k}`,
          mediaId,
          role: "sfx",
          startMs: begin + at,
          durationMs: len,
          sourceStartMs: from,
          volume,
          fadeInMs: Math.min(k === 1 ? (clock ? 200 : BED_FADE_MS) : BED_LOOP_CROSSFADE_MS, Math.floor(len / 3)),
          fadeOutMs: Math.min(last ? (clock ? 40 : BED_FADE_MS) : BED_LOOP_CROSSFADE_MS, Math.floor(len / 3)),
          ...(clock ? { volumeKeyframes: [{ atMs: 0, volume: CLOCK_START_GAIN }, { atMs: len, volume: 1 }] } : {}),
        });
        if (last) break;
        at += len - BED_LOOP_CROSSFADE_MS;
      }
    };
    /** Held reactions left without a sound (the library has none that fits): reported, never silently skipped. */
    const silentHolds: string[] = [];
    /** Held reactions whose chosen sound could not sound on the face (riser/bed/spent braam), given another. */
    const holdFixed: string[] = [];
    for (const [n, event] of kept.entries()) {
      const pick = event.rings ? undefined : ai.picks.get(`m${n + 1}`);
      const unsounded = () => {
        if (event.mustSound) silentHolds.push(`${event.about.slice(0, 80)} (cảnh ${event.sceneIndex}, ${(event.atMs / 1000).toFixed(1)} s)`);
      };
      // RULE (22/11/2026, "video hài thì sound nên ưu tiên dùng sound meme"): in a comedy video a planned reaction of a
      // character (a feeling, not an object's noise) takes the meme of that feeling, whatever the AI chose — silence
      // or a real sound. Spacing (`memeGapFor`) still thins them.
      const meme =
        video.videoGenre === "comedy" && event.kind === "planned" && event.planned
          ? (memeMeaningFor(event.planned) ?? (event.mustSound ? "gag" : null))
          : null;
      const memeFirst = meme !== null && !(pick?.soundId && SOUND_MEANINGS[pick.meaning]?.comedy);
      // The AI chose silence: nothing beats a wrong sound.
      if (pick && !pick.soundId && !memeFirst) {
        unsounded();
        continue;
      }
      let meaning = memeFirst ? meme : (pick?.meaning ?? event.meaning);
      let pickedId = memeFirst ? undefined : (pick?.soundId ?? undefined);
      // A meme accent goes on a comedic beat (a punchline, the scene's big event), never on a thing that
      // merely appears: there the moment's own meaning plays instead (with a sound of its own).
      // (A comedy video: every planned moment may take a meme — a character's reaction is a comic beat there.)
      if (meaning && SOUND_MEANINGS[meaning].comedy && event.kind !== "punchline" && event.kind !== "hero" && !(event.kind === "planned" && (comicPlanned(event.planned) || video.videoGenre === "comedy"))) {
        meaning = event.meaning && !SOUND_MEANINGS[event.meaning].comedy ? event.meaning : null;
        pickedId = undefined;
      }
      // RULE (12/12/2026, giai đoạn 6): a held reaction's sound is a beat ON the face — never a riser building into
      // something else, a bed, or a once-a-video braam already spent (each of those could drop it silently: V1's
      // 1.8 s hole after "đừng gửi thư lên Liên Hợp Quốc"). It takes the meme of its feeling (comedy) or its own meaning.
      if (event.mustSound && meaning && (LEAD_IN_MEANINGS.has(meaning) || BED_MEANINGS.has(meaning) || (ONCE_PER_VIDEO.has(meaning) && usedOnce.has(meaning)))) {
        meaning =
          video.videoGenre === "comedy"
            ? ((event.planned && memeMeaningFor(event.planned)) ?? "gag")
            : event.meaning && !LEAD_IN_MEANINGS.has(event.meaning) && !BED_MEANINGS.has(event.meaning)
              ? event.meaning
              : null;
        pickedId = undefined;
        holdFixed.push(`cảnh ${event.sceneIndex}, ${(event.atMs / 1000).toFixed(1)} s → ${meaning ?? "không có"}`);
      }
      if (!meaning) {
        unsounded();
        continue;
      }
      let sound = pickedId ? byId.get(pickedId) : undefined;
      // One sound, one meaning: the notification ping never comes back on a chart or the end card.
      if (sound && owner.has(sound.id) && owner.get(sound.id) !== meaning) sound = undefined;
      sound ??= soundFor(meaning);
      if (!sound) {
        warnings.push({ code: "sfxMissing", detail: meaning });
        unsounded();
        continue;
      }
      // A braam the second time is boring: once a video.
      if (ONCE_PER_VIDEO.has(meaning) && usedOnce.has(meaning)) continue;
      const comedy = SOUND_MEANINGS[meaning].comedy;
      if (!event.mustSound) {
        if (comedy && event.atMs - lastComedyAt < memeGapFor(video.videoGenre)) continue;
        if (ONCE_IN_A_WHILE.has(meaning) && event.atMs - (lastOf.get(meaning) ?? -Infinity) < SAME_MEANING_GAP_MS) continue;
        // …nor right on a hand-picked sound that already says it.
        if (pickedSfx.some((p) => p.meaning === meaning && Math.abs(p.atMs - event.atMs) < SAME_MEANING_GAP_MS)) continue;
      }
      lastOf.set(meaning, event.atMs);
      if (comedy) lastComedyAt = event.atMs;
      owner.set(sound.id, meaning);
      if (!family.has(meaning)) family.set(meaning, sound);
      if (ONCE_PER_VIDEO.has(meaning)) usedOnce.add(meaning);
      // A riser as the moment's sound builds into it; a bed (ticking under a countdown) lies under what follows.
      if (LEAD_IN_MEANINGS.has(meaning)) {
        await placeLeadIn(sound, event.atMs, `${n + 1}`);
        continue;
      }
      if (BED_MEANINGS.has(meaning)) {
        await placeBed(sound, meaning, event.atMs, BED_ON_ITEM_MAX_MS, `${n + 1}`);
        continue;
      }
      const mediaId = mediaIdOf(sound);
      // A whoosh leads its move by a few frames; everything else sounds on its frame. The file's
      // leading silence is skipped, so the sound starts where it's placed.
      const atMs = Math.max(0, event.atMs - (meaning === "whoosh" || meaning === "chapter" ? WHOOSH_LEAD_MS : 0));
      const from = Math.max(0, sound.startMs - 10);
      const length = Math.max(
        1,
        // RULE (22/11/2026, "sound cần phát hết đã chứ"): an effect plays to its own end — the sounding part and its
        // tail — never cut by the next cut or by the video's end (the end waits for it, below). Only a braam is capped.
        // A buzzing phone's file is its pattern (buzz … buzz): played whole; carried into a later shot, only to its end.
        Math.min(
          sound.durationMs - from,
          meaning === "vibrate" ? sound.durationMs : sound.activeMs + SFX_TAIL_MS,
          meaning === "braam" ? BRAAM_MAX_MS : SOUND_PLAYOUT_MAX_MS,
          event.rings ? event.rings.untilMs - atMs : Infinity,
        ),
      );
      // Under the voice by how loud it sounds (~9 dB under the voice's loudness while it speaks, ~4 dB in a
      // pause — a comic accent after the line), its peak kept under the voice's own.
      const volume = await accentVolume(sound, sound.startMs, length, atMs, sound.activeMs);
      // The AI's riser into this moment (a reveal): riser → a breath → this sound, the hit.
      const leadIn = pick?.leadInId ? byId.get(pick.leadInId) : undefined;
      if (leadIn && (!owner.has(leadIn.id) || owner.get(leadIn.id) === "riser") && (await placeLeadIn(leadIn, event.atMs, `${n + 1}`))) {
        owner.set(leadIn.id, "riser");
      }
      audio.push({
        id: `sfx-${n + 1}`,
        mediaId,
        role: "sfx",
        startMs: atMs,
        durationMs: length,
        sourceStartMs: from,
        volume,
        // Short fades, so nothing clicks.
        ...(from > 0 ? { fadeInMs: 15 } : {}),
        fadeOutMs: Math.max(20, Math.min(300, Math.floor(length / 3))),
      });
    }
    if (holdFixed.length > 0)
      diag({
        ruleId: "AUD_HOLD_SOUNDS",
        severity: "info",
        message: `Nhịp giữ phản ứng được AI chọn âm dẫn/âm nền/âm đã dùng (không kêu đúng lúc mặt phản ứng) nên đổi sang âm phản ứng: ${holdFixed.join("; ")}.`,
        owner: "builder",
        autoFixed: true,
      });
    if (silentHolds.length > 0)
      diag({
        ruleId: "AUD_LIBRARY_GAP",
        severity: "warning",
        message: `Nhịp giữ phản ứng chưa có âm hợp trong thư viện nên đang im: ${silentHolds.join("; ")}. Thêm âm phản ứng (meme đúng sắc thái với video hài, âm nhỏ của việc đang thấy với thể loại khác) vào Thư viện → Âm thanh rồi dựng lại.`,
        owner: "builder",
        autoFixed: false,
      });
    // The beds under whole scenes (most scenes have none): what the AI chose, else ticking where the words
    // say time is running out.
    for (const moment of moodMoments) {
      const pick = ai.picks.get(moment.id);
      if (pick && !pick.soundId && !plannedBed(Number(moment.id.slice(1)))) continue;
      // A planned bed is what the scene step asked for (the AI only picks its file); otherwise the AI's call.
      const planned = plannedBed(Number(moment.id.slice(1)));
      const meaning: SoundMeaning | null =
        planned === "tension" ? "drone" : planned === "ticking" ? "clock" : pick ? pick.meaning : moment.hint === "clock" ? "clock" : null;
      if (!meaning || !BED_MEANINGS.has(meaning)) continue;
      let sound = pick?.soundId ? byId.get(pick.soundId) : undefined;
      if (sound && owner.has(sound.id) && owner.get(sound.id) !== meaning) sound = undefined;
      sound ??= soundFor(meaning);
      if (!sound) {
        warnings.push({ code: "sfxMissing", detail: meaning });
        continue;
      }
      owner.set(sound.id, meaning);
      if (!family.has(meaning)) family.set(meaning, sound);
      const scene = scenes.find((s) => `s${s.sceneIndex}` === moment.id)!;
      await placeBed(sound, meaning, scene.startMs, Math.min(scene.durationMs, BED_MAX_MS), `s${scene.sceneIndex}`, scene.startMs + scene.durationMs);
    }
  }

  // ---- music: only on the stretches that need it (an emotional scene, few words, the closing), never a bed
  // under the whole video; each cue comes in on a cut and tails out after its last sentence ----
  let musicCues: Timeline["musicCues"];
  if (recipe.music.enabled && voiceClips.length > 0 && cursor > 0 && recipe.music.volumeDb > -40 && scenes.length > 0) {
    const under = Math.min(MUSIC_UNDER_VOICE_MAX_DB, Math.max(MUSIC_UNDER_VOICE_MIN_DB, -recipe.music.volumeDb));
    const spoken = speech.map((c) => ({ startMs: c.startMs, endMs: c.startMs + c.durationMs }));
    const beds = audio.filter((c) => c.role === "sfx" && c.id.startsWith("bed-"));
    emitNewAudio(audio, media, sentAudio);
    reportBuild(84, "AI chọn nhạc nền");
    const picked = await musicCuesFor(
      caller,
      scenes.map((s) => {
        const scene = version.scenes.find((v) => v.index === s.sceneIndex);
        const end = s.startMs + s.durationMs;
        return {
          index: s.sceneIndex,
          startMs: s.startMs,
          durationMs: s.durationMs,
          said: scene?.narration ?? scene?.content ?? "",
          setting: scene?.visualDescription ?? "",
          drone: beds.some((c) => c.startMs < end && c.startMs + c.durationMs > s.startMs),
          ...(scene?.music ? { music: scene.music } : {}),
        };
      }),
      spoken,
      cursor,
      VOICE_TARGET_LUFS - under,
      video.videoGenre ? VIDEO_GENRE_WORDS[video.videoGenre] : undefined,
      video.videoFormat,
    );
    const pauses = pausesBetween(spoken, cursor);
    // Where the effects pile up (or one long one rings) the music steps down ~3 dB, or the stack clips.
    const dips = effectDips(audio);
    for (const [n, cue] of picked.cues.entries()) {
      let mediaId = media.get(cue.path)?.id;
      if (!mediaId) {
        mediaId = `m${media.size + 1}`;
        media.set(cue.path, { id: mediaId, kind: "audio", path: cue.path, durationMs: cue.durationMs });
      }
      audio.push(...musicCueClips(cue, mediaId, pauses, dips, n + 1));
    }
    if (picked.cues.length) musicCues = picked.cues;
    // Music and a scene bed (drone, ticking) together are mud: where music plays it carries the mood alone.
    // A bed running into a cue hands over with a short fade; one starting inside a cue goes.
    let bedsCut = 0;
    const kept = audio.filter((clip) => {
      if (clip.role !== "sfx" || !clip.id.startsWith("bed-")) return true;
      const end = clip.startMs + clip.durationMs;
      const cue = picked.cues.find((c) => clip.startMs < c.endMs && end > c.startMs);
      if (!cue) return true;
      bedsCut++;
      if (clip.startMs >= cue.startMs - BED_HANDOVER_MS) return false;
      clip.durationMs = cue.startMs + BED_HANDOVER_MS - clip.startMs;
      clip.fadeOutMs = Math.min(clip.durationMs, 2 * BED_HANDOVER_MS);
      clip.volumeKeyframes = clip.volumeKeyframes?.filter((k) => k.atMs <= clip.durationMs);
      return true;
    });
    audio.splice(0, audio.length, ...kept);
    if (bedsCut) {
      diag({ ruleId: "AUD_BED_UNDER_MUSIC", severity: "info", message: `Bỏ ${bedsCut} nền căng (drone/tích tắc) ở đoạn đã có nhạc — nhạc gánh cảm xúc, chồng hai lớp là đục.`, owner: "builder", autoFixed: true });
    }
    diag({
      ruleId: picked.cues.length ? "AUD_MUSIC_CUES" : picked.missing ? "AUD_MUSIC_MISSING" : "AUD_MUSIC_NONE",
      severity: picked.missing ? "warning" : "info",
      message: picked.note,
      owner: "builder",
      autoFixed: picked.cues.length > 0,
    });
  }

  // ---- the end waits for the last effect to ring out: the last shot holds until it has (V4 V10: a "dun dun dun" on the
  // last shot was cut after 1.8 s of its 5 s by the end of the video — "đoạn cuối đang bị cắt ngang") ----
  {
    const effectsEnd = Math.max(0, ...audio.filter((c) => c.role === "sfx").map((c) => c.startMs + c.durationMs));
    const delta = Math.round(effectsEnd + END_AFTER_SOUND_MS - cursor);
    if (delta > 0 && cursor > 0) {
      for (const clip of visual) if (Math.abs(clip.startMs + clip.durationMs - cursor) <= 40) clip.durationMs += delta;
      const lastScene = scenes.reduce<EditPlanScene | null>((a, b) => (!a || b.startMs > a.startMs ? b : a), null);
      if (lastScene) lastScene.durationMs += delta;
      cursor += delta;
      diag({ ruleId: "PACE_SOUND_TAIL", severity: "info", message: `Giữ hình cuối thêm ${(delta / 1000).toFixed(1).replace(".", ",")} s cho âm thanh cuối phát hết.`, owner: "builder", autoFixed: true });
    }
  }

  // ---- the ambience: the sound of each scene's place, very quiet under it (unnoticed until it's gone) ----
  // Scenes the edit plan calls abstract (place "") have none.
  const placed = scenes.filter((s) => version.scenes.find((v) => v.index === s.sceneIndex)?.place !== "");
  if (recipe.sfx.enabled && voiceClips.length > 0 && cursor > 0 && placed.length > 0) {
    emitNewAudio(audio, media, sentAudio);
    reportBuild(88, "AI chọn âm nền");
    const ambience = await ambienceFor(
      caller,
      placed.map((s) => {
        const scene = version.scenes.find((v) => v.index === s.sceneIndex);
        // What the project's setting says this place sounds like (tiếng loa phường, mưa trên mái tôn…).
        const heard = version.visualPlan?.setting?.places.find((p) => p.scenes.includes(s.sceneIndex))?.sounds ?? [];
        const where = scene?.place !== undefined ? `Nơi chốn (kế hoạch dựng): ${scene.place}` : (scene?.visualDescription ?? "");
        return {
          index: s.sceneIndex,
          startMs: s.startMs,
          durationMs: s.durationMs,
          // First: the ambience step keeps only the first 300 characters of this.
          setting: heard.length > 0 ? `Nơi này nghe: ${heard.join("; ")}. ${where}` : where,
          said: scene?.narration ?? scene?.content ?? "",
        };
      }),
      video.videoFormat,
    );
    for (const [n, segment] of ambience.segments.entries()) {
      let mediaId = media.get(segment.path)?.id;
      if (!mediaId) {
        mediaId = `m${media.size + 1}`;
        media.set(segment.path, { id: mediaId, kind: "audio", path: segment.path, durationMs: segment.durationMs });
      }
      audio.push(...ambienceClips(segment, mediaId, VOICE_TARGET_LUFS - AMBIENCE_UNDER_VOICE_DB, n + 1));
    }
    // Places whose sound the library lacks: the person adds a recording by hand (Library → Sounds), then builds again.
    for (const { need, scenes: at } of ambience.wanted) {
      diag({
        ruleId: "AUD_LIBRARY_GAP",
        severity: "warning",
        message: `Thư viện chưa có âm nền hợp cho cảnh ${at.join(", ")}: cần ${need}. Thêm bản âm này vào Thư viện → Âm thanh (âm nền nơi chốn) rồi dựng lại.`,
        owner: "builder",
        autoFixed: false,
      });
    }
    if (ambience.note) {
      diag({
        ruleId: ambience.segments.length ? "AUD_AMBIENCE" : ambience.missing ? "AUD_AMBIENCE_MISSING" : "AUD_AMBIENCE_NONE",
        severity: ambience.missing ? "warning" : "info",
        message: ambience.note,
        owner: "builder",
        autoFixed: ambience.segments.length > 0,
      });
    }
  }

  // ---- holes: stretches where nothing sounds (no voice, no effect) — the viewer hears a hole there ----
  if (voiceClips.length > 0 && cursor > 0) {
    const holes = deadAir(audio, cursor);
    if (holes.length > 0) {
      const sec = (ms: number) => (ms / 1000).toFixed(1).replace(".", ",");
      const total = holes.reduce((sum, h) => sum + (h.endMs - h.startMs), 0);
      diag({
        ruleId: "AUD_DEAD_AIR",
        severity: "warning",
        message: `${holes.length} đoạn không giọng, không âm (tổng ${sec(total)} s): ${holes.map((h) => `${sec(h.startMs)}–${sec(h.endMs)} s`).join(", ")}. Shot câm cần âm của việc đang thấy trong hình (nuốt, thở, vải, tay chạm máy…) — ghi vào kế hoạch dựng cảnh; âm nền nơi chốn chạy suốt cảnh chỉ làm dịu, không thay âm của hành động.`,
        owner: "scene-prompt",
      });
    }
  }

  // ---- the whole mix, measured as it will play: an effect that makes the stack clip is turned down ----
  emitNewAudio(audio, media, sentAudio);
  reportBuild(91, "Cân âm lượng");
  if (audio.length > 1 && cursor > 0) await checkMix(audio, [...media.values()], cursor, diag, true);

  // Each fresh text's treatment, chosen by AI for its moment (what it says, what the voice says around it).
  const sceneOf = new Map(version.scenes.map((s) => [s.index, s]));
  const graphicsSkill = graphicsSkillOf(caller, video.id);
  /** What each text is for: a hook/emphasis block read out clears once said; labels and list lines stay. */
  // (A list line is put in capitals for the screen like every highlight — its column, not its case, says it's a list.)
  const roleOf = (t: TextClip): TextRole =>
    /-t\d+$/.test(t.id) ? "keyword" : t.align === "left" ? "list" : isHeadingText(t.text) ? "heading" : "label";
  const motionItems = texts
    .filter((t) => freshTexts.has(t))
    .map((t) => {
      const scene = t.origin ? sceneOf.get(t.origin.sceneIndex) : undefined;
      const around = speech
        .filter((s) => s.startMs < t.startMs + Math.min(t.durationMs, 3000) && s.startMs + s.durationMs > t.startMs - 1000)
        .map((s) => s.text)
        .join(" ");
      return {
        id: t.id,
        text: t.text.replace(/\s*\n\s*/g, " "),
        role: roleOf(t),
        spoken: textWords.has(t),
        said: around.slice(0, 400),
        sceneRole: scene?.narrativeRole ?? "",
        hero: Boolean(scene?.heroMoment),
      };
    });
  reportBuild(94, "AI chọn hiệu ứng chữ");
  const motion = await textDirectionFor(
    caller,
    { name: graphicsSkill?.name ?? "", summary: [graphicsSkill?.description, graphicsSkill?.graphicsStyle].filter(Boolean).join("\n").slice(0, 8000) },
    motionItems,
  );
  if (motion.note) diag({ ruleId: motion.directions.size ? "TXT_MOTION" : "TXT_MOTION_FALLBACK", severity: motion.directions.size ? "info" : "warning", message: motion.note, owner: "builder" });
  const finalTexts = finishTexts(texts, textWords, visual, cursor, {
    emphasisFont: fonts.emphasis,
    accent: fonts.look.accentColor,
    direction: new Map(texts.flatMap((t) => (motion.directions.has(t.id) ? [[t, motion.directions.get(t.id)!] as const] : []))),
    fresh: freshTexts,
    role: new Map(texts.map((t) => [t, roleOf(t)])),
  });
  // A headline or key word on screen replaces the subtitle saying the same words — never two
  // layers of the same content at once (the subtitle comes back with the next line).
  const wordsOfText = (text: string) => speechText(text).split(" ").filter(Boolean);
  const shownSubtitles = subtitles.filter((cue) => {
    const said = wordsOfText(cue.text);
    if (said.length === 0) return true;
    // (A headline split in clips — a key word lit — counts as one: their time on screen adds up.)
    const matching = finalTexts.filter((t) => {
      if (!isHeadingText(t.text) && !/-t\d+/.test(t.id)) return false;
      const shown = new Set(wordsOfText(t.text));
      return said.filter((w) => shown.has(w)).length >= said.length * 0.7;
    });
    const together = matching.reduce(
      (sum, t) => sum + Math.max(0, Math.min(t.startMs + t.durationMs, cue.startMs + cue.durationMs) - Math.max(t.startMs, cue.startMs)),
      0,
    );
    const headline = together >= cue.durationMs * 0.3 ? matching[0] : undefined;
    if (headline) {
      diag({ ruleId: "TXT_HEADLINE_REPLACES_SUBTITLE", severity: "info", sceneIndex: cue.origin?.sceneIndex, message: `Ẩn phụ đề trùng chữ trên hình: "${cue.text}"`, owner: "builder", autoFixed: true });
    }
    return !headline;
  });
  const keyedSubtitles = shownSubtitles.map((cue) => withSubtitleKeys(cue, finalTexts, DEFAULT_SUBTITLE_STYLE));
  emitNewAudio(audio, media, sentAudio);
  emitTexts(finalTexts, keyedSubtitles);

  ctx.beforeAssemble?.();
  // Decoration the user switched on in step 3 (no AI, over everything, outside the shots).
  await addSwarmCursors({ video, canvas, scenes, visual, media, cursor, diag });

  const timeline: Timeline = {
    version: TIMELINE_VERSION,
    videoId,
    name: video.name,
    canvas,
    durationMs: cursor,
    media: [...media.values()],
    visual,
    audio,
    subtitles: keyedSubtitles,
    speech,
    subtitleStyle: DEFAULT_SUBTITLE_STYLE,
    texts: finalTexts,
    transitions,
    effects,
    musicCues,
  };
  emitBuildDone(cursor);
  // An asset without a shot is checked once per shot: report each problem once.
  const unique = [...new Map(warnings.map((w) => [`${w.code}|${w.sceneIndex}|${w.detail}`, w])).values()];
  return {
    timeline,
    scenes,
    warnings: unique,
    diagnostics: [
      ...diagnostics,
      {
        ruleId: "QA_EXPORT_UNVERIFIED",
        severity: "info",
        message: `Chưa ai xem ${CAPCUT_SUPPORTED ? "bản CapCut" : "bản MP4"} xuất thật: bố cục chữ, phông và hiệu ứng có thể khác bản xem trước.`,
        owner: "builder",
        autoFixed: false,
      },
    ],
    // Timing is real once every scene with narration has its voice.
    estimatedTiming: unvoiced > 0,
    editSkill: editSkill?.type === "editing" ? { id: editSkill.id, name: editSkill.name } : null,
    recipe,
  };
}

/**
 * The whole mix measured as it will play (every clip's offset, level, fades, keyframes): its loudness and
 * true peak reported; with `fix`, each effect ringing in a window that runs hot is turned down (by how far
 * over, at most MIX_MAX_CUT_DB) and the mix measured again. Without `fix` (after hand edits) it only reports.
 */
export async function checkMix(audio: AudioClip[], media: TimelineMedia[], cursor: number, diag: Diag, fix: boolean): Promise<void> {
  const pathOf = new Map(media.map((m) => [m.id, m.path]));
  let mix = await measureMix(audio, (id) => pathOf.get(id), cursor, MIX_PEAK_CEILING_DB);
  if (!mix) {
    diag({ ruleId: "AUD_MIX_UNMEASURED", severity: "info", message: "Không đo được bản trộn âm thanh (ffmpeg) — chưa kiểm được độ to tổng và true peak.", owner: "builder" });
  } else {
    // Each accent ringing in a hot window comes down by how far the window is over (an ambience or a
    // scene bed is too quiet to be the cause; the voice and the music are levelled already).
    const cuts = new Map<AudioClip, number>();
    for (const hot of fix ? mix.hot : []) {
      const over = hot.peakDb - MIX_PEAK_CEILING_DB + 0.5;
      for (const clip of audio) {
        if (clip.role !== "sfx" || /^(?:amb|bed)-/.test(clip.id)) continue;
        if (clip.startMs < hot.atMs + 100 && clip.startMs + clip.durationMs > hot.atMs) cuts.set(clip, Math.max(cuts.get(clip) ?? 0, Math.min(MIX_MAX_CUT_DB, over)));
      }
    }
    for (const [clip, db] of cuts) clip.volume = Math.round(clip.volume * 10 ** (-db / 20) * 1000) / 1000;
    const before = mix;
    if (cuts.size) mix = (await measureMix(audio, (id) => pathOf.get(id), cursor, MIX_PEAK_CEILING_DB)) ?? mix;
    // RULE (12/12/2026, giai đoạn 6 — V1 −16.4 LUFS with 2.9 dB of headroom): each line is levelled to the target, but
    // the pauses between them pull the whole mix under it. The whole mix goes up together (every clip by the same gain,
    // so the balance stays) as far as the target, never past the peak ceiling (MIX_MAKEUP_MARGIN_DB kept under it).
    const makeupDb =
      fix && audio.some((a) => a.role === "voice") && mix.lufs < VOICE_TARGET_LUFS - MIX_MAKEUP_MIN_DB
        ? Math.min(VOICE_TARGET_LUFS - mix.lufs, MIX_PEAK_CEILING_DB - MIX_MAKEUP_MARGIN_DB - mix.truePeakDb, MIX_MAKEUP_MAX_DB)
        : 0;
    if (makeupDb >= MIX_MAKEUP_MIN_DB) {
      const gain = 10 ** (makeupDb / 20);
      for (const clip of audio) clip.volume = Math.round(clip.volume * gain * 1000) / 1000;
      const lifted = await measureMix(audio, (id) => pathOf.get(id), cursor, MIX_PEAK_CEILING_DB);
      if (lifted) {
        diag({
          ruleId: "AUD_MIX_MAKEUP",
          severity: "info",
          message: `Cả bản trộn nâng đều +${makeupDb.toFixed(1)} dB (${mix.lufs.toFixed(1)} → ${lifted.lufs.toFixed(1)} LUFS, true peak ${lifted.truePeakDb.toFixed(1)} dBTP) — các câu đã đúng mức nhưng chỗ nghỉ kéo độ to tổng xuống.`,
          owner: "builder",
          autoFixed: true,
        });
        mix = lifted;
      }
    }
    const hotTimes = [...new Set(before.hot.map((h) => (h.atMs / 1000).toFixed(1)))].slice(0, 6).join("s, ");
    diag({
      ruleId: "AUD_MIX_LEVEL",
      severity: "info",
      message: `Bản trộn: ${mix.lufs.toFixed(1)} LUFS, true peak ${mix.truePeakDb.toFixed(1)} dBTP.`,
      owner: "builder",
    });
    if (cuts.size) {
      diag({
        ruleId: "AUD_MIX_PEAK_FIXED",
        severity: "info",
        message: `Chỗ dồn âm vượt ${MIX_PEAK_CEILING_DB} dB (${hotTimes}s): hạ ${cuts.size} hiệu ứng âm thanh để không vỡ tiếng.`,
        owner: "builder",
        autoFixed: true,
      });
    }
    if (mix.truePeakDb > MIX_PEAK_CEILING_DB) {
      diag({
        ruleId: "AUD_MIX_PEAK",
        severity: "warning",
        message: `True peak bản trộn ${mix.truePeakDb.toFixed(1)} dBTP, vượt ${MIX_PEAK_CEILING_DB} dBTP${cuts.size ? " sau khi đã hạ hiệu ứng" : ""} — có thể vỡ tiếng khi xuất.`,
        owner: "builder",
      });
    }
    // Without a voice the mix is only the effects: its loudness says nothing about the finished video.
    const voiced = audio.some((a) => a.role === "voice");
    if (voiced && Math.abs(mix.lufs - VOICE_TARGET_LUFS) > MIX_LUFS_TOLERANCE) {
      diag({
        ruleId: "AUD_MIX_LOUDNESS",
        severity: "warning",
        message: `Độ to bản trộn ${mix.lufs.toFixed(1)} LUFS, lệch mục tiêu ${VOICE_TARGET_LUFS} LUFS quá ${MIX_LUFS_TOLERANCE} dB.`,
        owner: "builder",
      });
    }
  }
}
