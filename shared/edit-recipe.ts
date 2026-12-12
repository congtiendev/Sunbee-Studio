import type { VideoGenre } from "./video-format.js";

/**
 * An editing skill's numeric half: how the edit plan turns shots into a
 * timeline — camera, how elements come on screen, subtitles, music level.
 * The skill's prose (`editingStyle`) guides the AI's shot breakdown; this
 * is what the timeline builder itself follows. Learned from sample videos
 * (cut detection, motion, reveal cadence, audio) and editable by hand.
 */
export interface EditRecipe {
  camera: {
    /** "none": a locked-off frame; "fromShots": each shot's planned `cameraMovement`. */
    motion: "none" | "fromShots";
    /** Multiplies the move's size (1 = gentle default: zoom 3–10% by shot length). */
    intensity: number;
    /**
     * A slow push-in (scale gain, e.g. 0.03 = 3%) on shots that would otherwise
     * hold perfectly still for 2.5 s or more — keeps a locked-off frame from
     * looking frozen. 0 = none.
     */
    holdDrift: number;
  };
  /** Sprite sheets (a subject's animation as a grid of frames). */
  sprite: {
    /** How long each frame shows. Talking/idle loops repeat until the shot ends; one-off actions play once and hold. */
    frameMs: number;
  };
  /** How a shot's cutouts (characters, objects, pictures) come on screen. */
  reveal: {
    /** "together": all at the cut; "sequential": one after another through the shot, as the story reaches them. */
    mode: "together" | "sequential";
    animation: RevealAnimation;
    durationMs: number;
    /** After the cut, before the first element appears. */
    leadMs: number;
  };
  /** How text/graphic cutouts come on screen (titles, lists, labels). */
  text: {
    animation: RevealAnimation;
    durationMs: number;
  };
  subtitles: { enabled: boolean };
  /**
   * Background music: only on the stretches that need it (AI picks them; most of a video has none), never
   * a bed under everything. Off = no music at all. `volumeDb` is its level relative to the voice.
   */
  music: { enabled: boolean; volumeDb: number };
  /**
   * CapCut's own built-ins (keys from its catalog, e.g. "in:Zoom_In",
   * "transition:Flash", "scene:Shake"); null = not used. An intro set here
   * replaces the keyframed reveal for those elements.
   */
  capcut: {
    revealIntro: string | null;
    textIntro: string | null;
    /** On scene changes only (never every cut), at most one per `transitionMinGapSec`. */
    sceneTransition: string | null;
    transitionMinGapSec: number;
    /** Over the first moments of a scene marked as a hero moment. */
    heroEffect: string | null;
    heroEffectMs: number;
  };
  /**
   * Sound effects from the library's sound-effect packs (category ids, e.g.
   * "whooshes", "pops"); null = none for that event. `smart` picks a sound
   * from what an element is (a phone notification → "notifications"…).
   */
  sfx: {
    enabled: boolean;
    sceneChange: string | null;
    /** With each CapCut scene transition (a whoosh under the flash). */
    transition: string | null;
    reveal: string | null;
    hero: string | null;
    smart: boolean;
    /** How far under the voice's loudness an effect sits while the voice speaks (dB; the builder keeps it ≥ 4 in pauses). */
    volumeDb: number;
    /** Never more than this many a minute, and ≥ 0.6 s apart. */
    maxPerMinute: number;
  };
}

/** "pop": 94% and see-through → 103% → 100% (never bouncier than that). */
/** "rise": slides up a small step while fading in, no overshoot (text). */
/** "settle": grows 96% → 100% while fading in, 5–7 frames — the calm default for text. */
export type RevealAnimation = "none" | "pop" | "fade" | "rise" | "settle";

const ANIMATIONS: readonly RevealAnimation[] = [
  "none",
  "pop",
  "fade",
  "rise",
  "settle",
];

