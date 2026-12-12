import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import {
  clipTimes,
  DUCK_DB,
  duckDbOf,
  musicSpeedOf,
  type TemplateMusic,
  type TemplateVoice,
} from "../../../shared/capcut-templates.js";
import type { User } from "../../../shared/types.js";
import {
  pauseScaleOf,
  spokenText,
  reverbOf,
  tonePhrases,
  VOICE_TONE_SPECS,
  voiceToneOf,
  type VoiceToneSpec,
} from "../../../shared/voice-tones.js";
import { dataDir } from "../../env.js";
import { probeMedia } from "../../services/capcut/probe.js";
import { getVoiceProfile } from "../voiceover/repo.js";
import { speakerOf } from "../voiceover/speaker.js";

/** A voice line read into a file, ready to lay on the template's timeline. */
export interface VoiceTake {
  path: string;
  startMs: number;
  /** Where in the file it starts (the line trimmed on the timeline). */
  inMs: number;
  /** How much of the file plays. */
  durationMs: number;
  /** The page's line it reads. */
  lineId: string;
}

/** The longest a template voice line may be (characters): a template runs seconds, not minutes. */
export const MAX_VOICE_LINE = 600;

/**
 * Reads a template's voice lines with the chosen voice (4/12/2026, the user: "type the words, set the voice's level,
 * pick the segment it comes in on"), through `speakerOf` like every other voice in Sunbee. Takes are kept by voice +
 * words in `cache/template-voice/`, so making the project again reads nothing twice. Empty lines are skipped.
 */
export async function readVoiceLines(
  user: User,
  voice: TemplateVoice,
  onLine?: (done: number, total: number) => void,
): Promise<VoiceTake[]> {
  const lines = voice.lines.filter((l) => l.text.trim());
  if (lines.length === 0) return [];
  const takes: VoiceTake[] = [];
  for (const [i, line] of lines.entries()) {
    const take = await templateTake(
      user,
      voice.profileId,
      line.text,
      voice.speed,
      voice.tone,
      voice.pause,
      voice.reverb,
    );
    const probed = await probeMedia(take).catch(() => null);
    const fileMs = probed?.durationMs ?? 0;
    const inMs = Math.min(Math.max(0, line.inMs ?? 0), fileMs);
    const durationMs = Math.min(fileMs - inMs, line.lengthMs ?? Infinity);
    if (durationMs > 0)
      takes.push({
        path: take,
        startMs: Math.max(0, line.startMs),
        inMs,
        durationMs,
        lineId: line.id,
      });
    onLine?.(i + 1, lines.length);
  }
  return takes;
}

/**
 * How loud a voice take is made (LUFS). Templates' music is mastered very loud (−6 LUFS measured on two), so a voice
 * at −14 stayed under it even at 200%: −10 with the music ducked by the default −9 dB puts the words on top.
 */
const TAKE_LUFS = -10;

/**
 * The take of one line as the project gets it, and as the page previews it (4/12/2026, the user: "200% and the voice
 * is still quiet under the music"; "it needs a heroic, moving voice"; "it sounds robotic"): the words read whole by the
 * voice in its tone (`voice-tones.ts`: the tone's mood and variation, its pauses lengthened, its sound), at its speed
 * (pitch kept), loudness evened to `TAKE_LUFS`.
 * Kept in `cache/template-voice/` by voice + mood + words (the raw read) and + tone + speed (the finished take).
 */
