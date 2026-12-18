/**
 * The drawing styles of a code video (plan 2026-12-08-code-video-c): every style of the 83-style painter
 * (`server/modules/code-video/painter/`, cloveric/claude-drawing-skill), grouped by look into 8 families for the picker.
 * A style is `enabled` only once it has painted a Sunbee scene with Vietnamese words well (a style trial, plan D7).
 */

import type { VideoFormat } from "./video-format.js";

export type CodeStyleFamily =
  | "cartoon"
  | "storybook"
  | "flat"
  | "paint"
  | "hand"
  | "craft"
  | "retro"
  | "screen";

/** The picker's tabs, in order. */
export const CODE_STYLE_FAMILIES: readonly CodeStyleFamily[] = [
  "cartoon",
  "storybook",
  "flat",
  "paint",
  "hand",
  "craft",
  "retro",
  "screen",
];

export interface CodeStyle {
  id: string;
  family: CodeStyleFamily;
  /** The painter module's file stem (`painter/<painter>.py`); empty for a style another engine films. */
  painter: string;
  /** Set when the style is filmed by its own engine instead of the painter: pop-up paper (skill `papercraft`); chibi pixel (drawn by hand in a 1 px scene, no film engine yet). */
  engine?: "papercraft" | "pixelchibi";
  /**
   * Which copy of the paper skill draws it: 1 (absent) = `.claude/skills/papercraft` (0.7.0, house rules after it);
   * 2 = `.claude/skills/papercraft-v2` (0.8.0 whole, the picture by the skill alone). The sound is Sunbee's in both: v2 was
   * merged into "Giấy pop-up" as its update (the user, 18/12/2026: "gộp 2 cái làm 1, coi v2 là update vào v1").
   */
  paperEdition?: 2;
  /**
   * The style's example as the picker shows it: `<preview>.webp` (the finished picture) and `<preview>.mp4` (it being
   * drawn), made by `scripts/setup-code-video.ts` in `data/code-video/style-previews/`.
   */
  preview: string;
  enabled: boolean;
}

