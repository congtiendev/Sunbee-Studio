import { existsSync } from "node:fs";
import { join } from "node:path";
import { dataDir } from "../../env.js";

/**
 * Where the "code" video format keeps its machinery (plan 2026-12-08-code-video-format, giai đoạn B): everything under
 * `data/` of the app's folder, nothing on the user's profile.
 */

/**
 * A folder or file of Sunbee's data: in the data folder the app runs on (`SUNBEE_DATA_DIR` — prod runs from its release
 * folder, so its working folder holds no data), else in the checkout's `data/` (a test's scratch data has no machinery).
 */
export const inData = (...parts: string[]): string => inDataWhere(parts, []);

/** As {@link inData}, the folder counting as there only when it holds `inside` (a folder of data may share its name). */
function inDataWhere(parts: string[], inside: string[]): string {
  const own = join(dataDir(), ...parts);
  if (existsSync(join(own, ...inside))) return own;
  const checkout = join(process.cwd(), "data", ...parts);
  return existsSync(join(checkout, ...inside)) ? checkout : own;
}

/**
 * HyperFrames, GSAP, the headless Chrome and the word aligner's Python (`SUNBEE_CODE_VIDEO_DIR` overrides): where they
 * were installed (`node_modules`) — the data's `code-video/worlds` holds paintings, not them.
 */
export const codeVideoDir = (): string => process.env.SUNBEE_CODE_VIDEO_DIR ?? inDataWhere(["code-video"], ["node_modules"]);

/** The CapCut cover fonts Sunbee keeps (each checked to write every Vietnamese letter). */
export const coverFontsDir = (): string => inData("cache", "cover-fonts");

/** Sunbee's Vietnamese text font: on-screen words, subtitles, the contact sheets' labels. */
export const textFontFile = (): string => join(coverFontsDir(), "7267823191416902205", "ReadexPro-bold.ttf");

/** The HyperFrames command line, pinned by `scripts/setup-code-video.ts`. */
export const hyperframesBin = (): string => join(codeVideoDir(), "node_modules", "hyperframes", "bin", "hyperframes.mjs");

/** The models folder shared with the image tools (`SUNBEE_MODELS_DIR` overrides); Hugging Face models go in `hf/`. */
export const modelsDir = (): string => process.env.SUNBEE_MODELS_DIR ?? inData("models");

/** The word aligner's own Python (WhisperX pins its own torch, so it never changes `data/python`'s). */
export const alignerPython = (): string =>
  join(codeVideoDir(), "whisperx-venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");

/**
 * The environment every HyperFrames command runs with: no telemetry, no update check, no install on its own, and every
 * cache, config, history and lock folder (Chrome too) under `data/code-video` — never the user's profile.
 */
export function hyperframesEnv(): NodeJS.ProcessEnv {
  const home = join(codeVideoDir(), "home");
  return {
    ...process.env,
    HYPERFRAMES_NO_TELEMETRY: "1",
    DO_NOT_TRACK: "1",
    HYPERFRAMES_NO_UPDATE_CHECK: "1",
    HYPERFRAMES_NO_AUTO_INSTALL: "1",
    HYPERFRAMES_NO_OPTIONAL_INSTALL: "1",
    HYPERFRAMES_NO_CAPTURE_DOTENV: "1",
    HYPERFRAMES_CONFIG_DIR: join(home, "config"),
    HYPERFRAMES_CACHE_DIR: join(home, "cache"),
    HYPERFRAMES_FONT_CACHE_DIR: join(home, "fonts"),
    HYPERFRAMES_EXTRACT_CACHE_DIR: join(home, "extract"),
    HYPERFRAMES_HISTORY_ROOT: join(home, "history"),
    HYPERFRAMES_RENDER_LOCK_DIR: join(home, "locks"),
    NODE_COMPILE_CACHE: join(home, "node-compile-cache"),
    PUPPETEER_CACHE_DIR: join(codeVideoDir(), "chrome"),
  };
}

/** The environment of the word aligner's Python: models and pip/torch caches under `data/`. */
export function alignerEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    HF_HOME: join(modelsDir(), "hf"),
    TORCH_HOME: join(modelsDir(), "torch"),
    PIP_CACHE_DIR: join(dataDir(), "cache", "pip"),
    HF_HUB_DISABLE_TELEMETRY: "1",
    PYTHONIOENCODING: "utf-8",
  };
}

/** Each style's still and short clip for the style picker (from the drawing skill's own examples). */
export const stylePreviewsDir = (): string => join(codeVideoDir(), "style-previews");
