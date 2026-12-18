import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { dataDir } from "../../../env.js";
import { onPath } from "../../../services/on-path.js";
import { paperEditionOf, type PaperEdition } from "../../../../shared/code-styles.js";
import { getVideoCodeStyle } from "../../../services/db/videos-repo.js";
import { SKILLS_DIR } from "../../script/edit-skill-rules.js";

/**
 * The skill `papercraft` (xikhar/papercraft, MIT) as the paper film reads it: the kit the scenes import (`assets/`), and
 * the references the AI writes them by. The skill is the source of the method; nothing of it is restated here.
 * Two copies, one per paper style (`CodeStyle.paperEdition`): 1 = `.claude/skills/papercraft/` (0.7.0, its sound taken
 * out, Sunbee's own kit and rooms added); 2 = `.claude/skills/papercraft-v2/` (0.8.0 as published, sound and all).
 */

export type { PaperEdition };
const SKILL_NAME: Record<PaperEdition, string> = { 1: "papercraft", 2: "papercraft-v2" };
export const skillName = (edition: PaperEdition = 1) => SKILL_NAME[edition];
export const skillDir = (edition: PaperEdition = 1) => join(SKILLS_DIR(), SKILL_NAME[edition]);
export const kitDir = (edition: PaperEdition = 1) => join(skillDir(edition), "assets");
/** Which copy films this video (its saved style). */
export const paperEditionOfVideo = (videoId: string): PaperEdition => paperEditionOf(getVideoCodeStyle(videoId));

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

/** Edition 2 (skill 0.8.0 whole): the same reading plus its sound, and supplied media for the product photos. */
export const READING_V2 = {
  plan: [...PLAN_READING, "references/sound.md"],
  scene: [...SCENE_READING, "references/sound.md", "references/media-generation.md", "references/image-gen.md"],
  review: [...REVIEW_READING, "references/sound.md"],
};

/** The gallery's stills (skill §2, §5.1: the closest world and a far one are looked at before the spec). */
export const galleryFiles = (edition: PaperEdition = 1): string[] => {
  const root = join(kitDir(edition), "gallery");
  return [root, join(root, "range")].flatMap((dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".jpg")).map((f) => join(dir, f)) : []));
};

/**
 * The reading as a task's instructions carry it: an API call gets the files whole; a queue worker (Claude Code or
 * Desktop on this machine) is told which files to read, whole, before answering — they are too long to paste into
 * every request. Either way nothing is cut.
 */
export function readingOf(files: string[], inline: boolean, edition: PaperEdition = 1): string {
  const name = skillName(edition);
  const paths = files.map((f) => join(skillDir(edition), ...f.split("/")));
  if (inline) return paths.map((p, i) => `\n\n===== ${name}/${files[i]} =====\n${readFileSync(p, "utf8")}`).join("");
  const kit = kitDir(edition);
  return (
    `\n\nĐỌC TRỌN các file sau của skill \`${name}\` TRƯỚC khi trả lời (công cụ Read, hoặc \`sunbee_read_skill\` skill=${name}):\n` +
    paths.map((p) => `- ${p}`).join("\n") +
    `\nMã bộ kit (đọc chú thích đầu file để biết API): ${join(kit, "templates", "popup-3d", "harness.js")}, ` +
    `${join(kit, "lib")}; ví dụ một thế giới đã chạy (chỉ để xem cách viết, không chép nội dung): ${join(kit, "templates", "popup-3d", "scene.js")}.`
  );
}

/** The start of the harness file: its own description of `createHarness` and `H`, for a call that can't open files. */
export function harnessApi(edition: PaperEdition = 1): string {
  const source = readFileSync(join(kitDir(edition), "templates", "popup-3d", "harness.js"), "utf8");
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
