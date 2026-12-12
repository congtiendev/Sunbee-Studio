import type { SceneAct, ScenePlan, WordTime } from "../../../shared/code-video.js";
import type { SoundEvent } from "./audio-levels.js";
import type { SoundMeaning } from "./sound-library.js";

/** One scene of a code video's film, as the edit plan lays it: where it starts and what was rendered. */
export interface ActedScene {
  sceneIndex: number;
  /** Where the scene starts in the film. */
  startMs: number;
  plan: ScenePlan;
  words: WordTime[];
  /** What each of its world's layers is, in words (`CodeWorldLayer.what`). */
  what: ReadonlyMap<string, string>;
}

/**
 * The sound each kind of act asks for (code-video §2): a thing popping in → a small pop (in a comedy the sound step may
 * take a meme of the right shade); a phone buzzing → its notification; a screen lighting up → nothing (an action that makes
 * no sound has none, audio-mix §7); a swap, move or blink → the sound of that very thing or silence, left to the sound step.
 */
const ACT_SOUND: Record<SceneAct["do"], { meaning: SoundMeaning | null; priority: number } | null> = {
  pop: { meaning: "pop", priority: 2 },
  buzz: { meaning: "notify", priority: 2 },
  light: null,
  swap: { meaning: null, priority: 1 },
  move: { meaning: null, priority: 1 },
  blink: { meaning: null, priority: 1 },
};

const VERB: Record<SceneAct["do"], string> = {
  pop: "hiện ra",
  buzz: "rung",
  light: "sáng lên",
  swap: "đổi sang",
  move: "rời chỗ",
  blink: "nháy lên",
};

/**
 * The moments a code video's film acts, as sound events for the shared sound step: each on its word's start in the film,
 * one per word and kind of act (a phone and the layers on it buzzing together are one notification). Acts the composer
 * would not play — past the scene's end, on a word the scene lacks — make no sound.
 */
export function actSoundEvents(scenes: readonly ActedScene[]): SoundEvent[] {
  const events: SoundEvent[] = [];
  for (const scene of scenes) {
    const seen = new Set<string>();
    for (const act of [...scene.plan.acts].sort((a, b) => a.atWord - b.atWord)) {
      const sound = ACT_SOUND[act.do];
      const word = scene.words[act.atWord];
      if (!sound || !word || word.startMs >= scene.plan.durationMs) continue;
      const key = `${act.atWord}:${act.do}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const name = (id: string) => scene.what.get(id) ?? id;
      const about =
        act.do === "swap" && act.args?.to
          ? `${name(act.layer)} ${VERB.swap} ${name(act.args.to)}`
          : `${name(act.layer)} ${VERB[act.do]}`;
      events.push({
        atMs: scene.startMs + word.startMs,
        kind: "appear",
        meaning: sound.meaning,
        about: about.slice(0, 140),
        sceneIndex: scene.sceneIndex,
        priority: sound.priority,
      });
    }
  }
  return events;
}
