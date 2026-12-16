import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { VideoFormat } from "../../../shared/video-format.js";

/**
 * The rules each AI step READS when it works, straight from the skills in `.claude/skills/`. A step is done by reading
 * the script and the scenes, reading these rules, applying them, then looking back at the result against them
 * (`edit-plan-review.ts`, `sound-picks-review.ts`, `text-direction-review.ts`, the shot-plan checks) — so a change to a
 * skill changes the next result without a change to the code.
 *
 * What a step reads (`kind`):
 *  - from the editing rulebooks — `video-craft` (shared craft), `audio-mix` (sound and voice) and the video format's own
 *    skill (`capcut-editing` for image videos), see {@link WANTED}:
 *    - `plan`  — the edit plan (a transition for each shot, a place and a bed for each scene, the sounds of what
 *                happens): the house rules (`SKILL.md` §9, which rule over every other file), how a transition and a
 *                sound are chosen;
 *    - `sound` — the choice of a sound for each moment: the house rules and `sound.md`;
 *    - `text`  — how on-screen words move and how they are drawn: the house rules, `text.md`, `motion.md`'s way of choosing;
 *    - `music` — where background music is needed and which track: the house rules and `sound.md` (the layers, levels, profiles);
 *    - `ambience` — the sound of the place under a scene: the house rules and `sound.md` (how a place is heard, the layers);
 *    - `voice` — how a line is read aloud (mood, pace, laugh/sigh/throat-clear cues): the house rules and §13;
 *  - `pictures` (the check of the made pictures): image-assets §3, §7, §8 — how a picture must have been drawn;
 *  - `threads` (the Threads → Video module's choices): threads-video-editing §1–3;
 * `skill-coverage.test.ts` fails when an AI task reads no rules without a stated reason, or a rule section reaches no step.
 *  - from `shot-design` (breaking a scene into shots):
 *    - `breakdown` — the scene breakdown (`script.analyze`): what the viewer must see, actions written as beginning –
 *                    middle – end, what to note so the shots can be planned;
 *    - `shots`     — shot planning (`script.planShots`): shot size from what the viewer must see, the angle as where the
 *                    viewer stands, the three beats of an action, the odd angle, pacing, how each becomes pictures;
 *    - `faces`     — shot planning too: how expressions are chosen, drawn and changed (shot-design §12);
 *    - `prompt`    — an image prompt (`asset.imagePrompt`): how each shot size and angle is written into the picture;
 *    - `thumbnail` — the scene thumbnail of a shot (`asset.imagePrompt` in thumbnail mode): image-assets §8 + shot-design §9;
 *    - `reuse`     — the table of pictures to share (`script.planReuse`, with image-assets §5): the angles a place is seen from, what is its own
 *                    picture (the odd angle, the foreground frame), and the cost of pictures;
 *  - from the code video's own skill (`code-video`), code videos only ({@link CODE_ONLY_KINDS}):
 *    - `storyboard` — a scene's shots before its world is painted (`codeVideo.storyboard`): code-video §1 (cinecode's
 *                     own storyboard text goes with the task whole, `film/cinecode/cinecode.ts`);
 *    - `world` — a place's painter script and the figures (`codeVideo.paintWorld`, `codeVideo.paintFigures`): §6;
 *    - `film` — a scene's film plan (`codeVideo.planFilm`): video-craft §2 numbers, §4 words, §6 cuts + code-video §1–5, §11
 *               (cinecode's staging, camera, beats and timing go with the task whole, `cinecodeFilmGuide`);
 *    - `filmReview` — the contact-sheet review (`codeVideo.reviewSheet`): video-craft §1–6, §12 + code-video §1–5, §11
 *               (cinecode's nine-item checklist goes with the task whole, `cinecodeReviewChecklist`).
 *    The shot-breakdown skill `cinematic-shots` is read by no step since 11/12/2026: cinecode's own text replaced it.
 *
 * Only the RULE sections go in, and whole: a section is never cut short. Since giai đoạn 8 (29/11/2026) each skill keeps
 * its rules in `rules.md` — short numbered rules, no dates or stories (those are in `notes.md`, the manual steps in
 * `how-to.md`) — and a step reads sections of it ({@link WANTED}); `edit-skill-rules.test.ts` keeps each step's reading
 * short and the rule codes in step with the builder's registry. A skill folder without `rules.md` (an older copy, the
 * frozen skills of a regression snapshot) is read the way it was before ({@link LEGACY_WANTED}).
 */

