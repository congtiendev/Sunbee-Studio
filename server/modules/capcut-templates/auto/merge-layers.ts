/**
 * Fixed layers made few (8/12/2026, the user: a made template with 2 photos asked its user for 20+ pictures on the
 * phone). CapCut's "Đăng làm mẫu" lists every picture/video segment as a clip its user may replace, and links the
 * segments of one file ("same media" dots) — a template's beat pulses (one black picture laid on every beat, 39
 * times) and flashes (9 short clips) became 48 clips to untick. Each such overlay track is laid as ONE segment that
 * looks the same:
 * - one file on every segment (the pulses): one segment of that file over the whole run, its opacity keyframed — each
 *   pulse's own opacity, faded in/out as its "Rõ dần"/"Mờ dần" did, 0 between pulses (nothing re-encoded);
 * - several clips (the flashes) with a blend whose neutral colour leaves the picture under it as it is (Làm tối →
 *   white, Bộ lọc → black): one video made of the clips at their times and that colour between them, laid with the
 *   same blend, opacity, size and place.
 * A track whose segments differ in anything else (size, place, blend, keyframes, other animations, sound) is left
 * as it is. The main track and the user's photos (slots) are never touched.
 */
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type { DraftJson as Obj } from "../media.js";

/** CapCut's "Rõ dần" / "Mờ dần" (fade in / fade out) animations. */
const FADE_IN = "6798320778182922760";
const FADE_OUT = "6798320902548230669";
/**
 * Blends whose neutral colour (the picture under it unchanged) is known: Làm tối (darken) → white, Bộ lọc (screen) and
 * Cháy sáng (colour dodge) → black.
 */
const NEUTRAL: Record<string, string> = {
  "6758324839670354445": "white",
  "6758325170760323597": "black",
  "6758325619253056013": "black",
};
/** Screen: a clip faded toward black looks exactly as the clip faded by its opacity (b + k·L·(1 − b) either way). */
const SCREEN = "6758325170760323597";
const FPS = 30;

const forward = (p: string) => p.replace(/\\/g, "/");
const uuid = () => randomUUID().toUpperCase();

interface Place {
  /** The project's folder as written in the draft's paths (`own.at`). */
  at: string;
  /** Where the project's files are being written now (`own.into`). */
  into: string;
}

/** Lays every overlay track of fixed pictures/clips as one segment. Returns how many segments went. */
export async function mergeFixedLayers(
  draft: Obj,
  place: Place,
): Promise<number> {
  const slots = new Set(
    ((draft.mutable_config?.mutable_materials ?? []) as Obj[]).map((m) =>
      String(m.id),
    ),
  );
  const byId = new Map<string, { list: string; object: Obj }>();
  for (const [list, items] of Object.entries(draft.materials ?? {}))
    if (Array.isArray(items))
      for (const object of items as Obj[])
        if (object?.id) byId.set(String(object.id), { list, object });
  const tracks = (draft.tracks ?? []) as Obj[];
  const pathOf = (s: Obj) =>
    String(byId.get(String(s.material_id))?.object.path ?? "");
  let gone = 0;
  const firstVideo = tracks.findIndex((t) => t.type === "video");
  for (let index = firstVideo + 1; index < tracks.length; index++) {
    const track = tracks[index]!;
    if (track.type !== "video") continue;
    const segments = (track.segments ?? []) as Obj[];
    if (segments.length < 2) continue;
    if (segments.some((s) => slots.has(String(s.material_id)))) continue;
    // A picture repeated on most of the track (the pulses) with a few other clips between: the picture's segments
    // become one, the others go to a track of their own laid right after (their render order kept, as each segment
    // carries its own) when they fall inside the picture's run.
    const counts = new Map<string, number>();
    for (const s of segments)
      counts.set(pathOf(s), (counts.get(pathOf(s)) ?? 0) + 1);
    const [mainPath, mainCount] = [...counts].sort((a, b) => b[1] - a[1])[0]!;
    if (counts.size > 1 && mainCount >= 2) {
      const group = segments.filter((s) => pathOf(s) === mainPath);
      const others = segments.filter((s) => pathOf(s) !== mainPath);
      const shape = sameShape(group, byId);
      if (!shape || shape.material.type !== "photo") continue;
      const merged = pulses(group, shape, byId);
      const from = startOf(merged);
      const to = from + lengthOf(merged);
      const inside = others.filter(
        (s) => startOf(s) < to && startOf(s) + lengthOf(s) > from,
      );
      track.segments = [
        merged,
        ...others.filter((s) => !inside.includes(s)),
      ].sort((a, b) => startOf(a) - startOf(b));
      if (inside.length) {
        tracks.splice(index + 1, 0, {
          ...structuredClone({ ...track, segments: [] }),
          id: uuid(),
          segments: inside,
        });
        // The moved clips get their turn as a track of their own (index + 1, next in the loop).
      }
      gone += group.length - 1;
      continue;
    }
    const shape = sameShape(segments, byId);
    if (!shape) continue;
    const merged =
      counts.size === 1 && shape.material.type === "photo"
        ? pulses(segments, shape, byId)
        : await clips(segments, shape, byId, place);
    if (!merged) continue;
    gone += segments.length - 1;
    track.segments = [merged];
  }
  if (gone) await dropUnused(draft, place);
  return gone;
}