export const CODE_STYLES: readonly CodeStyle[] = [
  {
    id: "cartoon",
    family: "cartoon",
    painter: "cartoon",
    preview: "drawing_cartoon_toaster",
    enabled: true,
  },
  {
    id: "anime",
    family: "cartoon",
    painter: "anime",
    preview: "drawing_anime_summer",
    enabled: false,
  },
  {
    id: "comic",
    family: "cartoon",
    painter: "comic",
    preview: "drawing_comic_rocket",
    enabled: false,
  },
  {
    id: "rubberhose",
    family: "cartoon",
    painter: "rubberhose",
    preview: "drawing_rubberhose_morning",
    enabled: false,
  },
  {
    id: "popart",
    family: "cartoon",
    painter: "popart",
    preview: "drawing_popart_cat_moods",
    enabled: false,
  },
  {
    id: "spotillo",
    family: "cartoon",
    painter: "spotillo",
    preview: "drawing_spotillo_rainy_saturday",
    enabled: false,
  },
  {
    id: "sticker",
    family: "cartoon",
    painter: "sticker",
    preview: "drawing_sticker_market",
    enabled: false,
  },
  {
    id: "storybook",
    family: "storybook",
    painter: "storybook",
    preview: "drawing_storybook_acorn",
    enabled: true,
  },
  {
    id: "twilight",
    family: "storybook",
    painter: "twilight",
    preview: "drawing_twilight_paper_kite",
    enabled: false,
  },
  {
    id: "grainbook",
    family: "storybook",
    painter: "grainbook",
    preview: "drawing_grainbook_duck_pond",
    enabled: false,
  },
  {
    id: "pencilbook",
    family: "storybook",
    painter: "pencilbook",
    preview: "drawing_pencilbook_tortoise_crossing",
    enabled: false,
  },
  {
    id: "bluebook",
    family: "storybook",
    painter: "bluebook",
    preview: "drawing_bluebook_shared_umbrella",
    enabled: false,
  },
  {
    id: "colortown",
    family: "storybook",
    painter: "colortown",
    preview: "drawing_colortown_festival_steps_wide",
    enabled: false,
  },
  {
    id: "dreamhills",
    family: "storybook",
    painter: "dreamhills",
    preview: "drawing_dreamhills_long_walk",
    enabled: false,
  },
  {
    id: "sunlitgreen",
    family: "storybook",
    painter: "sunlitgreen",
    preview: "drawing_sunlitgreen_stream_steps",
    enabled: false,
  },
  {
    id: "pastelvignette",
    family: "storybook",
    painter: "pastelvignette",
    preview: "drawing_pastelvignette_marmalade_scarf",
    enabled: false,
  },
  {
    id: "poetichalloween",
    family: "storybook",
    painter: "poetichalloween",
    preview: "drawing_poetichalloween_ghost_jar",
    enabled: false,
  },
  {
    id: "crayon",
    family: "storybook",
    painter: "crayon",
    preview: "drawing_crayon_picnic",
    enabled: false,
  },
  {
    id: "flatvector",
    family: "flat",
    painter: "flatvector",
    preview: "drawing_flatvector_night_camp",
    enabled: false,
  },
  {
    id: "isometric",
    family: "flat",
    painter: "isometric",
    preview: "drawing_isometric_weather_island",
    enabled: false,
  },
  {
    id: "bauhaus",
    family: "flat",
    painter: "bauhaus",
    preview: "drawing_bauhaus_form_colour",
    enabled: false,
  },
  {
    id: "lowpoly",
    family: "flat",
    painter: "lowpoly",
    preview: "drawing_lowpoly_canyon",
    enabled: false,
  },
  {
    id: "soft3d",
    family: "flat",
    painter: "soft3d",
    preview: "drawing_soft3d_rise",
    enabled: false,
  },
  {
    id: "aurora",
    family: "flat",
    painter: "aurora",
    preview: "drawing_aurora_morning",
    enabled: false,
  },
  {
    id: "morph",
    family: "flat",
    painter: "morph",
    preview: "drawing_morph_water_cycle",
    enabled: false,
  },
  {
    id: "constructivism",
    family: "flat",
    painter: "constructivism",
    preview: "drawing_constructivism_radio",
    enabled: false,
  },
  {
    id: "letterpress",
    family: "flat",
    painter: "letterpress",
    preview: "drawing_letterpress_circus",
    enabled: false,
  },
  {
    id: "artdeco",
    family: "flat",
    painter: "artdeco",
    preview: "drawing_artdeco_express",
    enabled: false,
  },
  {
    id: "stencil",
    family: "flat",
    painter: "stencil",
    preview: "drawing_stencil_kite",
    enabled: false,
  },
  {
    id: "synthwave",
    family: "flat",
    painter: "synthwave",
    preview: "drawing_synthwave_coastline",
    enabled: false,
  },
  {
    id: "watercolor",
    family: "paint",
    painter: "watercolor",
    preview: "drawing_watercolor_autumn",
    enabled: false,
  },
  {
    id: "oilpaint",
    family: "paint",
    painter: "oilpaint",
    preview: "drawing_oil_wheatfield",
    enabled: false,
  },
  {
    id: "gouache",
    family: "paint",
    painter: "gouache",
    preview: "drawing_gouache_rainy_day",
    enabled: false,
  },
  {
    id: "oilpastel",
    family: "paint",
    painter: "oilpastel",
    preview: "drawing_oilpastel_warm_cup",
    enabled: false,
  },
  {
    id: "inkpaint",
    family: "paint",
    painter: "inkpaint",
    preview: "drawing_bawansiqian",
    enabled: false,
  },
  {
    id: "penwash",
    family: "paint",
    painter: "penwash",
    preview: "drawing_penwash_neighbours",
    enabled: false,
  },
  {
    id: "drybrush",
    family: "paint",
    painter: "drybrush",
    preview: "drawing_drybrush_noodle_counter",
    enabled: false,
  },
  {
    id: "jiangnan",
    family: "paint",
    painter: "jiangnan",
    preview: "drawing_jiangnan_spring_water",
    enabled: false,
  },
  {
    id: "ukiyoe",
    family: "paint",
    painter: "ukiyoe",
    preview: "drawing_ukiyoe_fuji",
    enabled: false,
  },
  {
    id: "nocturne",
    family: "paint",
    painter: "nocturne",
    preview: "drawing_nocturne_lava_sea",
    enabled: false,
  },
  {
    id: "lineart",
    family: "hand",
    painter: "lineart",
    preview: "drawing_lineart_paper_plane",
    enabled: false,
  },
  {
    id: "graphite",
    family: "hand",
    painter: "graphite",
    preview: "drawing_graphite_bicycle",
    enabled: false,
  },
  {
    id: "ballpoint",
    family: "hand",
    painter: "ballpoint",
    preview: "drawing_ballpoint_board_game",
    enabled: false,
  },
  {
    id: "sketchbook",
    family: "hand",
    painter: "sketchbook",
    preview: "drawing_sketchbook_kite_day",
    enabled: false,
  },
  {
    id: "editorial",
    family: "hand",
    painter: "editorial",
    preview: "drawing_editorial_ideas",
    enabled: false,
  },
  {
    id: "colorpencil",
    family: "hand",
    painter: "colorpencil",
    preview: "drawing_colorpencil_dessert",
    enabled: false,
  },
  {
    id: "chalk",
    family: "hand",
    painter: "chalk",
    preview: "drawing_chalk_lesson",
    enabled: false,
  },
  {
    id: "codex",
    family: "hand",
    painter: "codex",
    preview: "drawing_codex_ornithopter",
    enabled: false,
  },
  {
    id: "notebook",
    family: "hand",
    painter: "notebook",
    preview: "drawing_notebook_brewing",
    enabled: false,
  },
  {
    id: "blueprint",
    family: "hand",
    painter: "blueprint",
    preview: "drawing_blueprint_lighthouse",
    enabled: false,
  },
  {
    id: "papercraft",
    family: "craft",
    painter: "",
    engine: "papercraft",
    paperEdition: 2,
    // The skill's own gallery clip "The Library Below the Tide" (assets/gallery/motion/atlas), cut to 16:9 (18/12/2026).
    preview: "papercraft2",
    enabled: true,
  },
  {
    id: "papercut",
    family: "craft",
    painter: "papercut",
    preview: "drawing_papercut_balloons",
    enabled: false,
  },
  {
    id: "clay",
    family: "craft",
    painter: "clay",
    preview: "drawing_clay_lighthouse",
    enabled: false,
  },
  {
    id: "stitch",
    family: "craft",
    painter: "stitch",
    preview: "drawing_stitch_sampler",
    enabled: false,
  },
  {
    id: "perler",
    family: "craft",
    painter: "perler",
    preview: "drawing_perler_strawberry_coaster",
    enabled: false,
  },
  {
    id: "patch",
    family: "craft",
    painter: "patch",
    preview: "drawing_patch_camping",
    enabled: false,
  },
  {
    id: "mosaic",
    family: "craft",
    painter: "mosaic",
    preview: "drawing_mosaic_harbor",
    enabled: false,
  },
  {
    id: "stainedglass",
    family: "craft",
    painter: "stainedglass",
    preview: "drawing_stainedglass_seasons",
    enabled: false,
  },
  {
    id: "delft",
    family: "craft",
    painter: "delft",
    preview: "drawing_delft_canal",
    enabled: false,
  },
  {
    id: "shadowpuppet",
    family: "craft",
    painter: "shadowpuppet",
    preview: "drawing_shadowpuppet_cuju",
    enabled: false,
  },
  {
    id: "silhouette",
    family: "craft",
    painter: "silhouette",
    preview: "drawing_silhouette_family",
    enabled: false,
  },
  {
    id: "linocut",
    family: "craft",
    painter: "linocut",
    preview: "drawing_linocut_snowy_village",
    enabled: false,
  },
  {
    id: "cyanotype",
    family: "craft",
    painter: "cyanotype",
    preview: "drawing_cyanotype_botanicals",
    enabled: false,
  },
  {
    id: "cave",
    family: "retro",
    painter: "cave",
    preview: "drawing_cave_hunt",
    enabled: false,
  },
  {
    id: "petroglyph",
    family: "retro",
    painter: "petroglyph",
    preview: "drawing_petroglyph_migration",
    enabled: false,
  },
  {
    id: "tomb",
    family: "retro",
    painter: "tomb",
    preview: "drawing_tomb_harvest",
    enabled: false,
  },
  {
    id: "blackfigure",
    family: "retro",
    painter: "blackfigure",
    preview: "drawing_blackfigure_games",
    enabled: false,
  },
  {
    id: "illuminated",
    family: "retro",
    painter: "illuminated",
    preview: "drawing_illuminated_starchart",
    enabled: false,
  },
  {
    id: "newscollage",
    family: "retro",
    painter: "newscollage",
    preview: "drawing_newscollage_curiosity",
    enabled: false,
  },
  {
    id: "macpaint",
    family: "retro",
    painter: "macpaint",
    preview: "drawing_macpaint_garden",
    enabled: false,
  },
  {
    id: "pixelart",
    family: "retro",
    painter: "pixelart",
    preview: "drawing_pixel_rainy_cafe",
    enabled: true,
  },
  {
    id: "pixelchibi",
    family: "retro",
    painter: "",
    engine: "pixelchibi",
    preview: "pixelchibi",
    enabled: false,
  },
  {
    id: "vhs",
    family: "retro",
    painter: "vhs",
    preview: "drawing_vhs_birthday",
    enabled: false,
  },
  {
    id: "crt",
    family: "retro",
    painter: "crt",
    preview: "drawing_crt_weather",
    enabled: false,
  },
  {
    id: "lineprinter",
    family: "retro",
    painter: "lineprinter",
    preview: "drawing_lineprinter_launch",
    enabled: false,
  },
  {
    id: "panel",
    family: "screen",
    painter: "panel",
    preview: "drawing_panel_radio",
    enabled: false,
  },
  {
    id: "pastelui",
    family: "screen",
    painter: "pastelui",
    preview: "drawing_pastelui_packing",
    enabled: false,
  },
  {
    id: "obsidianui",
    family: "screen",
    painter: "obsidianui",
    preview: "drawing_obsidianui_reading_notes",
    enabled: false,
  },
  {
    id: "canvasboard",
    family: "screen",
    painter: "canvasboard",
    preview: "drawing_canvasboard_moving_plan",
    enabled: false,
  },
  {
    id: "flexoki",
    family: "screen",
    painter: "flexoki",
    preview: "drawing_flexoki_pour_over",
    enabled: false,
  },
  {
    id: "grading",
    family: "screen",
    painter: "grading",
    preview: "drawing_grading_math_quiz",
    enabled: false,
  },
  {
    id: "overlay",
    family: "screen",
    painter: "overlay",
    preview: "drawing_overlay_city_map",
    enabled: false,
  },
  {
    id: "thermal",
    family: "screen",
    painter: "thermal",
    preview: "drawing_thermal_kitchen",
    enabled: false,
  },
  {
    id: "xray",
    family: "screen",
    painter: "xray",
    preview: "drawing_xray_luggage",
    enabled: false,
  },
  {
    id: "cyberpunk",
    family: "screen",
    painter: "cyberpunk",
    preview: "drawing_cyberpunk_neon_street",
    enabled: false,
  },
];