export type RulesKind =
  | "plan"
  | "sound"
  | "text"
  | "music"
  | "ambience"
  | "review"
  | "layout"
  | "voice"
  | "breakdown"
  | "shots"
  | "faces"
  | "prompt"
  | "reuse"
  | "thumbnail"
  | "storyboard"
  | "world"
  | "film"
  | "filmReview"
  | "pictures"
  | "threads";

/** Where the skills are (`SUNBEE_SKILLS_DIR`: another copy — a regression reads the skills frozen with its snapshot). */
export const SKILLS_DIR = () => process.env.SUNBEE_SKILLS_DIR || resolve(process.cwd(), ".claude", "skills");
const EDITING = "capcut-editing";
/** The editing craft every video format shares (principles, house numbers, words, motion, transitions, checks). */
const CRAFT = "video-craft";
/** Sound, music, ambience, the mix and the voice: every video format. */
const AUDIO = "audio-mix";
/** Stands for the video format's own skill ({@link FORMAT_SKILL}), resolved when a step reads its rules. */
export const FORMAT = "@format";
const SHOTS = "shot-design";
const ASSETS = "image-assets";
const THREADS = "threads-video-editing";

/** Each video format's own editing skill: its numbers (§2) override video-craft's, plus what only that format does. */
export const FORMAT_SKILL: Record<VideoFormat, string | null> = { image: EDITING, code: "code-video", clip: null };

type Wanted = Record<RulesKind, { skill: string; file: string; heading: RegExp }[]>;

/** A heading `## N.` for one of these section numbers. */
const sections = (...numbers: number[]) => new RegExp(`^## (?:${numbers.join("|")})\\.`);

/**
 * The sections each step reads. video-craft: 1 principles and who decides, 2 the house numbers, 3 layout, 4 words on
 * screen, 5 motion, 6 transitions, 12 checks before handing over. audio-mix: 7 choosing sounds, 8 levels/density/timing/mix,
 * 9 music, 10 ambience, 13 the voice's reading and its feeling. The format's own skill (capcut-editing for image videos):
 * 2 its own numbers, 3 its layout, 11 faults met. shot-design and image-assets keep their old numbers.
 */
export const WANTED: Wanted = {
  plan: [
    { skill: CRAFT, file: "rules.md", heading: sections(1, 2, 6) },
    { skill: FORMAT, file: "rules.md", heading: sections(2) },
    { skill: AUDIO, file: "rules.md", heading: sections(7, 9, 10) },
  ],
  sound: [
    { skill: CRAFT, file: "rules.md", heading: sections(2) },
    { skill: FORMAT, file: "rules.md", heading: sections(2) },
    { skill: AUDIO, file: "rules.md", heading: sections(7, 8) },
  ],
  text: [
    { skill: CRAFT, file: "rules.md", heading: sections(2, 4, 5) },
    { skill: FORMAT, file: "rules.md", heading: sections(2) },
  ],
  review: [
    { skill: CRAFT, file: "rules.md", heading: sections(1, 2, 3, 4, 5, 6, 12) },
    { skill: FORMAT, file: "rules.md", heading: sections(2, 3, 11) },
    { skill: AUDIO, file: "rules.md", heading: sections(8) },
  ],
  layout: [
    { skill: CRAFT, file: "rules.md", heading: sections(2, 3, 4) },
    { skill: FORMAT, file: "rules.md", heading: sections(2, 3, 11) },
  ],
  music: [
    { skill: CRAFT, file: "rules.md", heading: sections(2) },
    { skill: FORMAT, file: "rules.md", heading: sections(2) },
    { skill: AUDIO, file: "rules.md", heading: sections(8, 9) },
  ],
  ambience: [
    { skill: CRAFT, file: "rules.md", heading: sections(2) },
    { skill: FORMAT, file: "rules.md", heading: sections(2) },
    { skill: AUDIO, file: "rules.md", heading: sections(8, 10) },
  ],
  voice: [
    { skill: CRAFT, file: "rules.md", heading: sections(2) },
    { skill: FORMAT, file: "rules.md", heading: sections(2) },
    { skill: AUDIO, file: "rules.md", heading: sections(13) },
  ],
  breakdown: [{ skill: SHOTS, file: "rules.md", heading: sections(0, 1, 2, 3, 4, 5, 6, 7, 11) }],
  shots: [{ skill: SHOTS, file: "rules.md", heading: sections(0, 1, 2, 3, 4, 5, 6, 8, 10, 11) }],
  faces: [{ skill: SHOTS, file: "rules.md", heading: sections(12) }],
  prompt: [
    { skill: SHOTS, file: "rules.md", heading: sections(9) },
    { skill: ASSETS, file: "rules.md", heading: sections(7) },
  ],
  reuse: [
    { skill: SHOTS, file: "rules.md", heading: sections(3, 5, 8) },
    { skill: ASSETS, file: "rules.md", heading: sections(5) },
  ],
  pictures: [{ skill: ASSETS, file: "rules.md", heading: sections(3, 7, 8) }],
  threads: [{ skill: THREADS, file: "rules.md", heading: sections(1, 2, 3) }],
  thumbnail: [
    { skill: ASSETS, file: "rules.md", heading: sections(8) },
    { skill: SHOTS, file: "rules.md", heading: sections(9) },
  ],
  storyboard: [{ skill: FORMAT, file: "rules.md", heading: sections(1) }],
  world: [{ skill: FORMAT, file: "rules.md", heading: sections(6) }],
  film: [
    { skill: CRAFT, file: "rules.md", heading: sections(2, 4, 6) },
    { skill: FORMAT, file: "rules.md", heading: sections(1, 2, 3, 4, 5, 11) },
  ],
  filmReview: [
    { skill: CRAFT, file: "rules.md", heading: sections(1, 2, 3, 4, 5, 6, 12) },
    { skill: FORMAT, file: "rules.md", heading: sections(1, 2, 3, 4, 5, 11) },
  ],
};

