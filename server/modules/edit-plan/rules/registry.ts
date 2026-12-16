/**
 * The rule registry (plan "tối ưu quy trình", giai đoạn 2, 28/11/2026). Every rule of the builder that changes something
 * on its own (it reports `autoFixed`) is declared here: the stage it runs in, the step that owns its fault, what it may
 * change, and which rules it may change after. `registry.test.ts` fails when the builder uses a rule that isn't here,
 * or when two rules of one stage change the same thing of the same kind of layer with no order declared between them —
 * the way the rules of the last month fought without anyone knowing. The fights found then (`legacyConflict`) were all
 * taken out in giai đoạn 4 (29/11/2026): the test keeps that list empty.
 */

/** Where in a shot's making a rule runs (in this order). */
export type RuleStage =
  | "pace" // cuts, pauses, shots dropped
  | "transition" // how a shot joins the one before
  | "decide" // the house layout on the boxes (before they become transforms)
  | "place" // boxes → transforms: floors, edge snapping
  | "compose" // passes on the placed layers: diagrams, people spread, same framing
  | "timing" // when each layer comes on and goes
  | "content" // the content zone around a presenter
  | "late" // passes on the laid layers: text inside the frame, cards, labels, flips
  | "look"; // light, blur, motion added on top

/** What a rule may change. Layers: x, y, size, flip. Words: text.*. */
export type RuleWrite =
  | "x"
  | "y"
  | "size"
  | "flip"
  | "rotation"
  | "text.x"
  | "text.y"
  | "text.size"
  | "visibility"
  | "timing"
  | "transition"
  | "camera"
  | "light"
  | "motion"
  | "backdrop"
  | "picture";

/** Which kinds of layers it acts on (two rules on different kinds never fight). */
export type RuleTarget = "person" | "item" | "text" | "any" | "shot";

/** The step that owns a fault this rule finds (plan giai đoạn 5). */
export type RuleOwner = "script" | "shots" | "picture" | "edit";

export interface RuleSpec {
  id: string;
  stage: RuleStage;
  owner: RuleOwner;
  writes: RuleWrite[];
  appliesTo: RuleTarget[];
  /** Rules of the same stage it runs after and may override (declared, so a fight is a choice). */
  after?: string[];
  /** Leaves a pinned layer (an edit's box, a scene thumbnail's) where it is. */
  respectsPin?: boolean;
  /** Fights another rule today without a declared order (what it fights): to be taken out in giai đoạn 3–4. */
  legacyConflict?: string;
}

const r = (spec: RuleSpec) => spec;

