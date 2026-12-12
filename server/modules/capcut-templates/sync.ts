import { existsSync } from "node:fs";
import { patchTexts } from "./texts.js";
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { DraftJson } from "./media.js";
import {
  coverDraftOf,
  coverFrameIds,
  coverPictureOf,
  dropCoverFrame,
  linkCoverToSlot,
  plainFirstFrame,
  playableCover,
  setWords,
  wordsOf,
} from "./cover.js";

/**
 * Two-way sync between a template's page and the CapCut project made from it (4/12/2026, the user: "edit again —
 * does it make another project, or does it sync with CapCut?" → "2"). Facts checked on the user's own projects:
 * CapCut keeps every segment and material id when it saves, saves the live project in plain JSON
 * (`draft_content.json`, mirrored in `Timelines/<id>/`), and writes paths inside the project as
 * `##_draftpath_placeholder_<id>_##/…`.
 *
 * - Written: beside the project, `sunbee-template.json` says which segments/materials Sunbee laid (the voice lines,
 *   the music, every audio segment, each slot's materials) and how.
 * - Read back (`capcutEdits`): what the person changed in CapCut on those — a line moved, trimmed, made louder or
 *   deleted, the music likewise, a slot's picture replaced.
 * - Updated in place (`patchDraft`): only what Sunbee laid is swapped for the new; every other change made in CapCut
 *   (effects, texts, the template's clips) stays. Never while CapCut has the project open.
 */

type Obj = DraftJson;

export const SYNC_FILE = "sunbee-template.json";

/** A clip Sunbee laid on the timeline, as it laid it (ms; `lengthMs` of the file; volume as written in the draft). */
export interface SyncClip {
  segmentId: string;
  startMs: number;
  inMs: number;
  lengthMs: number;
  volume: number;
  /** Its speed as written (absent = 1). */
  speed?: number;
}

export interface TemplateSyncMap {
  version: 1;
  /** When Sunbee wrote the project (ISO). */
  writtenAt: string;
  /** Every audio segment, track and material Sunbee laid (template sound, music, voice): replaced on an update. */
  audio: { segments: string[]; tracks: string[]; materials: string[] };
  /** Each voice line's segment (by the line's id). */
  voices: (SyncClip & { lineId: string })[];
  /** The template's clips were muted (a sound laid over the whole edit in place of theirs). */
  clipsMuted: boolean;
  /** The background music's segment (picked music, or the template's own sound laid as one track). */
  music: (SyncClip & { own: boolean }) | null;
  /** The template's own words as laid (by text material id: words, or null = deleted); absent = none changed. */
  texts?: Record<string, string | null>;
  /** Each slot's materials, the file laid in it (as written) and where it came from (a library file, or null). */
  slots: {
    slot: number;
    materialIds: string[];
    path: string;
    source: string | null;
    /** Laid cut to the template picture's shape (`layFilled`); absent = laid before that, so laid again once. */
    filled?: boolean;
  }[];
  /**
   * The cover as laid (absent: made before covers were laid): its text materials and their words, its picture
   * material, the picture file laid in it (as written) and where it came from ("" = the first slot's / the template's).
   */
  cover?: {
    textIds: string[];
    texts: string[];
    pictureId: string;
    path: string;
    source: string;
    /** The cover style laid (`COVER_STYLES`), absent = the template's own text layers. */
    style?: string;
    /** The hand-laid lines (`TemplateCover.layout`, as JSON), absent = the style's / template's lines where they are. */
    layout?: string;
  } | null;
}

export async function readSyncMap(
  folderPath: string,
): Promise<TemplateSyncMap | null> {
  try {
    const map = JSON.parse(
      await readFile(join(folderPath, SYNC_FILE), "utf8"),
    ) as TemplateSyncMap;
    return map.version === 1 ? map : null;
  } catch {
    return null;
  }
}

export async function writeSyncMap(
  folderPath: string,
  map: TemplateSyncMap,
): Promise<void> {
  await writeFile(
    join(folderPath, SYNC_FILE),
    JSON.stringify(map, null, 2),
    "utf8",
  );
}

/** Whether CapCut holds the project open (its `.locked` mark; only true while CapCut runs). */
export function lockedByCapcut(folderPath: string, capcutRunning: boolean) {
  return capcutRunning && existsSync(join(folderPath, ".locked"));
}