export async function templateTake(
  user: User,
  profileId: string,
  words: string,
  speedValue?: unknown,
  toneValue?: unknown,
  pauseValue?: unknown,
  reverbValue?: unknown,
  /** Read again ("Đọc lại"): the kept raw read and take are dropped first (a read the user heard go wrong). */
  fresh = false,
): Promise<string> {
  const text = words.trim().slice(0, MAX_VOICE_LINE);
  if (!text) throw new Error("Lời voice đang trống.");
  const profile = getVoiceProfile(user.id, profileId);
  if (!profile)
    throw new Error("Không tìm thấy giọng đọc đã chọn cho lời voice.");
  const speaker = speakerOf(user.id, user.role === "admin", profile);
  const dir = join(dataDir(), "cache", "template-voice");
  mkdirSync(dir, { recursive: true });
  const tone = voiceToneOf(toneValue);
  const spec = VOICE_TONE_SPECS[tone];
  // What the engine reads: commas as "..." when the tone pauses (it then pauses at each, and only there).
  const spoken = spokenText(text, Boolean(spec.pauses));
  const hash = (value: string) =>
    createHash("sha256").update(value).digest("hex").slice(0, 32);
  // One read of the whole words in the tone's mood (the natural one keeps the old file names).
  const raw = join(
    dir,
    `${hash(
      spec.mood
        ? `${speaker.key}\n${spec.mood}${spec.temperature !== undefined ? `@${spec.temperature}` : ""}\n${spoken}`
        : `${speaker.key}\n${spoken}`,
    )}.wav`,
  );
  const speed = voiceSpeed(speedValue);
  const reverb = reverbOf(reverbValue, spec);
  // The pause scale named in the take (the tone's pauses scaled by the user's "Nghỉ cuối dòng"; 0 = as read).
  const pause = pauseScaleOf(pauseValue);
  const take = join(
    dir,
    // "-c2": the pauses laid where the engine paused at commas read as "..." (8/12/2026; earlier takes made again).
    `${hash(`${speaker.key}\n${spoken}`)}-n${-TAKE_LUFS}-w-${tone}${spec.pauses ? "-c2" : ""}${spec.pauses && pause !== 1 ? `-p${pause}` : ""}-r${reverb}-x${speed}.wav`,
  );
  if (fresh) {
    // Every finished take made from this read goes too (another tone/speed of the same read would keep its loop).
    const base = basename(take).split("-")[0]!;
    for (const name of readdirSync(dir))
      if (name.startsWith(`${base}-`)) rmSync(join(dir, name), { force: true });
    rmSync(raw, { force: true });
  }
  if (!existsSync(raw))
    await writeFile(
      raw,
      await speaker.speak(
        spoken,
        spec.mood
          ? { mood: spec.mood, temperature: spec.temperature }
          : undefined,
      ),
    );
  const phrases =
    spec.pauses && pause > 0
      ? tonePhrases(text, {
          line: spec.pauses.line * pause,
          comma: spec.pauses.comma * pause,
        })
      : [];
  if (!existsSync(take))
    await finishTake(raw, phrases, take, speed, spec, {
      amount: reverb,
      impulse: reverb > 0 ? await impulseOf(dir, spec.space) : null,
    });
  return take;
}

/** A reading speed kept to 0.5–2 in steps of 0.05 (1 when absent or wrong). */
export function voiceSpeed(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.round(Math.min(2, Math.max(0.5, n)) * 20) / 20;
}

/** `atempo` steps for a speed change (each 0.5–2). */
function tempoSteps(factor: number): string[] {
  const steps: string[] = [];
  let left = factor;
  while (left < 0.5) {
    steps.push("atempo=0.5");
    left /= 0.5;
  }
  while (left > 2) {
    steps.push("atempo=2");
    left /= 2;
  }
  if (Math.abs(left - 1) > 0.001) steps.push(`atempo=${left.toFixed(4)}`);
  return steps;
}

/** A pause in a take: the silence the engine left (s) and the cut through its middle. */
interface Gap {
  start: number;
  end: number;
}

/** The silences inside a read (not before its first word or after its last) and where its words start and end. */
async function gapsOf(
  file: string,
): Promise<{ gaps: Gap[]; first: number; last: number }> {
  const log = await ffmpeg([
    "-i",
    file,
    "-af",
    "silencedetect=n=-38dB:d=0.06",
    "-f",
    "null",
    "-",
  ]);
  const d = /Duration: (\d+):(\d+):([\d.]+)/.exec(log);
  const seconds = d
    ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3])
    : 0;
  const starts = [...log.matchAll(/silence_start: (-?[\d.]+)/g)].map((m) =>
    Number(m[1]),
  );
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) =>
    Number(m[1]),
  );
  let first = 0;
  let last = seconds;
  const gaps: Gap[] = [];
  starts.forEach((start, i) => {
    const end = ends[i] ?? seconds;
    // A silence starting in the first moments is the lead-in (the engine breathes before its first word).
    if (start <= 0.15) first = end;
    else if (end >= seconds - 0.02) last = start;
    else gaps.push({ start, end });
  });
  return { gaps, first, last };
}