/**
 * What each step read when capcut-editing's `rules.md` still held every editing rule (a skills folder frozen before the
 * split — a regression snapshot — is read this way).
 */
const PRESPLIT_WANTED: Wanted = {
  ...WANTED,
  plan: [{ skill: EDITING, file: "rules.md", heading: sections(1, 2, 6, 7, 9, 10) }],
  sound: [{ skill: EDITING, file: "rules.md", heading: sections(2, 7, 8) }],
  text: [{ skill: EDITING, file: "rules.md", heading: sections(2, 4, 5) }],
  review: [{ skill: EDITING, file: "rules.md", heading: sections(1, 2, 3, 4, 5, 6, 8, 11, 12) }],
  layout: [{ skill: EDITING, file: "rules.md", heading: sections(2, 3, 4, 11) }],
  music: [{ skill: EDITING, file: "rules.md", heading: sections(2, 8, 9) }],
  ambience: [{ skill: EDITING, file: "rules.md", heading: sections(2, 8, 10) }],
  voice: [{ skill: EDITING, file: "rules.md", heading: sections(2, 13) }],
};

/** The sections each kind read before the skills had `rules.md`, per skill file: a regex on the `## ` heading. */
const LEGACY_WANTED: Wanted = {
  plan: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:0\.|1\.|3\.|9\.|10\.)/ },
    { skill: EDITING, file: "transitions.md", heading: /^## (?:0\.|1\.|2\.|3\.|5\.|7\.|8\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|1\.|2\.|3\.|5\.|6\.|8\.)/ },
  ],
  // (Every rule section of sound.md, levels and finding sounds too, and the faults met — 28/11/2026, user: "chọn sound
  // effect cũng chưa hợp lí, sound chưa dc hay".)
  sound: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:8\.|9\.|10\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.)/ },
  ],
  // (Words and their motion: all of the formulas with numbers (motion §3) and the faults seen (§7, text §4) too — 28/11/2026,
  // user: "chưa đọc kĩ các skill và animation".)
  text: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "text.md", heading: /^## (?:1\.|2\.|3\.|4\.|6\.)/ },
    { skill: EDITING, file: "motion.md", heading: /^## (?:1\.|2\.|3\.|4\.|7\.|8\.)/ },
  ],
  // The AI that LOOKS at the built video: the house numbers, the faults already met with their fixes (SKILL §8), the
  // self-checks (§7), how words and pictures move and where words go, and what a cut or a transition may do.
  review: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:0\.|1\.|6\.|7\.|8\.|9\.|10\.)/ },
    { skill: EDITING, file: "transitions.md", heading: /^## (?:0\.|1\.|2\.|3\.|5\.|7\.|8\.)/ },
    { skill: EDITING, file: "text.md", heading: /^## (?:2\.|3\.|4\.|6\.)/ },
    { skill: EDITING, file: "motion.md", heading: /^## (?:1\.|2\.|3\.|4\.|6\.|7\.|8\.)/ },
  ],
  // The AI that lays the boxes: where things go (the layout steps of the edit, the numbers, the faults met, the composition of words).
  layout: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:6\.|8\.|9\.|10\.)/ },
    { skill: EDITING, file: "text.md", heading: /^## 2\./ },
    { skill: EDITING, file: "motion.md", heading: /^## (?:3\.|4\.|7\.)/ },
  ],
  music: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|2\.|4\.|6\.|8\.)/ },
  ],
  ambience: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|1\.|2\.|6\.|8\.)/ },
  ],
  // The old skill had no voice rules: the step follows its own prompt only.
  voice: [],
  storyboard: [],
  world: [],
  film: [],
  filmReview: [],
  pictures: [],
  threads: [],
  breakdown: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:[0-7]\.|11\.)/ }],
  shots: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:[0-6]\.|8\.|10\.|11\.)/ }],
  faces: [],
  prompt: [{ skill: SHOTS, file: "SKILL.md", heading: /^## 9\./ }],
  reuse: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:3\.|5\.|8\.)/ }],
  // The scene thumbnail of a shot (one whole picture of it, drawn before its separate pictures): what it shows and how
  // (image-assets §8), and how each shot size and angle is drawn (shot-design §9).
  thumbnail: [
    { skill: ASSETS, file: "SKILL.md", heading: /^## 8\./ },
    { skill: SHOTS, file: "SKILL.md", heading: /^## 9\./ },
  ],
};

export interface Section {
  heading: string;
  body: string;
}

/** A markdown file cut at its `## ` headings (text before the first one is dropped). */
export function sectionsOf(markdown: string): Section[] {
  const sections: Section[] = [];
  let current: Section | null = null;
  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    if (line.startsWith("## ")) {
      current = { heading: line, body: "" };
      sections.push(current);
    } else if (current) {
      current.body += `${line}\n`;
    }
  }
  return sections;
}