interface Shape {
  material: Obj;
  blend: string;
  /** Each segment's fade in/out (µs) and where its fade in starts, from its animations. */
  fades: { in: number; inStart: number; out: number }[];
}

/** What every segment of the track shares (size, place, blend, no keyframes, only fades), or null. */
function sameShape(
  segments: Obj[],
  byId: Map<string, { list: string; object: Obj }>,
): Shape | null {
  const { alpha: _a, ...clip0 } = (segments[0]!.clip ?? {}) as Obj;
  const look = JSON.stringify(clip0);
  let blend: string | null = null;
  const fades: Shape["fades"] = [];
  for (const segment of segments) {
    const { alpha: _b, ...clip } = (segment.clip ?? {}) as Obj;
    if (JSON.stringify(clip) !== look) return null;
    if (((segment.common_keyframes ?? []) as Obj[]).length) return null;
    if (Number(segment.volume ?? 0) > 0) return null;
    if (segment.reverse || segment.intensifies_audio) return null;
    let mine = "";
    const fade = { in: 0, inStart: 0, out: 0 };
    for (const ref of (segment.extra_material_refs ?? []) as string[]) {
      const found = byId.get(ref);
      if (!found) continue;
      const { list, object } = found;
      if (list === "effects" && object.type === "mix_mode")
        mine = String(object.resource_id ?? object.effect_id);
      else if (list === "material_animations")
        for (const anim of (object.animations ?? []) as Obj[]) {
          const id = String(anim.resource_id ?? anim.id);
          if (anim.type === "in" && id === FADE_IN) {
            fade.in = Number(anim.duration);
            fade.inStart = Number(anim.start ?? 0);
          } else if (anim.type === "out" && id === FADE_OUT)
            fade.out = Number(anim.duration);
          else return null;
        }
      else if (
        ![
          "speeds",
          "placeholder_infos",
          "canvases",
          "sound_channel_mappings",
          "material_colors",
          "loudnesses",
          "vocal_separations",
        ].includes(list)
      )
        return null;
    }
    if (blend === null) blend = mine;
    else if (blend !== mine) return null;
    fades.push(fade);
  }
  const material = byId.get(String(segments[0]!.material_id))?.object;
  if (!material) return null;
  return { material, blend: blend ?? "", fades };
}

const startOf = (s: Obj) => Number(s.target_timerange?.start ?? 0);
const lengthOf = (s: Obj) => Number(s.target_timerange?.duration ?? 0);

/** The first segment laid over the whole run, the refs it keeps (no animation), its speed 1. */
function spanning(
  segments: Obj[],
  byId: Map<string, { list: string; object: Obj }>,
): { segment: Obj; from: number; span: number } {
  const from = Math.min(...segments.map(startOf));
  const to = Math.max(...segments.map((s) => startOf(s) + lengthOf(s)));
  const segment = structuredClone(segments[0]!) as Obj;
  segment.id = uuid();
  segment.target_timerange = { start: from, duration: to - from };
  segment.source_timerange = { start: 0, duration: to - from };
  segment.speed = 1;
  segment.extra_material_refs = (
    (segment.extra_material_refs ?? []) as string[]
  ).filter((ref) => byId.get(ref)?.list !== "material_animations");
  for (const ref of segment.extra_material_refs as string[]) {
    const found = byId.get(ref);
    if (found?.list === "speeds") found.object.speed = 1;
  }
  return { segment, from, span: to - from };
}

