/**
 * Ready-made text styles for a CapCut project's cover (4/12/2026, the user: "ready-made text styles for the cover —
 * CapCut's text — with Vietnamese"). Each style is real CapCut text laid in the cover's own draft: a CapCut library font
 * (downloaded by CapCut by its id) that writes every Vietnamese letter — only fonts checked to have them
 * (`vietnameseFonts()`), colour, outline, shadow, size and place. The words stay editable in CapCut ("Ảnh bìa").
 */

import {
  CAPCUT_COVER_FONTS,
  CAPCUT_COVER_STYLES,
} from "./cover-capcut-styles.js";

/** A CapCut library font (its resource id and file name): one that writes Vietnamese, or one with a stand-in. */
export interface CoverFont {
  resourceId: string;
  name: string;
  /**
   * A font without Vietnamese marks, kept for its look (4/12/2026, the user: "a handwritten font like this" — CapCut's
   * thin signature scripts have no Vietnamese): words with any letter beyond plain Latin are written in this font
   * instead (its resource id: a Vietnamese font of the same look). See `coverFontFor`.
   */
  standIn?: string;
}

/** CapCut's thin handwritten fonts that write Vietnamese: the stand-ins of those that don't. */
const CARATTERE = "7277869798401249851";
const PINYON = "7268120993225249335";

/** The fonts Sunbee's own styles use. */
const OWN_FONTS = {
  playfair: { resourceId: "7314592810684912130", name: "PlayfairDisplay-Bold" },
  pacifico: { resourceId: "7312374088477970945", name: "Pacifico-Regular" },
  kanitBlack: { resourceId: "7341281166273548801", name: "Kanit-Black" },
  kanit: { resourceId: "7341281459799331330", name: "Kanit-Regular" },
  robotoCn: { resourceId: "7316424848622752257", name: "Roboto-BlkCn" },
  interBlack: { resourceId: "7314592567717270018", name: "Inter-Black" },
  coiny: { resourceId: "7203293403990200834", name: "Coiny-Regular" },
  grandstander: {
    resourceId: "7277873129915945509",
    name: "Grandstander-Regular",
  },
  oldStandard: {
    resourceId: "7277874282493907512",
    name: "OldStandardTT-Regular",
  },
  sansita: {
    resourceId: "7314592065168347650",
    name: "SansitaSwashed-Regular",
  },
  bungee: { resourceId: "7314592672792973826", name: "Bungee-Regular" },
  exo: { resourceId: "7003588519440421413", name: "Exo" },
  heptaBold: { resourceId: "7277873528643260988", name: "HeptaSlab-ExtraBold" },
  heptaLight: { resourceId: "7277873865001275964", name: "HeptaSlab-Light" },
  nunito: { resourceId: "6807743644842332685", name: "Nunito" },
  cabin: { resourceId: "7314592369867756034", name: "Cabin-Rg" },
  // Open-licence (Google) families CapCut offers in its library, seen in CapCut PC's download cache, checked to write
  // every Vietnamese letter.
  montserrat: { resourceId: "7415664293070343429", name: "Montserrat-Bold" },
  oswald: { resourceId: "7182504807289065985", name: "Oswald-Bold" },
  oswaldLight: { resourceId: "7200440244317983233", name: "Oswald-ExtraLight" },
  openSans: { resourceId: "7148700152578970113", name: "OpenSans-Semibold" },
  workSans: { resourceId: "7242301481699775032", name: "WorkSans-Regular" },
  publicSansItalic: {
    resourceId: "7152810955380888065",
    name: "PublicSans-Italic",
  },
  unboundedLight: {
    resourceId: "7181739152314995201",
    name: "Unbounded-ExtraLight",
  },
  lalezar: { resourceId: "7481213951150181687", name: "Lalezar-Regular" },
  fahkwang: { resourceId: "7529379707402456321", name: "Fahkwang-Bold" },
  georama: {
    resourceId: "7533524606322347280",
    name: "GeoramaExpanded-Regular",
  },
  mplus: { resourceId: "6841481374243754510", name: "MPLUS1p-ExtraBold" },
  // CapCut's thin signature scripts (no Vietnamese marks: words with marks take the stand-in).
  letter: { resourceId: "6740438320989344263", name: "Letter", standIn: CARATTERE },
  constane: {
    resourceId: "7306445369091559938",
    name: "Constane",
    standIn: PINYON,
  },
  thesignature: {
    resourceId: "7215557092990521857",
    name: "Thesignature",
    standIn: PINYON,
  },
  northwell: {
    resourceId: "7265943111363203585",
    name: "NorthwellClean",
    standIn: PINYON,
  },
  parisienne: {
    resourceId: "7239229422367150652",
    name: "Parisienne-Regular",
    standIn: CARATTERE,
  },
} satisfies Record<string, CoverFont>;

