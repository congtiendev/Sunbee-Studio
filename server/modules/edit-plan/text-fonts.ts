import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Video } from "../../../shared/types.js";
import type { CapcutRef } from "../../../shared/timeline.js";
import { dataDir } from "../../env.js";
import { hasProviderKey, promptOf, runTask, taskContextFor } from "../../services/ai/task.js";
import { FONT_WIDTH_SAMPLE, readFontInfo, vietnameseFonts, type FontFace, type FontInfo } from "../../services/capcut/fonts.js";
import { capcutRef } from "../../services/capcut/lookup.js";
import { graphicsSkillOf } from "../script/context-loader.js";
import { editSkillRules } from "../script/edit-skill-rules.js";
import { getFileForUser } from "../../services/storage/files.js";
import { logger } from "../../services/logger.js";
import { pickFontsTask, type TextLook } from "./tasks/pick-fonts.js";
import { luminance } from "./text-motion.js";

/**
 * The fonts a video's on-screen text is set in: picked by AI from the free
 * CapCut library fonts that write Vietnamese, to fit the video's graphics
 * style (its words and reference pictures). The pick is cached per style, so
 * the AI is asked again only when the style, the candidates or the prompt change.
 */
export interface TextFonts {
  title: CapcutRef;
  body: CapcutRef;
  emphasis: CapcutRef;
  /** How the words are drawn: colours, outline, shadow (checked to stay readable). */
  look: TextLook;
  /** Each font's width against the builder's text-width estimate (by catalog key). */
  faceWidth: (font: CapcutRef | undefined) => number;
  /** Advance width of `text` in ems, set in `font` (null when its file isn't known). */
  ems: (font: CapcutRef | undefined, text: string) => number | null;
  chosenBy: "ai" | "default";
  /** Why (AI), or why the default was used. */
  reason: string;
}

/** The face the width estimate was calibrated on (Coiny reads 1.1× the estimate) and its measured sample width. */
const CALIBRATION = { faceWidth: 1.1, sampleEms: 25.3 };
// (Not Coiny by default: a bubbly game face over paper-cut art read as from another app — V4 27/11/2026.)
// (Hand lettering for titles since 13/12/2026, the user: "chữ viết tay" — printed words looked pasted on drawings.)
const DEFAULT_KEYS = { title: "font:Grandstander_Regular", body: "font:Nunito", emphasis: "font:Grandstander_Regular" };
const DEFAULT_LOOK: TextLook = {
  titleColor: "#8b1a1a",
  bodyColor: "#2b1d14",
  accentColor: "#1f4e9c",
  outline: "thin",
  outlineColor: "#ffffff",
  shadow: "none",
};
/** Bump when what's cached per pick changes. */
const PICK_VERSION = 3;
/** Reference pictures shown to the AI (more cost more and add little). */
const MAX_STYLE_IMAGES = 2;
/** The sample every candidate writes on the specimen. */
const SPECIMEN_TEXT = ["TUẦN ĐẦU TIÊN: HỖN LOẠN", "Danh sách người từng quen · 14 người"];

type Caller = { id: string; role: "user" | "admin" };

/** The house fonts, asked of no AI (a video whose on-screen words are drawn in its pictures, or no pick possible). */
export async function defaultTextFonts(reason: string): Promise<TextFonts> {
  return (await fontKit()).fallback(reason);
}

/** The free Vietnamese faces, and how a pick becomes `TextFonts` with each face's own metrics. */
async function fontKit() {
  let faces: FontFace[] = [];
  try {
    faces = await vietnameseFonts();
  } catch (err) {
    logger.warn("capcut fonts", { error: err instanceof Error ? err.message : String(err) });
  }
  const widthOf = (key: string | undefined) => {
    const face = faces.find((f) => f.key === key);
    return face?.sampleEms ? CALIBRATION.faceWidth * (face.sampleEms / CALIBRATION.sampleEms) : CALIBRATION.faceWidth;
  };
  // Each face's own metrics, read once per build.
  const infos = new Map<string, FontInfo | null>();
  const infoOf = async (key: string) => {
    if (!infos.has(key)) {
      const face = faces.find((f) => f.key === key);
      infos.set(key, face ? readFontInfo(await readFile(face.file).catch(() => Buffer.alloc(0))) : null);
    }
  };
  const make = (keys: typeof DEFAULT_KEYS, chosenBy: TextFonts["chosenBy"], reason: string, look = DEFAULT_LOOK): TextFonts => ({
    title: capcutRef(keys.title)!,
    body: capcutRef(keys.body)!,
    emphasis: capcutRef(keys.emphasis)!,
    look: readableLook(look),
    faceWidth: (font) => widthOf(font?.key),
    ems: (font, text) => (font ? (infos.get(font.key)?.ems(text) ?? null) : null),
    chosenBy,
    reason,
  });
  const fallback = async (reason: string) => {
    for (const key of Object.values(DEFAULT_KEYS)) await infoOf(key);
    return make(DEFAULT_KEYS, "default", reason);
  };
  return { faces, infoOf, make, fallback };
}