/** One picture on every segment: one segment, its opacity keyframed pulse by pulse. */
function pulses(
  segments: Obj[],
  shape: Shape,
  byId: Map<string, { list: string; object: Obj }>,
): Obj {
  const { segment, from, span } = spanning(segments, byId);
  const points: [number, number][] = [];
  const at = (t: number, v: number) => {
    const time = Math.max(0, Math.min(span, Math.round(t)));
    const last = points[points.length - 1];
    if (last && time <= last[0]) {
      // Two values at one time: the later one a microsecond on (a cut, not a ramp).
      if (last[1] === v) return;
      points.push([last[0] + 1, v]);
    } else points.push([time, v]);
  };
  const order = segments
    .map((s, i) => ({ s, fade: shape.fades[i]! }))
    .sort((a, b) => startOf(a.s) - startOf(b.s));
  let end = 0;
  for (const { s, fade } of order) {
    const start = startOf(s) - from;
    const length = lengthOf(s);
    const alpha = Number(s.clip?.alpha ?? 1);
    if (start > end) at(start, 0);
    const fadeFrom = Math.min(fade.inStart, length);
    const fadeIn = Math.min(fade.in, length - fadeFrom);
    const fadeOut = Math.min(fade.out, length - fadeFrom - fadeIn);
    at(start, fadeIn > 0 ? 0 : alpha);
    if (fadeIn > 0) {
      if (fadeFrom > 0) at(start + fadeFrom, 0);
      at(start + fadeFrom + fadeIn, alpha);
    }
    if (fadeOut > 0) at(start + length - fadeOut, alpha);
    at(start + length - 1, fadeOut > 0 ? 0 : alpha);
    at(start + length, 0);
    end = start + length;
  }
  segment.clip = { ...(segment.clip as Obj), alpha: 1 };
  segment.common_keyframes = [
    {
      id: uuid(),
      material_id: "",
      property_type: "KFTypeAlpha",
      keyframe_list: points.map(([time_offset, value]) => ({
        id: uuid(),
        curveType: "Line",
        time_offset,
        left_control: { x: 0, y: 0 },
        right_control: { x: 0, y: 0 },
        values: [value],
        string_value: "",
        graphID: "",
      })),
    },
  ];
  return segment;
}

/** Several clips: one video of them at their times, the blend's neutral colour between, laid as one segment. */
async function clips(
  segments: Obj[],
  shape: Shape,
  byId: Map<string, { list: string; object: Obj }>,
  place: Place,
): Promise<Obj | null> {
  const filler = NEUTRAL[shape.blend];
  if (!filler) return null;
  // Fades are drawn into the video only where that is exact (screen); elsewhere the track is left as it is.
  if (shape.blend !== SCREEN && shape.fades.some((f) => f.in || f.out))
    return null;
  const alphas = new Set(segments.map((s) => Number(s.clip?.alpha ?? 1)));
  if (alphas.size !== 1) return null;
  const materials = segments.map(
    (s) => byId.get(String(s.material_id))?.object,
  );
  if (materials.some((m) => !m || m.type !== "video")) return null;
  const width = Number(shape.material.width);
  const height = Number(shape.material.height);
  if (
    !(width > 0 && height > 0) ||
    width % 2 ||
    height % 2 ||
    materials.some(
      (m) => Number(m!.width) !== width || Number(m!.height) !== height,
    )
  )
    return null;
  const files = materials.map((m) => onDisk(String(m!.path), place));
  if (files.some((f) => !f || !existsSync(f))) return null;

  const { segment, from, span } = spanning(segments, byId);
  segment.clip = { ...(segment.clip as Obj), alpha: [...alphas][0] };
  const order = segments
    .map((s, i) => ({ s, file: files[i]!, fade: shape.fades[i]! }))
    .sort((a, b) => startOf(a.s) - startOf(b.s));
  const inputs: string[] = [];
  const parts: string[] = [];
  const labels: string[] = [];
  let end = 0;
  let n = 0;
  const sec = (us: number) => (us / 1e6).toFixed(6);
  const gap = (us: number) => {
    if (us <= 0) return;
    const label = `g${labels.length}`;
    parts.push(
      `color=c=${filler}:s=${width}x${height}:r=${FPS}:d=${sec(us)},format=yuv420p,setsar=1[${label}]`,
    );
    labels.push(label);
  };
  for (const { s, file, fade } of order) {
    const start = startOf(s) - from;
    if (start < end) return null; // overlapping clips on one track: left alone
    gap(start - end);
    const source = (s.source_timerange ?? {}) as Obj;
    const speed = Number(s.speed ?? 1) || 1;
    const length = lengthOf(s);
    inputs.push("-i", file);
    const label = `c${labels.length}`;
    const fades = [
      fade.in > 0
        ? `,fade=t=in:st=${sec(fade.inStart)}:d=${sec(Math.min(fade.in, length))}:color=black`
        : "",
      fade.out > 0
        ? `,fade=t=out:st=${sec(Math.max(0, length - fade.out))}:d=${sec(Math.min(fade.out, length))}:color=black`
        : "",
    ].join("");
    parts.push(
      `[${n}:v]trim=start=${sec(Number(source.start ?? 0))}:duration=${sec(Number(source.duration ?? length * speed))},` +
        `setpts=(PTS-STARTPTS)/${speed},scale=${width}:${height},fps=${FPS},format=yuv420p,setsar=1,` +
        `tpad=stop_mode=clone:stop_duration=1,trim=duration=${sec(length)},setpts=PTS-STARTPTS${fades}[${label}]`,
    );
    labels.push(label);
    n++;
    end = start + length;
  }
  gap(span - end);
  const relDir = relativeDir(String(shape.material.path), place);
  if (relDir === null) return null;
  const name = `layer-${uuid().slice(0, 8).toLowerCase()}.mp4`;
  await mkdir(join(place.into, relDir), { recursive: true });
  const out = join(place.into, relDir, name);
  await ffmpeg([
    ...inputs,
    "-filter_complex",
    `${parts.join(";")};${labels.map((l) => `[${l}]`).join("")}concat=n=${labels.length}:v=1:a=0[out]`,
    "-map",
    "[out]",
    "-c:v",
    "libx264",
    "-crf",
    "12",
    "-preset",
    "slow",
    "-pix_fmt",
    "yuv420p",
    "-r",
    String(FPS),
    "-an",
    out,
  ]);
  const material = structuredClone(shape.material) as Obj;
  material.id = uuid();
  material.path = forward(join(place.at, relDir, name));
  material.material_name = name;
  material.duration = span;
  material.has_audio = false;
  material.md5 = "";
  material.local_material_id = "";
  segment.material_id = material.id;
  return Object.assign(segment, { __newMaterial: material });
}

