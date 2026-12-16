import type { EditPlanDiagnostic } from "../../../../shared/edit-plan.js";
import type { Timeline } from "../../../../shared/timeline.js";
import { deadAir } from "../dead-air.js";

/**
 * The sound faults of a code video's film, read from its timeline (`audio-mix` §7, §8). The film is made outside the
 * app, so nothing was checked on the way in (15/12/2026, V3: 33 of 67 memes started over the voice and five stretches
 * were silent, with an empty list of problems on step "Dựng"). Reported only: the person moves the sound on "Dựng".
 */

/** A meme may start this far into a line's words, and this close to their end, without covering them. */
const INTO_WORDS_MS = 100;
const BEFORE_END_MS = 200;
/** A meme sound of the library's, except the censor's beep, which is meant to cover a word. */
const isMeme = (path: string) => /system-sounds[\\/]comedy[\\/]/i.test(path) && !/bip|beep|kiem-duyet/i.test(path);

const clock = (ms: number) => `${Math.floor(ms / 60_000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;

export function filmSoundChecks(timeline: Pick<Timeline, "audio" | "media" | "subtitles" | "speech" | "durationMs">): EditPlanDiagnostic[] {
  const sceneAt = (ms: number) =>
    timeline.audio
      .filter((c) => c.role === "voice" && c.origin?.sceneIndex !== undefined && c.startMs <= ms)
      .sort((a, b) => b.startMs - a.startMs)[0]?.origin?.sceneIndex;
  const problem = (ruleId: string, atMs: number, sceneIndex: number | undefined, message: string): EditPlanDiagnostic => ({
    ruleId,
    severity: "warning",
    atMs,
    ...(sceneIndex === undefined ? {} : { sceneIndex }),
    message,
    owner: "builder",
    autoFixed: false,
  });

  const holes = deadAir(timeline.audio, timeline.durationMs).map((hole) =>
    problem("AUD_DEAD_AIR", hole.startMs, sceneAt(hole.startMs), `Im lặng ${((hole.endMs - hole.startMs) / 1000).toFixed(1).replace(".", ",")} s lúc ${clock(hole.startMs)}: không có giọng, không có tiếng của việc đang thấy.`),
  );

  const paths = new Map(timeline.media.map((m) => [m.id, m.path ?? ""]));
  const words = timeline.speech ?? timeline.subtitles;
  const over = new Map<number | undefined, number[]>();
  for (const clip of timeline.audio) {
    if (clip.role !== "sfx" || !isMeme(paths.get(clip.mediaId) ?? "")) continue;
    if (!words.some((w) => clip.startMs > w.startMs + INTO_WORDS_MS && clip.startMs < w.startMs + w.durationMs - BEFORE_END_MS)) continue;
    const scene = clip.origin?.sceneIndex;
    over.set(scene, [...(over.get(scene) ?? []), clip.startMs]);
  }
  const memes = [...over].map(([scene, starts]) =>
    problem("AUD_MEME_OVER_VOICE", Math.min(...starts), scene, `Meme vang khi giọng đang đọc (${starts.sort((a, b) => a - b).map(clock).join(", ")}): kéo về sau từ cuối của câu.`),
  );
  return [...holes, ...memes];
}