/** Every cover font: Sunbee's own and those of the covers learned from CapCut (`cover-capcut-styles.ts`), each once. */
export const COVER_FONTS: Record<string, CoverFont> = {
  ...OWN_FONTS,
  ...Object.fromEntries(
    Object.entries(CAPCUT_COVER_FONTS)
      .filter(
        ([, f]) =>
          !Object.values(OWN_FONTS).some(
            (o: CoverFont) => o.resourceId === f.resourceId,
          ),
      )
      .map(([key, f]) => [`cc_${key}`, f]),
  ),
};

/** A cover font by its CapCut resource id, or null. */
export const coverFontById = (id: string | undefined): CoverFont | null =>
  (id &&
    Object.values(COVER_FONTS).find((f: CoverFont) => f.resourceId === id)) ||
  null;

/** Words a font without Vietnamese marks can write as they are: plain Latin letters, digits, signs, line breaks. */
const PLAIN_LATIN = /^[\x20-\x7e\n]*$/;

/** The font these words are written in: the font, or its stand-in when they have a letter it lacks. */
export function coverFontFor(font: CoverFont, text: string): CoverFont {
  if (!font.standIn || PLAIN_LATIN.test(text)) return font;
  return coverFontById(font.standIn) ?? font;
}

/** A font's name as people read it ("PlayfairDisplay-Bold" → "Playfair Display Bold"). */
export const coverFontLabel = (font: CoverFont): string =>
  font.name
    .replace(/[-_]/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();

/** One line of a cover style. */
export interface CoverStyleLine {
  font: CoverFont;
  /** Font size as a share of the frame's width (shrunk when the words would not fit in 90% of it). */
  size: number;
  /** The line's centre: 0–1 from the left / top. */
  x: number;
  y: number;
  /** "#rrggbb". */
  color: string;
  italic?: boolean;
  /** Written in capitals. */
  upper?: boolean;
  /** An outline: its colour and thickness (a share of the font size). */
  stroke?: { color: string; width: number };
  /** A soft dark shadow (or a glow of `glow`'s colour). */
  shadow?: boolean;
  glow?: string;
  rotation?: number;
  /** Space between letters, in ems (CapCut's `letter_spacing`; its panel shows 20× this). */
  spacing?: number;
  /** Lined up on the left / right: `x` is then the words' left / right edge (as CapCut anchors such a text, so short
   * and long words start at the same place); absent = centred on `x`. */
  align?: "left" | "right";
  /** Its box's width, a share of the frame's width: words past it go to the next row (`layCoverWords`); absent = as
   * wide as fits from `x` (`coverBoxWidth`). */
  width?: number;
  /** The creator's credit: always signed {@link COVER_CREATOR} unless the user types other words (never the template
   * author's name). */
  creator?: boolean;
  /** Words shown until the user types theirs (when the template's cover has no line here). */
  sample: string;
}

/** A style's design family (never its words): Sunbee's own, or the look of a cover learned from CapCut — the font
 * of its main line and its effects. */
export type CoverStyleGroup =
  "sunbee" | "minimal" | "bold" | "elegant" | "script" | "sporty" | "neon";

export const COVER_STYLE_GROUPS: CoverStyleGroup[] = [
  "sunbee",
  "minimal",
  "bold",
  "elegant",
  "script",
  "sporty",
  "neon",
];

export interface CoverStyle {
  id: string;
  lines: CoverStyleLine[];
  /** Absent = Sunbee's own. */
  group?: CoverStyleGroup;
  /** Its name as shown (the learned covers': their words); absent = the `styleNames` message. */
  label?: string;
}

const F = OWN_FONTS;

/** Who signs the covers (4/12/2026, the user: "the creator is fixed: Công Tiến"). */
export const COVER_CREATOR = "Công Tiến";

/** A creator credit signed {@link COVER_CREATOR} ("Creator Phúc Chiến" → "Creator Công Tiến", "by X" → "by Công Tiến");
 * other words as they are. */
export function withCreator(text: string): string {
  const m =
    /^(\s*(?:creator|edit(?:ed)?\s+by|editor|by)[\s\-~:·|–—]+)\S.*$/iu.exec(
      text,
    );
  return m ? `${m[1]}${COVER_CREATOR}` : text;
}

const OWN_STYLES: CoverStyle[] = [
  {
    // As the user's example: a big serif title in capitals, a handwritten line crossing it.
    id: "magazine",
    lines: [
      {
        font: F.playfair,
        size: 0.13,
        x: 0.5,
        y: 0.56,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Nhạc cực cuốn",
      },
      {
        font: F.pacifico,
        size: 0.085,
        x: 0.56,
        y: 0.645,
        color: "#ffffff",
        shadow: true,
        rotation: -4,
        sample: "2 pics",
      },
    ],
  },
  {
    id: "bottom",
    lines: [
      {
        font: F.kanitBlack,
        size: 0.11,
        x: 0.5,
        y: 0.79,
        color: "#ffffff",
        upper: true,
        stroke: { color: "#000000", width: 0.08 },
        sample: "Một ngày đẹp trời",
      },
      {
        font: F.kanit,
        size: 0.05,
        x: 0.5,
        y: 0.86,
        color: "#ffffff",
        shadow: true,
        sample: "Lưu lại kỷ niệm",
      },
    ],
  },
  {
    id: "top",
    lines: [
      {
        font: F.robotoCn,
        size: 0.13,
        x: 0.5,
        y: 0.13,
        color: "#ffe14d",
        upper: true,
        stroke: { color: "#000000", width: 0.1 },
        sample: "Xem hết nhé",
      },
      {
        font: F.interBlack,
        size: 0.05,
        x: 0.5,
        y: 0.2,
        color: "#ffffff",
        stroke: { color: "#000000", width: 0.12 },
        sample: "Đừng lướt qua",
      },
    ],
  },
  {
    id: "cute",
    lines: [
      {
        font: F.coiny,
        size: 0.12,
        x: 0.5,
        y: 0.5,
        color: "#ff8fb1",
        stroke: { color: "#ffffff", width: 0.12 },
        sample: "Dễ thương ghê",
      },
      {
        font: F.grandstander,
        size: 0.06,
        x: 0.5,
        y: 0.58,
        color: "#ffffff",
        stroke: { color: "#ff6f9c", width: 0.1 },
        sample: "cùng đi chơi nào",
      },
    ],
  },
  {
    id: "elegant",
    lines: [
      {
        font: F.oldStandard,
        size: 0.1,
        x: 0.5,
        y: 0.44,
        color: "#ffffff",
        italic: true,
        shadow: true,
        sample: "Mùa thu Hà Nội",
      },
      {
        font: F.sansita,
        size: 0.065,
        x: 0.5,
        y: 0.52,
        color: "#f5e6c8",
        shadow: true,
        sample: "nhẹ nhàng, êm đềm",
      },
    ],
  },
  {
    id: "neon",
    lines: [
      {
        font: F.bungee,
        size: 0.1,
        x: 0.5,
        y: 0.5,
        color: "#e9fdff",
        glow: "#28e0ff",
        upper: true,
        sample: "Quẩy lên",
      },
      {
        font: F.exo,
        size: 0.055,
        x: 0.5,
        y: 0.575,
        color: "#ffffff",
        glow: "#ff3df0",
        sample: "nhạc cực chill",
      },
    ],
  },
  {
    id: "slab",
    lines: [
      {
        font: F.heptaBold,
        size: 0.115,
        x: 0.5,
        y: 0.7,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Hành trình mới",
      },
      {
        font: F.heptaLight,
        size: 0.055,
        x: 0.5,
        y: 0.77,
        color: "#ffffff",
        shadow: true,
        sample: "Tập 1 · Đà Lạt",
      },
    ],
  },
  {
    // A newspaper headline: tall condensed capitals at the top, a yellow strap under.
    id: "headline",
    lines: [
      {
        font: F.oswald,
        size: 0.13,
        x: 0.5,
        y: 0.14,
        color: "#ffffff",
        upper: true,
        stroke: { color: "#000000", width: 0.08 },
        sample: "Tin nóng hôm nay",
      },
      {
        font: F.openSans,
        size: 0.05,
        x: 0.5,
        y: 0.215,
        color: "#ffd400",
        stroke: { color: "#000000", width: 0.12 },
        sample: "Cập nhật mới nhất",
      },
    ],
  },
  {
    id: "viral",
    lines: [
      {
        font: F.kanitBlack,
        size: 0.15,
        x: 0.5,
        y: 0.44,
        color: "#ffe600",
        upper: true,
        rotation: -3,
        stroke: { color: "#000000", width: 0.12 },
        sample: "Không thể tin nổi",
      },
      {
        font: F.robotoCn,
        size: 0.07,
        x: 0.5,
        y: 0.53,
        color: "#ffffff",
        upper: true,
        rotation: -3,
        stroke: { color: "#000000", width: 0.12 },
        sample: "Xem đến cuối",
      },
    ],
  },
  {
    id: "sale",
    lines: [
      {
        font: F.kanitBlack,
        size: 0.16,
        x: 0.5,
        y: 0.4,
        color: "#ff2d2d",
        upper: true,
        stroke: { color: "#ffffff", width: 0.1 },
        sample: "Giảm 50%",
      },
      {
        font: F.interBlack,
        size: 0.06,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        upper: true,
        stroke: { color: "#ff2d2d", width: 0.12 },
        sample: "Chỉ hôm nay",
      },
    ],
  },
  {
    id: "minimal",
    lines: [
      {
        font: F.montserrat,
        size: 0.08,
        x: 0.5,
        y: 0.5,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Một chút bình yên",
      },
      {
        font: F.workSans,
        size: 0.042,
        x: 0.5,
        y: 0.55,
        color: "#ffffff",
        shadow: true,
        sample: "ghi lại ngày thường",
      },
    ],
  },
  {
    id: "luxury",
    lines: [
      {
        font: F.unboundedLight,
        size: 0.075,
        x: 0.5,
        y: 0.46,
        color: "#f4e2b8",
        upper: true,
        shadow: true,
        sample: "Bộ sưu tập mới",
      },
      {
        font: F.oldStandard,
        size: 0.06,
        x: 0.5,
        y: 0.53,
        color: "#ffffff",
        italic: true,
        shadow: true,
        sample: "thu đông 2026",
      },
    ],
  },
  {
    id: "quote",
    lines: [
      {
        font: F.oldStandard,
        size: 0.075,
        x: 0.5,
        y: 0.46,
        color: "#ffffff",
        italic: true,
        shadow: true,
        sample: "“Sống chậm lại một chút”",
      },
      {
        font: F.publicSansItalic,
        size: 0.04,
        x: 0.5,
        y: 0.53,
        color: "#e6e6e6",
        shadow: true,
        sample: "— ghi chú cuối tuần",
      },
    ],
  },
  {
    id: "vlog",
    lines: [
      {
        font: F.pacifico,
        size: 0.12,
        x: 0.5,
        y: 0.13,
        color: "#ffffff",
        rotation: -5,
        shadow: true,
        sample: "Vlog cuối tuần",
      },
      {
        font: F.workSans,
        size: 0.045,
        x: 0.5,
        y: 0.205,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Một ngày của tôi",
      },
    ],
  },
  {
    id: "travel",
    lines: [
      {
        font: F.pacifico,
        size: 0.075,
        x: 0.5,
        y: 0.74,
        color: "#ffd166",
        rotation: -6,
        shadow: true,
        sample: "Chuyến đi",
      },
      {
        font: F.fahkwang,
        size: 0.11,
        x: 0.5,
        y: 0.81,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Đà Lạt mộng mơ",
      },
    ],
  },
  {
    id: "food",
    lines: [
      {
        font: F.coiny,
        size: 0.12,
        x: 0.5,
        y: 0.18,
        color: "#ffb703",
        stroke: { color: "#6a2c00", width: 0.12 },
        sample: "Ngon bá cháy",
      },
      {
        font: F.nunito,
        size: 0.055,
        x: 0.5,
        y: 0.255,
        color: "#ffffff",
        italic: true,
        stroke: { color: "#6a2c00", width: 0.12 },
        sample: "Ăn là ghiền",
      },
    ],
  },
  {
    id: "retro",
    lines: [
      {
        font: F.lalezar,
        size: 0.14,
        x: 0.5,
        y: 0.42,
        color: "#ffcc33",
        rotation: -3,
        stroke: { color: "#7a2e00", width: 0.1 },
        sample: "Nhạc xưa",
      },
      {
        font: F.bungee,
        size: 0.05,
        x: 0.5,
        y: 0.5,
        color: "#ffffff",
        rotation: -3,
        stroke: { color: "#7a2e00", width: 0.12 },
        sample: "Thập niên 90",
      },
    ],
  },
  {
    id: "game",
    lines: [
      {
        font: F.mplus,
        size: 0.11,
        x: 0.5,
        y: 0.45,
        color: "#eaffea",
        glow: "#2bff88",
        upper: true,
        sample: "Thắng rồi",
      },
      {
        font: F.exo,
        size: 0.05,
        x: 0.5,
        y: 0.525,
        color: "#ffffff",
        glow: "#2b9bff",
        sample: "pha xử lý đỉnh cao",
      },
    ],
  },
  {
    id: "pastel",
    lines: [
      {
        font: F.grandstander,
        size: 0.11,
        x: 0.5,
        y: 0.47,
        color: "#a0e7ff",
        stroke: { color: "#ffffff", width: 0.12 },
        sample: "Ngày vui vẻ",
      },
      {
        font: F.cabin,
        size: 0.05,
        x: 0.5,
        y: 0.545,
        color: "#ffffff",
        stroke: { color: "#ff9ec4", width: 0.14 },
        sample: "cùng bạn thân",
      },
    ],
  },
  {
    id: "mystery",
    lines: [
      {
        font: F.oswaldLight,
        size: 0.1,
        x: 0.5,
        y: 0.47,
        color: "#f0f0f0",
        upper: true,
        glow: "#ff2a2a",
        sample: "Bí ẩn chưa lời giải",
      },
      {
        font: F.oldStandard,
        size: 0.05,
        x: 0.5,
        y: 0.545,
        color: "#cfcfcf",
        italic: true,
        shadow: true,
        sample: "chuyện có thật",
      },
    ],
  },
  {
    id: "story",
    lines: [
      {
        font: F.georama,
        size: 0.065,
        x: 0.5,
        y: 0.47,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Chuyện tình mình",
      },
      {
        font: F.sansita,
        size: 0.06,
        x: 0.5,
        y: 0.54,
        color: "#ffd6e0",
        shadow: true,
        sample: "kể bạn nghe nhé",
      },
    ],
  },
  // After CapCut's remix templates (4/12/2026, the user's examples "MAU CUC CUON / 2 pics", "VẠN VẬT THAY ĐỔI VẬT
  // CHẤT / Creator", "HƯ KHÔNG REMIX"): small white words in the middle with a soft white glow, a handwritten
  // signature under them, sometimes a thin spaced line of lyrics.
  {
    id: "remix",
    lines: [
      {
        font: F.coiny,
        size: 0.1,
        x: 0.5,
        y: 0.52,
        color: "#ffffff",
        upper: true,
        shadow: true,
        sample: "Nhạc cực cuốn",
      },
      {
        font: F.letter,
        size: 0.045,
        x: 0.5,
        y: 0.565,
        color: "#ffffff",
        glow: "#ffffff",
        sample: "2 pics",
      },
    ],
  },
  {
    id: "lyric",
    lines: [
      {
        font: F.oswald,
        size: 0.075,
        x: 0.5,
        y: 0.46,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#ffffff",
        sample: "Vạn vật thay đổi",
      },
      {
        font: F.letter,
        size: 0.045,
        x: 0.6,
        y: 0.505,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: `Creator - ${COVER_CREATOR}`,
      },
    ],
  },
  {
    id: "remixMini",
    lines: [
      {
        font: F.kanitBlack,
        size: 0.06,
        x: 0.5,
        y: 0.47,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#ffffff",
        sample: "Hư không remix",
      },
      {
        font: F.letter,
        size: 0.035,
        x: 0.64,
        y: 0.495,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: COVER_CREATOR,
      },
      {
        font: F.montserrat,
        size: 0.026,
        x: 0.5,
        y: 0.535,
        color: "#ffffff",
        upper: true,
        spacing: 0.25,
        shadow: true,
        sample: "mộng mảnh như sương khói",
      },
    ],
  },
  {
    id: "chill",
    lines: [
      {
        font: F.unboundedLight,
        size: 0.055,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        upper: true,
        spacing: 0.18,
        glow: "#ffffff",
        sample: "Chill cả đêm",
      },
      {
        font: F.oldStandard,
        size: 0.045,
        x: 0.5,
        y: 0.53,
        color: "#eeeeee",
        italic: true,
        shadow: true,
        sample: "nghe một mình thôi",
      },
    ],
  },
  {
    id: "signature",
    lines: [
      {
        font: F.letter,
        size: 0.09,
        x: 0.5,
        y: 0.5,
        color: "#ffffff",
        glow: "#ffffff",
        rotation: -4,
        sample: "Kỷ niệm",
      },
      {
        font: F.workSans,
        size: 0.028,
        x: 0.5,
        y: 0.56,
        color: "#ffffff",
        upper: true,
        spacing: 0.3,
        shadow: true,
        sample: "Một mùa hè đáng nhớ",
      },
    ],
  },
  {
    id: "speedUp",
    lines: [
      {
        font: F.interBlack,
        size: 0.085,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#ff4dd2",
        sample: "Speed up",
      },
      {
        font: F.montserrat,
        size: 0.03,
        x: 0.5,
        y: 0.53,
        color: "#ffffff",
        upper: true,
        spacing: 0.25,
        shadow: true,
        sample: "nhạc hot tiktok",
      },
    ],
  },
  {
    id: "sadLyric",
    lines: [
      {
        font: F.sansita,
        size: 0.065,
        x: 0.5,
        y: 0.6,
        color: "#ffffff",
        glow: "#9ecbff",
        sample: "Người ơi",
      },
      {
        font: F.georama,
        size: 0.03,
        x: 0.5,
        y: 0.65,
        color: "#ffffff",
        upper: true,
        spacing: 0.2,
        shadow: true,
        sample: "Có nhớ nhau không",
      },
    ],
  },
  {
    id: "dj",
    lines: [
      {
        font: F.bungee,
        size: 0.08,
        x: 0.5,
        y: 0.47,
        color: "#ffffff",
        upper: true,
        glow: "#ff2a6d",
        sample: "Remix căng",
      },
      {
        font: F.exo,
        size: 0.032,
        x: 0.5,
        y: 0.52,
        color: "#ffffff",
        upper: true,
        spacing: 0.3,
        glow: "#05d9e8",
        sample: "Bass cực mạnh",
      },
    ],
  },
  {
    // Remix: tall italic capitals with a pink glow, the creator's signature under them.
    id: "remixNeon",
    lines: [
      {
        font: F.oswald,
        size: 0.075,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#ff4dd2",
        sample: "Thương em là điều anh không thể ngờ",
      },
      {
        font: F.letter,
        size: 0.04,
        x: 0.6,
        y: 0.525,
        color: "#ffffff",
        glow: "#ff4dd2",
        creator: true,
        sample: `Creator - ${COVER_CREATOR}`,
      },
    ],
  },
  {
    // Remix: a serif title in soft gold, glowing.
    id: "remixGold",
    lines: [
      {
        font: F.playfair,
        size: 0.08,
        x: 0.5,
        y: 0.47,
        color: "#f6d58e",
        upper: true,
        glow: "#f6d58e",
        sample: "Hoa nở không màu",
      },
      {
        font: F.letter,
        size: 0.04,
        x: 0.6,
        y: 0.515,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: `Creator - ${COVER_CREATOR}`,
      },
    ],
  },
  {
    // Remix: thin, widely spaced capitals; a signature crossing under them.
    id: "remixWide",
    lines: [
      {
        font: F.unboundedLight,
        size: 0.045,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        upper: true,
        spacing: 0.25,
        glow: "#ffffff",
        sample: "Remix cực cháy",
      },
      {
        font: F.letter,
        size: 0.045,
        x: 0.62,
        y: 0.515,
        color: "#ffffff",
        glow: "#ffffff",
        rotation: -6,
        creator: true,
        sample: COVER_CREATOR,
      },
    ],
  },
  {
    // Remix: the title in two heavy lines, the signature under.
    id: "remixStack",
    lines: [
      {
        font: F.kanitBlack,
        size: 0.1,
        x: 0.5,
        y: 0.44,
        color: "#ffffff",
        upper: true,
        italic: true,
        glow: "#ffffff",
        sample: "Nhạc hot",
      },
      {
        font: F.kanitBlack,
        size: 0.1,
        x: 0.5,
        y: 0.51,
        color: "#ffffff",
        upper: true,
        italic: true,
        glow: "#ffffff",
        sample: "Remix",
      },
      {
        font: F.letter,
        size: 0.04,
        x: 0.62,
        y: 0.565,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: `Creator - ${COVER_CREATOR}`,
      },
    ],
  },
  {
    // Remix: soft rounded lowercase words in lilac light, a spaced tag line.
    id: "remixLofi",
    lines: [
      {
        font: F.grandstander,
        size: 0.075,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        glow: "#b8a6ff",
        sample: "chill một chút thôi",
      },
      {
        font: F.workSans,
        size: 0.026,
        x: 0.5,
        y: 0.53,
        color: "#ffffff",
        upper: true,
        spacing: 0.3,
        shadow: true,
        sample: "lofi • chill • remix",
      },
    ],
  },
  {
    // Remix: TikTok's red and cyan glow on heavy italic capitals.
    id: "remixTiktok",
    lines: [
      {
        font: F.interBlack,
        size: 0.075,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#fe2c55",
        sample: "Nhạc hot TikTok",
      },
      {
        font: F.montserrat,
        size: 0.03,
        x: 0.5,
        y: 0.525,
        color: "#ffffff",
        upper: true,
        spacing: 0.25,
        glow: "#25f4ee",
        sample: "Speed up • remix",
      },
    ],
  },
  {
    // Remix: a swash title, a thin spaced line of what the song is.
    id: "remixMood",
    lines: [
      {
        font: F.sansita,
        size: 0.075,
        x: 0.5,
        y: 0.47,
        color: "#ffffff",
        glow: "#ffffff",
        sample: "tâm trạng",
      },
      {
        font: F.montserrat,
        size: 0.026,
        x: 0.5,
        y: 0.515,
        color: "#ffffff",
        upper: true,
        spacing: 0.3,
        shadow: true,
        sample: "Nghe là thấm",
      },
      {
        font: F.letter,
        size: 0.035,
        x: 0.5,
        y: 0.55,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: COVER_CREATOR,
      },
    ],
  },
  {
    // Remix: a gentle italic serif in capitals, white light.
    id: "remixSoft",
    lines: [
      {
        font: F.oldStandard,
        size: 0.068,
        x: 0.5,
        y: 0.48,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#ffffff",
        sample: "Một đời bên nhau",
      },
      {
        font: F.letter,
        size: 0.04,
        x: 0.6,
        y: 0.525,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: `Creator - ${COVER_CREATOR}`,
      },
    ],
  },
  {
    // Remix: yellow block letters with an orange glow, a spaced VINAHOUSE line.
    id: "remixVinahouse",
    lines: [
      {
        font: F.bungee,
        size: 0.075,
        x: 0.5,
        y: 0.47,
        color: "#ffe14d",
        upper: true,
        glow: "#ff8a00",
        sample: "Quẩy hết mình",
      },
      {
        font: F.exo,
        size: 0.03,
        x: 0.5,
        y: 0.52,
        color: "#ffffff",
        upper: true,
        spacing: 0.35,
        glow: "#ff8a00",
        sample: "Vinahouse",
      },
    ],
  },
  {
    // Remix: the glowing title low in the frame, the signature beside it.
    id: "remixBottom",
    lines: [
      {
        font: F.oswald,
        size: 0.07,
        x: 0.5,
        y: 0.8,
        color: "#ffffff",
        italic: true,
        upper: true,
        glow: "#ffffff",
        sample: "Đông về",
      },
      {
        font: F.letter,
        size: 0.04,
        x: 0.62,
        y: 0.84,
        color: "#ffffff",
        glow: "#ffffff",
        creator: true,
        sample: `Creator - ${COVER_CREATOR}`,
      },
    ],
  },
];

/** Every style: Sunbee's own first, then the covers learned from CapCut. */
export const COVER_STYLES: CoverStyle[] = [
  ...OWN_STYLES,
  ...CAPCUT_COVER_STYLES,
];

export const coverStyleGroup = (style: CoverStyle): CoverStyleGroup =>
  style.group ?? "sunbee";

export const coverStyleOf = (id: string | undefined): CoverStyle | null =>
  COVER_STYLES.find((s) => s.id === id) ?? null;

/** The words a line shows: as typed, else the sample; capitals when the line wants them (Vietnamese-aware). */
export function coverLineWords(
  line: CoverStyleLine,
  typed: string | null | undefined,
): string {
  const words = (typed?.trim() ? withCreator(typed) : line.sample).normalize(
    "NFC",
  );
  return line.upper ? words.toLocaleUpperCase("vi-VN") : words;
}

/** The frame the styles are drawn for: upright 9:16 (CapCut's covers are 1080×1920, and so are Sunbee's own). */
export const COVER_DESIGN_RATIO = 9 / 16;

const onFrames = new Map<string, CoverStyleLine[]>();

/**
 * A style's lines on a frame of this shape (width / height; 4/12/2026, the user: "the cover also depends on the video's
 * ratio"). On the 9:16 frame they are drawn for, as they are. On another shape the words stay one group: each keeps
 * its size against the frame's short side and its place within the group, the group sits where it sat (its centre at
 * the same share of the width and height: a title at the top stays at the top) and shrinks when it would not fit in
 * 90% of the frame, then is moved inside it.
 */
export function coverStyleLines(
  style: CoverStyle,
  ratio: number,
): CoverStyleLine[] {
  if (!(ratio > 0) || Math.abs(ratio - COVER_DESIGN_RATIO) < 0.01)
    return style.lines;
  const key = `${style.id}:${ratio.toFixed(3)}`;
  const known = onFrames.get(key);
  if (known) return known;
  // Units where both frames' short side is 9: the design is 9 × 16.
  const [dw, dh] = [9, 16];
  const [tw, th] = ratio >= 1 ? [9 * ratio, 9] : [9, 9 / ratio];
  // Each line's box on the design (its width from its longest row, about half an em a letter).
  const boxes = style.lines.map((line) => {
    const rows = line.sample.split("\n");
    const longest = Math.max(...rows.map((r) => Array.from(r).length));
    const em = line.size * dw;
    const w = Math.min(dw * COVER_MAX_WIDTH, em * 0.55 * longest);
    const h = em * 1.2 * rows.length;
    const x = line.x * dw;
    const left =
      line.align === "left" ? x : line.align === "right" ? x - w : x - w / 2;
    return {
      left,
      right: left + w,
      top: line.y * dh - h / 2,
      bottom: line.y * dh + h / 2,
    };
  });
  const box = {
    left: Math.min(...boxes.map((b) => b.left)),
    right: Math.max(...boxes.map((b) => b.right)),
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
  const [gw, gh] = [box.right - box.left, box.bottom - box.top];
  const [gx, gy] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const scale = Math.min(1, (0.9 * tw) / gw, (0.9 * th) / gh);
  // The group's centre at the same share of the frame, then kept inside it.
  const inside = (centre: number, half: number, edge: number) =>
    Math.min(edge * 0.95 - half, Math.max(edge * 0.05 + half, centre));
  const cx = inside((gx / dw) * tw, (gw * scale) / 2, tw);
  const cy = inside((gy / dh) * th, (gh * scale) / 2, th);
  const lines = style.lines.map((line) => ({
    ...line,
    x: (cx + (line.x * dw - gx) * scale) / tw,
    y: (cy + (line.y * dh - gy) * scale) / th,
    size: (line.size * dw * scale) / tw,
  }));
  onFrames.set(key, lines);
  return lines;
}

/** How far the words' centre is from `x` (a share of the frame's width): half their width for a line anchored on its
 * left edge, minus that on its right, 0 when centred. `ems` = the widest row in ems. */
export function anchorShift(
  align: CoverStyleLine["align"],
  size: number,
  ems: number,
  spacing: number | undefined,
  text: string,
): number {
  if (!align || ems <= 0) return 0;
  const longest = Math.max(
    0,
    ...text.split("\n").map((row) => Array.from(row).length),
  );
  const width = size * (ems + (spacing ?? 0) * Math.max(0, longest - 1));
  return align === "left" ? width / 2 : -width / 2;
}

/** Longest a line may be across the frame (a share of its width). */
export const COVER_MAX_WIDTH = 0.9;

/** Narrowest and widest a line's box may be dragged (a share of the frame's width). */
export const COVER_MIN_WIDTH = 0.08;
export const COVER_BOX_MAX = 1;

/** Room kept between a line's box and the frame's edge when its width is not set (a share of the frame's width). */
const EDGE_ROOM = 0.03;

/**
 * A line's box width (a share of the frame's width): the one dragged, else as wide as fits from where it is anchored —
 * 90% of the frame for a centred line, up to the far edge for one lined up left / right.
 */
export function coverBoxWidth(
  align: CoverStyleLine["align"],
  x: number,
  width?: number,
): number {
  if (width !== undefined)
    return Math.min(COVER_BOX_MAX, Math.max(COVER_MIN_WIDTH, width));
  if (!align) return COVER_MAX_WIDTH;
  const room = align === "left" ? 1 - EDGE_ROOM - x : x - EDGE_ROOM;
  return Math.min(COVER_MAX_WIDTH, Math.max(0.2, room));
}

/** The widest row of some words, in ems, letter spacing counted. */
function rowsEms(
  text: string,
  spacing: number | undefined,
  ems: (row: string) => number,
): number {
  return Math.max(
    0,
    ...text.split("\n").map((row) => {
      const letters = Array.from(row).length;
      return letters
        ? ems(row) + (spacing ?? 0) * Math.max(0, letters - 1)
        : 0;
    }),
  );
}

/**
 * A line's words laid in its box (4/12/2026, the user: "big words go to the next row, drag the text's width"): every
 * row broken at spaces so it fits `width` (a share of the frame's width) at `size`; only a single word wider than the
 * box makes the size smaller. `ems` measures a row in the line's font (0 = not known yet: the words stay as typed).
 * The page and the CapCut draft lay the same rows (CapCut gets them as line breaks).
 */
export function layCoverWords(
  text: string,
  size: number,
  width: number,
  spacing: number | undefined,
  ems: (row: string) => number,
): { text: string; size: number } {
  if (size <= 0 || rowsEms(text, spacing, ems) <= 0) return { text, size };
  const limit = width / size;
  const rows: string[] = [];
  for (const paragraph of text.split("\n")) {
    let row = "";
    for (const word of paragraph.split(" ")) {
      const next = row ? `${row} ${word}` : word;
      if (row && rowsEms(next, spacing, ems) > limit) {
        rows.push(row);
        row = word;
      } else row = next;
    }
    rows.push(row);
  }
  const laid = rows.join("\n");
  const wide = rowsEms(laid, spacing, ems);
  return { text: laid, size: wide > 0 ? Math.min(size, width / wide) : size };
}
