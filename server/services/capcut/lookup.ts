import type { CapcutRef } from "../../../shared/timeline.js";
import { CAPCUT_CATALOG } from "./catalog.js";
import type { CapcutCatalogItem } from "./catalog-types.js";

let byKey: Map<string, CapcutCatalogItem> | null = null;

/** Every catalog item, any kind. */
function allItems(): CapcutCatalogItem[] {
  const c = CAPCUT_CATALOG;
  return [
    ...c.intros, ...c.outros, ...c.combos, ...c.transitions, ...c.effects,
    ...c.textIntros, ...c.textOutros, ...c.textLoops,
    ...c.filters, ...c.masks, ...c.fonts, ...c.audioEffects,
  ];
}

/**
 * A catalog item by key ("in:Zoom_In", "transition:Flash", "scene:Shake",
 * "textin:Typewriter", "filter:KE1", "mask:Circle", "font:Amigate", "voice:Low"…),
 * as a timeline reference; null when unknown or unset.
 */
export function capcutRef(key: string | null | undefined, fallbackMs = 500): CapcutRef | null {
  if (!key) return null;
  byKey ??= new Map(allItems().map((item) => [item.key, item]));
  const item = byKey.get(key);
  if (!item) return null;
  return {
    key: item.key,
    name: item.name,
    resourceId: item.resourceId,
    effectId: item.effectId,
    durationMs: item.durationMs ?? fallbackMs,
    overlap: item.overlap,
    params: item.params,
    resourceType: item.resourceType,
    aspectRatio: item.aspectRatio,
  };
}

/** What the recipe editor offers, by key and name. */
export function capcutChoices() {
  const short = ({ key, name, durationMs }: CapcutCatalogItem) => ({ key, name, durationMs });
  const c = CAPCUT_CATALOG;
  return {
    intros: c.intros.map(short),
    outros: c.outros.map(short),
    combos: c.combos.map(short),
    transitions: c.transitions.map(short),
    effects: c.effects.filter((e) => e.key.startsWith("scene:")).map(short),
    textIntros: c.textIntros.map(short),
    textOutros: c.textOutros.map(short),
    textLoops: c.textLoops.map(short),
    filters: c.filters.map(short),
    masks: c.masks.map(short),
    fonts: c.fonts.map(short),
    voiceEffects: c.audioEffects.map(short),
  };
}