/** What the edit plan did before skills had recipes: camera moves per shot, everything on screen at the cut. */
export const DEFAULT_EDIT_RECIPE: EditRecipe = {
  camera: { motion: "fromShots", intensity: 1, holdDrift: 0 },
  sprite: { frameMs: 125 },
  // Items pop in one after another (never all sitting there at the cut), each with a sound.
  // Items: 94% → 100% with a fade in 6 frames; text: 96% → 100% with a fade in 6 frames.
  reveal: {
    mode: "sequential",
    animation: "pop",
    durationMs: 200,
    leadMs: 250,
  },
  // Words slide up into place with a small overshoot, at their size (a pop from small spends their
  // short time on screen growing); said words then build up one by one (text-motion.ts).
  text: { animation: "settle", durationMs: 200 },
  subtitles: { enabled: true },
  // The bed under the narration, in dB under the voice (the builder keeps it between −10 and −16).
  music: { enabled: true, volumeDb: -13 },
  capcut: {
    revealIntro: null,
    textIntro: null,
    // A quick push-in on scene changes hides the jump between scenes on the same backdrop.
    sceneTransition: "transition:Pull_in",
    transitionMinGapSec: 12,
    heroEffect: null,
    heroEffectMs: 400,
  },
  // On by default: sounds come from installed packs, else Sunbee's own system library.
  sfx: {
    enabled: true,
    sceneChange: "whooshes",
    transition: "whooshes",
    reveal: "pops",
    hero: "impacts",
    smart: true,
    volumeDb: -9,
    maxPerMinute: 24,
  },
};

/** What a genre changes in the default recipe: sections merged over it (a field not named is the default's). */
type RecipePatch = { [K in keyof EditRecipe]?: Partial<EditRecipe[K]> };

/**
 * The recipe a video follows when its editing skill has none of its own: the default, shaped by the video's genre as
 * the `capcut-editing` skill describes how each kind of video is edited — sounds (`sound.md` §6: comedy dense and
 * exaggerated, news/documentary "very few, nothing emotional, false sounds cost trust", ads soft and clean with a hit on
 * the closing words, vlogs lean on place and whooshes), transitions (`transitions.md`: a dissolve for time passing and
 * calm scenes, a whip pan for a quick change of place, a crash zoom for a shock) and entrances (`motion.md`: calm fades
 * for explaining, quick pops for jokes). The editing skill's own recipe and any hand edit still win over this.
 * Comedy is the default recipe itself. (How elements and words COME ON is no longer taken from `reveal.animation` /
 * `text.animation` here: `server/modules/edit-plan/entrances.ts` chooses it per element by role and tone, unless the
 * editing skill has a recipe of its own.)
 */
// A genre without an entry (drama: no sourced recipe yet) uses the default recipe.
export const GENRE_EDIT_RECIPES: Partial<Record<VideoGenre, RecipePatch>> = {
  comedy: {},
  storytelling: {
    // Calm, readable: elements settle in, a dissolve carries the scene changes, the music is felt more.
    reveal: { animation: "fade", durationMs: 300, leadMs: 300 },
    text: { animation: "settle", durationMs: 250 },
    music: { volumeDb: -14 },
    capcut: { sceneTransition: "transition:Dissolve", transitionMinGapSec: 20 },
    sfx: {
      sceneChange: null,
      transition: null,
      reveal: "pops",
      hero: "impacts",
      volumeDb: -11,
      maxPerMinute: 14,
    },
  },
  documentary: {
    // Trust first: a locked, slowly drifting frame, soft entrances, almost no effects, nothing emotional.
    camera: { holdDrift: 0.03 },
    reveal: { animation: "fade", durationMs: 350, leadMs: 300 },
    text: { animation: "fade", durationMs: 300 },
    music: { volumeDb: -15 },
    capcut: { sceneTransition: "transition:Dissolve", transitionMinGapSec: 25 },
    sfx: {
      sceneChange: null,
      transition: null,
      reveal: null,
      hero: null,
      volumeDb: -12,
      maxPerMinute: 6,
    },
  },
  ad: {
    // Soft and clean, quick and confident: elements rise in, a push carries the changes, a hit on the closing words.
    reveal: { animation: "rise", durationMs: 180, leadMs: 200 },
    text: { animation: "rise", durationMs: 200 },
    music: { volumeDb: -11 },
    capcut: { sceneTransition: "transition:Pull_in", transitionMinGapSec: 10 },
    sfx: {
      sceneChange: "whooshes",
      transition: "whooshes",
      reveal: null,
      hero: "impacts",
      volumeDb: -10,
      maxPerMinute: 16,
    },
  },
  vlog: {
    // Quick change of place: a whip pan, whooshes on the changes, the rest left to the footage's own sound.
    reveal: { animation: "fade", durationMs: 250, leadMs: 200 },
    text: { animation: "settle", durationMs: 200 },
    music: { volumeDb: -13 },
    capcut: {
      sceneTransition: "transition:Horizontal_Blur",
      transitionMinGapSec: 10,
    },
    sfx: {
      sceneChange: "whooshes",
      transition: "whooshes",
      reveal: null,
      hero: null,
      volumeDb: -10,
      maxPerMinute: 12,
    },
  },
};

