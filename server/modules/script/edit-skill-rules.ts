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
 *  - from `shot-design` (breaking a scene into shots):
 *    - `breakdown` — the scene breakdown (`script.analyze`): what the viewer must see, actions written as beginning –
 *                    middle – end, what to note so the shots can be planned;
 *    - `shots`     — shot planning (`script.planShots`): shot size from what the viewer must see, the angle as where the
 *                    viewer stands, the three beats of an action, the odd angle, pacing, how each becomes pictures;
 *    - `prompt`    — an image prompt (`asset.imagePrompt`): how each shot size and angle is written into the picture;
 *    - `reuse`     — the table of pictures to share (`script.planReuse`): the angles a place is seen from, what is its own
 *                    picture (the odd angle, the foreground frame), and the cost of pictures.
 *
 * Only the RULE sections go in (not the notes on where a lesson came from, how to do it by hand in CapCut, or the appendix
 * on what the code does today), and whole: a section is never cut short.
 */

export type RulesKind = "plan" | "sound" | "text" | "music" | "ambience" | "breakdown" | "shots" | "prompt" | "reuse";

const SKILLS_DIR = () => resolve(process.cwd(), ".claude", "skills");
const EDITING = "capcut-editing";
const SHOTS = "shot-design";

/** The sections each kind reads, per skill file: a regex on the `## ` heading. */
const WANTED: Record<RulesKind, { skill: string; file: string; heading: RegExp }[]> = {
  plan: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:0\.|1\.|3\.|9\.|10\.)/ },
    { skill: EDITING, file: "transitions.md", heading: /^## (?:0\.|1\.|2\.|3\.|5\.|7\.|8\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|1\.|2\.|3\.|5\.|6\.|8\.)/ },
  ],
  sound: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|1\.|2\.|3\.|5\.|6\.|8\.)/ },
  ],
  text: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "text.md", heading: /^## (?:1\.|2\.|3\.|6\.)/ },
    { skill: EDITING, file: "motion.md", heading: /^## (?:1\.|2\.|4\.)/ },
  ],
  music: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|2\.|4\.|6\.|8\.)/ },
  ],
  ambience: [
    { skill: EDITING, file: "SKILL.md", heading: /^## (?:9\.|10\.)/ },
    { skill: EDITING, file: "sound.md", heading: /^## (?:0\.|1\.|2\.|6\.|8\.)/ },
  ],
  breakdown: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:[0-7]\.|11\.)/ }],
  shots: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:[0-6]\.|8\.|10\.|11\.)/ }],
  prompt: [{ skill: SHOTS, file: "SKILL.md", heading: /^## 9\./ }],
  reuse: [{ skill: SHOTS, file: "SKILL.md", heading: /^## (?:3\.|5\.|8\.)/ }],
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

const cached = new Map<RulesKind, { stamp: string; text: string }>();

/**
 * The rules a step reads, as one text for its AI (null when the skill's folder isn't there — an installed app without the
 * repo's `.claude` folder: the step then follows its own built-in rules only). Read again when a file changes.
 */
export function editSkillRules(kind: RulesKind = "plan"): string | null {
  const wanted = WANTED[kind];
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
