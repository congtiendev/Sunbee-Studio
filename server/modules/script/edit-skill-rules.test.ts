import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { RULES } from "../edit-plan/rules/registry.js";
import { assembledRules, CODE_ONLY_KINDS, editSkillRules, FORMAT, FORMAT_SKILL, rulesFor, sectionsOf, SKILLS_DIR, WANTED, type RulesKind } from "./edit-skill-rules.js";

/**
 * The skills the app's AI reads stay short and in step with the code (plan "tối ưu quy trình", giai đoạn 8, 29/11/2026):
 * 258 KB of skills, 15–73k characters per step, half of it dated stories — each step now reads a short `rules.md`.
 */

const KINDS = Object.keys(WANTED) as RulesKind[];
/** The steps an image video reads (the code video's own steps are tested apart). */
const IMAGE_KINDS = KINDS.filter((k) => !CODE_ONLY_KINDS.has(k));
/** What one step may read (the reviewers look at everything, so they read more; the film plan reads code-video §1–5 whole). */
const LIMIT: Partial<Record<RulesKind, number>> = { review: 22_000, filmReview: 22_000, film: 19_000 };
const DEFAULT_LIMIT = 12_500;

const rulesFile = (skill: string) => join(SKILLS_DIR(), skill, "rules.md");
/** Every format's own skill a step may read in place of {@link FORMAT}. */
const formatSkills = [...new Set(Object.values(FORMAT_SKILL).filter((s): s is string => !!s))];
const skillsOf = (skill: string) => (skill === FORMAT ? formatSkills : [skill]);
const skills = [...new Set(KINDS.flatMap((k) => WANTED[k].flatMap((w) => skillsOf(w.skill))))];
/** The editing rulebooks: shared craft, shared sound, and each format's own. */
const EDITING_BOOKS = ["video-craft", "audio-mix", ...formatSkills];
const ready = skills.every((skill) => existsSync(rulesFile(skill)));

void test("every skill the app reads has its rules.md", () => {
  assert.deepEqual(skills.filter((skill) => !existsSync(rulesFile(skill))), []);
});

void test("each step reads a short rulebook, and every section it asks for is there", { skip: !ready }, () => {
  for (const kind of IMAGE_KINDS) {
    const text = editSkillRules(kind);
    assert.ok(text, `${kind}: không đọc được luật`);
    const limit = LIMIT[kind] ?? DEFAULT_LIMIT;
    assert.ok(text.length <= limit, `${kind}: ${text.length} ký tự > ${limit}`);
    for (const w of WANTED[kind]) {
      const numbers = /\(\?:([\d|]+)\)/.exec(w.heading.source)![1]!.split("|");
      // An image video's reading: the format's own skill is capcut-editing (code-video's sections are tested below).
      for (const skill of w.skill === FORMAT ? [FORMAT_SKILL.image!] : [w.skill]) {
        const headings = sectionsOf(readFileSync(rulesFile(skill), "utf8")).map((s) => s.heading);
        for (const n of numbers)
          assert.ok(
            headings.some((h) => h.startsWith(`## ${n}.`)),
            `${kind}: ${skill}/rules.md thiếu mục ## ${n}.`,
          );
      }
    }
  }
});

