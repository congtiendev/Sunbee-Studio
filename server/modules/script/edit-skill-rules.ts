import { existsSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * The rules each AI step READS when it works, straight from the skills in `.claude/skills/`. A step is done by reading
 * the script and the scenes, reading these rules, applying them, then looking back at the result against them
 * (`edit-plan-review.ts`, `sound-picks-review.ts`, `text-direction-review.ts`, the shot-plan checks) — so a change to a
 * skill changes the next result without a change to the code.
 *
 * What a step reads (`kind`):
 *  - from `capcut-editing` (editing):
 *    - `plan`  — the edit plan (a transition for each shot, a place and a bed for each scene, the sounds of what
 *                happens): the house rules (`SKILL.md` §9, which rule over every other file), how a transition and a
 *                sound are chosen;
 *    - `sound` — the choice of a sound for each moment: the house rules and `sound.md`;
 *    - `text`  — how on-screen words move and how they are drawn: the house rules, `text.md`, `motion.md`'s way of choosing;
 *    - `music` — where background music is needed and which track: the house rules and `sound.md` (the layers, levels, profiles);
 *    - `ambience` — the sound of the place under a scene: the house rules and `sound.md` (how a place is heard, the layers);
 *    - `voice` — how a line is read aloud (mood, pace, laugh/sigh/throat-clear cues): the house rules and §13;
 *  - from `shot-design` (breaking a scene into shots):
 *    - `breakdown` — the scene breakdown (`script.analyze`): what the viewer must see, actions written as beginning –
 *                    middle – end, what to note so the shots can be planned;
 *    - `shots`     — shot planning (`script.planShots`): shot size from what the viewer must see, the angle as where the
 *                    viewer stands, the three beats of an action, the odd angle, pacing, how each becomes pictures;
 *    - `prompt`    — an image prompt (`asset.imagePrompt`): how each shot size and angle is written into the picture;
 *    - `thumbnail` — the scene thumbnail of a shot (`asset.imagePrompt` in thumbnail mode): image-assets §8 + shot-design §9;
 *    - `reuse`     — the table of pictures to share (`script.planReuse`): the angles a place is seen from, what is its own
 *                    picture (the odd angle, the foreground frame), and the cost of pictures.
 *
 * Only the RULE sections go in, and whole: a section is never cut short. Since giai đoạn 8 (29/11/2026) each skill keeps
 * its rules in `rules.md` — short numbered rules, no dates or stories (those are in `notes.md`, the manual steps in
 * `how-to.md`) — and a step reads sections of it ({@link WANTED}); `edit-skill-rules.test.ts` keeps each step's reading
 * short and the rule codes in step with the builder's registry. A skill folder without `rules.md` (an older copy, the
 * frozen skills of a regression snapshot) is read the way it was before ({@link LEGACY_WANTED}).
 */

export type RulesKind = "plan" | "sound" | "text" | "music" | "ambience" | "review" | "layout" | "voice" | "breakdown" | "shots" | "prompt" | "reuse" | "thumbnail";

/** Where the skills are (`SUNBEE_SKILLS_DIR`: another copy — a regression reads the skills frozen with its snapshot). */
export const SKILLS_DIR = () => process.env.SUNBEE_SKILLS_DIR || resolve(process.cwd(), ".claude", "skills");
const EDITING = "capcut-editing";
const SHOTS = "shot-design";
const ASSETS = "image-assets";

type Wanted = Record<RulesKind, { skill: string; file: string; heading: RegExp }[]>;

/** A heading `## N.` for one of these section numbers. */
const sections = (...numbers: number[]) => new RegExp(`^## (?:${numbers.join("|")})\\.`);

/**
 * The sections of each skill's `rules.md` each step reads. capcut-editing: 1 principles and who decides, 2 the house
 * numbers, 3 layout, 4 words on screen, 5 motion, 6 transitions, 7 choosing sounds, 8 levels/density/timing/mix, 9 music,
 * 10 ambience, 11 faults met, 12 checks before handing over, 13 the voice's reading and its feeling. shot-design and image-assets keep their old numbers.
 */
export const WANTED: Wanted = {
  plan: [{ skill: EDITING, file: "rules.md", heading: sections(1, 2, 6, 7, 9, 10) }],
  sound: [{ skill: EDITING, file: "rules.md", heading: sections(2, 7, 8) }],
  text: [{ skill: EDITING, file: "rules.md", heading: sections(2, 4, 5) }],
  review: [{ skill: EDITING, file: "rules.md", heading: sections(1, 2, 3, 4, 5, 6, 8, 11, 12) }],
  layout: [{ skill: EDITING, file: "rules.md", heading: sections(2, 3, 4, 11) }],
  music: [{ skill: EDITING, file: "rules.md", heading: sections(2, 8, 9) }],
  ambience: [{ skill: EDITING, file: "rules.md", heading: sections(2, 8, 10) }],
  voice: [{ skill: EDITING, file: "rules.md", heading: sections(2, 13) }],
  breakdown: [{ skill: SHOTS, file: "rules.md", heading: sections(0, 1, 2, 3, 4, 5, 6, 7, 11) }],
  shots: [{ skill: SHOTS, file: "rules.md", heading: sections(0, 1, 2, 3, 4, 5, 6, 8, 10, 11) }],
  prompt: [{ skill: SHOTS, file: "rules.md", heading: sections(9) }],
  reuse: [{ skill: SHOTS, file: "rules.md", heading: sections(3, 5, 8) }],
  thumbnail: [
    { skill: ASSETS, file: "rules.md", heading: sections(8) },
    { skill: SHOTS, file: "rules.md", heading: sections(9) },
  ],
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
  breakdown: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:[0-7]\.|11\.)/ }],
  shots: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:[0-6]\.|8\.|10\.|11\.)/ }],
  prompt: [{ skill: SHOTS, file: "SKILL.md", heading: /^## 9\./ }],
  reuse: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:3\.|5\.|8\.)/ }],
  // The scene thumbnail of a shot (one whole picture of it, drawn before its separate pictures): what it shows and how
  // (image-assets §8), and how each shot size and angle is drawn (shot-design §9).
  thumbnail: [
    { skill: ASSETS, file: "SKILL.md", heading: /^## 8\./ },
    { skill: SHOTS, file: "SKILL.md", heading: /^## 9\./ },
  ],
};

interface Section {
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

/**
 * The rules a step reads, as one text for its AI (null when the skill's folder isn't there — an installed app without the
 * repo's `.claude` folder: the step then follows its own built-in rules only). Read again when a file changes.
 */
export function editSkillRules(kind: RulesKind = "plan"): string | null {
  const hasRules = (skill: string) => existsSync(join(SKILLS_DIR(), skill, "rules.md"));
  const wanted = WANTED[kind].every((w) => hasRules(w.skill)) ? WANTED[kind] : LEGACY_WANTED[kind];
  const files = wanted.map((w) => join(SKILLS_DIR(), w.skill, w.file));
  if (!files.every((f) => existsSync(f))) return null;
  const stamp = files.map((f) => `${f}:${statSync(f).mtimeMs}`).join("|");
  const known = cached.get(kind);
  if (known?.stamp === stamp) return known.text;
  const parts: string[] = [];
  wanted.forEach((w, i) => {
    const picked = sectionsOf(readFileSync(files[i]!, "utf8")).filter((s) => w.heading.test(s.heading));
    if (picked.length === 0) return;
    parts.push(`### ${w.skill}/${w.file}`, ...picked.map((s) => `${s.heading}\n${s.body.trim()}`));
  });
  const text = parts.join("\n\n");
  cached.set(kind, { stamp, text });
  return text;
}
