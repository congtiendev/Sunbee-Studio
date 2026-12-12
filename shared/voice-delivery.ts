import type { VideoGenre } from "./video-format.js";

/**
 * How a line is read aloud (every place a voice reads: a video's narration, Threads videos, the voice library's
 * preview). The voice engine (VieNeu-TTS v3 Turbo) reads three cues written inside the words — `[cười]`, `[thở dài]`,
 * `[hắng giọng]` — as the sound itself, takes its way of reading from the voice's sample (so a mood is a voice of its
 * own: `VoiceProfile.moodVoices`), and reads livelier at a higher sampling temperature.
 *
 * The AI plans each line's mood, pace and cues (`SceneVoice`); this file is the algorithm that turns the plan into the
 * words the engine gets: cues kept to the genre's budget, spaced out, placed at a natural break (a laugh or a sigh after
 * its words, before the punctuation; a throat-clear only before a sentence), laughs and sighs typed as words ("haha",
 * "haizz") read as the sound, and any other `[note]` dropped — the engine would read it out loud.
 */

export const VOICE_MOODS = [
  "neutral",
  "excited",
  "calm",
  "sad",
  "tense",
  "angry",
] as const;
export type VoiceMood = (typeof VOICE_MOODS)[number];

/** No "fast": the house rules read the voice at 1.0×, slower only for what needs care (capcut-editing rules.md §2). */
export const VOICE_PACES = ["slow", "normal"] as const;
export type VoicePace = (typeof VOICE_PACES)[number];

export const VOICE_CUES = ["cười", "thở dài", "hắng giọng"] as const;
export type VoiceCue = (typeof VOICE_CUES)[number];

/** A cue the AI placed: after these words of the line (2–5, verbatim); "" = before the line. */
export interface PlannedVoiceCue {
  cue: VoiceCue;
  after: string;
}

/** How one line (a scene's narration) is read. */
export interface SceneVoice {
  mood: VoiceMood;
  pace: VoicePace;
  cues: PlannedVoiceCue[];
  /** Who planned it: the AI (`voiceover.planDelivery`, with the rules' cues merged in) or the rules alone (`voice-rules.ts`). */
  by?: "ai" | "rules";
}

/** Moods in words, for the AI and the screen. */
export const VOICE_MOOD_WORDS: Record<VoiceMood, string> = {
  neutral: "bình thường",
  excited: "hào hứng, vui",
  calm: "nhẹ nhàng, kể chuyện",
  sad: "buồn, trầm",
  tense: "căng thẳng, hồi hộp",
  angry: "bực bội, gắt",
};

/** The engine's sampling temperature per mood: livelier moods vary more (the engine's own default is 0.8). */
export const MOOD_TEMPERATURE: Record<VoiceMood, number> = {
  neutral: 0.8,
  calm: 0.75,
  sad: 0.75,
  tense: 0.85,
  excited: 0.95,
  angry: 0.95,
};

/** Speed of the finished take per pace (ffmpeg `atempo`, the pitch kept): slow = 6% slower (rules.md §2: 5–8%). */
export const PACE_TEMPO: Record<VoicePace, number> = { slow: 0.94, normal: 1 };

/** Cues a genre allows and how many per 1,000 spoken characters (a 10-minute video ≈ 10,700). */
export const CUE_BUDGET: Partial<Record<
  VideoGenre,
  { per1000: number; kinds: readonly VoiceCue[] }
>> = {
  comedy: { per1000: 6, kinds: VOICE_CUES },
  vlog: { per1000: 4, kinds: VOICE_CUES },
  storytelling: { per1000: 3, kinds: VOICE_CUES },
  ad: { per1000: 1.5, kinds: ["cười"] },
  documentary: { per1000: 1, kinds: ["thở dài", "hắng giọng"] },
};
/** Without a genre (a Threads comment, a preview): what a lively talk allows. */
const DEFAULT_BUDGET = CUE_BUDGET.vlog!;

/** At most this many planned cues in one line. */
export const MAX_CUES_PER_LINE = 2;
/** Two cues closer than this (characters) sound like a tic: the later one goes. */
export const MIN_CUE_GAP_CHARS = 40;
/** A laugh or a sigh moves forward to a comma or a sentence end this close to its words. */
const SNAP_CHARS = 25;