void test("rules.md holds rules only: no dates, versions or stories", { skip: !ready }, () => {
  for (const skill of skills) {
    const text = readFileSync(rulesFile(skill), "utf8");
    const found = [
      ...(text.match(/\b20\d\d\b/g) ?? []),
      ...(text.match(/\bV\d{1,3}\b/g) ?? []),
      ...(text.match(/\b(?:1[3-9]|2\d|3[01])\/(?:1[0-2]|0?[1-9])\b/g) ?? []),
    ];
    assert.deepEqual(found, [], `${skill}/rules.md có ngày tháng / tên phiên bản: ${found.join(", ")}`);
    const unnumbered = sectionsOf(text).filter((s) => !/^## \d+\. /.test(s.heading));
    assert.deepEqual(unnumbered.map((s) => s.heading), [], `${skill}/rules.md có mục không đánh số`);
  }
});

void test("the builder's rule codes and the rulebook's agree both ways", { skip: !ready }, () => {
  const codes = new Set(RULES.map((r) => r.id).filter((id) => /^[A-Z][A-Z0-9_]+$/.test(id)));
  const text = EDITING_BOOKS.map((skill) => readFileSync(rulesFile(skill), "utf8")).join("\n");
  const cited = new Set([...text.matchAll(/\[([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\]/g)].map((m) => m[1]!));
  assert.deepEqual(
    [...codes].filter((id) => !cited.has(id)),
    [],
    `luật của bộ dựng chưa có trong ${EDITING_BOOKS.join(" / ")}`,
  );
  for (const skill of skills) {
    const other = readFileSync(rulesFile(skill), "utf8");
    const unknown = [...other.matchAll(/\[([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\]/g)].map((m) => m[1]!).filter((id) => !codes.has(id) && !id.startsWith("CODE_"));
    assert.deepEqual(unknown, [], `${skill}/rules.md dẫn mã không có trong sổ đăng ký`);
  }
});

const numbersOf = (skill: string) => sectionsOf(readFileSync(rulesFile(skill), "utf8")).map((s) => Number(/^## (\d+)\./.exec(s.heading)![1]));

void test("no rule line is written in two of the editing rulebooks", { skip: !ready }, () => {
  const seen = new Map<string, string>();
  for (const skill of EDITING_BOOKS)
    for (const s of sectionsOf(readFileSync(rulesFile(skill), "utf8")))
      for (const line of s.body.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("- "))) {
        assert.ok(!seen.has(line), `dòng có ở cả ${seen.get(line)} và ${skill}: ${line.slice(0, 80)}`);
        seen.set(line, skill);
      }
});

void test("capcut-editing keeps only what image videos alone do; audio-mix holds the sound and the voice", { skip: !ready }, () => {
  const shared = [1, 4, 5, 6, 7, 8, 9, 10, 12, 13];
  assert.deepEqual(numbersOf("capcut-editing").filter((n) => shared.includes(n)), [], "capcut-editing còn mục dùng chung");
  assert.deepEqual(numbersOf("audio-mix"), [7, 8, 9, 10, 13]);
});

void test("rulesFor: an image video reads what editSkillRules gives; image-only steps refuse other formats", { skip: !ready }, () => {
  assert.equal(rulesFor("layout", "image"), editSkillRules("layout"));
  assert.throws(() => rulesFor("layout", "clip"), /chỉ dành cho video dạng ảnh/);
  assert.throws(() => rulesFor("sound", "clip"), /chưa có bộ luật riêng/);
  assert.throws(() => rulesFor("plan", "code"), /chỉ dành cho video dạng ảnh/);
  // A shared step of a code video reads code-video §2 (its own numbers) with video-craft's.
  assert.match(rulesFor("sound", "code")!, /### code-video\/rules\.md\n\n## 2\./);
});

void test("a code video's film steps read video-craft §2 and code-video's camera; no other format may", { skip: !ready }, () => {
  for (const kind of ["film", "filmReview"] as const) {
    const text = rulesFor(kind, "code")!;
    assert.match(text, /### video-craft\/rules\.md\n/, kind);
    assert.match(text, /\n## 2\. Số chung của nhà/, kind);
    assert.match(text, /\n## 3\. Máy quay/, kind);
    const limit = LIMIT[kind] ?? DEFAULT_LIMIT;
    assert.ok(text.length <= limit, `${kind}: ${text.length} ký tự > ${limit}`);
    assert.throws(() => rulesFor(kind, "image"), /chỉ dành cho video vẽ bằng code/);
    assert.throws(() => rulesFor(kind, "clip"), /chỉ dành cho video vẽ bằng code/);
  }
});

/** The numbers with their unit in a line ("0,35 s", "8–12%", "6 frame"), written one way. */
const measured = (line: string) =>
  [...line.matchAll(/(\d+(?:,\d+)?(?:\s*[–→-]\s*\d+(?:,\d+)?)*)\s*(%|ms|s|frame)(?![\p{L}])/gu)].map((m) => `${m[1]!.replace(/\s+/g, "")}${m[2]}`);
/** The things whose numbers video-craft sets for every format: a format's own line on them with other numbers overrides it. */
const OVERRIDABLE = ["đẩy máy", "pop", "chữ vào", "chuyển cảnh"];

void test("a code-video number that differs from video-craft's is written as an override with its reason", { skip: !ready }, () => {
  const craft = readFileSync(rulesFile("video-craft"), "utf8").split("\n");
  const own = sectionsOf(readFileSync(rulesFile("code-video"), "utf8")).find((s) => s.heading.startsWith("## 2."))!;
  let overrides = 0;
  for (const line of own.body.split("\n").filter((l) => l.startsWith("- "))) {
    const lower = line.toLowerCase();
    for (const key of OVERRIDABLE.filter((k) => lower.includes(k))) {
      const ours = measured(line);
      const theirs = craft.filter((l) => l.toLowerCase().includes(key)).flatMap(measured);
      if (!ours.length || !theirs.length || ours.every((n) => theirs.includes(n))) continue;
      overrides++;
      assert.match(line, /^- Ghi đè video-craft §\d+: /, `số khác video-craft về "${key}" mà không ghi đè: ${line.slice(0, 100)}`);
      assert.match(line, / — vì /, `dòng ghi đè thiếu lý do: ${line.slice(0, 100)}`);
    }
  }
  assert.ok(overrides >= 1, "code-video §2 phải ghi đè ít nhất số pop của video-craft");
});

void test("the film plan, which doesn't read video-craft §5, reads code-video's own story camera instead", { skip: !ready }, () => {
  const craft = readFileSync(rulesFile("video-craft"), "utf8");
  assert.match(craft, /Máy kể chuyện: .*\[CAM_STORY\]/, "video-craft §5 vẫn có máy kể chuyện");
  // film reads video-craft §2/§4/§6, not §5: its camera on a story comes from code-video §2's override of it.
  const film = rulesFor("film", "code")!;
  assert.doesNotMatch(film, /\[CAM_STORY\]/);
  assert.match(film, /^- Ghi đè video-craft §5: "Máy kể chuyện[^\n]* — vì /m);
});

void test("a code video's world step reads code-video §6; no other format may", { skip: !ready }, () => {
  const text = rulesFor("world", "code")!;
  assert.match(text, /^### code-video\/rules\.md\n\n## 6\. Vẽ thế giới/);
  assert.ok(text.length <= DEFAULT_LIMIT, `world: ${text.length}`);
  assert.throws(() => rulesFor("world", "image"), /chỉ dành cho video vẽ bằng code/);
  assert.throws(() => rulesFor("world", "clip"), /chỉ dành cho video vẽ bằng code/);
});

void test("a code video's storyboard step reads code-video §1 only (cinecode's own text comes whole with the task); no other format may", { skip: !ready }, () => {
  const text = rulesFor("storyboard", "code")!;
  assert.doesNotMatch(text, /cinematic-shots/);
  assert.match(text, /\n## 1\. Ai quyết gì/);
  assert.doesNotMatch(text, /\n## 6\. Vẽ thế giới/);
  assert.throws(() => rulesFor("storyboard", "image"), /chỉ dành cho video vẽ bằng code/);
});

void test("rulesFor: a shared step reads the format's own numbers, not capcut-editing's", { skip: !ready }, () => {
  mkdirSync(join(process.cwd(), "data", "scratch"), { recursive: true });
  const dir = mkdtempSync(join(process.cwd(), "data", "scratch", "skills-test-"));
  const before = { dir: process.env.SUNBEE_SKILLS_DIR, clip: FORMAT_SKILL.clip };
  try {
    for (const skill of ["video-craft", "audio-mix", "capcut-editing"]) cpSync(join(SKILLS_DIR(), skill), join(dir, skill), { recursive: true });
    mkdirSync(join(dir, "clip-test"));
    writeFileSync(join(dir, "clip-test", "rules.md"), "# t\n\n## 2. Số riêng\n\n- X số riêng của clip\n");
    process.env.SUNBEE_SKILLS_DIR = dir;
    FORMAT_SKILL.clip = "clip-test";
    const text = rulesFor("sound", "clip")!;
    assert.match(text, /X số riêng của clip/);
    const imageOwn = sectionsOf(readFileSync(join(dir, "capcut-editing", "rules.md"), "utf8")).find((s) => s.heading.startsWith("## 2."))!;
    for (const line of imageOwn.body.split("\n").filter((l) => l.startsWith("- "))) assert.ok(!text.includes(line), `lọt dòng của capcut-editing: ${line}`);
  } finally {
    FORMAT_SKILL.clip = before.clip;
    if (before.dir === undefined) delete process.env.SUNBEE_SKILLS_DIR;
    else process.env.SUNBEE_SKILLS_DIR = before.dir;
    rmSync(dir, { recursive: true, force: true });
  }
});

void test("after the split each step's rulebook is still short", { skip: !ready }, () => {
  for (const kind of IMAGE_KINDS) {
    const text = assembledRules(kind, "image");
    assert.ok(text, kind);
    const limit = LIMIT[kind] ?? DEFAULT_LIMIT;
    assert.ok(text.length <= limit, `${kind}: ${text.length} ký tự > ${limit}`);
  }
});