/**
 * Where each phrase's pause falls in a whole read, and how much silence to add there. When the engine's clear
 * silences (≥ 80 ms) are as many as the phrase ends — given commas as "..." it leaves exactly one per comma (measured
 * 8/12/2026) — they are those ends, in order. Else phrase k's end is expected at the share of the syllables read by
 * then (one per Vietnamese word), and the engine's nearest silence after the last one used, within about a syllable's
 * time, is it. A phrase the engine read on without a silence keeps its flow: a pause is never laid inside a phrase
 * (8/12/2026: one laid between "mình" and "tự" — the nearest silence to a comma the engine read over — was a stumble).
 */
export function pausePlan(
  phrases: { text: string; pauseMs: number }[],
  read: { gaps: Gap[]; first: number; last: number },
): { at: number; addMs: number }[] {
  const plan: { at: number; addMs: number }[] = [];
  const ends = phrases.slice(0, -1);
  const lay = (phrase: { pauseMs: number }, gap: Gap) => {
    const addMs = Math.round(phrase.pauseMs - (gap.end - gap.start) * 1000);
    if (addMs > 20) plan.push({ at: (gap.start + gap.end) / 2, addMs });
  };
  const clear = read.gaps.filter((g) => g.end - g.start >= 0.08);
  if (ends.length && clear.length === ends.length) {
    ends.forEach((phrase, k) => lay(phrase, clear[k]!));
    return plan;
  }
  const syllables = (t: string) =>
    t.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const total = phrases.reduce((n, p) => n + syllables(p.text), 0);
  if (!total || read.last <= read.first) return plan;
  const span = read.last - read.first;
  // About a syllable's time either side (0.12–0.45 s): a silence further off is inside a phrase.
  const window = Math.min(0.45, Math.max(0.12, (span / total) * 0.9));
  let done = 0;
  let after = read.first;
  ends.forEach((phrase) => {
    done += syllables(phrase.text);
    const expected = read.first + (span * done) / total;
    let best: Gap | null = null;
    for (const gap of read.gaps) {
      const centre = (gap.start + gap.end) / 2;
      if (gap.start < after || Math.abs(centre - expected) > window) continue;
      // Nearest to where the phrase should end; a longer silence (the engine's own break) wins a close call.
      const score = Math.abs(centre - expected) - (gap.end - gap.start) * 0.5;
      const bestScore = best
        ? Math.abs((best.start + best.end) / 2 - expected) -
          (best.end - best.start) * 0.5
        : Infinity;
      if (score < bestScore) best = gap;
    }
    if (!best) return;
    after = best.end;
    lay(phrase, best);
  });
  return plan;
}

/**
 * The finished take, in one ffmpeg pass: the whole read with its pauses lengthened to the tone's (cut in the middle
 * of the engine's own silences, silence added there); then the tone's sound (warmth, presence, gentle compression),
 * the tone's and the user's speed (pitch kept); then the reverb and the loudness evened.
 */