/** The default recipe for a video of this genre (the plain default when it has none). */
export function defaultRecipeFor(
  genre: VideoGenre | null | undefined,
): EditRecipe {
  const patch = genre ? GENRE_EDIT_RECIPES[genre] : undefined;
  const d = DEFAULT_EDIT_RECIPE;
  if (!patch) return d;
  return normalizeEditRecipe({
    camera: { ...d.camera, ...patch.camera },
    sprite: { ...d.sprite, ...patch.sprite },
    reveal: { ...d.reveal, ...patch.reveal },
    text: { ...d.text, ...patch.text },
    subtitles: { ...d.subtitles, ...patch.subtitles },
    music: { ...d.music, ...patch.music },
    capcut: { ...d.capcut, ...patch.capcut },
    sfx: { ...d.sfx, ...patch.sfx },
  });
}

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;

/** A catalog/category key, or null for "not used". */
const key = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const pick = <T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T => (allowed.includes(value as T) ? (value as T) : fallback);

/** Any stored/sent value made into a complete, in-range recipe (missing parts from the default). */
export function normalizeEditRecipe(value: unknown): EditRecipe {
  const v = (value ?? {}) as Partial<
    Record<keyof EditRecipe, Record<string, unknown>>
  >;
  const d = DEFAULT_EDIT_RECIPE;
  return {
    camera: {
      motion: pick(
        v.camera?.motion,
        ["none", "fromShots"] as const,
        d.camera.motion,
      ),
      intensity: clamp(v.camera?.intensity, 0, 3, d.camera.intensity),
      holdDrift: clamp(v.camera?.holdDrift, 0, 0.1, d.camera.holdDrift),
    },
    sprite: {
      frameMs: Math.round(clamp(v.sprite?.frameMs, 40, 1000, d.sprite.frameMs)),
    },
    reveal: {
      mode: pick(
        v.reveal?.mode,
        ["together", "sequential"] as const,
        d.reveal.mode,
      ),
      animation: pick(v.reveal?.animation, ANIMATIONS, d.reveal.animation),
      durationMs: Math.round(
        clamp(v.reveal?.durationMs, 0, 2000, d.reveal.durationMs),
      ),
      leadMs: Math.round(clamp(v.reveal?.leadMs, 0, 3000, d.reveal.leadMs)),
    },
    text: {
      animation: pick(v.text?.animation, ANIMATIONS, d.text.animation),
      durationMs: Math.round(
        clamp(v.text?.durationMs, 0, 2000, d.text.durationMs),
      ),
    },
    subtitles: {
      enabled:
        typeof v.subtitles?.enabled === "boolean"
          ? v.subtitles.enabled
          : d.subtitles.enabled,
    },
    music: {
      enabled:
        typeof v.music?.enabled === "boolean"
          ? v.music.enabled
          : d.music.enabled,
      volumeDb: clamp(v.music?.volumeDb, -40, 0, d.music.volumeDb),
    },
    capcut: {
      revealIntro: key(v.capcut?.revealIntro),
      textIntro: key(v.capcut?.textIntro),
      sceneTransition: key(v.capcut?.sceneTransition),
      transitionMinGapSec: clamp(
        v.capcut?.transitionMinGapSec,
        0,
        600,
        d.capcut.transitionMinGapSec,
      ),
      heroEffect: key(v.capcut?.heroEffect),
      heroEffectMs: Math.round(
        clamp(v.capcut?.heroEffectMs, 100, 5000, d.capcut.heroEffectMs),
      ),
    },
    sfx: {
      enabled:
        typeof v.sfx?.enabled === "boolean" ? v.sfx.enabled : d.sfx.enabled,
      sceneChange: key(v.sfx?.sceneChange),
      transition: key(v.sfx?.transition),
      reveal: key(v.sfx?.reveal),
      hero: key(v.sfx?.hero),
      smart: typeof v.sfx?.smart === "boolean" ? v.sfx.smart : d.sfx.smart,
      volumeDb: clamp(v.sfx?.volumeDb, -40, 0, d.sfx.volumeDb),
      maxPerMinute: Math.round(
        clamp(v.sfx?.maxPerMinute, 0, 30, d.sfx.maxPerMinute),
      ),
    },
  };
}