const cached = new Map<string, { stamp: string; text: string }>();

interface Picked {
  skill: string;
  file: string;
  sections: Section[];
}

/** A step's reading list with the format's own skill put in place of {@link FORMAT} (null: the format has none). */
function resolved(list: Wanted[RulesKind], format: VideoFormat): Wanted[RulesKind] | null {
  const own = FORMAT_SKILL[format];
  if (list.some((w) => w.skill === FORMAT) && !own) return null;
  return list.map((w) => (w.skill === FORMAT ? { ...w, skill: own! } : w));
}

/**
 * What a step reads, file by file (null when a skill's folder isn't there). `stamp` changes when a file changes. An image
 * video falls back to the pre-split reading, then to the one from before `rules.md`, when the skills folder is older.
 */
function pickedFor(kind: RulesKind, format: VideoFormat): { stamp: string; read: () => Picked[] } | null {
  const own = resolved(WANTED[kind], format);
  if (!own) throw new Error(`Dạng video '${format}' chưa có bộ luật riêng`);
  const tables = format === "image" ? [own, PRESPLIT_WANTED[kind], LEGACY_WANTED[kind]] : [own];
  const fileOf = (w: Wanted[RulesKind][number]) => join(SKILLS_DIR(), w.skill, w.file);
  const wanted = tables.find((list) => list.every((w) => existsSync(fileOf(w))));
  if (!wanted) return null;
  const files = wanted.map(fileOf);
  return {
    stamp: files.map((f) => `${f}:${statSync(f).mtimeMs}`).join("|"),
    read: () =>
      wanted.map((w, i) => ({
        skill: w.skill,
        file: w.file,
        sections: sectionsOf(readFileSync(files[i]!, "utf8")).filter((s) => w.heading.test(s.heading)),
      })),
  };
}

/** The sections a step reads, in order, before they are joined into one text (empty when the skills aren't there). */
export function readSections(kind: RulesKind, format: VideoFormat = "image"): Section[] {
  return pickedFor(kind, format)?.read().flatMap((p) => p.sections) ?? [];
}

/** Section number → its non-empty lines, sorted (headings left out: the two halves of a split section have their own). */
export function linesBySection(list: Section[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const s of list) {
    const n = /^## (\d+)\./.exec(s.heading)?.[1] ?? s.heading;
    const lines = s.body.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim() !== "");
    (out[n] ??= []).push(...lines);
  }
  for (const n of Object.keys(out)) out[n]!.sort();
  return out;
}

/**
 * The text each step read before the rulebook was split (`scripts/snapshot-skill-sections.ts`). The rules text is part
 * of every AI answer's cache key, so while an image video's step reads exactly the same lines it is given exactly the old
 * text: the split re-asks nothing. A changed rule line ends that for the step (as any rule change re-asked before).
 */
