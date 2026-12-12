import type { RecurringCharacter, ScriptScene } from "./types.js";

/** A scene's named group (a crowd, relatives, a crew) is not a single character with a look of its own. */
const GROUP_NAME =
  /đám đông|ê-kíp|khán giả|mọi người|người qua đường|^họ hàng$|^nhóm\b|^những\b/i;

export const isGroupName = (name: string): boolean =>
  GROUP_NAME.test(name.trim());

const keyOf = (name: string) => name.normalize("NFC").trim().toLowerCase();

/** How many scenes each named character appears in (by the scenes' own `characters`), crowds left out. */
export function sceneCharacterCounts(
  scenes: Pick<ScriptScene, "index" | "characters">[],
): Map<string, { name: string; scenes: number[] }> {
  const counts = new Map<string, { name: string; scenes: number[] }>();
  for (const scene of scenes) {
    for (const c of scene.characters ?? []) {
      if (!c.name.trim() || isGroupName(c.name)) continue;
      const entry = counts.get(keyOf(c.name)) ?? {
        name: c.name.trim(),
        scenes: [],
      };
      if (!entry.scenes.includes(scene.index)) entry.scenes.push(scene.index);
      counts.set(keyOf(c.name), entry);
    }
  }
  return counts;
}

/** Characters the scenes use in at least `minScenes` scenes that the roster has no entry (no appearance) for, most used first. */
export function missingRosterNames(
  scenes: Pick<ScriptScene, "index" | "characters">[],
  roster: Pick<RecurringCharacter, "name">[],
  minScenes = 2,
): { name: string; scenes: number[] }[] {
  const known = new Set(roster.map((c) => keyOf(c.name)));
  return [...sceneCharacterCounts(scenes).entries()]
    .filter(
      ([key, entry]) => !known.has(key) && entry.scenes.length >= minScenes,
    )
    .map(([, entry]) => entry)
    .sort(
      (a, b) =>
        b.scenes.length - a.scenes.length || a.scenes[0]! - b.scenes[0]!,
    );
}
