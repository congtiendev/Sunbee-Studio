import type {
  CoverTextLayer,
  TemplateCover,
  TemplateCoverInfo,
} from "../../../shared/capcut-templates.js";
import {
  cleanCoverLayout,
  coverDimOf,
  type CoverLayoutLine,
} from "../../../shared/capcut-templates.js";
import { createHash, randomUUID } from "node:crypto";
import {
  coverFontById,
  coverFontFor,
  coverLineWords,
  coverStyleOf,
  coverStyleLines,
  anchorShift,
  coverBoxWidth,
  layCoverWords,
  withCreator,
  type CoverFont,
  type CoverStyle,
} from "../../../shared/cover-styles.js";
import { COVER_DRAFT_SKELETON } from "./cover-draft-skeleton.js";
import { COVER_TEXT_SKELETON } from "./cover-text-skeleton.js";
import type { DraftJson } from "./media.js";

type Obj = DraftJson;

/**
 * The project's cover (4/12/2026, the user: "put the cover straight into CapCut"). CapCut keeps a cover as a small
 * draft inside the project: `cover.cover_draft_id` names an entry of `materials.drafts` (type "composition") whose
 * `draft` has one picture on a video track and the cover's words as text layers on sticker tracks — their font, size,
 * colour, shadow and place. Sunbee lays the cover's picture and words there and nothing else, so CapCut's cover editor
 * ("Ảnh bìa" on the timeline) shows it, the words stay editable, and exporting/publishing uses it.
 */

/** The cover's own draft (its entry in `materials.drafts` and the draft inside it), or null when there is none. */
export function coverDraftOf(draft: Obj): { holder: Obj; sub: Obj } | null {
  const id = draft.cover?.cover_draft_id;
  if (!id) return null;
  const holder = ((draft.materials?.drafts ?? []) as Obj[]).find(
    (d) => d?.id === id,
  );
  return holder?.draft ? { holder, sub: holder.draft } : null;
}

const UUID_RE =
  /[0-9A-Z]{8}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{12}/gi;

/**
 * A cover draft for a template that has none (8/12/2026, the user: "no cover? Sunbee adds one"): CapCut's own cover
 * draft (`COVER_DRAFT_SKELETON`: one picture on a video track, no words) with fresh ids, the project's canvas, and the
 * project's `cover` pointing at it (a "frame" cover, as `layCover` makes every cover). Its picture and words are laid
 * by `layCover` like any template's. True when one was added.
 */
export function ensureCoverDraft(draft: Obj): boolean {
  if (coverDraftOf(draft)) return false;
  const swap = new Map<string, string>();
  const holder = JSON.parse(
    JSON.stringify(COVER_DRAFT_SKELETON).replace(UUID_RE, (u) => {
      const key = u.toUpperCase();
      if (!swap.has(key)) swap.set(key, randomUUID().toUpperCase());
      return swap.get(key)!;
    }),
  ) as Obj;
  const canvas = (draft.canvas_config ?? {}) as Obj;
  holder.draft.canvas_config = {
    ...(holder.draft.canvas_config as Obj),
    width: Number(canvas.width) || 1080,
    height: Number(canvas.height) || 1920,
  };
  draft.materials ??= {};
  (draft.materials.drafts ??= []).push(holder);
  draft.cover = { cover_draft_id: holder.id, sub_type: "", type: "frame" };
  return true;
}

/**
 * A "frame" cover's draft is played by CapCut like a little edit: in CapCut's own (e.g. "Lang thang Hưng Yên") it runs
 * as long as the project, its words from 0 to the end and its picture inside. One with no length (CapCut's "image"
 * covers, and the skeleton taken from one: picture at 29.9 s, length 0) showed an empty "Ảnh bìa" box in CapCut PC and
 * on the phone (8/12/2026). Such a draft is given the project's length, its picture and words over all of it. True
 * when it was changed; a cover draft that already runs is left as it is.
 */
export function playableCover(draft: Obj): boolean {
  const found = coverDraftOf(draft);
  if (!found || Number(found.sub.duration) > 0) return false;
  const length =
    Number(draft.duration) > 0 ? Number(draft.duration) : 5_000_000;
  found.sub.duration = length;
  for (const track of (found.sub.tracks ?? []) as Obj[])
    for (const segment of (track.segments ?? []) as Obj[]) {
      segment.target_timerange = { start: 0, duration: length };
      // The picture is a still: shown from its start for as long.
      if (track.type === "video")
        segment.source_timerange = { start: 0, duration: length };
    }
  return true;
}