/** The file a material path points at while the project is being written. */
function onDisk(path: string, place: Place): string | null {
  const rel = relativeOf(path, place);
  if (rel !== null) return join(place.into, rel);
  return existsSync(path) ? path : null;
}

function relativeOf(path: string, place: Place): string | null {
  const p = forward(path);
  const at = forward(place.at).replace(/\/$/, "");
  if (p.toLowerCase().startsWith(`${at.toLowerCase()}/`))
    return p.slice(at.length + 1);
  return null;
}

function relativeDir(path: string, place: Place): string | null {
  const rel = relativeOf(path, place);
  return rel === null ? null : dirname(rel);
}

/**
 * New materials put in; the videos, animations and speeds no segment uses any more taken out (the cover draft keeps
 * what it points at), and the project's files only they showed deleted (the clips made into one video).
 */
async function dropUnused(draft: Obj, place: Place) {
  const tracks = (draft.tracks ?? []) as Obj[];
  for (const track of tracks)
    for (const segment of (track.segments ?? []) as Obj[])
      if (segment.__newMaterial) {
        ((draft.materials.videos ??= []) as Obj[]).push(segment.__newMaterial);
        delete segment.__newMaterial;
      }
  const used = new Set<string>();
  for (const track of tracks)
    for (const segment of (track.segments ?? []) as Obj[]) {
      used.add(String(segment.material_id));
      for (const ref of (segment.extra_material_refs ?? []) as string[])
        used.add(String(ref));
    }
  const cover = JSON.stringify(draft.materials.drafts ?? []);
  const keptPaths = new Set<string>();
  const droppedPaths = new Set<string>();
  for (const list of ["videos", "material_animations", "speeds"]) {
    const items = draft.materials?.[list];
    if (!Array.isArray(items)) continue;
    draft.materials[list] = (items as Obj[]).filter((m) => {
      const keep = used.has(String(m.id)) || cover.includes(String(m.id));
      if (list === "videos")
        (keep ? keptPaths : droppedPaths).add(forward(String(m.path)));
      return keep;
    });
  }
  for (const path of droppedPaths) {
    if (keptPaths.has(path) || cover.includes(basename(path))) continue;
    const rel = relativeOf(path, place);
    if (rel) await rm(join(place.into, rel), { force: true });
  }
}

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-y", "-loglevel", "error", ...args]);
    let err = "";
    child.stderr.on("data", (d) => (err += String(d)));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`ffmpeg: ${err.trim() || `exit ${code}`}`)),
    );
  });
}