export const RULES: RuleSpec[] = [
  // ---- pace ----
  r({ id: "PACE_SHOT_WORDS", stage: "pace", owner: "edit", writes: ["timing"], appliesTo: ["shot"] }),
  r({ id: "PACE_BREATH", stage: "pace", owner: "edit", writes: ["timing"], appliesTo: ["shot"], after: ["PACE_SHOT_WORDS"] }),
  r({ id: "PACE_HOLD", stage: "pace", owner: "edit", writes: ["timing"], appliesTo: ["shot"], after: ["PACE_BREATH"] }),
  r({ id: "PACE_ITEM_BREATH", stage: "pace", owner: "edit", writes: ["timing"], appliesTo: ["shot"], after: ["PACE_BREATH", "PACE_HOLD"] }),
  r({ id: "PACE_SCENE_HOLD", stage: "pace", owner: "edit", writes: ["timing"], appliesTo: ["shot"], after: ["PACE_ITEM_BREATH"] }),
  r({ id: "PACE_DROP_SHOT", stage: "pace", owner: "shots", writes: ["visibility"], appliesTo: ["shot"] }),
  // The scene's held reaction after a punchline/shock (`shared/hold-reaction.ts`): kept when PACE_DROP_SHOT would drop it as
  // the silent shot at the end, and held HOLD_REACTION_MS after the words (2/12/2026).
  r({
    id: "PACE_HOLD_REACTION",
    stage: "pace",
    owner: "shots",
    writes: ["timing", "visibility"],
    appliesTo: ["shot"],
    after: ["PACE_SCENE_HOLD", "PACE_DROP_SHOT"],
  }),
  // ---- transition ----
  r({ id: "TRANS_CUT_SAME_PLACE", stage: "transition", owner: "edit", writes: ["transition"], appliesTo: ["shot"] }),
  r({ id: "TRANS_SOFT_JOIN", stage: "transition", owner: "edit", writes: ["transition"], appliesTo: ["shot"], after: ["TRANS_CUT_SAME_PLACE"] }),
  // ---- decide (house block, on the boxes) ----
  r({ id: "TXT_HEADING_ONCE", stage: "decide", owner: "edit", writes: ["visibility"], appliesTo: ["text"] }),
  r({ id: "TXT_REPEATS_SUBTITLE", stage: "decide", owner: "edit", writes: ["visibility"], appliesTo: ["text"], after: ["TXT_HEADING_ONCE"] }),
  r({ id: "LAY_PERSON_SIZE", stage: "decide", owner: "edit", writes: ["size", "x"], appliesTo: ["person"], respectsPin: true }),
  r({ id: "GEO_PEOPLE_SCALE", stage: "decide", owner: "edit", writes: ["size", "x"], appliesTo: ["person"], respectsPin: true, after: ["LAY_PERSON_SIZE"] }),
  r({
    id: "LAY_PRESENTER_CENTRE",
    stage: "decide",
    owner: "edit",
    writes: ["x", "y", "size", "text.x", "text.y", "text.size"],
    appliesTo: ["person", "text"],
    // (Grown to its minimum by LAY_PERSON_SIZE, then shrunk here under the words it moved up: the last word on the size —
    // what is left is min(the minimum, the room under the words). `shot-layout/sizing.ts`.)
    after: ["GEO_PEOPLE_SCALE", "LAY_PERSON_SIZE"],
  }),
  r({ id: "LAY_LONE_ITEM_CENTRE", stage: "decide", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["item"] }),
  r({
    id: "LAY_HEAD_CLEAR",
    stage: "decide",
    owner: "picture",
    writes: ["x", "y"],
    appliesTo: ["person"],
    after: ["LAY_PRESENTER_CENTRE"],
  }),
  r({ id: "LAY_ITEM_SIZE", stage: "decide", owner: "edit", writes: ["size"], appliesTo: ["item"], after: ["LAY_LONE_ITEM_CENTRE"] }),
  r({ id: "LAY_ITEM_ORDER", stage: "decide", owner: "edit", writes: ["x"], appliesTo: ["item"], after: ["LAY_LONE_ITEM_CENTRE"], respectsPin: true }),
  // An edit's box is the last word on a layer's box in this stage (whatever the house rules did before).
  r({
    id: "LAY_REVIEW_BOX",
    stage: "decide",
    owner: "edit",
    writes: ["x", "y", "size", "text.x", "text.y", "text.size"],
    appliesTo: ["any"],
    after: ["LAY_PERSON_SIZE", "GEO_PEOPLE_SCALE", "LAY_PRESENTER_CENTRE", "LAY_LONE_ITEM_CENTRE", "LAY_HEAD_CLEAR", "LAY_ITEM_SIZE", "LAY_ITEM_ORDER"],
  }),
  r({ id: "LAY_MARK_ON_WORDS", stage: "decide", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["item"], respectsPin: true, after: ["LAY_REVIEW_BOX"] }),
  r({
    id: "LAY_FACE_MARK",
    stage: "decide",
    owner: "edit",
    writes: ["x", "y", "size"],
    appliesTo: ["item"],
    respectsPin: true,
    after: ["LAY_MARK_ON_WORDS"],
    // (A host moved later takes its marks along: LAY_FOLLOW_HOST.)
  }),
  r({
    id: "LAY_LIST_FILLS",
    stage: "decide",
    owner: "edit",
    writes: ["size", "x", "y", "text.size", "text.x", "text.y"],
    appliesTo: ["item", "text"],
    respectsPin: true,
    after: ["LAY_FACE_MARK"],
  }),
  r({
    id: "LAY_HERO_TAKES_STAGE",
    stage: "decide",
    owner: "edit",
    writes: ["x", "y", "size"],
    appliesTo: ["item"],
    respectsPin: true,
    after: ["LAY_LIST_FILLS"],
  }),
  r({
    id: "LAY_BANNER_CLEARANCE",
    stage: "decide",
    owner: "edit",
    writes: ["x", "y", "size"],
    appliesTo: ["person", "item"],
    respectsPin: true,
    after: ["LAY_HERO_TAKES_STAGE"],
  }),
  // ---- place (boxes → transforms) ----
  // (A layer measured on its scene thumbnail — `shot-layout/drawing.ts`, 2/12/2026 — is laid at its measurement in this
  // step and is locked: no rule of any stage moves, sizes or mirrors it; the shot's end checks it, LAY_OFF_DRAWING.)
  r({ id: "đặt theo khung (bước C)", stage: "place", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["any"] }),
  r({ id: "LAY_BUST_ON_EDGE", stage: "place", owner: "picture", writes: ["y", "size"], appliesTo: ["person", "item"], after: ["đặt theo khung (bước C)"] }),
  r({ id: "avoidOverlap", stage: "place", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["any"], after: ["đặt theo khung (bước C)", "LAY_BUST_ON_EDGE"] }),
  // The scene thumbnail is the drawing: a layer measured on it is laid at its numbers (place, size, mirrored) and nothing
  // after moves it — the last word on a measured layer (`shot-layout/drawing.ts`; checked at the shot's end, LAY_OFF_DRAWING).
  r({
    id: "LAY_FROM_DRAWING",
    stage: "place",
    owner: "picture",
    writes: ["x", "y", "size", "flip"],
    appliesTo: ["any"],
    after: ["đặt theo khung (bước C)", "LAY_BUST_ON_EDGE", "avoidOverlap"],
  }),
  // ---- compose ----
  r({ id: "LAY_DIAGRAM_T06", stage: "compose", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["person"], respectsPin: true }),
  r({ id: "LAY_PEOPLE_SPREAD", stage: "compose", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["person"], respectsPin: true, after: ["LAY_DIAGRAM_T06"] }),
  r({ id: "CAM_STORY", stage: "compose", owner: "edit", writes: ["camera", "x", "y", "size"], appliesTo: ["item"] }),
  r({ id: "CAM_STILL_FOR_READING", stage: "compose", owner: "edit", writes: ["camera"], appliesTo: ["shot"], after: ["CAM_STORY"] }),
  // A shot of 2 s or more with no camera move drifts in slowly (13/12/2026); a reading shot holds still (it runs first).
  r({ id: "CAM_MIN_DRIFT", stage: "compose", owner: "edit", writes: ["camera"], appliesTo: ["shot"], after: ["CAM_STORY", "CAM_STILL_FOR_READING"] }),
  // (The backdrop enlarged behind a cut-in to the same person, `cut-in.ts`; laid before the camera moves it.)
  r({ id: "CAM_CUT_IN_BACKDROP", stage: "compose", owner: "edit", writes: ["camera", "size"], appliesTo: ["shot"], after: ["CAM_MIN_DRIFT"] }),
  // ---- timing ----
  r({ id: "MOT_ITEM_ON_CUE", stage: "timing", owner: "edit", writes: ["timing"], appliesTo: ["item", "text"] }),
  r({
    id: "MOT_FIRST_ON_CUT",
    stage: "timing",
    owner: "edit",
    writes: ["timing"],
    appliesTo: ["item"],
    after: ["MOT_ITEM_ON_CUE"],
    // (The exception to MOT_ITEM_ON_CUE for a shot with nobody in it: the first thing the voice calls comes on within
    // HERO_WAIT_MS of the cut, so the frame is never bare paper; the rest still wait for their words.)
  }),
  r({ id: "MOT_SUBJECT_ON_CUT", stage: "timing", owner: "edit", writes: ["timing"], appliesTo: ["item"], after: ["MOT_FIRST_ON_CUT"] }),
  // (A thing a hand in the shot reaches for or holds comes on with the hand, though the voice names it later.)
  r({ id: "MOT_REACHED_ON_CUT", stage: "timing", owner: "edit", writes: ["timing"], appliesTo: ["item"], after: ["MOT_SUBJECT_ON_CUT"] }),
  r({ id: "TIM_REVEAL_ANCHORED", stage: "timing", owner: "edit", writes: ["timing"], appliesTo: ["item"], after: ["MOT_REACHED_ON_CUT"] }),
  r({ id: "MOT_WALK_IN", stage: "timing", owner: "edit", writes: ["timing", "x"], appliesTo: ["person"] }),
  r({ id: "MOT_WALK_OUT", stage: "timing", owner: "edit", writes: ["timing", "x"], appliesTo: ["person"], after: ["MOT_WALK_IN"] }),
  r({ id: "MOT_LOOP_STEADY", stage: "timing", owner: "picture", writes: ["picture"], appliesTo: ["person"] }),
  // A person's poses change only at the voice's breaks (13/12/2026): a one-off/talking-while-acting sheet, not a loop.
  r({ id: "MOT_POSE_ON_BREAK", stage: "timing", owner: "edit", writes: ["picture"], appliesTo: ["person"], after: ["MOT_LOOP_STEADY"] }),
  // ---- content zone ----
  r({ id: "LAY_SIGN_HERO", stage: "content", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["item"] }),
  r({ id: "LAY_PRESENTER", stage: "content", owner: "edit", writes: ["x"], appliesTo: ["person"], respectsPin: true }),
  r({ id: "TXT_ONE_BLOCK", stage: "content", owner: "edit", writes: ["visibility", "text.x", "text.y"], appliesTo: ["text"] }),
  r({ id: "LAY_SYMBOL_INLINE", stage: "content", owner: "edit", writes: ["x", "y", "size", "text.x"], appliesTo: ["item", "text"], after: ["TXT_ONE_BLOCK", "LAY_SIGN_HERO"] }),
  r({ id: "TXT_HEADING_BADGE", stage: "content", owner: "edit", writes: ["text.x", "text.y", "rotation"], appliesTo: ["text"], after: ["TXT_ONE_BLOCK", "LAY_SYMBOL_INLINE"] }),
  r({ id: "LAY_GROUP_REFIT", stage: "content", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["item"], after: ["LAY_SIGN_HERO", "LAY_SYMBOL_INLINE"] }),
  // ---- late passes ----
  r({ id: "TXT_INSIDE_FRAME", stage: "late", owner: "edit", writes: ["text.x", "text.size"], appliesTo: ["text"] }),
  r({ id: "LAY_HEADING_CLEARANCE", stage: "late", owner: "edit", writes: ["size"], appliesTo: ["person"] }),
  r({ id: "LAY_FACING_FROM_THUMBNAIL", stage: "late", owner: "picture", writes: ["flip"], appliesTo: ["person", "item"] }),
  r({ id: "LAY_FACE_THE_TABLE", stage: "late", owner: "picture", writes: ["flip"], appliesTo: ["person"], after: ["LAY_FACING_FROM_THUMBNAIL"] }),
  r({ id: "lật hướng (LAY_FACING_FROM_THUMBNAIL / LAY_FACE_THE_TABLE)", stage: "late", owner: "picture", writes: ["flip"], appliesTo: ["person", "item"], after: ["LAY_FACE_THE_TABLE"] }),
  r({ id: "VIS_CARD_GROW", stage: "late", owner: "edit", writes: ["x", "y", "size"], appliesTo: ["item"], respectsPin: true }),
  r({ id: "VIS_VOID", stage: "late", owner: "edit", writes: ["y", "text.y"], appliesTo: ["item", "text"], respectsPin: true, after: ["VIS_CARD_GROW"] }),
  r({ id: "TXT_OFF_FACE", stage: "late", owner: "edit", writes: ["text.x", "text.size"], appliesTo: ["text"], respectsPin: true, after: ["TXT_INSIDE_FRAME"] }),
  r({ id: "TXT_OFF_PICTURE", stage: "late", owner: "edit", writes: ["text.y"], appliesTo: ["text"], respectsPin: true, after: ["VIS_VOID"] }),
  r({ id: "LAY_ITEMS_APART", stage: "late", owner: "edit", writes: ["x"], appliesTo: ["item"], respectsPin: true, after: ["VIS_CARD_GROW", "VIS_VOID"] }),
  r({ id: "TXT_SUBTITLE_OVER_READABLE", stage: "late", owner: "picture", writes: ["y", "size"], appliesTo: ["item"], after: ["VIS_CARD_GROW", "VIS_VOID", "LAY_ITEMS_APART"] }),
  r({
    id: "TXT_LABEL_UNDER_ITEM",
    stage: "late",
    owner: "edit",
    writes: ["text.x", "text.y", "text.size"],
    appliesTo: ["text"],
    after: ["TXT_INSIDE_FRAME", "VIS_VOID", "TXT_OFF_PICTURE", "TXT_OFF_FACE"],
    // (Ordered after TXT_INSIDE_FRAME and kept inside it: the label's x is held within SAFE_X, its y above the subtitles.)
  }),
  // Last of the late passes: a mark, a cross or a bubble put back by its host after the host was moved.
  r({
    id: "LAY_FOLLOW_HOST",
    stage: "late",
    owner: "edit",
    writes: ["x", "y", "size"],
    appliesTo: ["item"],
    after: ["VIS_CARD_GROW", "VIS_VOID", "LAY_ITEMS_APART", "TXT_SUBTITLE_OVER_READABLE"],
  }),
  // ---- look ----
  r({ id: "VIS_BLUR_BACKDROP", stage: "look", owner: "edit", writes: ["light"], appliesTo: ["shot"] }),
  r({ id: "VIS_PAPER_NOT_FLAT", stage: "look", owner: "picture", writes: ["backdrop"], appliesTo: ["shot"] }),
  r({ id: "VIS_DIM_BEHIND_ITEMS", stage: "look", owner: "edit", writes: ["light"], appliesTo: ["shot"], after: ["VIS_BLUR_BACKDROP"] }),
  r({ id: "VIS_TAKES_LIGHT", stage: "look", owner: "edit", writes: ["light"], appliesTo: ["item"] }),
  r({ id: "MOT_JITTER", stage: "look", owner: "edit", writes: ["motion"], appliesTo: ["item"] }),
  r({ id: "MOT_SPIN", stage: "look", owner: "edit", writes: ["motion"], appliesTo: ["item"], after: ["MOT_JITTER"] }),
  r({ id: "TXT_NO_SUBTITLE_UNDER_BUBBLE", stage: "look", owner: "edit", writes: ["visibility"], appliesTo: ["text"] }),
  r({ id: "AST_DESK_TAKEN_OUT", stage: "look", owner: "picture", writes: ["picture"], appliesTo: ["person"] }),
  r({ id: "AST_FILLER", stage: "look", owner: "picture", writes: ["visibility"], appliesTo: ["shot"] }),
  r({ id: "VIS_CONTACT_SHADOW", stage: "look", owner: "edit", writes: ["light"], appliesTo: ["person"] }),
  r({ id: "CAM_BACKDROP_COVERS", stage: "look", owner: "edit", writes: ["camera"], appliesTo: ["shot"] }),
];

export const RULE_BY_ID = new Map(RULES.map((spec) => [spec.id, spec]));

/** Steps of the ledger that are not rules (where a layer starts, the shot's end). */
export const LEDGER_STEPS = new Set(["(khung ban đầu)", "(cuối shot)"]);

/** Whether `later` is declared to run after (and may override) `earlier`, directly or through a chain. */
export function declaredAfter(later: string, earlier: string, seen = new Set<string>()): boolean {
  if (seen.has(later)) return false;
  seen.add(later);
  const spec = RULE_BY_ID.get(later);
  if (!spec?.after) return false;
  return spec.after.includes(earlier) || spec.after.some((a) => declaredAfter(a, earlier, seen));
}
