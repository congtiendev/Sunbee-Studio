/**
 * The reaction hold — "nhịp giữ phản ứng" (2/12/2026, "Nếu - Thì" s4/3: the close-up of the three girls lowering their
 * hands was planned as the joke's held reaction and the builder dropped it as a silent shot the voice had no room for).
 *
 * The shot-design rules ask for it: after a punchline or a shock, the reaction is HELD 2–2.5 s with nothing added. It is
 * the scene's LAST shot and plays after the words, so it is not counted in the shots the voice carries — the plan may
 * add exactly one, the builder keeps it (`HOLD_REACTION_MS` after the voice, the scenes after it move on) and gives it a
 * sound. One owner of what counts as one, read the same way by the shot planner and the builder.
 */

/** How long the builder holds a reaction beat after the scene's words (inside the 1.5–2.5 s the rules ask). */
export const HOLD_REACTION_MS = 2000;

export interface HoldShotLike {
  order: number;
  subject?: string;
  purpose?: string;
  technique?: string;
  /** Marked by the shot planner (or a person): this shot is the held reaction. */
  holdReaction?: boolean;
}

export interface HoldSceneLike {
  narrativeRole?: string;
  heroMoment?: boolean;
}

/** A reaction in words: "phản ứng", "ngơ ngác", "sững", "đứng hình"… */
const REACTION =
  /phản\s*ứng|ngơ\s*ngác|sững|đứng\s*hình|chết\s*lặng|cứng\s*họng|reaction/iu;
/** Held: "giữ", "để lắng", "không thêm gì", "hold". */
const HELD =
  /(?<!\p{L})giữ(?!\p{L})|để\s*lắng|không\s*thêm\s*gì|(?<!\p{L})hold(?!\p{L})/iu;
/** What the reaction answers: a joke, a punchline, a shock. */
const AFTER_BEAT = /câu\s*(đùa|chốt)|cú\s*(sốc|chốt)|punchline|bất\s*ngờ/iu;

/**
 * Whether `shot` is the scene's held reaction: the LAST of the scene's shots, and marked so (`holdReaction`), or its plan
 * says a reaction held ("Phản ứng — giữ câu đùa 2 giây") in a scene that lands a beat (a hero moment, an emotional or key
 * beat, or the words name the joke/shock it answers).
 */
export function isHoldReaction(
  scene: HoldSceneLike,
  shots: readonly HoldShotLike[],
  shot: HoldShotLike,
): boolean {
  if (shots.length < 2) return false;
  const last = shots.reduce((a, b) => (b.order > a.order ? b : a));
  if (last.order !== shot.order) return false;
  if (shot.holdReaction === true) return true;
  const words = `${shot.purpose ?? ""} ${shot.technique ?? ""}`;
  if (!REACTION.test(`${words} ${shot.subject ?? ""}`) || !HELD.test(words))
    return false;
  return (
    scene.heroMoment === true ||
    scene.narrativeRole === "emotionalBeat" ||
    scene.narrativeRole === "keyPoint" ||
    AFTER_BEAT.test(words)
  );
}

/** The scene's held reaction shot, if it has one (its order). */
export function holdReactionOrder(
  scene: HoldSceneLike,
  shots: readonly HoldShotLike[],
): number | undefined {
  const last = shots.length
    ? shots.reduce((a, b) => (b.order > a.order ? b : a))
    : undefined;
  return last && isHoldReaction(scene, shots, last) ? last.order : undefined;
}