export const DEFAULT_CODE_STYLE = "cartoon";

const BY_ID = new Map(CODE_STYLES.map((s) => [s.id, s]));

export function isCodeStyle(id: unknown): id is string {
  return typeof id === "string" && BY_ID.has(id);
}

/** Styles that were merged into another: a video saved with the old id is drawn in the new one. */
const MERGED_STYLES: Record<string, string> = { papercraft2: "papercraft" };

/** The style of that id; an unknown one (an old row, an import) is the default. */
export function codeStyleOf(id: unknown): CodeStyle {
  return (
    (isCodeStyle(id) ? BY_ID.get(id) : typeof id === "string" && MERGED_STYLES[id] ? BY_ID.get(MERGED_STYLES[id]!) : undefined) ??
    BY_ID.get(DEFAULT_CODE_STYLE)!
  );
}

/** A code video drawn in this style is filmed in pop-up paper (step "Giấy pop-up"). */
export const isPaperStyle = (id: unknown): boolean => codeStyleOf(id).engine === "papercraft";

/** Which copy of the paper skill films a style (see `CodeStyle.paperEdition`). */
export type PaperEdition = 1 | 2;
export const paperEditionOf = (id: unknown): PaperEdition => codeStyleOf(id).paperEdition ?? 1;

/** The preview files a style may be shown with (the only names the previews route serves). */
export const CODE_STYLE_PREVIEW_FILES: ReadonlySet<string> = new Set(
  CODE_STYLES.flatMap((s) => [`${s.preview}.webp`, `${s.preview}.mp4`]),
);

/** Why this style can't be set on a video of that format (null: it can). */
export function codeStyleProblem(videoFormat: VideoFormat, id: unknown): string | null {
  if (videoFormat !== "code") return "Phong cách vẽ chỉ video vẽ bằng code mới có.";
  if (!isCodeStyle(id)) return "Không có phong cách vẽ này.";
  if (!codeStyleOf(id).enabled) return "Phong cách này chưa dùng được (chưa thử với cảnh tiếng Việt).";
  return null;
}

/** A code video drawn in "Hoạt hình": drawn scene by scene by the kit of hand-written drawing code (`cartoon/`), step 2 "Thế giới". */
export const isCartoonStyle = (id: unknown): boolean => codeStyleOf(id).id === "cartoon";