export async function finishTake(
  raw: string,
  phrases: { text: string; pauseMs: number }[],
  out: string,
  speed: number,
  tone: VoiceToneSpec,
  reverb: { amount: number; impulse: string | null } = {
    amount: 0,
    impulse: null,
  },
): Promise<void> {
  const plan = phrases.length > 1 ? pausePlan(phrases, await gapsOf(raw)) : [];
  const sound = [
    ...tempoSteps(tone.tempo * speed),
    ...(tone.warmthDb ? [`equalizer=f=140:t=q:w=0.9:g=${tone.warmthDb}`] : []),
    ...(tone.presenceDb
      ? [`equalizer=f=3200:t=q:w=1.2:g=${tone.presenceDb}`]
      : []),
    ...(tone.compress
      ? ["acompressor=threshold=-18dB:ratio=2:attack=15:release=200"]
      : []),
  ];
  const head = "[0:a]aresample=44100,aformat=channel_layouts=mono";
  const graph = plan.length
    ? [
        `${head},asplit=${plan.length + 1}${plan.map((_, i) => `[s${i}]`).join("")}[s${plan.length}]`,
        ...[...plan, null].map((cut, i) => {
          const from = i ? plan[i - 1].at : 0;
          const range = cut
            ? `start=${from.toFixed(3)}:end=${cut.at.toFixed(3)}`
            : `start=${from.toFixed(3)}`;
          return `[s${i}]atrim=${range},asetpts=PTS-STARTPTS${cut ? `,apad=pad_dur=${(cut.addMs / 1000).toFixed(3)}` : ""}[p${i}]`;
        }),
        `${[...plan, null].map((_, i) => `[p${i}]`).join("")}concat=n=${plan.length + 1}:v=0:a=1${sound.length ? `,${sound.join(",")}` : ""}[out]`,
      ].join(";")
    : `${head}${sound.length ? `,${sound.join(",")}` : ""}[out]`;
  const shaped = `${out}.shaped.wav`;
  await ffmpeg([
    "-i",
    raw,
    "-filter_complex",
    graph,
    "-map",
    "[out]",
    "-ar",
    "44100",
    shaped,
  ]);
  // The reverb: the dry take through the space's impulse (a smooth tail, no repeats), laid under it at a level set
  // by loudness — `REVERB_DB` below the words at the user's amount (afir's own output level depends on the impulse).
  if (reverb.amount > 0 && reverb.impulse) {
    const wet = `${out}.wet.wav`;
    await ffmpeg([
      "-i",
      shaped,
      "-i",
      reverb.impulse,
      "-filter_complex",
      "[0:a][1:a]afir=irnorm=2,adelay=18[w]",
      "-map",
      "[w]",
      "-ar",
      "44100",
      wet,
    ]);
    const levelDb =
      (await integratedLufs(shaped)) -
      (await integratedLufs(wet)) +
      REVERB_DB.min +
      (REVERB_DB.max - REVERB_DB.min) * reverb.amount;
    const mixed = `${out}.mixed.wav`;
    await ffmpeg([
      "-i",
      shaped,
      "-i",
      wet,
      "-filter_complex",
      `[1:a]volume=${levelDb.toFixed(2)}dB[w];[0:a][w]amix=inputs=2:normalize=0:duration=longest[m]`,
      "-map",
      "[m]",
      "-ar",
      "44100",
      mixed,
    ]);
    await rm(wet, { force: true });
    await rename(mixed, shaped);
  }
  // Loudness in two steps: one-pass loudnorm leaves a short line (1–2 s) several dB under the target, so the take is
  // measured, raised by the difference, and its peaks held under −1 dBFS.
  // The limiter takes back some of the gain on peaky words: measured again and topped up (twice at most).
  let gainDb = Math.min(
    24,
    Math.max(-24, TAKE_LUFS - (await integratedLufs(shaped))),
  );
  for (let pass = 0; pass < 3; pass++) {
    await ffmpeg([
      "-i",
      shaped,
      "-af",
      `volume=${gainDb.toFixed(2)}dB,alimiter=limit=0.891:attack=3:release=60:level=false`,
      "-ar",
      "44100",
      `${out}.part.wav`,
    ]);
    const short = TAKE_LUFS - (await integratedLufs(`${out}.part.wav`));
    if (Math.abs(short) < 0.5 || gainDb >= 24) break;
    gainDb = Math.min(24, gainDb + short);
  }
  await rm(shaped, { force: true });
  await rename(`${out}.part.wav`, out);
}

/** The reverb's level under the words (dB) at amount 0 → 1: a hint of space → clearly wet. */
const REVERB_DB = { min: -28, max: -8 };

/**
 * A space's impulse (made once, kept in the takes' cache): pink noise fading out exponentially, its lows and highs
 * cut — a smooth tail of a room (0.6 s) or a hall (1.8 s). The same seed each time, so takes don't change.
 */
