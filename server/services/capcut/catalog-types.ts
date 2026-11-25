/** A CapCut built-in (animation, transition, effect, filter, mask, font, voice effect), referenced in a draft by its ids; CapCut downloads it on open. */
export interface CapcutCatalogItem {
  /** Stable key, e.g. "in:Zoom_In", "transition:Flash", "scene:Shake", "filter:KE1", "mask:Circle", "font:ZY_Brief". */
  key: string;
  name: string;
  resourceId: string;
  effectId: string;
  /** Default length (animations, transitions). */
  durationMs?: number;
  /** Transitions: the clips overlap during it. */
  overlap?: boolean;
  /** Effects, filters, voice effects: adjustable parameters and their defaults. */
  params?: { name: string; default: number; min: number; max: number }[];
  /** Masks: the shape CapCut draws ("circle", "rectangle", "heart"…). */
  resourceType?: string;
  /** Masks: width / height of the shape at its default size. */
  aspectRatio?: number;
}

export interface CapcutCatalog {
  source: string;
  /** Picture/video clip animations. */
  intros: CapcutCatalogItem[];
  outros: CapcutCatalogItem[];
  combos: CapcutCatalogItem[];
  transitions: CapcutCatalogItem[];
  /** Video effects: "scene:" (whole picture) and "character:" (faces/people). */
  effects: CapcutCatalogItem[];
  /** Text animations: in, out, and loop (plays between them). */
  textIntros: CapcutCatalogItem[];
  textOutros: CapcutCatalogItem[];
  textLoops: CapcutCatalogItem[];
  /** Colour filters (intensity 0–1). */
  filters: CapcutCatalogItem[];
  /** Clip masks (circle, rectangle, heart…). */
  masks: CapcutCatalogItem[];
  /** Library fonts CapCut downloads by id. */
  fonts: CapcutCatalogItem[];
  /** Voice effects: "voice:" filters, "voicechar:" characters, "song:" speech-to-song. */
  audioEffects: CapcutCatalogItem[];
}