const LETTER = "\\p{L}\\p{N}";
/** Laughs, sighs and throat-clears typed as words: read as the sound, not spelled out ("haizz" reads "ha-iz"). */
const SPOKEN_CUES: { cue: VoiceCue; words: RegExp }[] = [
  {
    cue: "cười",
    words: new RegExp(
      `(?<![${LETTER}])(?:(?:ha|há|hi|hí|he|hê|hô|khà|kaka|keke)(?:[ \\-]?(?:ha|há|hi|hí|he|hê|hô|khà|ka|ke))+)(?![${LETTER}])`,
      "giu",
    ),
  },
  {
    cue: "thở dài",
    words: new RegExp(
      `(?<![${LETTER}])(?:haiz+|hazz+|hầy|hây da|haizz+a?)(?![${LETTER}])`,
      "giu",
    ),
  },
  {
    cue: "hắng giọng",
    words: new RegExp(
      `(?<![${LETTER}])(?:e hèm|e hem|ehèm|ehem|khụ khụ|ahem)(?![${LETTER}])`,
      "giu",
    ),
  },
];

const CUE_NAMES: Record<string, VoiceCue> = {
  cười: "cười",
  cuoi: "cười",
  chuckle: "cười",
  laugh: "cười",
  "thở dài": "thở dài",
  "tho dai": "thở dài",
  sigh: "thở dài",
  "hắng giọng": "hắng giọng",
  "hang giong": "hắng giọng",
  "clear throat": "hắng giọng",
};

const tag = (cue: VoiceCue) => `[${cue}]`;
const TAG_RE = /\[([^\]]*)\]/g;

/** The cue a `[...]` names, or null when it is some other note. */
export function cueOf(note: string): VoiceCue | null {
  return CUE_NAMES[note.normalize("NFC").trim().toLowerCase()] ?? null;
}

