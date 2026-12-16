import type { Timeline, TimelineMedia } from "@shared/timeline";

export const KINDS = ["bg", "prop", "person"] as const;
export type Kind = (typeof KINDS)[number];

export interface Drawing {
  media: TimelineMedia;
  kind: Kind;
  /** The layer's name for a background or prop, who is drawn for a character. */
  key: string;
  from: number;
  to: number;
}

/** The scenes drawn together (usually one): their words, how they look in the film, and their drawings. */
export interface SceneGroup {
  from: number;
  to: number;
  narration: string;
  stills: TimelineMedia[];
  drawings: Drawing[];
}

export interface Character {
  key: string;
  /** Position among the characters, for the ones without a name. */
  number: number;
  drawings: Drawing[];
  scenes: number;
}

/** A code video's drawings, listed in its saved plan as media `art-<from>-<to>-<kind>-<n>~<key>`. */
function drawingOf(media: TimelineMedia): Drawing | null {
  const match = /^art-(\d+)-(\d+)-(bg|prop|person)-\d+(?:~(.+))?$/.exec(
    media.id,
  );
  if (!match) return null;
  return {
    media,
    from: Number(match[1]),
    to: Number(match[2]),
    kind: match[3] as Kind,
    key: match[4] ?? "",
  };
}

export function sceneGroups(
  timeline: Timeline,
  narrationOf: (scene: number) => string,
): SceneGroup[] {
  const groups = new Map<number, SceneGroup>();
  for (const media of timeline.media) {
    const drawing = drawingOf(media);
    if (!drawing) continue;
    const { from, to } = drawing;
    let group = groups.get(from);
    if (!group) {
      const scenes = Array.from({ length: to - from + 1 }, (_, i) => from + i);
      const byId = new Map(timeline.media.map((m) => [m.id, m]));
      group = {
        from,
        to,
        narration: scenes.map(narrationOf).filter(Boolean).join(" "),
        stills: timeline.visual
          .filter(
            (clip) => clip.origin && scenes.includes(clip.origin.sceneIndex),
          )
          .sort((a, b) => a.startMs - b.startMs)
          .flatMap((clip) => byId.get(clip.mediaId) ?? []),
        drawings: [],
      };
      groups.set(from, group);
    }
    group.drawings.push(drawing);
  }
  return [...groups.values()].sort((a, b) => a.from - b.from);
}

/** Who was drawn, the ones seen in most scenes first. */
export function charactersOf(groups: SceneGroup[]): Character[] {
  const byKey = new Map<string, Drawing[]>();
  for (const drawing of groups.flatMap((g) => g.drawings)) {
    if (drawing.kind !== "person" || !drawing.key) continue;
    const list = byKey.get(drawing.key);
    if (list) list.push(drawing);
    else byKey.set(drawing.key, [drawing]);
  }
  return [...byKey]
    .map(([key, drawings]) => ({
      key,
      drawings,
      scenes: new Set(drawings.map((d) => d.from)).size,
    }))
    .sort(
      (a, b) => b.scenes - a.scenes || b.drawings.length - a.drawings.length,
    )
    .map((c, i) => ({ ...c, number: i + 1 }));
}

/** Drawings the viewer marked "needs fixing", with a note each: this browser only. */
export type Flags = Record<string, string>;

const flagsKey = (videoId: string) => `sunbee.artFlags.${videoId}`;

export function loadFlags(videoId: string): Flags {
  try {
    return JSON.parse(localStorage.getItem(flagsKey(videoId)) ?? "{}") as Flags;
  } catch {
    return {};
  }
}

export function saveFlags(videoId: string, flags: Flags) {
  localStorage.setItem(flagsKey(videoId), JSON.stringify(flags));
}