/**
 * Every file of the project that holds the whole timeline: CapCut's live `draft_content.json` at the root and in
 * `Timelines/<id>/`, their `template-2.tmp` copies, and the `draft_info.json` Sunbee first wrote. Only files that
 * read as a draft (an id and a list of tracks) count.
 */
export async function timelineFiles(
  folderPath: string,
): Promise<{ file: string; savedAt: Date; draft: Obj }[]> {
  const names = ["draft_content.json", "template-2.tmp", "draft_info.json"];
  const dirs = [folderPath];
  const timelines = join(folderPath, "Timelines");
  if (existsSync(timelines))
    for (const entry of await readdir(timelines, { withFileTypes: true }))
      if (entry.isDirectory()) dirs.push(join(timelines, entry.name));
  const found: { file: string; savedAt: Date; draft: Obj }[] = [];
  for (const dir of dirs)
    for (const name of names) {
      const file = join(dir, name);
      const info = await stat(file).catch(() => null);
      if (!info?.isFile()) continue;
      try {
        const draft = JSON.parse(await readFile(file, "utf8")) as Obj;
        if (
          draft &&
          typeof draft.id === "string" &&
          Array.isArray(draft.tracks)
        )
          found.push({ file, savedAt: info.mtime, draft });
      } catch {
        // not a timeline (or written half-way): skipped
      }
    }
  return found;
}

/**
 * The project as CapCut last saved it: the newest `draft_content.json`; the `draft_info.json` Sunbee wrote when
 * CapCut never opened it.
 */
export async function liveDraft(
  folderPath: string,
): Promise<{ draft: Obj; savedAt: Date; byCapcut: boolean } | null> {
  const files = await timelineFiles(folderPath);
  const content = files
    .filter((f) => f.file.endsWith("draft_content.json"))
    .sort((a, b) => b.savedAt.getTime() - a.savedAt.getTime())[0];
  if (content)
    return { draft: content.draft, savedAt: content.savedAt, byCapcut: true };
  const info = files.find(
    (f) => f.file === join(folderPath, "draft_info.json"),
  );
  return info
    ? { draft: info.draft, savedAt: info.savedAt, byCapcut: false }
    : null;
}

const slash = (p: string) => p.replace(/\\/g, "/");

/** A path as CapCut wrote it, made whole: its draft-folder placeholder → the project's folder. */
export function resolvedPath(path: unknown, folderPath: string): string {
  return slash(typeof path === "string" ? path : "").replace(
    /^##_draftpath_placeholder_[^#]*_##/,
    slash(folderPath),
  );
}

const samePath = (a: string, b: string) =>
  slash(a).toLowerCase() === slash(b).toLowerCase();

/** Differences under this are CapCut's frame snapping (30 fps ≈ 33 ms), not an edit. */
const NOISE_MS = 70;

export interface CapcutEdits {
  /** Each voice line CapCut has: where it plays now, or `null` when it was deleted there. */
  voices: Map<
    string,
    { startMs: number; inMs: number; lengthMs: number; volume: number } | null
  >;
  music: Seg | null | "deleted";
  /** Slots whose picture was replaced in CapCut: slot → the new file (a whole path). */
  slots: Map<number, string>;
  /** The cover's words changed in CapCut (layer index → its words now) and its picture replaced there (a whole path). */
  coverTexts: Map<number, string>;
  coverPicture: string | null;
}

interface Seg {
  startMs: number;
  inMs: number;
  /** Of the file (the timeline length × speed). */
  lengthMs: number;
  volume: number;
  speed: number;
}

function segmentsOf(draft: Obj): Map<string, Seg> {
  const out = new Map<string, Seg>();
  for (const track of (draft.tracks ?? []) as Obj[])
    for (const s of (track.segments ?? []) as Obj[]) {
      const target = s.target_timerange as
        { start: number; duration: number } | undefined;
      if (!s.id || !target) continue;
      const speed = Number(s.speed) || 1;
      out.set(String(s.id), {
        startMs: Math.round(target.start / 1000),
        inMs: Math.round((Number(s.source_timerange?.start) || 0) / 1000),
        lengthMs: Math.round((target.duration * speed) / 1000),
        volume: typeof s.volume === "number" ? s.volume : 1,
        speed,
      });
    }
  return out;
}

