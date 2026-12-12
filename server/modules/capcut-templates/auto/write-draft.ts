/**
 * A retimed recipe (`retime.ts`) → a NEW CapCut PC project of its own (ported from capcut-mcp's `draft2.ts --clone`,
 * skill capcut-templates rules §5): every CapCut object made here with fresh ids — an id the recipe carried over
 * from the learned template is swapped for a new one, so CapCut never sees the template's project in it — and every
 * file copied into the project (`Resources/media/<new id>.<ext>`). Effects, animations, transitions and fonts point
 * at CapCut PC's cached copies (by effect id first), blends at its MixMode files, colour looks at its adjustment
 * bundle. Slates the template package lacked (`media/standins.json`) are never laid.
 */
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, extname, isAbsolute, join, resolve } from "node:path";
import { coverFontById } from "../../../../shared/cover-styles.js";
import {
  readFontInfo,
  writesVietnamese,
} from "../../../services/capcut/fonts.js";
import { defaultCapcutDraftsRoot } from "../../../services/capcut/paths.js";
import {
  draftMetaInfo,
  emptyDraftInfo,
  emptyMaterials,
  legacyTemplateTmp,
  sideFiles,
} from "../../../services/capcut/template.js";
import {
  adjustPath,
  cachedEffect,
  cachedFontFile,
  learnedFontFile,
  mixModes,
} from "../draft-writer.js";
import { mergeFixedLayers } from "./merge-layers.js";
import type { Anim2, Keyframe2, Look, Recipe2, Ref } from "./recipe.js";

import type { DraftJson as Obj } from "../media.js";

const forward = (p: string) => p.replace(/\\/g, "/");
const range = (start: number, duration: number) => ({ start, duration });
const UUID =
  /[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}/g;
const cachedRef = (r: Ref) =>
  (r.effectId && cachedEffect(r.effectId)) || cachedEffect(r.id);

export interface MediaInfo {
  width: number;
  height: number;
  durationUs: number;
}
/** Width, height and length of a picture/video/sound file (ffprobe). */
export function probeMedia(path: string): MediaInfo {
  try {
    const out = JSON.parse(
      execFileSync(
        "ffprobe",
        [
          "-v",
          "error",
          "-show_entries",
          "stream=codec_type,width,height:format=duration",
          "-of",
          "json",
          path,
          // Its own pipes: a server whose console went away can't hand ffprobe its stderr (it then fails).
        ],
        { stdio: ["ignore", "pipe", "pipe"], windowsHide: true },
      ).toString(),
    ) as Obj;
    const video = (out.streams as Obj[]).find((s) => s.codec_type === "video");
    return {
      width: video?.width ?? 0,
      height: video?.height ?? 0,
      durationUs: Math.round(Number(out.format?.duration ?? 0) * 1e6),
    };
  } catch {
    return { width: 0, height: 0, durationUs: 0 };
  }
}

/** Fonts that write every Vietnamese letter, in the order a stand-in is looked for (a plain, normal-width sans first: a condensed one jams thin lyric lines). */
const STAND_INS = [
  "6807743644842332685",
  "7415664293070343429",
  "7200440244317983233",
];
/** Words a font without Vietnamese marks writes as they are. */
const PLAIN_LATIN = /^[\x20-\x7e\n]*$/;
const fontChecks = new Map<string, boolean>();
function fontPathOf(id: string): string {
  return forward(cachedFontFile(id) ?? learnedFontFile(id) ?? "");
}
function writesVi(id: string): boolean {
  if (!fontChecks.has(id)) {
    const file = fontPathOf(id);
    let ok: boolean;
    try {
      const info = file ? readFontInfo(readFileSync(file)) : null;
      ok = Boolean(info && writesVietnamese(info));
    } catch {
      ok = false;
    }
    fontChecks.set(id, ok);
  }
  return fontChecks.get(id)!;
}
/** The font a line is written in: its own, or a cached Vietnamese one when its words have a letter it lacks. */
function fontFor(
  id: string,
  text: string,
): { id: string; name: string; path: string } | null {
  if (!id) return null;
  if (PLAIN_LATIN.test(text) || writesVi(id))
    return { id, name: "", path: fontPathOf(id) };
  for (const s of STAND_INS)
    if (writesVi(s))
      return { id: s, name: coverFontById(s)?.name ?? "", path: fontPathOf(s) };
  return { id, name: "", path: fontPathOf(id) };
}