/** The words only: cues and `[notes]` out (subtitles, the words on screen, counting what is said). */
export function stripVoiceCues(text: string): string {
  return text
    .replace(TAG_RE, " ")
    .replace(/[ \t]+([,.!?…;:])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * The cues of each line the budget keeps (by line key), in the order the lines are read: only the kinds the genre
 * allows, at most {@link MAX_CUES_PER_LINE} a line, at most the genre's share of the spoken length over all lines, and
 * never the same cue in two lines one after the other (a laugh after every line is a tic).
 */
export function cuesWithinBudget<K>(
  lines: readonly { key: K; text: string; voice?: SceneVoice }[],
  genre?: VideoGenre,
): Map<K, PlannedVoiceCue[]> {
  // A genre without its own budget (drama: none sourced yet) reads like a video without a genre.
  const budget = (genre && CUE_BUDGET[genre]) || DEFAULT_BUDGET;
  const spoken = lines.reduce((n, l) => n + stripVoiceCues(l.text).length, 0);
  let left = Math.max(1, Math.round((budget.per1000 * spoken) / 1000));
  const out = new Map<K, PlannedVoiceCue[]>();
  let previous: Set<VoiceCue> = new Set();
  for (const line of lines) {
    const kept: PlannedVoiceCue[] = [];
    for (const planned of line.voice?.cues ?? []) {
      if (left <= 0 || kept.length >= MAX_CUES_PER_LINE) break;
      if (!budget.kinds.includes(planned.cue) || previous.has(planned.cue))
        continue;
      if (kept.some((k) => k.cue === planned.cue)) continue;
      kept.push(planned);
      left--;
    }
    out.set(line.key, kept);
    previous = new Set(kept.map((k) => k.cue));
  }
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where the words `after` end in `text` (case and punctuation aside), or null when they aren't there. */
function endOf(text: string, after: string): number | null {
  const words =
    after
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  if (words.length === 0) return 0;
  const re = new RegExp(words.map(escapeRe).join(`[^${LETTER}]+`), "iu");
  const m = re.exec(text);
  return m ? m.index + m[0].length : null;
}

/** Where a planned cue goes in `text`, or null when it has no right place there. */
function placeOf(
  text: string,
  planned: PlannedVoiceCue,
): { at: number; before: boolean } | null {
  const end = endOf(text, planned.after);
  if (end === null) return null;
  if (planned.cue === "hắng giọng") {
    // Only before a sentence: the line's start, or right after the sentence its words end.
    if (end === 0 || !planned.after.trim()) return { at: 0, before: true };
    const m = /^[^.!?…\n]{0,25}?[.!?…]+\s*/u.exec(text.slice(end));
    if (!m) return null;
    const at = end + m[0].length;
    return at < text.length ? { at, before: true } : null;
  }
  if (end === 0) return { at: 0, before: true };
  // A laugh or a sigh sits at the break after its words: the next comma or sentence end, when it is close.
  const m = /^[^,.!?…;:\n]{0,25}?(?=[,.!?…;:\n])/u.exec(
    text.slice(end, end + SNAP_CHARS + 1),
  );
  return { at: m ? end + m[0].length : end, before: false };
}

/**
 * The words the engine reads for a line: `[notes]` that aren't cues out, laughs/sighs typed as words read as the sound,
 * then the planned cues (already within the budget, {@link cuesWithinBudget}) placed — a cue whose words aren't in the
 * line, with no right place, or closer than {@link MIN_CUE_GAP_CHARS} to another cue is left out.
 */
export function voiceText(
  text: string,
  cues: readonly PlannedVoiceCue[] = [],
): string {
  let out = text.normalize("NFC").replace(TAG_RE, (_, note: string) => {
    const cue = cueOf(note);
    return cue ? ` ${tag(cue)} ` : " ";
  });
  for (const { cue, words } of SPOKEN_CUES)
    out = out.replace(words, ` ${tag(cue)} `);
  out = tidy(out);

  const taken: number[] = [];
  for (const m of out.matchAll(TAG_RE)) taken.push(m.index);
  const places: { at: number; before: boolean; cue: VoiceCue }[] = [];
  for (const planned of cues) {
    const place = placeOf(out, planned);
    if (!place) continue;
    if (taken.some((at) => Math.abs(at - place.at) < MIN_CUE_GAP_CHARS))
      continue;
    taken.push(place.at);
    places.push({ ...place, cue: planned.cue });
  }
  for (const p of places.sort((a, b) => b.at - a.at)) {
    out = p.before
      ? `${out.slice(0, p.at)}${tag(p.cue)} ${out.slice(p.at)}`
      : `${out.slice(0, p.at).trimEnd()} ${tag(p.cue)}${out.slice(p.at)}`;
  }
  return tidy(out);
}

/** One space around a cue, punctuation attached to what is before it, no doubled spaces. */
function tidy(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+([,.!?…;:])/g, "$1")
    .replace(/\](?=[\p{L}\p{N}])/gu, "] ")
    .trim();
}

/** A plan read back from stored JSON (an AI answer, an old version): unknown moods/cues dropped. */
export function sceneVoiceOf(raw: unknown): SceneVoice | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as {
    mood?: unknown;
    pace?: unknown;
    cues?: unknown;
    by?: unknown;
  };
  const mood = VOICE_MOODS.includes(r.mood as VoiceMood)
    ? (r.mood as VoiceMood)
    : "neutral";
  const pace = VOICE_PACES.includes(r.pace as VoicePace)
    ? (r.pace as VoicePace)
    : "normal";
  const cues = Array.isArray(r.cues)
    ? r.cues.flatMap((c: { cue?: unknown; after?: unknown }) => {
        const cue = typeof c?.cue === "string" ? cueOf(c.cue) : null;
        return cue
          ? [{ cue, after: typeof c.after === "string" ? c.after.trim() : "" }]
          : [];
      })
    : [];
  return {
    mood,
    pace,
    cues,
    ...(r.by === "ai" || r.by === "rules" ? { by: r.by } : {}),
  };
}

/** What of a plan changes the take (in a line's hash): "" when it reads as before plans existed. */
export function voicePlanKey(voice: SceneVoice | undefined): string {
  if (
    !voice ||
    (voice.mood === "neutral" &&
      voice.pace === "normal" &&
      voice.cues.length === 0)
  )
    return "";
  return `${voice.mood}|${voice.pace}|${voice.cues.map((c) => `${c.cue}@${c.after}`).join(";")}`;
}