export const BEFORE_SPLIT_FILE = join(import.meta.dirname, "rules-before-split.json");
let beforeSplit: Partial<Record<RulesKind, { text: string; sections: Section[] }>> | undefined;
function textBeforeSplit(kind: RulesKind, now: Section[]): string | null {
  beforeSplit ??= existsSync(BEFORE_SPLIT_FILE) ? JSON.parse(readFileSync(BEFORE_SPLIT_FILE, "utf8")) : {};
  const frozen = beforeSplit![kind];
  if (!frozen) return null;
  return JSON.stringify(linesBySection(now)) === JSON.stringify(linesBySection(frozen.sections)) ? frozen.text : null;
}

/** The sections joined into the text an AI reads: `### skill/file` before each file's sections. */
function joined(picked: Picked[]): string {
  const parts: string[] = [];
  for (const p of picked) {
    if (p.sections.length === 0) continue;
    parts.push(`### ${p.skill}/${p.file}`, ...p.sections.map((s) => `${s.heading}\n${s.body.trim()}`));
  }
  return parts.join("\n\n");
}

/**
 * The rules a step reads, as one text for its AI (null when the skill's folder isn't there — an installed app without the
 * repo's `.claude` folder: the step then follows its own built-in rules only). Read again when a file changes.
 */
export function editSkillRules(kind: RulesKind = "plan"): string | null {
  return rulesFor(kind, "image");
}

/** A step's rules as a block for the request's text ("" when the skills aren't there). */
export function skillBlock(kind: RulesKind, lead = "LUẬT CỦA SKILL (đọc kỹ rồi áp dụng; khi lệch với hướng dẫn trên thì luật skill thắng):"): string {
  const rules = editSkillRules(kind);
  return rules ? `\n\n${lead}\n${rules}` : "";
}

/**
 * The steps that exist only for image videos (ChatGPT stills laid by the image builder): another format has its own
 * (a code video plans and reviews its film with `film` / `filmReview`).
 */
export const IMAGE_ONLY_KINDS: ReadonlySet<RulesKind> = new Set<RulesKind>(["plan", "review", "layout", "prompt", "reuse", "thumbnail", "faces", "pictures"]);

/** The steps that exist only for code videos (a place painted in code). */
export const CODE_ONLY_KINDS: ReadonlySet<RulesKind> = new Set<RulesKind>(["storyboard", "world", "film", "filmReview"]);

/**
 * A format's own skill must hold every section its steps read: a missing one would leave the step without the format's
 * numbers (a code video's sound step without code-video §2) and no one would notice.
 */
function missingOwnSections(kind: RulesKind, format: VideoFormat, read: Picked[]): void {
  const own = FORMAT_SKILL[format];
  for (const w of WANTED[kind]) {
    if (w.skill !== FORMAT) continue;
    const got = read.filter((p) => p.skill === own).flatMap((p) => p.sections.map((s) => /^## (\d+)\./.exec(s.heading)?.[1]));
    const wanted = /\(\?:([\d|]+)\)/.exec(w.heading.source)?.[1]?.split("|") ?? [];
    const missing = wanted.filter((n) => !got.includes(n));
    if (missing.length) throw new Error(`Luật '${kind}' của video '${format}': ${own}/rules.md thiếu mục ${missing.map((n) => `## ${n}.`).join(", ")}`);
  }
}

/** The rules of a step for a video format, joined from the skill files as they are now (no pre-split text). */
export function assembledRules(kind: RulesKind, format: VideoFormat): string | null {
  const picked = pickedFor(kind, format);
  return picked ? joined(picked.read()) : null;
}

/**
 * The rules a step reads for a video of this format: video-craft + audio-mix + the format's own skill. Throws when the
 * step is an image video's own and the format isn't image, or when the format has no rulebook of its own yet.
 */
export function rulesFor(kind: RulesKind, format: VideoFormat): string | null {
  if (format !== "image" && IMAGE_ONLY_KINDS.has(kind)) throw new Error(`Luật '${kind}' chỉ dành cho video dạng ảnh`);
  if (format !== "code" && CODE_ONLY_KINDS.has(kind)) throw new Error(`Luật '${kind}' chỉ dành cho video vẽ bằng code`);
  const picked = pickedFor(kind, format);
  if (!picked) return null;
  const key = `${format}:${kind}`;
  const known = cached.get(key);
  if (known?.stamp === picked.stamp) return known.text;
  const read = picked.read();
  if (format !== "image") missingOwnSections(kind, format, read);
  const text = (format === "image" ? textBeforeSplit(kind, read.flatMap((p) => p.sections)) : null) ?? joined(read);
  cached.set(key, { stamp: picked.stamp, text });
  return text;
}