export interface WrittenDraft {
  folderName: string;
  folderPath: string;
}

/** A free folder name in CapCut's drafts: the name, else "<name> (2)"… */
export function freeFolderName(root: string, name: string): string {
  if (!existsSync(join(root, name))) return name;
  for (let n = 2; ; n++)
    if (!existsSync(join(root, `${name} (${n})`))) return `${name} (${n})`;
}

/** Writes the recipe as a new CapCut project named `name` (or "<name> (2)"…), written aside and renamed in place. */
export async function writeAutoDraft(
  recipe: Recipe2,
  mediaDir: string,
  name: string,
  slots: readonly string[] = [],
): Promise<WrittenDraft> {
  const root = defaultCapcutDraftsRoot();
  if (!root || !existsSync(root))
    throw new Error("Không tìm thấy thư mục dự án của CapCut PC.");
  const folderName = freeFolderName(root, name);
  const folderPath = join(root, folderName);
  const temp = join(root, `.sunbee-auto-${randomUUID()}`);
  try {
    await mkdir(temp, { recursive: true });
    const draft = buildDraft(recipe, mediaDir, {
      into: temp,
      at: folderPath,
      slots,
    });
    // Fixed overlay tracks (beat pulses, flashes) laid as one segment each: the phone's "Đăng làm mẫu" lists every
    // picture/video segment as a clip to replace (8/12/2026: 2 photos, 49 clips to untick).
    await mergeFixedLayers(draft, { at: folderPath, into: temp });
    const info = JSON.stringify(draft);
    const now = Date.now();
    const files: Record<string, string> = {
      "draft_info.json": info,
      "draft_info.json.bak": JSON.stringify(emptyDraftInfo(), null, 4),
      "template-2.tmp": JSON.stringify(emptyDraftInfo()),
      "template.tmp": JSON.stringify(legacyTemplateTmp()),
      "draft_meta_info.json": JSON.stringify(
        draftMetaInfo({
          draftId: randomUUID().toUpperCase(),
          folderName,
          draftsRoot: root,
          folderPath,
          createdUs: now * 1000,
          durationUs: recipe.durationUs,
          timelineSize: Buffer.byteLength(info),
        }),
      ),
      ...sideFiles(Math.floor(now / 1000)),
    };
    // A running CapCut watches its projects folder and opens the meta file of any folder that shows up there — the
    // aside folder too (8/12/2026: "EBUSY … unlink .sunbee-auto-…\draft_meta_info.json", CapCut open). So the meta is
    // written last, in the project's own place: the folder holds nothing CapCut reads until it is complete there.
    const { "draft_meta_info.json": meta, ...rest } = files;
    for (const [relative, text] of Object.entries(rest)) {
      const path = join(temp, relative);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, "utf8");
    }
    await settle(() => rename(temp, folderPath));
    await writeFile(join(folderPath, "draft_meta_info.json"), meta!, "utf8");
    return { folderName, folderPath };
  } catch (error) {
    await rm(temp, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 300,
    }).catch(() => undefined);
    throw error;
  }
}

/** A file operation tried again for a few seconds while another program (CapCut, a virus scan) holds a file. */
async function settle(job: () => Promise<void>): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await job();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (attempt >= 20 || (code !== "EBUSY" && code !== "EPERM")) throw error;
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}

/** Marks a material made from one of the user's photos while the draft is built (taken off before it is written). */
const SLOT = "__sunbee_slot";