/** The fonts for a video's text (never throws: falls back to the defaults, saying why). */
export async function textFontsFor(caller: Caller, video: Pick<Video, "id">): Promise<TextFonts> {
  const { faces, infoOf, make, fallback } = await fontKit();
  if (faces.length < 2) return fallback("Chưa kiểm tra được phông CapCut nào viết tiếng Việt — dùng phông mặc định.");
  const admin = caller.role === "admin";
  // The same skill the Assets step uses (the video's, else its genre's, else the user's last choice).
  const skill = graphicsSkillOf(caller, video.id);
  if (!skill) return fallback("Video chưa có skill đồ hoạ (kể cả mặc định) — dùng phông mặc định.");

  const ctx = taskContextFor(caller.id);
  const provider = "claude" as const;
  if (!hasProviderKey(ctx, provider)) return fallback("Chưa có API key Claude để AI chọn phông — dùng phông mặc định.");

  const candidates = faces.map((f, i) => ({ n: i + 1, key: f.key, name: f.name }));
  const styleText = [skill.description, skill.graphicsStyle, skill.instructions].filter(Boolean).join("\n").slice(0, 6000);
  const skillRules = editSkillRules("text");
  const key = createHash("sha1")
    .update(JSON.stringify([PICK_VERSION, skill.id, skill.updatedAt, styleText, skill.referenceImageFileIds, candidates, promptOf(ctx, pickFontsTask, "system"), skillRules ?? ""]))
    .digest("hex")
    .slice(0, 16);
  const dir = join(dataDir(), "cache", "text-fonts");
  const cacheFile = join(dir, `${key}.json`);
  try {
    const cached = JSON.parse(await readFile(cacheFile, "utf8")) as typeof DEFAULT_KEYS & { reason: string; look: TextLook };
    if ([cached.title, cached.body, cached.emphasis].every((k) => faces.some((f) => f.key === k))) {
      for (const k of [cached.title, cached.body, cached.emphasis]) await infoOf(k);
      return make(cached, "ai", cached.reason, cached.look);
    }
  } catch {
    // not picked yet
  }

  try {
    await mkdir(dir, { recursive: true });
    const specimen = await renderSpecimen(faces, join(dir, `${key}-specimen.png`));
    const styleImages = skill.referenceImageFileIds
      .slice(0, MAX_STYLE_IMAGES)
      .map((id) => getFileForUser(caller.id, admin, id))
      .filter((f): f is NonNullable<typeof f> => f !== null);
    const out = await runTask(
      pickFontsTask,
      {
        styleName: skill.name,
        styleText,
        styleImages: await Promise.all(styleImages.map(async (f) => `data:${f.mime};base64,${(await readFile(f.absolutePath)).toString("base64")}`)),
        candidates,
        specimen: `data:image/png;base64,${(await readFile(specimen)).toString("base64")}`,
        ...(skillRules ? { skillRules } : {}),
        provider,
      },
      ctx,
    );
    const picked = { title: out.title, body: out.body, emphasis: out.emphasis, reason: out.reason, look: out.look };
    await writeFile(cacheFile, JSON.stringify(picked, null, 1));
    for (const k of [picked.title, picked.body, picked.emphasis]) await infoOf(k);
    return make(picked, "ai", out.reason, out.look);
  } catch (err) {
    logger.warn("pick fonts", { error: err instanceof Error ? err.message : String(err) });
    return fallback(`AI chưa chọn được phông (${err instanceof Error ? err.message : String(err)}) — dùng phông mặc định.`);
  }
}

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
};
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The AI's look, kept readable: valid colours (else the default's), an outline
 * that stands apart from the letters (else white or dark brown, whichever does),
 * and an accent that stands apart from the title colour.
 */
export function readableLook(look: TextLook): TextLook {
  const pick = (value: string, fallback: string) => (HEX.test(value) ? value.toLowerCase() : fallback);
  const titleColor = pick(look.titleColor, DEFAULT_LOOK.titleColor);
  const bodyColor = pick(look.bodyColor, DEFAULT_LOOK.bodyColor);
  let outlineColor = pick(look.outlineColor, DEFAULT_LOOK.outlineColor);
  if (look.outline !== "none" && contrast(outlineColor, titleColor) < 2.2) {
    outlineColor = contrast("#ffffff", titleColor) >= contrast("#2b1d14", titleColor) ? "#ffffff" : "#2b1d14";
  }
  let accentColor = pick(look.accentColor, DEFAULT_LOOK.accentColor);
  if (contrast(accentColor, titleColor) < 1.6) accentColor = luminance(titleColor) > 0.3 ? "#1f4e9c" : "#f2b705";
  return { ...look, titleColor, bodyColor, outlineColor, accentColor };
}

/** ffmpeg's drawtext wants ':' and '\' escaped in a font path, and quotes around it. */
const fontPath = (path: string) => path.replace(/\\/g, "/").replace(/:/g, "\\:");
const esc = (text: string) => text.replace(/\\/g, "\\\\").replace(/'/g, "\u2019").replace(/:/g, "\\:").replace(/%/g, "\\%");

/** One picture: each face writing the sample (title line in capitals, body line in lower case), numbered. */
function renderSpecimen(faces: FontFace[], out: string): Promise<string> {
  const rowH = 132;
  const width = 1500;
  const height = rowH * faces.length + 20;
  const draws = faces.flatMap((face, i) => {
    const y = 14 + i * rowH;
    return [
      `drawtext=fontfile='${fontPath(face.file)}':text='${i + 1}':fontsize=40:fontcolor=0x8a8a8a:x=18:y=${y + 30}`,
      `drawtext=fontfile='${fontPath(face.file)}':text='${esc(SPECIMEN_TEXT[0]!)}':fontsize=52:fontcolor=0x8b1a1a:x=90:y=${y}`,
      `drawtext=fontfile='${fontPath(face.file)}':text='${esc(SPECIMEN_TEXT[1]!)}':fontsize=40:fontcolor=0x2b1d14:x=90:y=${y + 68}`,
    ];
  });
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0xf6ead2:s=${width}x${height}`, "-frames:v", "1", "-vf", draws.join(","), out]);
    let err = "";
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve(out) : reject(new Error(`specimen: ${err.trim().slice(0, 300)}`))));
  });
}

/** The sample text the width calibration measures (kept beside the estimate for tests). */
export const TEXT_FONT_SAMPLE = FONT_WIDTH_SAMPLE;