const moved = (a: Seg, b: SyncClip) =>
  Math.abs(a.startMs - b.startMs) > NOISE_MS ||
  Math.abs(a.inMs - b.inMs) > NOISE_MS ||
  Math.abs(a.lengthMs - b.lengthMs) > NOISE_MS ||
  Math.abs(a.volume - b.volume) > 0.01 ||
  Math.abs(a.speed - (b.speed ?? 1)) > 0.005;

/** What the person changed in CapCut on what Sunbee laid (only real changes: CapCut's frame snapping is not one). */
export function capcutEdits(
  draft: Obj,
  folderPath: string,
  map: TemplateSyncMap,
): CapcutEdits {
  const segments = segmentsOf(draft);
  const voices: CapcutEdits["voices"] = new Map();
  for (const line of map.voices) {
    const now = segments.get(line.segmentId);
    if (!now) voices.set(line.lineId, null);
    else if (moved(now, line)) voices.set(line.lineId, now);
  }
  let music: CapcutEdits["music"] = null;
  if (map.music) {
    const now = segments.get(map.music.segmentId);
    if (!now) music = "deleted";
    else if (moved(now, map.music)) music = now;
  }
  const slots = new Map<number, string>();
  const materials = new Map(
    ((draft.materials?.videos ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  for (const slot of map.slots)
    for (const id of slot.materialIds) {
      const m = materials.get(id);
      if (!m) continue;
      const path = resolvedPath(m.path, folderPath);
      if (path && !samePath(path, slot.path) && existsSync(path)) {
        slots.set(slot.slot, path);
        break;
      }
    }
  const coverTexts = new Map<number, string>();
  let coverPicture: string | null = null;
  const cover = map.cover ? coverDraftOf(draft) : null;
  if (map.cover && cover) {
    const texts = new Map(
      ((cover.sub.materials?.texts ?? []) as Obj[]).map((t) => [
        String(t.id),
        t,
      ]),
    );
    map.cover.textIds.forEach((id, i) => {
      const t = texts.get(id);
      const now = t ? wordsOf(t) : null;
      if (now !== null && now !== map.cover!.texts[i]) coverTexts.set(i, now);
    });
    const photo = coverPictureOf(cover.sub);
    const path = photo ? resolvedPath(photo.path, folderPath) : "";
    // The cover's picture showing its slot's file (`linkCoverToSlot`) is not a picture picked in CapCut.
    const slotId = String(photo?.id ?? "").replace(/_cover$/, "");
    const slot = ((draft.materials?.videos ?? []) as Obj[]).find(
      (m) => m.id === slotId && m.id !== photo?.id,
    );
    const isSlot =
      !!slot &&
      typeof slot.path === "string" &&
      samePath(path, resolvedPath(slot.path, folderPath));
    if (
      path &&
      !isSlot &&
      map.cover.path &&
      !samePath(path, resolvedPath(map.cover.path, folderPath)) &&
      existsSync(path)
    )
      coverPicture = path;
  }
  return { voices, music, slots, coverTexts, coverPicture };
}

/** Ids of every material a segment points to besides its own (speed, fades, effects…). */
const refsOf = (segment: Obj): string[] =>
  Array.isArray(segment.extra_material_refs)
    ? segment.extra_material_refs.map(String)
    : [];

/**
 * The CapCut project (`base`, as CapCut last saved it) with what Sunbee laid swapped for the new (`fresh`, written for
 * the page's work): the old audio segments, their tracks (when left empty) and materials out, the new ones in; the
 * template's clips muted or not as in `fresh`; each slot whose source changed given its new file. Everything else in
 * `base` — the person's own edits in CapCut — stays.
 */
export function patchDraft(
  base: Obj,
  fresh: Obj,
  old: TemplateSyncMap,
  next: TemplateSyncMap,
  swapped: Set<string>,
): void {
  base.materials ??= {};
  base.tracks ??= [];
  // Out: the audio Sunbee laid last time (and what only those segments pointed to).
  const gone = new Set(old.audio.segments);
  const goneRefs = new Set<string>();
  for (const track of base.tracks as Obj[])
    track.segments = ((track.segments ?? []) as Obj[]).filter((s) => {
      if (!gone.has(String(s.id))) return true;
      for (const ref of refsOf(s)) goneRefs.add(ref);
      return false;
    });
  const oldTracks = new Set(old.audio.tracks);
  base.tracks = (base.tracks as Obj[]).filter(
    (t) => !(oldTracks.has(String(t.id)) && !(t.segments as Obj[]).length),
  );
  const oldAudios = new Set(old.audio.materials);
  base.materials.audios = ((base.materials.audios ?? []) as Obj[]).filter(
    (a) => !oldAudios.has(String(a.id)),
  );
  // A shared material (a fade another segment still uses) is kept.
  for (const track of base.tracks as Obj[])
    for (const s of track.segments as Obj[])
      for (const ref of refsOf(s)) goneRefs.delete(ref);
  for (const [key, list] of Object.entries(base.materials as Obj))
    if (Array.isArray(list) && key !== "videos")
      (base.materials as Obj)[key] = list.filter(
        (m: Obj) => !goneRefs.has(String(m?.id)),
      );

  // In: the new audio tracks, their materials and what their segments point to.
  const freshAudioTracks = ((fresh.tracks ?? []) as Obj[]).filter(
    (t) => t.type === "audio",
  );
  const wanted = new Set<string>();
  for (const track of freshAudioTracks)
    for (const s of track.segments as Obj[])
      for (const ref of refsOf(s)) wanted.add(ref);
  for (const [key, list] of Object.entries((fresh.materials ?? {}) as Obj)) {
    if (!Array.isArray(list)) continue;
    const take =
      key === "audios"
        ? list
        : list.filter((m: Obj) => wanted.has(String(m?.id)));
    if (!take.length) continue;
    const into = ((base.materials as Obj)[key] ??= []) as Obj[];
    const have = new Set(into.map((m) => String(m?.id)));
    for (const m of take) if (!have.has(String(m.id))) into.push(m);
  }
  base.tracks.push(...freshAudioTracks);

  // The template's clips: muted under a new sound, or given theirs back — only when that changed (a clip's level set
  // by hand in CapCut stays otherwise).
  patchCover(base, fresh, old, next);
  patchCoverFrame(base, fresh);
  patchTexts(base, fresh, old.texts, next.texts);
  if (old.clipsMuted === next.clipsMuted) {
    patchSlots(base, fresh, old, next, swapped);
    plainFirstFrame(base);
    linkCoverToSlot(base);
    return;
  }
  const volumes = new Map<string, number>();
  for (const track of (fresh.tracks ?? []) as Obj[])
    if (track.type === "video")
      for (const s of track.segments as Obj[])
        if (typeof s.volume === "number") volumes.set(String(s.id), s.volume);
  for (const track of base.tracks as Obj[])
    if (track.type === "video")
      for (const s of track.segments as Obj[]) {
        const v = volumes.get(String(s.id));
        if (v !== undefined) s.volume = v;
      }
  patchSlots(base, fresh, old, next, swapped);
  plainFirstFrame(base);
  linkCoverToSlot(base);
}

/**
 * The cover's type as Sunbee wrote it, and a 1-frame cover picture an earlier update laid over the start taken out
 * (none is laid since 6/12/2026: it made the phone ask for the first picture twice, `layCover`).
 */
function patchCoverFrame(base: Obj, fresh: Obj): void {
  if (!coverFrameIds(fresh)) return;
  dropCoverFrame(base);
  base.cover = { ...base.cover, type: fresh.cover?.type ?? "frame" };
}

/** Slots whose picture changed on the page get the new file on the same materials. */
function patchSlots(
  base: Obj,
  fresh: Obj,
  old: TemplateSyncMap,
  next: TemplateSyncMap,
  swapped: Set<string>,
): void {
  // Slots whose picture changed on the page (or was cut to fit): the new file's fields on the same materials (crop and the rest kept).
  const freshVideos = new Map(
    ((fresh.materials?.videos ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  const baseVideos = new Map(
    ((base.materials.videos ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  const changedSlots = new Set<string>();
  for (const slot of next.slots) {
    const before = old.slots.find((s) => s.slot === slot.slot);
    // (A slot laid again as it was cut to the slot's shape counts as changed too.)
    if (
      before &&
      (before.source ?? "") === (slot.source ?? "") &&
      (before.filled ?? false) === (slot.filled ?? false)
    )
      continue;
    for (const id of slot.materialIds) {
      const from = freshVideos.get(id);
      const into = baseVideos.get(id);
      if (!from || !into) continue;
      for (const key of [
        "path",
        "media_path",
        "type",
        "width",
        "height",
        "duration",
        "has_audio",
        "material_name",
      ])
        if (key in from) into[key] = from[key];
      changedSlots.add(id);
    }
  }
  // A slot now holding a video of its own length: its segments kept inside it.
  for (const track of base.tracks as Obj[])
    for (const s of (track.segments ?? []) as Obj[]) {
      const id = String(s.material_id);
      const range = s.source_timerange as
        { start: number; duration: number } | undefined;
      if (!changedSlots.has(id) || !swapped.has(id) || !range) continue;
      const length = Number(baseVideos.get(id)?.duration) || 0;
      if (length > 0 && range.start + range.duration > length)
        range.start = Math.max(0, length - range.duration);
    }
}

/**
 * The cover, when the page changed it (its picture's source or its words): the new picture's fields on the same picture
 * material and the new words on the same text layers — where the person moved or restyled them in CapCut stays.
 */
function patchCover(
  base: Obj,
  fresh: Obj,
  old: TemplateSyncMap,
  next: TemplateSyncMap,
): void {
  const now = next.cover;
  if (!now) return;
  // A project laid before its cover draft was given a length (an empty "Ảnh bìa" in CapCut): mended on any update.
  playableCover(base);
  // CapCut's cover designer, once opened (even left with Cancel), turns the cover into a "web_cover", which "Đăng làm
  // mẫu" showed black (5–6/12/2026; again 8/12 on "Lang thang Hà Nội"): Sunbee's cover is a "frame" cover again.
  if (coverDraftOf(base) && fresh.cover?.type === "frame")
    base.cover = { ...base.cover, type: "frame" };
  const was = old.cover;
  const sameWords =
    was &&
    was.texts.length === now.texts.length &&
    was.texts.every((t, i) => t === now.texts[i]);
  if (
    was &&
    was.source === now.source &&
    was.path === now.path &&
    (was.style ?? "") === (now.style ?? "") &&
    (was.layout ?? "") === (now.layout ?? "") &&
    sameWords
  )
    return;
  const from = coverDraftOf(fresh);
  if (!from) return;
  // A project made without a cover (its template had none): the new cover draft put in whole, as laid.
  if (!coverDraftOf(base)) {
    base.materials ??= {};
    (base.materials.drafts ??= []).push(structuredClone(from.holder));
    base.cover = structuredClone(fresh.cover);
    base.static_cover_image_path = "";
    return;
  }
  const into = coverDraftOf(base);
  if (!into) return;
  const freshPhoto = coverPictureOf(from.sub);
  const basePhoto = coverPictureOf(into.sub);
  if (freshPhoto && basePhoto && (!was || was.path !== now.path)) {
    for (const key of [
      "path",
      "media_path",
      "type",
      "width",
      "height",
      "material_name",
      "crop",
    ])
      if (key in freshPhoto) basePhoto[key] = freshPhoto[key];
    base.cover = { ...base.cover, type: fresh.cover?.type ?? "image" };
    base.static_cover_image_path = "";
  }
  // Another text style or lines laid by hand: the cover's text layers are laid again whole (fonts, sizes, places), as
  // on the page.
  if (
    !was ||
    (was.style ?? "") !== (now.style ?? "") ||
    (was.layout ?? "") !== (now.layout ?? "")
  ) {
    const textIds = (sub: Obj) =>
      new Set(((sub.materials?.texts ?? []) as Obj[]).map((t) => String(t.id)));
    const baseIds = textIds(into.sub);
    const freshIds = textIds(from.sub);
    into.sub.materials ??= {};
    into.sub.materials.texts = structuredClone(from.sub.materials?.texts ?? []);
    const isText = (t: Obj, ids: Set<string>) =>
      ((t.segments ?? []) as Obj[]).some((s) => ids.has(String(s.material_id)));
    into.sub.tracks = [
      ...((into.sub.tracks ?? []) as Obj[]).filter((t) => !isText(t, baseIds)),
      ...structuredClone(
        ((from.sub.tracks ?? []) as Obj[]).filter((t) => isText(t, freshIds)),
      ),
    ];
    return;
  }
  const freshTexts = new Map(
    ((from.sub.materials?.texts ?? []) as Obj[]).map((t) => [String(t.id), t]),
  );
  const baseTexts = new Map(
    ((into.sub.materials?.texts ?? []) as Obj[]).map((t) => [String(t.id), t]),
  );
  now.textIds.forEach((id, i) => {
    if (was && was.texts[i] === now.texts[i]) return;
    const f = freshTexts.get(id);
    const b = baseTexts.get(id);
    if (f && b) setWords(b, wordsOf(f));
  });
}