/** The cover's picture material (the photo on its video track), or null. */
export function coverPictureOf(sub: Obj): Obj | null {
  const ids = new Set<string>();
  for (const track of (sub.tracks ?? []) as Obj[])
    if (track.type === "video")
      for (const s of (track.segments ?? []) as Obj[])
        ids.add(String(s.material_id));
  return (
    ((sub.materials?.videos ?? []) as Obj[]).find((v) =>
      ids.has(String(v.id)),
    ) ?? null
  );
}

/** The cover's text layers in the template's order: each text material and the segment showing it. */
export function coverTextsOf(
  sub: Obj,
): { material: Obj; segment: Obj | null }[] {
  const segments = new Map<string, Obj>();
  for (const track of (sub.tracks ?? []) as Obj[])
    for (const s of (track.segments ?? []) as Obj[])
      segments.set(String(s.material_id), s);
  return ((sub.materials?.texts ?? []) as Obj[]).map((material) => ({
    material,
    segment: segments.get(String(material.id)) ?? null,
  }));
}

const contentOf = (material: Obj): Obj | null => {
  try {
    return JSON.parse(String(material.content)) as Obj;
  } catch {
    return null;
  }
};

/** A text layer's words as written. */
export function wordsOf(material: Obj): string {
  const content = contentOf(material);
  return typeof content?.text === "string" ? content.text : "";
}

/** Puts new words in a text layer, styled as its first style (the template's font, colour, shadow) from end to end. */
export function setWords(material: Obj, words: string): void {
  const content = contentOf(material);
  if (!content) return;
  const text = words.normalize("NFC");
  const styles = Array.isArray(content.styles) ? (content.styles as Obj[]) : [];
  content.text = text;
  // Ranges count code points (as CapCut's own drafts do).
  content.styles = styles.length
    ? [{ ...styles[0], range: [0, Array.from(text).length] }]
    : styles;
  material.content = JSON.stringify(content);
}

