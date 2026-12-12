// Sets a machine up for the "code" video format (plan 2026-12-08-code-video-format, task B1): HyperFrames + GSAP, the
// headless Chrome it renders with, WhisperX with the Vietnamese aligner model, the style picker's previews and each
// style's guide for the AI (plan D3).
//
//   npx tsx scripts/setup-code-video.ts [--skip previews,whisperx,...]
//
// Everything goes in data/ (git-ignored): data/code-video (engine, Chrome, the aligner's own Python, previews),
// data/models/hf (the aligner model), data/cache/{npm,pip}. Each part is skipped when already there.
import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { CODE_STYLES } from "../shared/code-styles.js";
import { alignerEnv, alignerPython, codeVideoDir, hyperframesBin, hyperframesEnv, stylePreviewsDir } from "../server/modules/code-video/paths.js";
import { styleGuidesDir } from "../server/modules/world/style-guide.js";
import { cutStylePackage } from "../server/modules/world/style-package.js";

const HYPERFRAMES = "0.10.23";
const WHISPERX = "3.8.6";
/** Vietnamese CTC model, Apache-2.0 (the WhisperX default for "vi" and its kin are CC-BY-NC: no commercial use). */
const ALIGN_MODEL = "dragonSwing/wav2vec2-base-vietnamese";
/** The drawing skill's commit the painter is copied from (B2) and the previews are taken from. */
export const PAINTER_COMMIT = "6af36dc717b63d6ddafb54d2eaa120cacd99ab4d";
const RAW = `https://raw.githubusercontent.com/cloveric/claude-drawing-skill/${PAINTER_COMMIT}`;

const root = process.cwd();
const dir = codeVideoDir();
const skip = new Set((process.argv[process.argv.indexOf("--skip") + 1] ?? "").split(","));
const env = { ...hyperframesEnv(), ...alignerEnv(), npm_config_cache: join(root, "data", "cache", "npm") };
const run = (what: string, cmd: string, args: string[], opts: SpawnSyncOptions = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", env, shell: process.platform === "win32" && !cmd.endsWith(".exe"), ...opts });
  if (r.status !== 0) throw new Error(`${what} failed (exit ${r.status})`);
};
mkdirSync(dir, { recursive: true });

// 1. The engine.
if (!skip.has("engine")) {
  const installed = existsSync(join(dir, "node_modules", "hyperframes", "package.json"))
    ? (JSON.parse(readFileSync(join(dir, "node_modules", "hyperframes", "package.json"), "utf8")) as { version: string }).version
    : null;
  if (installed !== HYPERFRAMES) {
    if (!existsSync(join(dir, "package.json"))) writeFileSync(join(dir, "package.json"), `{ "name": "sunbee-code-video", "private": true }\n`);
    run("npm install", "npm", ["install", "--prefix", dir, `hyperframes@${HYPERFRAMES}`, "gsap@3", "--no-audit", "--no-fund"]);
  }
  run("hyperframes --version", process.execPath, [hyperframesBin(), "--version"]);
  console.log("engine ok");
}

// 2. The headless Chrome HyperFrames renders with (its own download, under data/code-video — never the system Chrome).
if (!skip.has("chrome")) {
  run("hyperframes browser ensure", process.execPath, [hyperframesBin(), "browser", "ensure"]);
  run("hyperframes browser path", process.execPath, [hyperframesBin(), "browser", "path"]);
  console.log("chrome ok");
}

// 3. WhisperX in its own Python (it pins torch; data/python's serves the image tools), and the Vietnamese aligner.
if (!skip.has("whisperx")) {
  const python = alignerPython();
  if (!existsSync(python)) run("python venv", "python", ["-m", "venv", join(dir, "whisperx-venv")]);
  const has = spawnSync(python, ["-c", `import whisperx, importlib.metadata as m; assert m.version("whisperx") == "${WHISPERX}"`], { env });
  if (has.status !== 0)
    run("pip install whisperx", python, ["-m", "pip", "install", `whisperx==${WHISPERX}`, "--extra-index-url", "https://download.pytorch.org/whl/cpu"]);
  run("aligner model", python, ["-c", `from transformers import Wav2Vec2ForCTC, Wav2Vec2Processor; Wav2Vec2Processor.from_pretrained("${ALIGN_MODEL}"); Wav2Vec2ForCTC.from_pretrained("${ALIGN_MODEL}"); print("model ok")`]);
  console.log("whisperx ok");
}