async function impulseOf(dir: string, space: "room" | "hall"): Promise<string> {
  const seconds = space === "hall" ? 1.8 : 0.6;
  const file = join(dir, `impulse-${space}.wav`);
  if (existsSync(file)) return file;
  await ffmpeg([
    "-f",
    "lavfi",
    "-i",
    `anoisesrc=d=${seconds}:c=pink:r=44100:a=1:seed=7`,
    "-af",
    `afade=t=out:st=0:d=${seconds}:curve=exp,lowpass=f=5000,highpass=f=200`,
    "-ac",
    "1",
    `${file}.part.wav`,
  ]);
  await rename(`${file}.part.wav`, file);
  return file;
}

/** Runs ffmpeg (quiet, overwriting); its stderr on failure. */
function ffmpeg(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-hide_banner", "-y", ...args]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(err)
        : reject(
            new Error(
              `ffmpeg giọng: ${err.trim().split("\n").slice(-3).join(" ") || code}`,
            ),
          ),
    );
  });
}

/** A file's integrated loudness (LUFS, EBU R128). */
async function integratedLufs(file: string): Promise<number> {
  const log = await ffmpeg(["-i", file, "-af", "ebur128", "-f", "null", "-"]);
  const all = [...log.matchAll(/I:\s+(-?[\d.]+) LUFS/g)];
  const value = Number(all[all.length - 1]?.[1]);
  return Number.isFinite(value) ? value : TAKE_LUFS;
}

/** Background music as sent by the page, cleaned (level 0–2), or null. */
export function cleanMusic(value: unknown): TemplateMusic | null {
  if (!value || typeof value !== "object") return null;
  const m = value as Partial<TemplateMusic>;
  const own = m.own === true;
  if (!own && (typeof m.fileId !== "string" || !m.fileId)) return null;
  const volume = Number(m.volume);
  return {
    fileId: own ? "" : String(m.fileId),
    ...(own ? { own } : {}),
    volume: Number.isFinite(volume) ? Math.min(2, Math.max(0, volume)) : 1,
    ...(typeof m.name === "string" && m.name
      ? { name: m.name.slice(0, 200) }
      : {}),
    ...clipTimes(m),
    ...(musicSpeedOf(m.speed) !== 1 ? { speed: musicSpeedOf(m.speed) } : {}),
  };
}

/** A voice as sent by the page, cleaned (level 0–2, lines with words, starts ≥ 0), or null. */
export function cleanVoice(value: unknown): TemplateVoice | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<TemplateVoice>;
  if (typeof v.profileId !== "string" || !v.profileId) return null;
  const volume = Number(v.volume);
  const lines = (Array.isArray(v.lines) ? v.lines : [])
    .map((l, i) => ({
      id: typeof l?.id === "string" && l.id ? l.id : `line-${i + 1}`,
      text: typeof l?.text === "string" ? l.text.slice(0, MAX_VOICE_LINE) : "",
      startMs: Math.max(0, Math.round(Number(l?.startMs) || 0)),
      ...(Number.isInteger(l?.segment) && (l.segment ?? -1) >= 0
        ? { segment: l.segment }
        : {}),
      ...(() => {
        const { inMs, lengthMs } = clipTimes(l ?? {});
        return { ...(inMs ? { inMs } : {}), ...(lengthMs ? { lengthMs } : {}) };
      })(),
    }))
    .slice(0, 50);
  const speed = voiceSpeed(v.speed);
  return {
    profileId: v.profileId,
    volume: Number.isFinite(volume) ? Math.min(2, Math.max(0, volume)) : 1,
    ...(speed !== 1 ? { speed } : {}),
    ...(voiceToneOf(v.tone) !== "natural" ? { tone: voiceToneOf(v.tone) } : {}),
    ...(pauseScaleOf(v.pause) !== 1 ? { pause: pauseScaleOf(v.pause) } : {}),
    ...(v.reverb !== undefined && Number.isFinite(Number(v.reverb))
      ? {
          reverb:
            Math.round(Math.min(1, Math.max(0, Number(v.reverb))) * 20) / 20,
        }
      : {}),
    ...(v.duck === false ? { duck: false } : {}),
    ...(v.duckDb !== undefined && duckDbOf(v.duckDb) !== DUCK_DB
      ? { duckDb: duckDbOf(v.duckDb) }
      : {}),
    lines,
  };
}
