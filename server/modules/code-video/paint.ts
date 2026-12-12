import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { BOIL_DRAWINGS, BOIL_SCREEN_PX, CAMERA_ZOOM_MAX } from "../../../shared/code-video.js";
import type { FrameBox } from "../../../shared/code-world.js";
import { alignerEnv, coverFontsDir, inData } from "./paths.js";

/**
 * The 83-style painter (`painter/`, a copy of cloveric/claude-drawing-skill) run from Sunbee: one painter script → the
 * whole picture, and each element named in `layers` cut out of it on its own (rendered again without it, same seed —
 * `painter/layers.py`), so the camera can move the layers apart.
 */

const RUNNER = () => resolve(process.cwd(), "server", "modules", "code-video", "painter", "paint_runner.py");
const GUARD = () => resolve(process.cwd(), "server", "modules", "code-video", "painter", "guard.py");

/** How long one painter run may take before it is stopped (a script that loops, or paints far too much). */
export const PAINT_TIMEOUT_MS = 180_000;
/** More time per layer: the runner paints the whole picture again for every layer (and once for the plate). */
export const PAINT_TIMEOUT_PER_LAYER_MS = 30_000;
export const paintTimeoutMs = (layers: number): number => PAINT_TIMEOUT_MS + layers * PAINT_TIMEOUT_PER_LAYER_MS;
/** Sunbee's own Python (numpy, Pillow, OpenCV — set up by scripts/setup-image-tools.ts), else SUNBEE_PYTHON. */
export const sunbeePython = (): string =>
  process.env.SUNBEE_PYTHON ?? inData("python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

/**
 * The fonts every painter text style writes with: the painter's own system fonts lack Vietnamese letters. Files from the
 * CapCut cover fonts kept by Sunbee (`data/cache/cover-fonts/<CapCut font id>/`), each one checked to write every
 * Vietnamese letter (`writesVietnamese`). A style with a look of its own writes in fonts of that look (code-video rules
 * §6): its guide's own fonts are system fonts without Vietnamese, so a Vietnamese font of the same look stands in.
 */
export function painterFonts(painter?: string): Record<string, string> {
  const dir = coverFontsDir();
  const font = (id: string, file: string) => join(dir, id, file);
  // Anton, not Bangers: under the painter's thick outline Bangers' 7 read as a 1 ("GIẢM 70%" → "10%", B4); the digit
  // test in painter/layers_test.py holds the sign font to it.
  const display = font("6807743423336944142", "Anton-Regular.ttf");
  const note = font("7267823191416902205", "ReadexPro-bold.ttf");
  const house = { comic: display, vi_sign: display, vi_note: note, rounded: note, sans: note, sans_bold: note, hand: note };
  const grandstander = font("7277873129915945509", "Grandstander-Regular.ttf");
  const own: Record<string, Record<string, string>> = {
    // The guide: "中文圆体加漫画西文" for letter(), a hand-written note() — a round comic face and a playful hand.
    cartoon: (() => {
      const coiny = font("7203293403990200834", "Coiny-Regular.ttf");
      return { comic: coiny, vi_sign: coiny, rounded: coiny, vi_note: grandstander, hand: grandstander };
    })(),
    // A picture book: a bookish serif for printed words, a calligraphic hand for write() (its guide: Snell Roundhand).
    storybook: (() => {
      const serif = font("7234818572764058168", "Fraunces-SemiBold.ttf");
      const script = font("7277869798401249851", "Carattere-Regular.ttf");
      return { vi_sign: serif, serif, vi_note: script, script, hand: grandstander };
    })(),
  };
  return { ...house, ...(painter ? own[painter] : undefined) };
}

/** The font a code video's words on screen are written in: its style's sign font, else the house text font. */
export function textFontFor(painter: string): string {
  const fonts = painterFonts(painter);
  return fonts.vi_sign === painterFonts().vi_sign ? fonts.vi_note! : fonts.vi_sign!;
}

export interface Painted {
  /** The whole picture (PNG). */
  full: string;
  /** The picture with every asked element left out: the plate the layers sit on (= `full` when none is asked). */
  base: string;
  /** Each element asked for, cut out (RGBA PNG), by its name in the script's `draw(skip)`. */
  layers: Record<string, string>;
  /** Each asked element's opaque area on the frame. */
  boxes: Record<string, FrameBox>;
  /** The heads of the people drawn in each asked element (figures' returns; fractions of the picture, `h` of its height). */
  heads: Record<string, { x: number; y: number; h: number }[]>;
  /**
   * Every word the script painted with a painter text method (`letter`, `badge`, `text`…), in call order (NFC), and the
   * area that call changed — measured by playing the call again alone; empty for styles without `composite()`.
   */
  texts: { words: string; box: FrameBox }[];
  /**
   * A hand-drawn style asked to boil: the other drawings of the whole picture, the plate and each layer — the same
   * painting with its ink traced again (code-video §2). Absent when not asked or the style does not trace its ink.
   */
  boil?: { full: string[]; base: string[]; layers: Record<string, string[]> };
}

/** How many drawings a style's pictures have in all: the hand-drawn cartoon boils (code-video §2), the others are drawn once. */
export function boilDrawingsFor(painter: string): number {
  return painter === "cartoon" ? BOIL_DRAWINGS : 1;
}

/**
 * What the guard (`painter/guard.py`) finds wrong in a painter script's text before it may run: imports beyond numpy,
 * math, Pillow's drawing modules, the painter's modules and `local` (the modules written beside it, e.g. `figures`),
 * file or system access, `__dunder__` attributes. Empty: it may run. Synchronous, for the AI's answer checks.
 */
export function checkPainterScript(source: string, local: string[]): string[] {
  const r = spawnSync(sunbeePython(), ["-I", GUARD(), "--stdin", "--local", local.join(",")], {
    input: Buffer.from(source, "utf8"),
    encoding: "utf8",
    env: alignerEnv(),
    timeout: 30_000,
  });
  try {
    return (JSON.parse(r.stdout) as { problems: string[] }).problems;
  } catch {
    return [`không kiểm được script: ${(r.stderr || r.error?.message || "").trim().slice(-200)}`];
  }
}

/** Paints one script into `outDir` (`full.png` + `<element>.png`); rejects with the painter's reason when it fails. */
export function paintScript(
  scriptPath: string,
  outDir: string,
  opts: { layers?: string[]; timeoutMs?: number; painter?: string; boil?: number } = {},
): Promise<Painted> {
  const fonts = painterFonts(opts.painter);
  const missing = Object.values(fonts).filter((f) => !existsSync(f));
  if (missing.length) return Promise.reject(new Error(`Thiếu phông tiếng Việt cho họa sĩ: ${[...new Set(missing)].join(", ")}`));
  return new Promise((done, fail) => {
    // Isolated (-I): no PYTHONPATH, no user site, not the current folder — the runner sets the only paths a script gets.
    const child = spawn(sunbeePython(), ["-I", RUNNER()], { stdio: ["pipe", "pipe", "pipe"], env: alignerEnv() });
    const limit = opts.timeoutMs ?? paintTimeoutMs(opts.layers?.length ?? 0);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, limit);
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (err += chunk.toString()));
    child.on("error", () => fail(new Error("Họa sĩ cần Python của Sunbee: chạy npx tsx scripts/setup-image-tools.ts (một lần).")));
    child.on("close", () => {
      clearTimeout(timer);
      if (timedOut) {
        fail(new Error(`Họa sĩ vẽ quá lâu (> ${Math.round(limit / 1000)} s): script bị dừng.`));
        return;
      }
      try {
        const answer = JSON.parse(out) as { ok: boolean; error?: string } & Painted;
        if (!answer.ok) fail(new Error(`Họa sĩ lỗi: ${answer.error ?? "không rõ"}`));
        else
          done({
            full: answer.full,
            base: answer.base,
            layers: answer.layers,
            boxes: answer.boxes ?? {},
            heads: answer.heads ?? {},
            texts: answer.texts ?? [],
            ...(answer.boil ? { boil: answer.boil } : {}),
          });
      } catch {
        fail(new Error(`Họa sĩ lỗi: ${(err || out).trim().slice(-300) || "không có kết quả"}`));
      }
    });
    child.stdin.end(JSON.stringify({ script: resolve(scriptPath), outDir: resolve(outDir), fonts, layers: opts.layers ?? [], boil: opts.boil ?? 0, boilShiftPx: BOIL_SCREEN_PX / CAMERA_ZOOM_MAX }));
  });
}