// 4. The style picker's previews: each style drawn stage by stage (docs/GIFS.md) and finished (docs/GALLERY.md).
if (!skip.has("previews")) {
  const src = join(stylePreviewsDir(), "src");
  mkdirSync(src, { recursive: true });
  const listed = async (doc: string, ext: string) => {
    const res = await fetch(`${RAW}/docs/${doc}`);
    if (!res.ok) throw new Error(`${doc}: ${res.status}`);
    return [...new Set([...(await res.text()).matchAll(new RegExp(`examples/([\\w-]+\\.${ext})`, "g"))].map((m) => m[1]!))];
  };
  const files = [...(await listed("GIFS.md", "gif")), ...(await listed("GALLERY.md", "jpg"))];
  for (const file of files) {
    const to = join(src, file);
    if (existsSync(to) && statSync(to).size > 0) continue;
    const res = await fetch(`${RAW}/examples/${file}`);
    if (!res.ok || !res.body) throw new Error(`${file}: ${res.status}`);
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(`${to}.part`));
    renameSync(`${to}.part`, to);
  }
  // A still (≤ 480 px wide) and, from a GIF, a short silent clip: the GIFs are ~104 MB, too heavy for a picker.
  let made = 0;
  for (const file of readdirSync(src)) {
    const name = basename(file).replace(/\.(gif|jpg)$/, "");
    const from = join(src, file);
    const still = join(stylePreviewsDir(), `${name}.webp`);
    // A GIF's still is its last frame (the finished picture), read by Pillow: ffmpeg decodes a whole GIF to reach it.
    if (!existsSync(still))
      run(`still ${name}`, join(root, "data", "python", process.platform === "win32" ? "Scripts/python.exe" : "bin/python"), [
        "-c",
        "import sys; from PIL import Image; im = Image.open(sys.argv[1]); im.seek(getattr(im, 'n_frames', 1) - 1); im = im.convert('RGB'); im.thumbnail((480, 10000)); im.save(sys.argv[2], 'WEBP', quality=82)",
        from,
        still,
      ]);
    if (file.endsWith(".gif")) {
      const clip = join(stylePreviewsDir(), `${name}.mp4`);
      // The whole drawing, sped up to fit 6 s, so the clip ends on the finished picture.
      if (!existsSync(clip)) {
        const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", from], { encoding: "utf8" });
        const speed = Math.min(1, 6 / (Number(probe.stdout.trim()) || 6));
        run(`clip ${name}`, "ffmpeg", ["-v", "error", "-y", "-i", from, "-an", "-movflags", "+faststart", "-pix_fmt", "yuv420p",
          "-vf", `setpts=${speed.toFixed(4)}*PTS,scale='min(480,iw)':-2:flags=lanczos,fps=24`, "-c:v", "libx264", "-crf", "28", clip]);
      }
      made++;
    }
  }
  console.log(`previews ok (${files.length} files, ${made} clips)`);
}
// 5. Each style's whole package for the AI that writes its painter scripts (plan 2026-12-11-code-video-skills-whole,
// task 1): the drawing skill's SKILL.md and docs/PRINCIPLES.zh.md as they are, and every example script of every style
// — `stylePackage` cuts a style's parts from them at run time. Every style of the catalog must cut, or this part fails.
if (!skip.has("style-guides")) {
  const get = async (path: string) => {
    const res = await fetch(`${RAW}/${path}`);
    if (!res.ok) throw new Error(`${path}: ${res.status}`);
    return res.text();
  };
  const skillMd = await get("SKILL.md");
  const principles = await get("docs/PRINCIPLES.zh.md");
  const out = styleGuidesDir();
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "SKILL.md"), skillMd);
  writeFileSync(join(out, "PRINCIPLES.zh.md"), principles);
  const missing: string[] = [];
  let examples = 0;
  for (const painter of [...new Set(CODE_STYLES.map((s) => s.painter))]) {
    const cut = cutStylePackage(skillMd, principles, painter);
    if ("missing" in cut) {
      missing.push(cut.missing);
      continue;
    }
    for (const name of cut.examples) {
      const to = join(out, `${name}.py`);
      if (existsSync(to)) continue;
      const script = await fetch(`${RAW}/examples/${name}.py`);
      if (!script.ok) {
        missing.push(`${painter}: examples/${name}.py ${script.status}`);
        continue;
      }
      writeFileSync(
        to,
        `# Script mẫu của skill vẽ (examples/${name}.py, commit ${PAINTER_COMMIT.slice(0, 7)}), nguyên văn.\n` +
          "# Nó tự thêm đường dẫn và tự lưu ảnh; script cho Sunbee thì không: chỉ `draw(skip)` trả về ảnh.\n" +
          (await script.text()),
      );
      examples++;
    }
  }
  if (missing.length) throw new Error(`style packages missing:\n${missing.join("\n")}`);
  console.log(`style packages ok (${examples} example scripts fetched)`);
}
console.log(`Code video ready in ${dir}.`);