const hex = (rgb: unknown): string => {
  const list = Array.isArray(rgb) ? rgb : [1, 1, 1];
  return `#${list
    .slice(0, 3)
    .map((c) =>
      Math.round(Math.min(1, Math.max(0, Number(c) || 0)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
};

/** CapCut's text size 1 at scale 1, as a share of the canvas width (measured on CapCut's own rendered covers). */
const SIZE_UNIT = 1 / 250;

/** The template's cover as the page shows it: its text layers placed on the canvas (null when it has no cover draft). */
export function coverInfoOf(
  draft: Obj,
  pictureUrl: string,
): TemplateCoverInfo | null {
  const cover = coverDraftOf(draft);
  // No cover of its own: an empty one (no words yet) — Sunbee adds the cover draft when it is laid (`ensureCoverDraft`).
  if (!cover) return { pictureUrl, texts: [] };
  const texts: CoverTextLayer[] = coverTextsOf(cover.sub).map(
    ({ material, segment }) => {
      const content = contentOf(material) ?? {};
      const style = ((content.styles ?? []) as Obj[])[0] ?? {};
      const clip = (segment?.clip ?? {}) as Obj;
      const scale = Number(clip.scale?.x) || 1;
      const size = Number(style.size ?? material.font_size) || 15;
      const fontPath = String(style.font?.path ?? material.font_path ?? "");
      return {
        text: withCreator(typeof content.text === "string" ? content.text : ""),
        x: (1 + (Number(clip.transform?.x) || 0)) / 2,
        y: (1 - (Number(clip.transform?.y) || 0)) / 2,
        size: size * scale * SIZE_UNIT,
        color: hex(style.fill?.content?.solid?.color),
        italic: style.italic === true,
        fontId: String(style.font?.id ?? material.font_resource_id ?? ""),
        fontName:
          fontPath
            .split("/")
            .pop()
            ?.replace(/\.(otf|ttf)$/i, "") ?? "",
        shadow: Array.isArray(style.shadows) && style.shadows.length > 0,
        outline: Array.isArray(style.strokes) && style.strokes.length > 0,
        rotation: Number(clip.rotation) || 0,
        spacing: Number(material.letter_spacing) || 0,
      };
    },
  );
  return { pictureUrl, texts };
}

/**
 * Lays the cover: its picture (a file already in the project, `path`, of this size) and its words; the cover made a
 * "frame" cover — the edit's own first frame with the cover's words. Returns the cover's text material ids and the
 * words laid, for the sync map; null when the template has no cover draft.
 */
export function layCover(
  draft: Obj,
  picture: { path: string; width: number; height: number } | null,
  cover: TemplateCover | null | undefined,
  tools?: CoverFontTools,
): {
  textIds: string[];
  texts: string[];
  pictureId: string;
  style?: string;
  /** The hand-laid lines as laid (a key: another one lays the cover's words again whole on update). */
  layout?: string;
} | null {
  // A template with no cover of its own gets one when a cover is set (none set: the project stays without).
  if (cover && !coverDraftOf(draft)) ensureCoverDraft(draft);
  const found = coverDraftOf(draft);
  if (!found) return null;
  // Before any word is laid: a new layer takes the cover picture's time (`coverSpan`).
  playableCover(draft);
  const photo = coverPictureOf(found.sub);
  if (picture && photo) {
    Object.assign(photo, {
      path: picture.path,
      media_path: "",
      type: "photo",
      width: picture.width,
      height: picture.height,
      material_name: "cover.jpg",
    });
    // Whole picture, nothing cropped (the picture is made to the canvas' shape already).
    photo.crop = {
      lower_left_x: 0,
      lower_left_y: 1,
      lower_right_x: 1,
      lower_right_y: 1,
      upper_left_x: 0,
      upper_left_y: 0,
      upper_right_x: 1,
      upper_right_y: 0,
    };
    // A "frame" cover, as in CapCut's own templates: CapCut PC's "Đăng làm mẫu" takes the edit's frame at 0 with the
    // cover draft's words, nothing else (checked 5–6/12/2026: an "image" cover — even with its picture from 0 — gave
    // the words on black, CapCut's own designer cover all black, `cover_extra_info.position` ignored). That frame is
    // made plain by starting the animations there one frame late (`plainFirstFrame`), never by laying a picture over
    // the start (a copy stayed Sunbee's picture for whoever used the template; the slot's own material in a second
    // segment made the phone ask for that picture twice — every such segment is a slot there, 6/12/2026).
    draft.cover = { ...draft.cover, type: "frame" };
    // The phone's static cover (a file of the template's package) is not here: CapCut renders the cover itself.
    draft.static_cover_image_path = "";
  }
  dropCoverFrame(draft);
  plainFirstFrame(draft);
  linkCoverToSlot(draft);
  const style = coverStyleOf(cover?.style);
  const layers =
    style && tools
      ? applyStyle(
          found.holder,
          found.sub,
          style,
          cover,
          tools,
          frameRatio(draft),
        )
      : cover?.layout
        ? layOwnLines(found.holder, found.sub, cover.layout, tools)
        : coverTextsOf(found.sub);
  if (!style && !cover?.layout)
    layers.forEach(({ material }, i) => {
      const wanted = cover?.texts?.[i];
      // The template's own credit ("Creator Phúc Chiến") is signed by Sunbee's creator too.
      const words =
        typeof wanted === "string" && wanted.trim()
          ? wanted
          : withCreator(wordsOf(material));
      const laid = wrapLayer(
        layers[i]!,
        words,
        1,
        undefined,
        undefined,
        null,
        tools,
      );
      if (laid.text !== wordsOf(material)) setWords(material, laid.text);
      const segment = layers[i]!.segment;
      if (laid.shrink !== 1 && segment?.clip) {
        const clip = segment.clip as Obj;
        clip.scale = {
          x: (Number(clip.scale?.x) || 1) * laid.shrink,
          y: (Number(clip.scale?.y) || 1) * laid.shrink,
        };
      }
    });
  return {
    textIds: layers.map(({ material }) => String(material.id)),
    texts: layers.map(({ material }) => wordsOf(material)),
    pictureId: photo ? String(photo.id) : "",
    ...(style && tools ? { style: style.id } : {}),
    ...(cover?.layout ? { layout: JSON.stringify(cover.layout) } : {}),
  };
}

/** The ids of the 1-frame cover picture laid over the start 5–6/12/2026 (made from the cover draft's id), to take it out. */
export function coverFrameIds(draft: Obj): {
  track: string;
  segment: string;
  material: string;
} | null {
  const id = draft.cover?.cover_draft_id;
  if (!id) return null;
  return {
    track: stableId(`${String(id)}:cover-frame:track`),
    segment: stableId(`${String(id)}:cover-frame:segment`),
    material: stableId(`${String(id)}:cover-frame:material`),
  };
}

/**
 * The edit's frame at 0 shows its picture plain: an animation of a segment there that starts at 0 starts one frame
 * later (its end kept). CapCut PC's "Đăng làm mẫu" makes the template's listing picture from that frame with the cover's
 * words, and a template's own animation often distorts it beyond reading (7/12/2026, the user on "HotrenHY": "ảnh này
 * nhìn được gì" — "Kéo dài và biến dạng" from 0). Nothing is laid over the start: a frame of a copy stayed Sunbee's
 * picture for whoever used the template, one of the slot's own material made the phone ask for it twice. A frame
 * (1/fps) is not seen in the video; whoever uses the template gets their own first picture plain there too. Run on a
 * write and after an update's patch.
 */
export function plainFirstFrame(draft: Obj): void {
  const frame = Math.round(1_000_000 / (Number(draft.fps) || 30));
  const animations = new Map(
    ((draft.materials?.material_animations ?? []) as Obj[]).map((m) => [
      String(m.id),
      m,
    ]),
  );
  for (const track of (draft.tracks ?? []) as Obj[]) {
    if (track.type !== "video") continue;
    for (const segment of (track.segments ?? []) as Obj[]) {
      if (Number(segment.target_timerange?.start ?? 0) > 0) continue;
      for (const ref of (segment.extra_material_refs ?? []) as unknown[])
        for (const animation of (animations.get(String(ref))?.animations ??
          []) as Obj[]) {
          const start = Number(animation.start) || 0;
          const duration = Number(animation.duration) || 0;
          if (start >= frame || duration <= frame * 2) continue;
          animation.start = frame;
          animation.duration = duration - (frame - start);
        }
    }
  }
}

/**
 * The cover draft's picture shows its slot's own file, as in CapCut's own templates: the picture's material is named
 * after the slot's (`<slot material id>_cover`), and CapCut swaps it for the picture of whoever uses the template
 * (6/12/2026, the user: no one using the template may meet Sunbee's cover picture — the cover only tells the template
 * apart, and "Đăng làm mẫu" takes it from the frame at 0 anyway). Sunbee's cover picture stays the
 * project's list picture (`draft_cover.jpg`). Run after the slots are laid (on a write, and after an update's patch).
 */
export function linkCoverToSlot(draft: Obj): void {
  const found = coverDraftOf(draft);
  const photo = found ? coverPictureOf(found.sub) : null;
  const id = String(photo?.id ?? "");
  if (!photo || !id.endsWith("_cover")) return;
  const slot = ((draft.materials?.videos ?? []) as Obj[]).find(
    (m) => m.id === id.slice(0, -"_cover".length),
  );
  if (!slot) return;
  for (const key of ["path", "media_path", "type", "width", "height", "crop"])
    if (key in slot) photo[key] = structuredClone(slot[key]);
  photo.material_name = String(slot.material_name ?? "");
}

/** Takes out a 1-frame cover picture an earlier write laid over the start (a copy of the picture, or the slot's material). */
export function dropCoverFrame(draft: Obj): void {
  const ids = coverFrameIds(draft);
  if (!ids) return;
  draft.tracks = ((draft.tracks ?? []) as Obj[]).filter(
    (t) => t.id !== ids.track,
  );
  if (draft.materials?.videos)
    draft.materials.videos = (draft.materials.videos as Obj[]).filter(
      (m) => m.id !== ids.material,
    );
}

/** The cover's time (its picture's segment): a new layer shows for as long. */
function coverSpan(sub: Obj): Obj {
  return (
    ((sub.tracks as Obj[]).find((t) => t.type === "video")?.segments?.[0]
      ?.target_timerange as Obj | undefined) ?? {
      start: 0,
      duration: 5_000_000,
    }
  );
}

/** A copy of a text layer (or of CapCut's own layer) on a track of its own, with ids made from `seed`. */
function addLayer(
  sub: Obj,
  from: { material: Obj; segment: Obj | null } | null,
  seed: string,
  order: number,
): { material: Obj; segment: Obj } {
  const source = from?.segment ? from : null;
  const fromTrack = source
    ? (sub.tracks as Obj[]).find((t) =>
        ((t.segments ?? []) as Obj[]).includes(source.segment!),
      )
    : null;
  const material = structuredClone(
    source ? source.material : COVER_TEXT_SKELETON.material,
  );
  const segment = structuredClone(
    source?.segment ?? COVER_TEXT_SKELETON.segment,
  );
  const track: Obj = {
    ...structuredClone(
      fromTrack
        ? { ...fromTrack, segments: undefined }
        : COVER_TEXT_SKELETON.track,
    ),
    segments: [segment],
  };
  material.id = stableId(`${seed}:material`);
  segment.id = stableId(`${seed}:segment`);
  segment.material_id = material.id;
  segment.extra_material_refs = [];
  segment.target_timerange = { ...coverSpan(sub) };
  segment.render_index = (Number(segment.render_index) || 29000) + order;
  track.id = stableId(`${seed}:track`);
  (sub.materials.texts as Obj[]).push(material);
  (sub.tracks as Obj[]).push(track);
  return { material, segment };
}

/** A text layer written in another font (every style range of its words, and the layer's own font fields). */
function setFont(material: Obj, font: CoverFont, path: string): void {
  const id = font.resourceId;
  const content = contentOf(material);
  if (content) {
    for (const style of (content.styles ?? []) as Obj[])
      style.font = { id, path };
    material.content = JSON.stringify(content);
  }
  Object.assign(material, {
    font_path: path,
    font_id: id,
    font_resource_id: id,
    font_title: font.name,
    font_name: font.name,
    fonts: [
      {
        category_id: "preset",
        category_name: "",
        effect_id: id,
        file_uri: "",
        id: stableId(`${String(material.id)}:font:${id}`),
        path,
        request_id: "",
        resource_id: id,
        source_platform: 0,
        team_id: "",
        third_resource_id: "",
        title: font.name,
      },
    ],
  });
}

/** An outline's thickness for a line that had none (a share of the font size). */
const OUTLINE = 0.1;

/** An outline as CapCut keeps it in a text style. */
const outlineOf = (color: string, width: number): Obj => ({
  content: { solid: { alpha: 1, color: rgb(color) } },
  width: Math.round(width * STROKE_PER_SIZE * 1000) / 1000,
});

/** A soft dark shadow, or a glow of `color`, as CapCut keeps it in a text style. */
const shadowOf = (color: string, glow: boolean): Obj => ({
  thickness_projection_distance: 0,
  thickness_projection_angle: -45,
  diffuse: glow ? 0.25 : 0.0833,
  distance: 0,
  content: { solid: { color: rgb(color) }, render_type: "solid" },
  thickness_projection_enable: false,
  angle: 0,
  alpha: glow ? 1 : 0.8,
});

/** Every style range of a text layer's words changed by `fn`. */
function eachStyle(material: Obj, fn: (style: Obj) => void): void {
  const content = contentOf(material);
  if (!content) return;
  for (const style of (content.styles ?? []) as Obj[]) fn(style);
  material.content = JSON.stringify(content);
}

/**
 * A text layer's outline: another colour and/or thickness (a share of the font size; what is not given is kept), or
 * none ("none"). A thickness alone on a layer without an outline gives it a black one.
 */
function setOutline(
  material: Obj,
  color: string | undefined,
  width: number | undefined,
): void {
  let laid = "";
  eachStyle(material, (style) => {
    const was = (style.strokes as Obj[] | undefined)?.[0];
    if (color === "none") {
      style.strokes = [];
      return;
    }
    const keptColor = Array.isArray(was?.content?.solid?.color)
      ? (was.content.solid.color as number[])
      : null;
    const keptWidth = Number(was?.width);
    style.strokes = [
      {
        ...outlineOf(color ?? "#000000", width ?? OUTLINE),
        ...(!color && keptColor
          ? { content: { solid: { alpha: 1, color: keptColor } } }
          : {}),
        ...(width === undefined && keptWidth > 0 ? { width: keptWidth } : {}),
      },
    ];
    laid =
      color ?? (keptColor ? String(material.border_color || "") : "#000000");
  });
  material.border_color = color === "none" ? "" : laid;
}

/** A text layer glowing in a colour, or not at all ("none": no glow nor shadow). */
function setGlow(material: Obj, color: string): void {
  eachStyle(material, (style) => {
    style.shadows = color === "none" ? [] : [shadowOf(color, true)];
  });
  material.has_shadow = color !== "none";
  if (color !== "none") material.shadow_color = color;
}

/** A text layer's words in one colour (every style range, and the layer's own colour field). */
function setColor(material: Obj, color: string): void {
  const content = contentOf(material);
  if (content) {
    for (const style of (content.styles ?? []) as Obj[])
      style.fill = {
        ...(style.fill ?? {}),
        content: { render_type: "solid", solid: { color: rgb(color) } },
      };
    material.content = JSON.stringify(content);
  }
  material.text_color = color;
}

/** Text layers taken out of the cover, with their tracks when left empty. */
function dropLayers(sub: Obj, ids: Set<string>): void {
  if (!ids.size) return;
  sub.materials.texts = (sub.materials.texts as Obj[]).filter(
    (t) => !ids.has(String(t.id)),
  );
  for (const track of sub.tracks as Obj[])
    track.segments = ((track.segments ?? []) as Obj[]).filter(
      (s) => !ids.has(String(s.material_id)),
    );
  sub.tracks = (sub.tracks as Obj[]).filter(
    (t) => t.type === "video" || (t.segments as Obj[]).length,
  );
}

/**
 * A template layer's words broken into rows that fit its box, as the page lays them: the layer's size (its CapCut
 * size × scale × `k`), its font (the one picked, else its own) and letter spacing; `shrink` < 1 when a single word is
 * wider than the box (the layer's scale goes down by as much). Without fonts to measure, the words stay as typed.
 */
function wrapLayer(
  layer: { material: Obj; segment: Obj | null },
  words: string,
  k: number,
  width: number | undefined,
  x: number | undefined,
  picked: CoverFont | null | undefined,
  tools: CoverFontTools | undefined,
): { text: string; shrink: number } {
  if (!tools) return { text: words, shrink: 1 };
  const { material, segment } = layer;
  const style = ((contentOf(material)?.styles ?? []) as Obj[])[0] ?? {};
  const clip = (segment?.clip ?? {}) as Obj;
  const size =
    (Number(style.size ?? material.font_size) || 15) *
    (Number(clip.scale?.x) || 1) *
    SIZE_UNIT *
    k;
  const font: CoverFont = picked ?? {
    resourceId: String(style.font?.id ?? material.font_resource_id ?? ""),
    name: String(material.font_name ?? ""),
  };
  const at = x ?? (1 + (Number(clip.transform?.x) || 0)) / 2;
  const laid = layCoverWords(
    words,
    size,
    coverBoxWidth(undefined, at, width),
    Number(material.letter_spacing) || 0,
    (row) => tools.ems(font, row),
  );
  material.line_max_width = 1;
  return { text: laid.text, shrink: size > 0 ? laid.size / size : 1 };
}

/**
 * The template's own text layers laid as the user put them (no style): each line a layer of the one it comes from
 * (that layer itself the first time, a copy after), moved and scaled; layers no line uses taken out.
 */
function layOwnLines(
  holder: Obj,
  sub: Obj,
  layout: CoverLayoutLine[],
  tools?: CoverFontTools,
): { material: Obj; segment: Obj | null }[] {
  sub.materials ??= {};
  sub.materials.texts ??= [];
  sub.tracks ??= [];
  const own = coverTextsOf(sub);
  const ownWords = own.map(({ material }) => wordsOf(material));
  const used = new Set<number>();
  // Every line's layer first (copies made from the layers as the template has them), then each changed.
  const placed = layout.map((entry, i) => {
    const base = own[entry.from];
    if (!base) return null;
    const layer = used.has(entry.from)
      ? addLayer(sub, base, `${String(holder.id)}:own:${i}`, i)
      : base;
    used.add(entry.from);
    return layer;
  });
  const out: { material: Obj; segment: Obj | null }[] = [];
  layout.forEach((entry, i) => {
    const layer = placed[i];
    if (!layer) return;
    const words =
      typeof entry.text === "string" && entry.text.trim()
        ? entry.text
        : withCreator(ownWords[entry.from] ?? "");
    const picked = coverFontById(entry.font);
    const font = picked && coverFontFor(picked, words);
    const laid = wrapLayer(
      layer,
      words,
      entry.scale ?? 1,
      entry.width,
      entry.x,
      font,
      tools,
    );
    setWords(layer.material, laid.text);
    if (font && tools) setFont(layer.material, font, tools.path(font));
    if (entry.color) setColor(layer.material, entry.color);
    if (entry.spacing !== undefined)
      layer.material.letter_spacing = entry.spacing;
    if (entry.stroke || entry.strokeWidth)
      setOutline(layer.material, entry.stroke, entry.strokeWidth);
    if (entry.glow) setGlow(layer.material, entry.glow);
    if (layer.segment) {
      const clip = (layer.segment.clip ?? {}) as Obj;
      const k = (entry.scale ?? 1) * laid.shrink;
      layer.segment.clip = {
        ...clip,
        ...(k !== 1
          ? {
              scale: {
                x: (Number(clip.scale?.x) || 1) * k,
                y: (Number(clip.scale?.y) || 1) * k,
              },
            }
          : {}),
        transform: {
          x:
            entry.x !== undefined
              ? entry.x * 2 - 1
              : Number(clip.transform?.x) || 0,
          y:
            entry.y !== undefined
              ? 1 - entry.y * 2
              : Number(clip.transform?.y) || 0,
        },
      };
    }
    out.push(layer);
  });
  dropLayers(
    sub,
    new Set(
      own
        .filter((_, i) => !used.has(i))
        .map(({ material }) => String(material.id)),
    ),
  );
  return out;
}

/** What laying a cover style needs to know of fonts: where CapCut has the file, how wide some words are (in ems). */
export interface CoverFontTools {
  path: (font: CoverFont) => string;
  ems: (font: CoverFont, text: string) => number;
}

/** CapCut's text size the styles write (the layer's scale makes the size). */
const STYLE_SIZE = 15;
/** An outline's thickness as CapCut takes it, per share of the font size (as `draft-content.ts`). */
const STROKE_PER_SIZE = 0.75;

/** A UUID made from a seed: the same layer gets the same id in every build (so an update finds it again). */
function stableId(seed: string): string {
  const h = createHash("md5").update(seed).digest("hex").toUpperCase();
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

const rgb = (color: string): number[] => {
  const v = color.replace("#", "");
  return [0, 2, 4].map(
    (i) => Math.round((parseInt(v.slice(i, i + 2), 16) / 255) * 1000) / 1000,
  );
};

/**
 * Lays a cover style in the cover's own draft: as many text layers as the style has lines (the cover's own first,
 * then copies of its first layer, or of CapCut's own layer when it has none; layers past the style's lines removed),
 * each given the line's CapCut font, colour, outline, shadow, size (shrunk to fit) and place, and its words.
 */
/** The project's shape (width / height), from its canvas; 9:16 when it doesn't say. */
function frameRatio(draft: Obj): number {
  const w = Number(draft.canvas_config?.width);
  const h = Number(draft.canvas_config?.height);
  return w > 0 && h > 0 ? w / h : 9 / 16;
}

function applyStyle(
  holder: Obj,
  sub: Obj,
  style: CoverStyle,
  cover: TemplateCover | null | undefined,
  tools: CoverFontTools,
  ratio: number,
): { material: Obj; segment: Obj | null }[] {
  sub.materials ??= {};
  sub.materials.texts ??= [];
  sub.tracks ??= [];
  const own = coverTextsOf(sub);
  const ownWords = own.map(({ material }) => wordsOf(material));
  // The lines to lay: the style's, or as the user laid them (each with the look of the style's line it comes from).
  const lines = (
    cover?.layout ?? style.lines.map((_, i) => ({ from: i }) as CoverLayoutLine)
  ).flatMap((entry, i) => {
    // The style's lines fitted to the project's shape (drawn for 9:16).
    const base = coverStyleLines(style, ratio)[entry.from];
    if (!base) return [];
    // A creator line is signed by Sunbee's creator, never the template author's name.
    const fallback = base.creator ? null : (ownWords[entry.from] ?? null);
    const typed = cover?.layout
      ? entry.text?.trim()
        ? entry.text
        : fallback
      : (cover?.texts?.[i] ?? fallback);
    return [
      {
        line: {
          ...base,
          font: coverFontById(entry.font) ?? base.font,
          color: entry.color ?? base.color,
          spacing: entry.spacing ?? base.spacing,
          stroke:
            entry.stroke === "none"
              ? undefined
              : entry.stroke || base.stroke
                ? {
                    color: entry.stroke ?? base.stroke!.color,
                    width: entry.strokeWidth ?? base.stroke?.width ?? OUTLINE,
                  }
                : undefined,
          glow: entry.glow === "none" ? undefined : (entry.glow ?? base.glow),
          x: entry.x ?? base.x,
          y: entry.y ?? base.y,
          size: base.size * (entry.scale ?? 1),
          width: entry.width,
        },
        typed,
      },
    ];
  });
  const layers = own.filter((l) => l.segment);
  for (let i = layers.length; i < lines.length; i++)
    layers.push(
      addLayer(sub, layers[0] ?? null, `${String(holder.id)}:line:${i}`, i),
    );
  // Layers past the lines: out, with their tracks when left empty.
  dropLayers(
    sub,
    new Set(
      layers.slice(lines.length).map(({ material }) => String(material.id)),
    ),
  );
  const used = layers.slice(0, lines.length);
  used.forEach(({ material, segment }, i) => {
    const { line, typed } = lines[i];
    const words = coverLineWords(line, typed);
    // A font without Vietnamese marks gives way to its stand-in for words with marks.
    const font = coverFontFor(line.font, words);
    // The words broken into rows that fit the line's box (as the page lays them).
    const laid = layCoverWords(
      words,
      line.size,
      coverBoxWidth(line.align, line.x, line.width),
      line.spacing,
      (row) => tools.ems(font, row),
    );
    const text = laid.text;
    const size = laid.size;
    const ems = tools.ems(font, text);
    // A line anchored on an edge: CapCut places the words by their centre.
    const centre =
      line.x + anchorShift(line.align, size, ems, line.spacing, text);
    const path = tools.path(font);
    const id = font.resourceId;
    const shadowColor = line.glow ?? "#000000";
    const content = {
      styles: [
        {
          fill: {
            content: {
              render_type: "solid",
              solid: { color: rgb(line.color) },
            },
          },
          range: [0, Array.from(text).length],
          size: STYLE_SIZE,
          font: { id, path },
          bold: false,
          italic: line.italic === true,
          strokes: line.stroke
            ? [outlineOf(line.stroke.color, line.stroke.width)]
            : [],
          shadows:
            line.shadow || line.glow
              ? [shadowOf(shadowColor, Boolean(line.glow))]
              : [],
        },
      ],
      text,
    };
    Object.assign(material, {
      content: JSON.stringify(content),
      font_path: path,
      font_id: id,
      font_resource_id: id,
      font_title: font.name,
      font_name: font.name,
      font_size: STYLE_SIZE,
      text_color: line.color,
      has_shadow: Boolean(line.shadow || line.glow),
      shadow_color: shadowColor,
      border_color: line.stroke?.color ?? "",
      line_max_width: 1,
      alignment: line.align === "left" ? 0 : line.align === "right" ? 2 : 1,
      letter_spacing: line.spacing ?? 0,
      fonts: [
        {
          category_id: "preset",
          category_name: "",
          effect_id: id,
          file_uri: "",
          id: stableId(`${String(material.id)}:font`),
          path,
          request_id: "",
          resource_id: id,
          source_platform: 0,
          team_id: "",
          third_resource_id: "",
          title: font.name,
        },
      ],
    });
    if (segment) {
      const scale = (size / SIZE_UNIT / STYLE_SIZE) as number;
      segment.clip = {
        ...(segment.clip as Obj),
        alpha: 1,
        flip: { horizontal: false, vertical: false },
        rotation: line.rotation ?? 0,
        scale: { x: scale, y: scale },
        transform: { x: centre * 2 - 1, y: 1 - line.y * 2 },
      };
    }
  });
  return used;
}

/** Longest words a cover layer takes. */
const MAX_COVER_WORDS = 200;

/** A cover as sent by the page, cleaned (a file id, each layer's words or null), or null when it sets nothing. */
export function cleanCover(value: unknown): TemplateCover | null {
  if (!value || typeof value !== "object") return null;
  const c = value as Partial<TemplateCover>;
  const fileId = typeof c.fileId === "string" && c.fileId ? c.fileId : "";
  const texts = (Array.isArray(c.texts) ? c.texts : [])
    .slice(0, 20)
    .map((t) =>
      typeof t === "string" && t.trim() ? t.slice(0, MAX_COVER_WORDS) : null,
    );
  while (texts.length && texts[texts.length - 1] === null) texts.pop();
  const style = coverStyleOf(typeof c.style === "string" ? c.style : "")?.id;
  const dim =
    typeof c.dim === "number" && Number.isFinite(c.dim)
      ? coverDimOf({ dim: c.dim })
      : undefined;
  const layout = cleanCoverLayout(c.layout);
  if (!fileId && !texts.length && !style && dim === undefined && !layout)
    return null;
  return {
    ...(fileId ? { fileId } : {}),
    ...(texts.length ? { texts } : {}),
    ...(style ? { style } : {}),
    ...(dim !== undefined ? { dim } : {}),
    ...(layout ? { layout } : {}),
  };
}
