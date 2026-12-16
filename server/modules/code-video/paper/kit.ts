import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { dataDir } from "../../../env.js";
import { onPath } from "../../../services/on-path.js";
import { SKILLS_DIR } from "../../script/edit-skill-rules.js";

/**
 * The skill `papercraft` (xikhar/papercraft, MIT; `.claude/skills/papercraft/`, its sound taken out) as the paper film
 * reads it: the kit the scenes import (`assets/`), and the references the AI writes them by. The skill is the source of
 * the method; nothing of it is restated here.
 */

export const skillDir = () => join(SKILLS_DIR(), "papercraft");
export const kitDir = () => join(skillDir(), "assets");

/** The reading `SKILL.md` section 4 asks before the first frame of a 3D film, in its order. */
export const PLAN_READING = [
  "SKILL.md",
  "references/gallery.md",
  "references/formats.md",
  "references/palettes.md",
  "references/structures.md",
  "references/worlds.md",
  "references/process.md",
];
export const SCENE_READING = [
  "SKILL.md",
  "references/three-js.md",
  "references/structures.md",
  "references/procedural-art.md",
  "references/look.md",
  "references/motion.md",
  "references/worlds.md",
  "references/mechanisms.md",
  "references/palettes.md",
  "references/formats.md",
  "references/gallery.md",
];
export const REVIEW_READING = ["SKILL.md", "references/look.md", "references/motion.md", "references/process.md"];

/** The gallery's stills (skill §2, §5.1: the closest world and a far one are looked at before the spec). */
export const galleryFiles = (): string[] => {
  const root = join(kitDir(), "gallery");
  return [root, join(root, "range")].flatMap((dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => join(dir, f)) : []));
};

/**
 * The reading as a task's instructions carry it: an API call gets the files whole; a queue worker (Claude Code or
 * Desktop on this machine) is told which files to read, whole, before answering — they are too long to paste into
 * every request. Either way nothing is cut.
 */
export function readingOf(files: string[], inline: boolean): string {
  const paths = files.map((f) => join(skillDir(), ...f.split("/")));
  if (inline) return paths.map((p, i) => `\n\n===== papercraft/${files[i]} =====\n${readFileSync(p, "utf8")}`).join("");
  return (
    "\n\nĐỌC TRỌN các file sau của skill `papercraft` TRƯỚC khi trả lời (công cụ Read, hoặc `sunbee_read_skill` skill=papercraft):\n" +
    paths.map((p) => `- ${p}`).join("\n") +
    `\nMã bộ kit (đọc chú thích đầu file để biết API): ${join(kitDir(), "templates", "popup-3d", "harness.js")}, ` +
    `${join(kitDir(), "lib")}; ví dụ một thế giới đã chạy (chỉ để xem cách viết, không chép nội dung): ${join(kitDir(), "templates", "popup-3d", "scene.js")}.`
  );
}

/** The start of the harness file: its own description of `createHarness` and `H`, for a call that can't open files. */
export function harnessApi(): string {
  const source = readFileSync(join(kitDir(), "templates", "popup-3d", "harness.js"), "utf8");
  const at = source.indexOf("export function createHarness");
  const end = source.indexOf(") {", at);
  return source.slice(0, end > 0 ? end + 3 : source.length);
}

/** Where Chrome is: `SUNBEE_CHROME` overrides. */
export function chromePath(): string | null {
  const candidates = [
    process.env.SUNBEE_CHROME,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    ...(process.platform === "linux" ? onPath("google-chrome", "google-chrome-stable", "chromium") : []),
  ];
  return candidates.find((p) => p && existsSync(p)) ?? null;
}

export const paperReady = (): boolean => Boolean(chromePath()) && existsSync(join(kitDir(), "templates", "popup-3d", "harness.js"));

/** A video's paper work: the plan, each scene's program, its stills and its clip. */
export const paperDir = (videoId: string) => resolve(dataDir(), "cache", "paper-film", videoId.replace(/[^\w-]/g, ""));
export const sceneDir = (videoId: string, scene: number) => join(paperDir(videoId), `scene${scene}`);
