/**
 * A template's edit written down from its timeline (`Recipe2`, learned by `D:/Projects/capcut-mcp/rebuild/learn/
 * to-recipe.ts`): every track kind a template uses, with times in µs of the template's own timeline and media keys
 * relative to the style's `media/` folder. `write-draft.ts` turns one into a CapCut PC project.
 */
import type { DraftJson as Obj } from "../media.js";

/** An effect/animation/transition resource: `id` = resource id, `effectId` when CapCut caches it under another id. */
export type Ref = { name: string; id: string; effectId?: string };
/** A keyframe; `graph` = the easing curve CapCut applies on the way into it ("Đường cong"). */
export type Keyframe2 = {
  prop: string;
  points: {
    t: number;
    v: number[];
    curve?: string;
    left?: Obj;
    right?: Obj;
    graph?: { resourceId: string; name: string; points: Obj[] };
  }[];
};
export type Anim2 = {
  type: string;
  ref: Ref;
  startUs: number;
  durUs: number;
  params?: Obj;
};
/** A colour look: an adjustment (`effects` of type brightness/…/vignetting), a filter, HSL, curves, wheels. */
export type Look = {
  list: string;
  type: string;
  phonePath: string;
  fields: Obj;
};
export type Clip2 = {
  alpha: number;
  flip: { horizontal: boolean; vertical: boolean };
  rotation: number;
  scale: { x: number; y: number };
  transform: { x: number; y: number };
};
export type VSeg2 = {
  materialDurUs?: number;
  media: string;
  photo: boolean;
  materialName: string;
  crop?: Obj;
  startUs: number;
  durUs: number;
  sourceStartUs: number;
  sourceDurUs: number;
  speed: number;
  volume: number;
  layer: number;
  visible: boolean;
  clip: Clip2;
  animations: Anim2[];
  transitionOut?: { ref: Ref; durUs: number; overlap: boolean };
  blend?: Ref & { value: number; afterLooks?: boolean };
  canvas?: { type: string; color: string; blur: number };
  keyframes: Keyframe2[];
  looks: Look[];
  /** Effect-track segments (by key) also put on this clip. */
  effectRefs: string[];
};
export type ASeg2 = {
  media: string;
  materialType: string;
  name: string;
  startUs: number;
  durUs: number;
  sourceStartUs: number;
  sourceDurUs: number;
  speed: number;
  volume: number;
  layer: number;
  fadeInUs?: number;
  fadeOutUs?: number;
};
export type ESeg2 = {
  key: string;
  ref: Ref;
  startUs: number;
  durUs: number;
  layer: number;
  params: [string, number, number][];
  applyTarget: number;
  value: number;
  material?: Obj;
  segment?: Obj;
};
export type FSeg2 = {
  startUs: number;
  durUs: number;
  layer: number;
  holder: { type: string; name: string; resourceId?: string } | null;
  looks: Look[];
  switches?: Record<string, boolean>;
  keyframes: Keyframe2[];
};
export type TSeg2 = {
  materialType: string;
  text: string;
  styles: Obj[];
  fields: Obj;
  fonts: { id: string; name: string }[];
  startUs: number;
  durUs: number;
  layer: number;
  clip: Clip2;
  animations: Anim2[];
  textEffects: (Ref & { third: string; value?: number })[];
  keyframes: Keyframe2[];
};
type Common = { flag: number; attribute: number };
export type Track2 =
  | (Common & { kind: "video"; segments: VSeg2[] })
  | (Common & { kind: "audio"; segments: ASeg2[] })
  | (Common & { kind: "effect"; segments: ESeg2[] })
  | (Common & { kind: "filter"; segments: FSeg2[] })
  | (Common & { kind: "text"; trackType: string; segments: TSeg2[] });
export type Recipe2 = {
  name: string;
  canvas: { width: number; height: number; ratio: string; fps: number };
  durationUs: number;
  trackModeOn: boolean;
  tracks: Track2[];
};

/**
 * What `scripts/import-capcut-styles.ts` measured on the learned template (`style.json` beside `recipe.json`): its
 * beat grid in the template's timeline — CapCut's own beat file from the template package when it has one
 * (Level4 = beats, Level1 = bar starts), else `beats.py` on its music — and where photo 2 starts.
 */
export interface StyleMeta {
  key: string;
  label: string;
  templateId: string;
  durationUs: number;
  /** Start of photo 2 on the main track. */
  cutUs: number;
  beatsUs: number[];
  barsUs: number[];
  bpm: number;
  /** capcut = the package's beat file, heard = `beats.py`, none = no beat heard (a plain 120 BPM grid). */
  grid: "capcut" | "heard" | "none";
}

/** The main track: the template's photo slots (track flag 0, photos). */
export function mainTrack(
  recipe: Recipe2,
): (Common & { kind: "video"; segments: VSeg2[] }) | undefined {
  return (
    recipe.tracks.find(
      (t): t is Common & { kind: "video"; segments: VSeg2[] } =>
        t.kind === "video" && t.flag === 0,
    ) ??
    recipe.tracks.find(
      (t): t is Common & { kind: "video"; segments: VSeg2[] } =>
        t.kind === "video",
    )
  );
}
