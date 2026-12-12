import type { TemplateText } from "../../../shared/capcut-templates.js";
import { setWords, wordsOf } from "./cover.js";
import type { DraftJson } from "./media.js";

/**
 * The template's own words (8/12/2026, the user: "the template's text: let it be edited in that mould; deleted when the
 * user deletes it"): every segment of the edit showing a text material (on its sticker/text tracks; not the cover's), its words changed in place — the
 * layer's first style end to end (font, size, colour, outline, shadow), its place, size and animations as the template
 * has them — or the segment taken out. The work keeps the changes by the text material's id (`CapcutTemplateWork.texts`:
 * words, or null = deleted); CapCut keeps material and segment ids, so an update finds them in the project.
 */

type Obj = DraftJson;

/** The tracks words lie on: CapCut's templates put text segments on "sticker" tracks (its own projects on "text"). */
const textTracks = (draft: Obj) =>
  ((draft.tracks ?? []) as Obj[]).filter(
    (t) => t.type === "text" || t.type === "sticker",
  );
const isTextTrack = (t: Obj) => t.type === "text" || t.type === "sticker";

/**
 * The template's words, in the order they show; layers stacked with the same words at the same time (an outline or a
 * glow drawn as a second layer) are one entry, edited together (the page writes its edit under every id).
 */
export function templateTexts(draft: Obj): TemplateText[] {
  const materials = new Map(
    ((draft.materials?.texts ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  const byKey = new Map<string, TemplateText>();
  const seen = new Set<string>();
  for (const track of textTracks(draft))
    for (const seg of (track.segments ?? []) as Obj[]) {
      const id = String(seg.material_id);
      const m = materials.get(id);
      const range = seg.target_timerange as
        { start?: number; duration?: number } | undefined;
      if (!m || !range || seen.has(id)) continue;
      const words = wordsOf(m);
      if (!words.trim()) continue;
      seen.add(id);
      const startMs = Math.round(Number(range.start ?? 0) / 1000);
      const durationMs = Math.round(Number(range.duration ?? 0) / 1000);
      const key = `${startMs}|${durationMs}|${words}`;
      const known = byKey.get(key);
      if (known) known.ids.push(id);
      else byKey.set(key, { id, ids: [id], words, startMs, durationMs });
    }
  return [...byKey.values()].sort((a, b) => a.startMs - b.startMs);
}

/** A text material's segments (and the material) taken out; text tracks left empty go too. */
function dropText(draft: Obj, id: string) {
  for (const track of textTracks(draft))
    track.segments = ((track.segments ?? []) as Obj[]).filter(
      (s) => String(s.material_id) !== id,
    );
  draft.tracks = ((draft.tracks ?? []) as Obj[]).filter(
    (t) => !isTextTrack(t) || ((t.segments ?? []) as Obj[]).length,
  );
  if (draft.materials?.texts)
    draft.materials.texts = (draft.materials.texts as Obj[]).filter(
      (m) => String(m.id) !== id,
    );
}

/** The words changed and the texts deleted, on a draft written from the template. */
export function applyTexts(
  draft: Obj,
  edits: Record<string, string | null> | undefined,
) {
  if (!edits) return;
  const materials = new Map(
    ((draft.materials?.texts ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  for (const [id, words] of Object.entries(edits)) {
    if (words === null) dropText(draft, id);
    else {
      const m = materials.get(id);
      if (m && wordsOf(m) !== words) setWords(m, words);
    }
  }
}

/**
 * An update of a project CapCut saved: only the texts whose edit changed since the last write are touched (words set
 * again from the template's mould, a text deleted, a deleted one put back from the template) — what was changed by
 * hand in CapCut on the others stays.
 */
export function patchTexts(
  base: Obj,
  fresh: Obj,
  before: Record<string, string | null> | undefined,
  now: Record<string, string | null> | undefined,
) {
  const ids = new Set([
    ...Object.keys(before ?? {}),
    ...Object.keys(now ?? {}),
  ]);
  for (const id of ids) {
    const was = before?.[id];
    const is = now?.[id];
    if (was === is) continue;
    if (is === null) {
      dropText(base, id);
      continue;
    }
    const baseTexts = ((base.materials ??= {}).texts ??= []) as Obj[];
    let m = baseTexts.find((x) => String(x.id) === id);
    if (!m) {
      // Deleted before, wanted again: the template's segment and material (and what it points to) put back.
      const freshMaterial = ((fresh.materials?.texts ?? []) as Obj[]).find(
        (x) => String(x.id) === id,
      );
      if (!freshMaterial) continue;
      m = structuredClone(freshMaterial);
      baseTexts.push(m);
      for (const track of textTracks(fresh)) {
        const segs = ((track.segments ?? []) as Obj[]).filter(
          (s) => String(s.material_id) === id,
        );
        if (!segs.length) continue;
        const into = textTracks(base).find(
          (t) => String(t.id) === String(track.id),
        );
        if (into)
          into.segments = [...(into.segments ?? []), ...structuredClone(segs)];
        else
          (base.tracks as Obj[]).push({
            ...structuredClone(track),
            segments: structuredClone(segs),
          });
        // What the segments point to (animations, effects) that the project lost with them.
        for (const seg of segs)
          for (const ref of (seg.extra_material_refs ?? []) as string[])
            for (const [key, list] of Object.entries(
              (fresh.materials ?? {}) as Obj,
            )) {
              if (!Array.isArray(list)) continue;
              const found = (list as Obj[]).find((x) => String(x?.id) === ref);
              if (!found) continue;
              const target = ((base.materials as Obj)[key] ??= []) as Obj[];
              if (!target.some((x) => String(x?.id) === ref))
                target.push(structuredClone(found));
            }
      }
    }
    // The words: the ones typed, or the template's own when the edit was taken back.
    const fromTemplate = ((fresh.materials?.texts ?? []) as Obj[]).find(
      (x) => String(x.id) === id,
    );
    const words =
      typeof is === "string" ? is : fromTemplate ? wordsOf(fromTemplate) : null;
    if (words !== null && wordsOf(m) !== words) setWords(m, words);
  }
}

/** The work's text edits as kept: known ids only, words trimmed of nothing (line breaks are the user's). */
export function cleanTexts(
  value: unknown,
  known: Set<string>,
): Record<string, string | null> | undefined {
  if (!value || typeof value !== "object") return undefined;
  const out: Record<string, string | null> = {};
  for (const [id, words] of Object.entries(value as Record<string, unknown>)) {
    if (!known.has(id)) continue;
    if (words === null) out[id] = null;
    else if (typeof words === "string") out[id] = words.slice(0, 2000);
  }
  return Object.keys(out).length ? out : undefined;
}
