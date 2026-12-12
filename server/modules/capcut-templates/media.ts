import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type {
  CapcutTemplateMedia,
  TemplateMediaKind,
  TemplateSegment,
} from "../../../shared/capcut-templates.js";

/** A template's media files and where their originals are (skill capcut-templates §4). */

/**
 * A CapCut draft (template.json) or any object in it: loosely shaped, version to version, so read as plain JSON.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- CapCut's JSON has no stable schema to type against
export type DraftJson = Record<string, any>;
type Obj = DraftJson;

/** A path inside the template (from the phone), not a file on this computer. */
export const isTemplatePath = (p: unknown): p is string =>
  typeof p === "string" &&
  p !== "" &&
  !isAbsolute(p) &&
  !/^[A-Za-z]:[\\/]/.test(p);

/** The picture CapCut uses for plain black. */
export const isBlack = (m: Obj) => m.material_name === "黑";

/** Ids of the materials the user replaces. */
export function slotIds(draft: Obj): Set<string> {
  const list = (draft.mutable_config?.mutable_materials ?? []) as Obj[];
  return new Set(list.map((m) => String(m.id)));
}

/** Every media file of the template, once per path, slots numbered in the edit's order. */
export function listTemplateMedia(
  draft: Obj,
  cacheDir: string | null,
): CapcutTemplateMedia[] {
  const slots = slotIds(draft);
  const byPath = new Map<string, CapcutTemplateMedia>();
  let slotNo = 0;
  const cached = (path: string) =>
    cacheDir ? originalIn(cacheDir, path) !== null : false;
  for (const v of (draft.materials?.videos ?? []) as Obj[]) {
    if (!isTemplatePath(v.path) || byPath.has(v.path)) continue;
    const kind: TemplateMediaKind = slots.has(String(v.id))
      ? "slot"
      : isBlack(v)
        ? "black"
        : "clip";
    byPath.set(v.path, {
      path: v.path,
      kind,
      type: String(v.type ?? "video"),
      ...(v.width ? { width: v.width } : {}),
      ...(v.height ? { height: v.height } : {}),
      durationMs: Math.round((v.duration ?? 0) / 1000),
      ...(kind === "slot" ? { slot: ++slotNo } : {}),
      cached: kind === "black" ? false : cached(v.path),
    });
  }
  for (const a of (draft.materials?.audios ?? []) as Obj[]) {
    if (!isTemplatePath(a.path) || byPath.has(a.path)) continue;
    byPath.set(a.path, {
      path: a.path,
      kind: "audio",
      type: String(a.type ?? "music"),
      durationMs: Math.round((a.duration ?? 0) / 1000),
      cached: cached(a.path),
    });
  }
  return [...byPath.values()];
}

/** CapCut PC's template cache: one folder per template opened in its Templates tab (media as plain files). */
export function capcutTemplateCacheRoot(): string | null {
  const override = process.env.SUNBEE_CAPCUT_TEMPLATE_CACHE;
  if (override) return existsSync(override) ? override : null;
  if (process.platform !== "win32") return null;
  const dir = join(
    process.env.LOCALAPPDATA ?? join(homedir(), "AppData", "Local"),
    "CapCut",
    "User Data",
    "Resources",
    "templateDraft",
  );
  return existsSync(dir) ? dir : null;
}

/**
 * The cached original of a template path in one cache folder: the same relative path (templates made on a phone keep
 * them), else the replaceable photo's cover (`video/cover/<name>.jpg`). Never the folder's template.json (encrypted).
 */
export function originalIn(cacheDir: string, path: string): string | null {
  const parts = path.split("/").filter((p) => p && p !== "..");
  const direct = join(cacheDir, ...parts);
  if (parts.length > 1 && existsSync(direct)) return direct;
  const base = parts.at(-1)?.replace(/\.(png|jpe?g|heic)$/i, "");
  if (!base) return null;
  const cover = join(cacheDir, "video", "cover", `${base}.jpg`);
  return existsSync(cover) ? cover : null;
}

/** The cache folder holding most of the template's fixed media (clips, sound), or null when none has any. */
export function findCacheFolder(draft: Obj): string | null {
  const root = capcutTemplateCacheRoot();
  if (!root) return null;
  const slots = slotIds(draft);
  const wanted = [
    ...((draft.materials?.videos ?? []) as Obj[]).filter(
      (v) => isTemplatePath(v.path) && !slots.has(String(v.id)) && !isBlack(v),
    ),
    ...((draft.materials?.audios ?? []) as Obj[]).filter((a) =>
      isTemplatePath(a.path),
    ),
  ].map((m) => String(m.path));
  const unique = [...new Set(wanted)];
  if (unique.length === 0) return null;
  let best: { dir: string; hits: number } | null = null;
  for (const name of readdirSync(root)) {
    const dir = join(root, name);
    if (!existsSync(join(dir, "template_path_log.json"))) continue;
    let listed: Set<string>;
    try {
      listed = new Set(
        (
          JSON.parse(
            readFileSync(join(dir, "template_path_log.json"), "utf8"),
          ) as string[]
        ).map((p) => p.replace(/\\/g, "/")),
      );
    } catch {
      continue;
    }
    const hits = unique.filter((p) => listed.has(p)).length;
    if (hits > 0 && (!best || hits > best.hits)) best = { dir, hits };
  }
  return best?.dir ?? null;
}

/**
 * The video tracks' segments in track order (the main track first), with where each one's picture sits on the frame:
 * CapCut fits a picture inside the canvas, then scales it by `clip.scale` and moves its centre by `clip.transform`
 * (−1…1 of half the canvas, y up). Used by the page's preview to lay a slot's pick over the template's preview video
 * and to offer the main track's segments as starts of voice lines.
 */
export function templateSegments(draft: Obj): TemplateSegment[] {
  const cw = Number(draft.canvas_config?.width) || 1080;
  const ch = Number(draft.canvas_config?.height) || 1920;
  const slotOfPath = new Map(
    listTemplateMedia(draft, null)
      .filter((m) => m.slot)
      .map((m) => [m.path, m.slot!]),
  );
  const materials = new Map(
    ((draft.materials?.videos ?? []) as Obj[]).map((m) => [String(m.id), m]),
  );
  const out: TemplateSegment[] = [];
  const videoTracks = ((draft.tracks ?? []) as Obj[]).filter(
    (t) => t.type === "video",
  );
  videoTracks.forEach((track, trackNo) => {
    for (const seg of (track.segments ?? []) as Obj[]) {
      const m = materials.get(String(seg.material_id));
      const range = seg.target_timerange as
        { start?: number; duration?: number } | undefined;
      if (!m || !range) continue;
      const mw = Number(m.width) || cw;
      const mh = Number(m.height) || ch;
      const fit = Math.min(cw / mw, ch / mh);
      const sx = Number(seg.clip?.scale?.x ?? 1);
      const sy = Number(seg.clip?.scale?.y ?? 1);
      const tx = Number(seg.clip?.transform?.x ?? 0);
      const ty = Number(seg.clip?.transform?.y ?? 0);
      const w = (mw * fit * sx) / cw;
      const h = (mh * fit * sy) / ch;
      const slot = slotOfPath.get(String(m.path));
      out.push({
        track: trackNo,
        startMs: Math.round((range.start ?? 0) / 1000),
        durationMs: Math.round((range.duration ?? 0) / 1000),
        ...(slot ? { slot } : {}),
        box: {
          x: (1 + tx) / 2 - w / 2,
          y: (1 - ty) / 2 - h / 2,
          w,
          h,
        },
      });
    }
  });
  return out;
}