function buildDraft(
  recipe: Recipe2,
  mediaDir: string,
  own: {
    into: string;
    at: string;
    /** The user's photo files: their pictures are the project's slots (`mutable_config`), as in CapCut's templates. */
    slots?: readonly string[];
  },
): Obj {
  const slotIds: string[] = [];
  const made = new Set<string>();
  const uuid = () => {
    const id = randomUUID().toUpperCase();
    made.add(id);
    return id;
  };
  /** Every id-like value the recipe carried (text group ids, names…) → a new one, the same wherever it appears. */
  const swap = new Map<string, string>();
  const freshIds = (value: unknown): unknown => {
    if (typeof value === "string") {
      if (value.includes(":/") || value.includes(":\\")) return value;
      return value.replace(UUID, (u) => {
        const key = u.toUpperCase();
        if (made.has(key)) return u;
        if (!swap.has(key)) swap.set(key, uuid());
        return swap.get(key)!;
      });
    }
    if (Array.isArray(value)) return value.map(freshIds);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.entries(value).map(([k, v]) => [k, freshIds(v)]),
      );
    return value;
  };
  const mixes = mixModes();
  const materials = emptyMaterials() as Obj;
  const add = (list: string, object: Obj) => (
    (materials[list] ??= []).push(object),
    object.id as string
  );
  const speedMat = (speed = 1) =>
    add("speeds", {
      id: uuid(),
      type: "speed",
      mode: 0,
      speed,
      curve_speed: null,
    });
  const canvasMat = (c?: { type: string; color: string; blur: number }) =>
    add("canvases", {
      id: uuid(),
      type: c?.type ?? "canvas_color",
      color: c?.color ?? "",
      blur: c?.blur ?? 0,
      image: "",
      album_image: "",
      image_id: "",
      image_name: "",
      source_platform: 0,
      team_id: "",
    });
  // An absolute key is the user's own file; anything else (an Android `/storage/…` key too) is under the style's media.
  const sourcePath = (key: string) =>
    isAbsolute(key) && existsSync(key)
      ? key
      : join(resolve(mediaDir), key.replace(/^\/+/, ""));
  const owned = new Map<string, string>();
  const mediaPath = (key: string) => {
    if (!owned.has(key)) {
      const file = `${randomUUID().toUpperCase()}${extname(key.split(/[\\/]/).pop() ?? "") || ""}`;
      mkdirSync(join(own.into, "Resources", "media"), { recursive: true });
      copyFileSync(sourcePath(key), join(own.into, "Resources", "media", file));
      owned.set(key, forward(join(own.at, "Resources", "media", file)));
    }
    return owned.get(key)!;
  };
  const probed = new Map<string, MediaInfo>();
  const infoOf = (key: string) => {
    if (!probed.has(key)) probed.set(key, probeMedia(sourcePath(key)));
    return probed.get(key)!;
  };
  const segmentBase = (
    materialId: string,
    start: number,
    duration: number,
    renderIndex: number,
  ): Obj => ({
    id: uuid(),
    material_id: materialId,
    target_timerange: range(start, duration),
    render_index: renderIndex,
    track_render_index: 0,
    track_attribute: 0,
    visible: true,
    reverse: false,
    speed: 1,
    volume: 1,
    last_nonzero_volume: 1,
    common_keyframes: [],
    keyframe_refs: [],
    extra_material_refs: [],
    enable_adjust: true,
    enable_color_curves: true,
    enable_color_wheels: true,
    enable_lut: true,
    enable_video_mask: true,
    enable_hsl_curves: true,
    enable_color_correct_adjust: false,
    enable_color_match_adjust: false,
    enable_smart_color_adjust: false,
    is_placeholder: false,
    template_scene: "default",
    source: "segmentsourcenormal",
  });

  const animationMat = (list: Anim2[], forText: boolean) =>
    add("material_animations", {
      id: uuid(),
      type: "sticker_animation",
      multi_language_current: "none",
      animations: list.map((a) => ({
        id: a.ref.id,
        resource_id: a.ref.id,
        third_resource_id: a.ref.id,
        name: a.ref.name,
        type: a.type,
        start: a.startUs,
        duration: a.durUs,
        path: cachedEffect(a.ref.id),
        platform: "all",
        panel: forText ? "" : "video",
        material_type: forText ? "sticker" : "video",
        category_id: "",
        category_name: "",
        request_id: "",
        source_platform: 1,
        ...(a.params ? { anim_adjust_params: a.params } : {}),
      })),
    });
  const lookMat = (look: Look) => {
    const f = look.fields;
    const isFilter = look.list === "effects" && look.type === "filter";
    const path = isFilter
      ? cachedEffect(String(f.effect_id || f.resource_id)) ||
        cachedEffect(String(f.resource_id))
      : look.phonePath
        ? adjustPath(look.phonePath)
        : "";
    return add(look.list, { ...f, id: uuid(), path });
  };
  const graphList: Obj[] = [];
  const graphId = (g?: { resourceId: string; name: string; points: Obj[] }) => {
    if (!g) return "";
    const id = uuid();
    graphList.push({
      id,
      graph_points: g.points,
      resource_id: g.resourceId,
      resource_name: g.name,
      source_platform: 0,
    });
    return id;
  };
  const keyframeList = (list: Keyframe2[]) =>
    list.map((k) => ({
      id: uuid(),
      material_id: "",
      property_type: k.prop,
      keyframe_list: k.points.map((p) => ({
        id: uuid(),
        curveType: p.curve ?? "Line",
        graphID: graphId(p.graph),
        left_control: p.left ?? { x: 0, y: 0 },
        right_control: p.right ?? { x: 0, y: 0 },
        time_offset: p.t,
        values: p.v,
      })),
    }));

  // Effect materials first: a clip may point at one.
  const effectIds = new Map<string, string>();
  for (const track of recipe.tracks) {
    if (track.kind !== "effect") continue;
    for (const e of track.segments) {
      effectIds.set(
        e.key,
        add("video_effects", {
          ...e.material,
          id: uuid(),
          type: "video_effect",
          name: e.ref.name,
          effect_id: e.ref.effectId ?? e.ref.id,
          resource_id: e.ref.id,
          path: cachedRef(e.ref),
          adjust_params: e.params.map(([name, value, def]) => ({
            name,
            value,
            default_value: def,
          })),
          apply_target_type: e.applyTarget,
          value: e.value,
          platform: "all",
          source_platform: 1,
          category_id: e.material?.category_id ?? "",
          category_name: e.material?.category_name ?? "",
          common_keyframes: [],
          render_index: 0,
          track_render_index: 0,
          version: "",
        }),
      );
    }
  }

  const tracks: Obj[] = [];
  const pushTrack = (
    type: string,
    t: { flag: number; attribute: number },
    segments: Obj[],
  ) =>
    tracks.push({
      id: uuid(),
      type,
      flag: t.flag,
      attribute: t.attribute,
      is_default_name: true,
      name: "",
      segments,
    });
  const standinsFile = join(resolve(mediaDir), "standins.json");
  const standins = new Set<string>(
    existsSync(standinsFile)
      ? (JSON.parse(readFileSync(standinsFile, "utf8")) as string[])
      : [],
  );

  for (const track of recipe.tracks) {
    if (track.kind === "video") {
      const kept = track.segments.filter(
        (seg) => !standins.has(seg.media.replace(/^\/+/, "")),
      );
      if (!kept.length) continue;
      pushTrack(
        "video",
        track,
        kept.map((seg) => {
          const info = infoOf(seg.media);
          const materialId = add("videos", {
            id: uuid(),
            type: seg.photo ? "photo" : "video",
            ...(seg.photo && own.slots?.includes(seg.media)
              ? { [SLOT]: true }
              : {}),
            path: mediaPath(seg.media),
            material_name: seg.materialName,
            width: info.width,
            height: info.height,
            duration: seg.photo
              ? 10_800_000_000
              : (seg.materialDurUs ?? info.durationUs),
            crop: seg.crop ?? {
              upper_left_x: 0,
              upper_left_y: 0,
              upper_right_x: 1,
              upper_right_y: 0,
              lower_left_x: 0,
              lower_left_y: 1,
              lower_right_x: 1,
              lower_right_y: 1,
            },
            crop_ratio: "free",
            crop_scale: 1,
            category_name: "local",
            check_flag: 62978047,
            has_audio: !seg.photo,
            media_path: "",
            local_material_id: "",
          });
          const refs = [speedMat(seg.speed), canvasMat(seg.canvas)];
          if (seg.animations.length)
            refs.push(animationMat(seg.animations, false));
          if (seg.transitionOut) {
            const r = seg.transitionOut.ref;
            refs.push(
              add("transitions", {
                id: uuid(),
                type: "transition",
                name: r.name,
                effect_id: r.effectId ?? r.id,
                resource_id: r.id,
                third_resource_id: r.id,
                duration: seg.transitionOut.durUs,
                is_overlap: seg.transitionOut.overlap,
                path: cachedRef(r),
                platform: "all",
                source_platform: 1,
                category_id: "",
                category_name: "",
              }),
            );
          }
          // A clip's colour looks go before its blend when the template had them so (rules §5).
          if (seg.blend?.afterLooks)
            for (const look of seg.looks) refs.push(lookMat(look));
          if (seg.blend) {
            refs.push(
              add("effects", {
                id: uuid(),
                type: "mix_mode",
                name: seg.blend.name,
                effect_id: seg.blend.id,
                resource_id: seg.blend.id,
                path: mixes.get(seg.blend.id) ?? "",
                value: seg.blend.value,
                platform: "all",
                source_platform: 1,
                sub_type: "none",
                adjust_params: [],
                apply_target_type: 0,
                category_id: "",
                category_name: "",
                visible: true,
                version: "",
              }),
            );
          }
          if (!seg.blend?.afterLooks)
            for (const look of seg.looks) refs.push(lookMat(look));
          for (const key of seg.effectRefs)
            if (effectIds.has(key)) refs.push(effectIds.get(key)!);
          return {
            ...segmentBase(materialId, seg.startUs, seg.durUs, seg.layer),
            source_timerange: range(seg.sourceStartUs, seg.sourceDurUs),
            speed: seg.speed,
            volume: seg.volume,
            visible: seg.visible,
            enable_hsl: true,
            clip: seg.clip,
            uniform_scale: { on: true, value: 1 },
            hdr_settings: { intensity: 1, mode: 1, nits: 1000 },
            extra_material_refs: refs,
            common_keyframes: keyframeList(seg.keyframes),
          };
        }),
      );
    } else if (track.kind === "audio") {
      pushTrack(
        "audio",
        track,
        track.segments.map((seg) => {
          const info = infoOf(seg.media);
          const audioId = add("audios", {
            id: uuid(),
            type: seg.materialType,
            name: seg.name,
            path: mediaPath(seg.media),
            duration: info.durationUs,
            category_name: "local",
            check_flag: 1,
            local_material_id: "",
            music_id: "",
            wave_points: [],
          });
          const refs = [speedMat(seg.speed)];
          if (seg.fadeInUs || seg.fadeOutUs)
            refs.push(
              add("audio_fades", {
                id: uuid(),
                type: "audio_fade",
                fade_type: 0,
                fade_in_duration: seg.fadeInUs ?? 0,
                fade_out_duration: seg.fadeOutUs ?? 0,
              }),
            );
          return {
            ...segmentBase(audioId, seg.startUs, seg.durUs, seg.layer),
            source_timerange: range(seg.sourceStartUs, seg.sourceDurUs),
            speed: seg.speed,
            volume: seg.volume,
            clip: null,
            hdr_settings: null,
            extra_material_refs: refs,
          };
        }),
      );
    } else if (track.kind === "effect") {
      pushTrack(
        "effect",
        track,
        track.segments.map((e) => {
          // An effect segment as CapCut writes it: no source range, no clip (not even null).
          const seg: Obj = {
            ...segmentBase(effectIds.get(e.key)!, e.startUs, e.durUs, e.layer),
            enable_adjust: false,
            enable_lut: false,
            ...e.segment,
          };
          delete seg.source_timerange;
          delete seg.clip;
          return seg;
        }),
      );
    } else if (track.kind === "filter") {
      pushTrack(
        "filter",
        track,
        track.segments.map((f) => {
          let materialId: string;
          let refs: string[];
          if (f.holder) {
            materialId = add("placeholders", {
              id: uuid(),
              type: f.holder.type,
              name: f.holder.name,
              ...(f.holder.resourceId
                ? { material_resource_id: f.holder.resourceId }
                : {}),
              error_path: "",
              error_text: "",
              meta_type: "none",
              res_path: "",
              res_text: "",
            });
            refs = f.looks.map(lookMat);
          } else {
            materialId = lookMat(f.looks[0]!);
            refs = f.looks.slice(1).map(lookMat);
          }
          return {
            ...segmentBase(materialId, f.startUs, f.durUs, f.layer),
            source_timerange: null,
            clip: null,
            extra_material_refs: refs,
            common_keyframes: keyframeList(f.keyframes),
            ...f.switches,
          };
        }),
      );
    } else if (track.kind === "text") {
      pushTrack(
        track.trackType,
        track,
        track.segments.map((t) => {
          const ownId = String(t.fonts[0]?.id ?? t.styles[0]?.font?.id ?? "");
          const font = fontFor(ownId, t.text);
          const styles = t.styles.map((s) => {
            const out: Obj = { ...s };
            if (font)
              out.font = { ...(s.font ?? {}), id: font.id, path: font.path };
            if (s.effectStyle?.id)
              out.effectStyle = {
                ...s.effectStyle,
                path: cachedEffect(String(s.effectStyle.id)),
              };
            return out;
          });
          const id = add("texts", {
            ...t.fields,
            id: uuid(),
            type: t.materialType,
            content: JSON.stringify({ styles, text: t.text }),
            font_path: font?.path ? dirname(font.path) : "",
            fonts: font
              ? [
                  {
                    id: uuid(),
                    effect_id: font.id,
                    resource_id: font.id,
                    path: font.path,
                    title: font.name || t.fonts[0]?.name || "",
                    category_id: "favorite",
                    category_name: "favorite",
                    source_platform: 1,
                    file_uri: "",
                    request_id: "",
                    team_id: "",
                    third_resource_id: "",
                  },
                ]
              : [],
          });
          const refs: string[] = [];
          if (t.animations.length) refs.push(animationMat(t.animations, true));
          for (const e of t.textEffects)
            refs.push(
              add("effects", {
                id: uuid(),
                type: "text_effect",
                name: e.name,
                effect_id: e.effectId ?? e.id,
                resource_id: e.id,
                third_resource_id: e.third,
                path: cachedRef(e),
                platform: "all",
                source_platform: 1,
                sub_type: "none",
                visible: true,
                value: e.value ?? 1,
                adjust_params: [],
                apply_target_type: 0,
                category_id: "",
                category_name: "",
                version: "",
              }),
            );
          return {
            ...segmentBase(id, t.startUs, t.durUs, t.layer),
            enable_adjust: false,
            enable_lut: false,
            source_timerange: null,
            clip: t.clip,
            uniform_scale: { on: true, value: 1 },
            extra_material_refs: refs,
            common_keyframes: keyframeList(t.keyframes),
          };
        }),
      );
    }
  }

  const draft = emptyDraftInfo() as Obj;
  Object.assign(draft, {
    id: uuid(),
    name: "",
    fps: recipe.canvas.fps,
    duration: recipe.durationUs,
    canvas_config: {
      ...(draft.canvas_config as Obj),
      width: recipe.canvas.width,
      height: recipe.canvas.height,
      ratio: recipe.canvas.ratio,
    },
    materials,
    tracks,
    keyframe_graph_list: graphList,
    render_index_track_mode_on: recipe.trackModeOn,
  });
  // The user's pictures are the slots (`mutable_config`, as a CapCut template keeps them): the project can be taken in
  // as a template of its own (`as-template.ts`), whose editor fills them.
  for (const m of (materials.videos ?? []) as Obj[])
    if (m[SLOT]) {
      delete m[SLOT];
      slotIds.push(String(m.id));
    }
  if (slotIds.length)
    draft.mutable_config = {
      align_mode: "align_video",
      mutable_materials: slotIds.map((id) => ({
        cover_path: "",
        freeze_group: "",
        id,
        is_user_modified: false,
        platform: "all",
        relation_segment_id: "",
        relation_video_group: "",
        source_type: 0,
      })),
    };
  return freshIds(draft) as Obj;
}
