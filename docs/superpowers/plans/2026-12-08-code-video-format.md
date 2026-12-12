# Format video "dựng bằng code" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm format video thứ ba `code`: mỗi cảnh được vẽ bằng bộ họa sĩ 83 phong cách, làm chuyển động/đi máy bằng HyperFrames, khớp mốc từng từ tiếng Việt (WhisperX), xuất MP4 thẳng (và bản nháp CapCut khi cần). Bộ luật dựng cũ tách làm 3: `video-craft` (tay nghề dựng chung) và `audio-mix` (âm thanh, giọng) cho mọi format, `capcut-editing` chỉ còn phần riêng của video ảnh ChatGPT.

**Architecture:** AI quyết định, code thực thi. AI điền một kế hoạch phim JSON (cảnh mẫu, lớp có hệ số thị sai, khoá máy quay, động tác theo *chỉ số từ*) qua hàng đợi AI có kiểm schema. Code đổi chỉ số từ ra khung hình, áp luật nhà, render từng cảnh thành clip hình câm (cache theo hash), rồi ghép với âm thanh do `finish-plan.ts` dùng chung lo. Plan chia 7 giai đoạn. A (tách bộ luật) và B (nền móng + chạy thử một chương, có cổng đo) viết chi tiết đến từng bước. C–G chỉ phác ở cuối, và mỗi giai đoạn sẽ có plan riêng **sau khi** cổng B6 đạt, vì số đo của B quyết định cách làm C–G.

**Tech Stack:** HyperFrames (Apache-2.0, ghim `0.10.23`) + GSAP + `chrome-headless-shell`. ffmpeg 9 (có sẵn). Python `data/python` (torch 2.15 CPU có sẵn) + WhisperX + mô hình căn từ tiếng Việt `nguyenvulebinh/wav2vec2-base-vi`. Họa sĩ `cloveric/claude-drawing-skill` (MIT, numpy + Pillow). Node 22.23. Test: `node:test` chạy bằng `npx tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-08-code-video-research.md` (báo cáo nghiên cứu 08/12/2026). Thêm ba quyết định của người dùng trong buổi 08/12: bộ máy = **HyperFrames**; đầu ra = **MP4 thẳng, kèm xuất CapCut**; mốc từ = **cài WhisperX ngay**. Ngoài ra: "bộ luật dựng cũ dọn riêng sang chỉ dùng cho dạng video từ ảnh ChatGPT, còn lại theo skill của 83 dạng", rồi chốt "tách 3": `video-craft` + `audio-mix` dùng chung, `capcut-editing` chỉ cho video ảnh.

## Global Constraints

- Chạy local trên Windows, không Docker/WSL. Mọi thứ cài vào `data/` (Python `data/python`, mô hình `data/models`, bộ máy `data/code-video/`). Không ghi gì lên ổ C: của profile người dùng (`HF_HOME`, cache npm/pip trỏ vào `data/`).
- Cài gói npm/pip chỉ đúng các gói ghi trong plan này. Gói nào khác phải hỏi người dùng trước (AGENTS.md "Ask before installing packages").
- Test trên dữ liệu nháp (`SUNBEE_DATA_DIR`), không chạy script tạm trên `data/` thật. Chỉ ĐỌC kịch bản thật, không ghi.
- Mọi lời gọi AI là một task `defineTask` + `promptOf`, đi qua `providerFor`. Không gõ prompt cứng ở chỗ khác.
- Luật nằm trong `rules.md` của skill: có số mục `## N.`, không ngày tháng hay tên phiên bản. Đổi luật thì sửa `rules.md`, không sửa code.
- Render tất định: không `Math.random`/`Date.now`, không `onUpdate`, không CSS transition, không gọi mạng lúc render, phông nhúng sẵn. Chữ tiếng Việt chuẩn hoá NFC, phông phải qua `writesVietnamese`.
- Format `image` giữ nguyên hành vi: layout regression (`scripts/layout-regress.ts --compare`) phải ra **0 lớp đổi chỗ** sau giai đoạn A.
- Sau mỗi task chạy `npm run lint` (người dùng đã bỏ yêu cầu `npm run build` sau mỗi thay đổi, xem memory "Skip build check"). Chạy `npm run build` một lần ở cuối mỗi giai đoạn.

## Review Focus

1. **Prompt người dùng tự sửa vẫn nhắc `capcut-editing` / "rules.md §2"**: prompt override (`promptOf`) giữ chữ cũ. Mong đợi: luật vẫn được nạp đủ từ 3 skill, chỉ có nhãn trong prompt lệch. Test ở A1 (fixture) và A3 khẳng định bộ đọc luật không phụ thuộc chữ trong prompt.
2. **Cảnh không có lời** (`narration` rỗng): không có từ để căn. Mong đợi: không gọi WhisperX, mốc từ là mảng rỗng, cảnh vẫn có độ dài. Test ở B3.
3. **Đường dẫn Windows trong ffmpeg concat** (`D:\...` bị hiểu thành giao thức): mong đợi ghép được. Test ở B5.
4. **Chữ tiếng Việt có dấu** trong tranh họa sĩ và trong HTML: mong đợi đủ dấu, không ô vuông. Test ở B4 và B5.
5. **Cache cảnh**: sửa phụ đề hay nhạc không được làm render lại hình. Sửa lời đọc hay kế hoạch cảnh thì phải render lại. Test ở B5.

---

## Giai đoạn A — Tách bộ luật dựng làm 3: `video-craft` (chung) · `audio-mix` (chung) · `capcut-editing` (chỉ video ảnh)

Hôm nay mọi bước đọc `capcut-editing/rules.md` theo số mục (`WANTED` trong `server/modules/script/edit-skill-rules.ts`). Phần lớn bộ luật là tay nghề dựng chung cho mọi video. Chỉ một phần gắn với ảnh ChatGPT, CapCut và bộ dựng ảnh. Quyết định của người dùng ngày 08/12/2026 là tách làm 3.

| Skill | Dùng cho | Nhận các mục |
|---|---|---|
| `video-craft` (mới) | mọi format (ảnh, code, clip, Threads) | §1, §2 phần chung, §3 phần chung, §4, §5, §6, §12 phần chung |
| `audio-mix` (mới) | mọi format | §7, §8, §9, §10, §13 |
| `capcut-editing` | chỉ format `image` | §2 số riêng của video ảnh, §3 phần ảnh, §11, §12 phần ảnh |

**Tiêu chí chia từng dòng.** Mục §2, §3, §12 bị chia theo dòng. Một dòng thuộc `capcut-editing` khi nó nói về:
- ảnh cảnh mẫu, đo lớp bằng điểm ảnh;
- sprite / lưới khung;
- lớp ghim (`pinnedLayer`);
- người/đồ đặt lên bàn đọc từ ảnh nền;
- con số chỉ đúng vì ảnh ChatGPT là ảnh tĩnh phẳng: đẩy máy ≤ 112%, pop hình minh hoạ 65 → 107 → 100%;
- CapCut;
- hoặc một phép kiểm chỉ bộ dựng ảnh làm (mã `LAY_*`).

Mọi dòng khác thuộc `video-craft`. Mã luật trong ngoặc vuông đi theo dòng của nó.

**Nguyên tắc chuyển:**
- Chép nguyên văn từng dòng, không sửa chữ.
- Hai file có thể có cùng số mục (`## 2.` ở cả `video-craft` và `capcut-editing`): đó là phần chung và phần riêng của một mục.
- `video-craft` giữ số mặc định. Skill của từng format ghi đè số nào thì ghi rõ dòng đó là ghi đè.

**Đọc theo format.** `WANTED` thêm một skill giả là `FORMAT`. Nó trỏ tới skill riêng của format video đang dựng: `image` → `capcut-editing`, `code` → `code-video` (giai đoạn E), `clip` → chưa có. Nhờ đó một bước dùng chung (chọn âm, chữ, giọng) đọc số chung **và** số riêng của đúng format.

### Task A1: Chốt nội dung luật hiện tại thành fixture

**Files:**
- Create: `scripts/snapshot-skill-sections.ts`
- Create: `server/modules/script/__fixtures__/skill-sections.json`
- Create: `server/modules/script/skill-split.test.ts`

**Interfaces:**
- Produces: `readSections(kind: RulesKind, format?: VideoFormat): { heading: string; body: string }[]`, exported from `server/modules/script/edit-skill-rules.ts`. It is the part of `editSkillRules` that picks sections, before they are joined (`format` defaults to `"image"`). `editSkillRules` keeps its output.
- Produces: `linesBySection(sections): Record<string, string[]>` (test helper in `skill-split.test.ts`): section number → its non-empty lines, sorted.

- [ ] **Step 1: Write the failing test** `skill-split.test.ts`

```ts
void test("every step of an image video reads the same rule lines, word for word, after the split", () => {
  const frozen = JSON.parse(readFileSync(FIXTURE, "utf8")) as Record<RulesKind, { heading: string; body: string }[]>;
  for (const kind of Object.keys(WANTED) as RulesKind[])
    assert.deepEqual(linesBySection(readSections(kind, "image")), linesBySection(frozen[kind]), kind);
});
```

The comparison is by section number and by line. A line may move to another file, or a section may be split in two, without failing the test. But no line may be lost, added or changed.

- [ ] **Step 2:** Run `npx tsx --test server/modules/script/skill-split.test.ts`. Expected: FAIL, `readSections` is not exported.
- [ ] **Step 3:** Extract `readSections` from `editSkillRules`. Write `scripts/snapshot-skill-sections.ts`: for each kind of `WANTED`, write `readSections(kind)` to the fixture. Run it once, **before** any skill file changes.
- [ ] **Step 4:** Run the test. Expected: PASS. `npx tsx --test server/modules/script/edit-skill-rules.test.ts` still passes.
- [ ] **Step 5:** Commit: `test: freeze the rule lines each step reads before the rulebook split`

### Task A2: Tách thành `video-craft`, `audio-mix`, `capcut-editing`

**Files:**
- Create: `.claude/skills/video-craft/SKILL.md`, `rules.md`, `notes.md`
- Create: `.claude/skills/audio-mix/SKILL.md`, `rules.md`, `notes.md`
- Modify: `.claude/skills/capcut-editing/rules.md`, `SKILL.md`, `notes.md`
- Modify: `server/modules/script/edit-skill-rules.ts`
- Modify: `server/modules/script/edit-skill-rules.test.ts`

**Interfaces:**
- Produces, in `edit-skill-rules.ts`:
  - `const CRAFT = "video-craft"`, `const AUDIO = "audio-mix"`, `const FORMAT = "@format"`.
  - `export const FORMAT_SKILL: Record<VideoFormat, string | null> = { image: "capcut-editing", clip: null }` (`code` is added in phase C).
- `WANTED` after the split (sections in brackets):

| kind | đọc |
|---|---|
| plan | CRAFT(1,2,6) + FORMAT(2) + AUDIO(7,9,10) |
| sound | CRAFT(2) + FORMAT(2) + AUDIO(7,8) |
| text | CRAFT(2,4,5) + FORMAT(2) |
| review | CRAFT(1,2,3,4,5,6,12) + FORMAT(2,3,11,12) + AUDIO(8) |
| layout | CRAFT(2,3,4) + FORMAT(2,3,11) |
| music | CRAFT(2) + FORMAT(2) + AUDIO(8,9) |
| ambience | CRAFT(2) + FORMAT(2) + AUDIO(8,10) |
| voice | CRAFT(2) + FORMAT(2) + AUDIO(13) |
| breakdown, shots, prompt, reuse, thumbnail | không đổi (shot-design, image-assets) |

- [ ] **Step 1: Write the failing tests** in `edit-skill-rules.test.ts`:
  - The code-agreement test reads the union of the three `rules.md`: every code in the registry is cited in one of them, and none cites an unknown code.
  - New: no line appears in two of the three files.
  - New: `capcut-editing/rules.md` has no `## 1.`, `## 4.`, `## 5.`, `## 6.`, `## 7.`–`## 10.` or `## 13.` section.
  - New: `audio-mix/rules.md` has exactly `## 7.`, `## 8.`, `## 9.`, `## 10.`, `## 13.`.
- [ ] **Step 2:** Run both test files. Expected: FAIL.
- [ ] **Step 3: Move the lines verbatim** by the criterion above.
  - `audio-mix` takes §7–§10 and §13 whole.
  - `video-craft` takes §1, §4, §5, §6 whole, plus the shared lines of §2, §3 and §12 under the same headings.
  - `capcut-editing` keeps its §2, §3, §11, §12 with only the image lines. Its headings get a suffix: `## 2. Số riêng của video ảnh`, `## 3. Bố cục theo ảnh cảnh mẫu`, `## 12. Tự kiểm riêng của video ảnh`.
  - Write each skill's `SKILL.md`:
    - `video-craft`: "tay nghề dựng chung cho mọi video Sunbee; số mặc định ở §2, skill của format ghi đè thì ghi rõ".
    - `audio-mix`: "âm thanh, nhạc, âm nền, mix, giọng đọc — mọi format".
    - `capcut-editing`: "chỉ format `image`: bố cục theo ảnh cảnh mẫu, sprite, lớp ghim, lỗi riêng, số riêng; luật chung ở `video-craft`, âm thanh ở `audio-mix`".
  - Move the matching history in `capcut-editing/notes.md` to the new skills' `notes.md`.
  - The detail files (`sound.md`, `text.md`, `transitions.md`, `motion.md`) stay where they are (not read by the app). Each `SKILL.md` lists them.
  - Write the line-by-line split of §2, §3 and §12 in this plan's notes.
- [ ] **Step 4:** Implement `FORMAT` resolution in `readSections(kind, format)`: `FORMAT` → `FORMAT_SKILL[format]`. A `null` skill throws `Error("Dạng video '<format>' chưa có bộ luật riêng")`. Update `WANTED` per the table. Run `skill-split.test.ts` and `edit-skill-rules.test.ts`. Expected: PASS. A1's fixture proves an image video reads the same lines as before.
- [ ] **Step 5:** Commit: `refactor: split the rulebook into video-craft (shared), audio-mix (shared) and capcut-editing (image only)`

### Task A3: `rulesFor(kind, format)`, bước riêng của video ảnh không lọt sang format khác

**Files:**
- Modify: `server/modules/script/edit-skill-rules.ts`
- Modify: `server/modules/edit-plan/tasks/pick-sounds.ts`, `pick-music.ts`, `pick-ambience.ts`, `pick-fonts.ts`, `text-motion.ts`, `review-video.ts`, `place-layers.ts` (the skill name in default prompts and comments)
- Test: `server/modules/script/edit-skill-rules.test.ts`

**Interfaces:**
- Produces:
  - `export const IMAGE_ONLY_KINDS: ReadonlySet<RulesKind>` = plan, review, layout, prompt, reuse, thumbnail. Format `code` gets its own `film` and `filmReview` in phase E.
  - `export function rulesFor(kind: RulesKind, format: VideoFormat): string | null`:
    - throws `Error("Luật '<kind>' chỉ dành cho video dạng ảnh")` when `format !== "image"` and `kind` is in `IMAGE_ONLY_KINDS`;
    - otherwise joins `readSections(kind, format)` the way `editSkillRules` does (`### skill/file` before each file's sections).
  - `editSkillRules(kind)` becomes `rulesFor(kind, "image")`. Existing callers are all on the image path and stay unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `rulesFor("layout", "image")` equals the text `editSkillRules("layout")` gives.
  - `rulesFor("layout", "clip")` throws "chỉ dành cho video dạng ảnh".
  - `rulesFor("sound", "clip")` throws "chưa có bộ luật riêng" (no clip skill yet).
  - With a test-only `FORMAT_SKILL` entry pointing at a temporary skill folder (`SUNBEE_SKILLS_DIR` copy that holds a `## 2.` with one line "X"), `rulesFor("sound", <that format>)` contains "X" and does not contain a line of `capcut-editing/rules.md` §2.
- [ ] **Step 2:** Run. Expected: FAIL, `rulesFor` not defined.
- [ ] **Step 3:** Implement. In the default prompts, name the skills that are really read:
  - sound, music and ambience prompts: "audio-mix (và số chung video-craft §2)";
  - font and text-motion prompts: "video-craft";
  - the reviewer and the frame layout: "video-craft + capcut-editing".
  - The phrase "SỐ CHUNG CỦA NHÀ (rules.md §2) thắng" becomes "SỐ CHUNG (video-craft §2, ghi đè bởi số riêng của dạng video) thắng".
- [ ] **Step 4:** Run `npx tsx --test server/modules/script/*.test.ts server/modules/edit-plan/*.test.ts server/modules/edit-plan/rules/*.test.ts`. Expected: PASS (`bed-reviews.test.ts`, `skill-reviews.test.ts` and `edit-plan-review.test.ts` included: update their section comments).
- [ ] **Step 5:** Commit: `feat: rulesFor reads the shared rulebook plus the video format's own; image-only steps stay with image videos`

### Task A4: Kiểm video ảnh không đổi, cập nhật tài liệu

**Files:**
- Modify: `AGENTS.md`: the "Skills read at run time" bullet (three skills, the `FORMAT` reading, `rulesFor`); "Rules in capcut-editing rules.md §13" → "audio-mix rules.md §13".
- Modify: `server/mcp/tools/ai-queue.ts` (the skill-name examples in `sunbee_read_skill`)
- Modify: memory `one-rulebook-upstream-first.md`

- [ ] **Step 1:** `npx tsx scripts/regress-snapshot.ts`, then `npx tsx scripts/layout-regress.ts --label split-rules --compare <last baseline in data/scratch/regress/baseline.txt>`. Expected: 0 layers changed, golden-frame score not lower.
- [ ] **Step 2:** Update AGENTS.md, the MCP tool's text and the memory note.
- [ ] **Step 3:** `npm run lint` and `npm run build`. Expected: no errors.
- [ ] **Step 4:** Commit: `docs: AGENTS.md describes the three rulebooks and reading by video format`

## Giai đoạn B — Nền móng và chạy thử một chương (cổng quyết định)

Mục tiêu: trên máy Windows của người dùng, dựng **một chương thật khoảng 10 cảnh (~60 s)** của video "Nếu lịch sử 'chuyện ấy'…" (bản kịch bản `videos.script_version_id`, chỉ đọc), chỉ bằng code, rồi đo theo spec §"Kiến trúc đề xuất".

Mọi code của format mới nằm ở `server/modules/code-video/`. Đây là feature module theo mẫu của AGENTS.md, nhưng chưa gắn vào `featureModules`/route tới giai đoạn C. Giai đoạn B chạy bằng script trong `scripts/`, trên dữ liệu nháp.

### Task B1: Script cài đặt

**Files:**
- Create: `scripts/setup-code-video.ts`
- Create: `server/modules/code-video/paths.ts`

**Interfaces:**
- Produces, in `paths.ts`:
  - `codeVideoDir(): string`: `data/code-video`, overridable with `SUNBEE_CODE_VIDEO_DIR`.
  - `hyperframesBin(): string`: path of the installed CLI.
  - `modelsDir(): string`: reuses `SUNBEE_MODELS_DIR`, else `data/models`.
  - `stylePreviewsDir(): string`: `<codeVideoDir>/style-previews`.

- [ ] **Step 1:** Write the script, following `scripts/setup-image-tools.ts` (idempotent: each part skipped when already present). It does three things:
  1. `npm install --prefix data/code-video hyperframes@0.10.23 gsap@3`, with `npm_config_cache` = `data/cache/npm`.
  2. Install `chrome-headless-shell` into `data/code-video/chrome`. If HyperFrames ships its own installer, use it; else `npx @puppeteer/browsers install chrome-headless-shell@stable --path data/code-video/chrome`.
  3. `data/python/Scripts/python.exe -m pip install whisperx==<pin>`, then pre-download `nguyenvulebinh/wav2vec2-base-vi` with `HF_HOME=data/models/hf`.
  4. The style previews: the drawing skill's `examples/*.gif` and gallery PNGs at the painter's pinned commit, into `data/code-video/style-previews/src/` (sparse checkout, ~104 MB; the GIF list is `docs/GIFS.md`). Then the still (`.webp`) and the short clip (`.mp4`) of each style, made by ffmpeg (phase C uses them in the picker). Add `stylePreviewsDir(): string` to `paths.ts`.
- [ ] **Step 2:** Run it. Expected: four "ok" lines, and about 91 `.webp` + `.mp4` pairs in `data/code-video/style-previews/`. `data/code-video/node_modules/.bin/hyperframes --version` prints `0.10.23`.
- [ ] **Step 3:** Record in the plan's notes (bottom of this file): the HyperFrames commands actually used (`render`, `check`, `snapshot`, worker flag, frame-exact capture on Windows / PR #9354) and the WhisperX version pinned. **Gate:** if HyperFrames will not install or run on Windows, stop and report to the user.
- [ ] **Step 4:** Commit (script and `paths.ts` only, not `data/`): `chore: setup script for the code-video engine, chrome shell and WhisperX`

### Task B2: Họa sĩ 83 phong cách vào Sunbee, có lớp tách nền và phông tiếng Việt

**Files:**
- Create: `server/modules/code-video/painter/` (copy of `lib/` from `cloveric/claude-drawing-skill`, commit pinned in `painter/SOURCE.md`, `LICENSE` kept)
- Create: `server/modules/code-video/painter/sunbee_fonts.py`
- Create: `server/modules/code-video/painter/layers.py`
- Create: `server/modules/code-video/painter/layers_test.py`
- Create: `server/modules/code-video/paint.ts`

**Interfaces:**
- Produces:
  - `sunbee_fonts.install(cartoon_module, fonts: dict[str, str])`: sets each style's font file (keys `sans`, `rounded`, `hand`, `cjk`, `comic`, `vi_sign`, `vi_note`) to fonts that write every Vietnamese letter.
  - `layers.cut_layer(full: np.ndarray, paper: np.ndarray, threshold=10, grow=2) -> np.ndarray`: RGBA. Alpha comes from the difference with a render of the same seed that has no element.
  - `paint.ts`: `paintScript(scriptPath: string, outDir: string, opts: { layers?: string[] }): Promise<{ full: string; layers: Record<string, string> }>`, run with `data/python`, like `runImageTool`.

- [ ] **Step 1: Write the failing test** `layers_test.py`:
  - Paper with grain, plus a red disc of radius 40 at (100, 100).
  - `cut_layer` gives alpha ≥ 250 inside radius 36 and alpha = 0 beyond radius 46.
- [ ] **Step 2:** `data/python/Scripts/python.exe -m pytest server/modules/code-video/painter/layers_test.py`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `cut_layer` (per-pixel max channel difference, then threshold, grow, light feather) and `sunbee_fonts.install`.
  - Font files come from `data/cache/cover-fonts`: Bangers for display text, Readex Pro Bold for notes, and one sans that passes `writesVietnamese`.
  - Font paths are passed in by `paint.ts`, never hard-coded in Python.
- [ ] **Step 4:** Test PASS. Then add a test that `sunbee_fonts` + `cartoon.Cartoon.letter("ĐIỆN THOẠI GIẢM 70%")` draws no `.notdef` box, using `_has` from `cartoon.py` for every character. PASS.
- [ ] **Step 5:** Commit: `feat: the 83-style painter in Sunbee, with Vietnamese fonts and cut-out layers`

### Task B3: Mốc thời gian từng từ tiếng Việt

**Files:**
- Create: `server/modules/code-video/align.py`
- Create: `server/modules/code-video/word-times.ts`
- Test: `server/modules/code-video/word-times.test.ts`

**Interfaces:**
- Consumes: the narration audio of a scene. Read it through existing voiceover helpers in `server/modules/voiceover/narration.ts` (`listVoiceoverLines`); do not touch its files.
- Produces:
  - `type WordTime = { i: number; word: string; startMs: number; endMs: number }`.
  - `wordTimes(scene: Pick<ScriptScene,"narration"|"voice">, audioPath: string): Promise<WordTime[]>`.
    - Words are `stripVoiceCues(narration)` NFC, split on spaces.
    - Cached in `data/cache/word-times/<sceneVoiceHash>.json`.
  - `wordToFrame(words: WordTime[], i: number, fps: number): number`: rounds `startMs` to the nearest frame. An `i` past the end clamps to the last word.

- [ ] **Step 1: Write the failing tests:**
  - `wordToFrame` at 30 fps: word with `startMs` 1000 → frame 30; `i` past the end → frame of the last word.
  - Empty narration → `[]` and no Python process started (mock the runner).
  - Same hash twice → the runner is called once.
- [ ] **Step 2:** `npx tsx --test server/modules/code-video/word-times.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - `align.py` reads `{audio, words}` from stdin and runs WhisperX alignment only (no transcription): one segment for the whole file, the known words, `language_code="vi"`, model from `HF_HOME`.
  - It answers `[{word, start, end}]`. A word the aligner could not place gets the midpoint between its neighbours.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5: Manual measurement.** One real narration from the chapter: listen to 20 words in ffmpeg (play from the aligned start of each word) and note the offset. Gate: median ≤ 67 ms (2 frames at 30 fps). Write the result in the notes.
- [ ] **Step 6:** Commit: `feat: Vietnamese word times by WhisperX forced alignment, cached per scene voice`

### Task B4: Một cảnh mẫu HyperFrames: thế giới nhiều lớp, máy quay, động tác theo từ

**Files:**
- Create: `server/modules/code-video/kit/scene-template.html` (one paused GSAP timeline registered at `window.__timelines[id]`)
- Create: `server/modules/code-video/kit/kit.js`
- Create: `shared/code-video.ts` (type `ScenePlan`, shared with the UI later), `server/modules/code-video/compose-scene.ts`
- Test: `server/modules/code-video/compose-scene.test.ts`

**Interfaces:**
- Produces, in `shared/code-video.ts`:
  - `ScenePlan = { sceneId, durationMs, layers: { id, file, par: number, box: {x,y,w,h} }[], camera: { atWord: number, to: { x, y, zoom }, ease: "power2.inOut" }[], acts: { atWord: number, layer: string, do: "pop"|"swap"|"move"|"blink", args?: object }[], texts: { atWord: number, words: string, box } [] }`.
  - `composeScene(plan: ScenePlan, words: WordTime[], fps: number): string`: one self-contained HTML, fonts embedded as base64 `@font-face`, layers as local files.
- House rules applied in code, from spec §"Máy quay đẩy vào rồi giữ yên":
  - A camera move lasts 0.6–0.9 s and then holds.
  - Zoom stays within 1.0–1.8×.
  - The camera returns to 1.0 before the scene's last 0.5 s.
  - Each layer moves by `camera × par` (background 0.8, characters 1.0, foreground 1.1–1.25).
  - No bounce or elastic easing.

- [ ] **Step 1: Write the failing tests:**
  - A camera key at word 5 (`startMs` 2000) starts its tween at 2.0 s and ends by 2.9 s.
  - Zoom 2.4 is clamped to 1.8.
  - The generated HTML contains no `Math.random`, `Date.now`, `onUpdate` or `transition:`.
  - A layer with `par` 0.8 gets `translate × 0.8` of the camera.
  - `texts` with "GIẢM 70%" come out NFC.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `composeScene` and the kit (seek-only timeline, opening transforms also set with plain `gsap.set` outside the timeline, per papercraft MOTION.md).
- [ ] **Step 4:** Tests PASS. Then hand-write a `ScenePlan` for scene 7 (the guesthouses), with the layers from B2, and render it: `hyperframes render`, then `hyperframes snapshot` at 0, 0.3 s, middle and end. **Look at the stills** (spec §"Lỗi tệ nhất…"): Vietnamese text has all its marks, nothing is cut at the edge, the camera holds when it explains.
- [ ] **Step 5:** Commit: `feat: one code-video scene, layered world, camera and acts timed to words`

### Task B5: Render cả chương, cache theo hash, ghép MP4 với âm thanh

**Files:**
- Create: `server/modules/code-video/render-scenes.ts`, `server/modules/code-video/assemble.ts`
- Create: `scripts/code-video-chapter.ts` (the trial run, scratch data only)
- Test: `server/modules/code-video/render-scenes.test.ts`, `server/modules/code-video/assemble.test.ts`

**Interfaces:**
- Produces:
  - `sceneHash(plan: ScenePlan, words: WordTime[], layerFiles: string[], engineVersion: string): string`. Subtitles and music are **not** part of it.
  - `renderScenes(plans: ScenePlan[], opts: { workers: number }): Promise<{ sceneId, file, cached: boolean }[]>`: renders silent clips into `data/cache/code-video/scenes/<hash>.mp4`.
  - `assembleMp4(clips: string[], audio: { file, startMs, volume }[], subtitlesAss: string | null, out: string): Promise<void>`: ffmpeg concat in stream copy, one audio mix pass, `loudnorm` to −16 LUFS, subtitles burned in with `ass=`.

- [ ] **Step 1: Write the failing tests:**
  - Same plan, words, layers and engine → same hash. Changing a word time → a different hash.
  - The concat list written by `assembleMp4` for `D:\x\a.mp4` uses `file 'D:/x/a.mp4'` and starts with `ffconcat version 1.0`, with `-safe 0`.
  - Two 1-second test clips made with ffmpeg `testsrc` plus a 2 s sine → output is 2.0 s ±0.05 and has an audio stream.
  - Vietnamese subtitle "Không ai vào." burned in → `ffprobe` succeeds, and the frame at 0.5 s differs from the clip without subtitles.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Audio for the trial: the scenes' existing narration takes, laid by the scenes' durations. Music and SFX are left out; `finishPlan` takes over that job in phase G.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit: `feat: per-scene cached rendering and MP4 assembly with ffmpeg`

### Task B6: Chạy thử chương 10 cảnh và cổng quyết định

**Files:**
- Modify: this plan's notes (bottom)

- [ ] **Step 1:** `npx tsx scripts/code-video-chapter.ts --video <id> --scenes 2-11 --workers 1`, then again with `--workers 2` and `--workers 4`. The ScenePlans for these 10 scenes are written by Claude in this session in the format of B4, and their pictures are painted with the painter (B2): that is the measured "token per scene" and "minutes to paint per layer".
- [ ] **Step 2:** Measure and write down:
  - (a) render minutes per minute of film at 1/2/4 workers;
  - (b) painting time per layer;
  - (c) word-time offset from B3;
  - (d) roughly how many tokens a scene plan takes;
  - (e) how long a second run takes with nothing changed (cache).
- [ ] **Step 3: Gate** (from the spec):
  - render ≤ 3× the film's length at the best worker count;
  - word offset ≤ 2 frames;
  - a re-run with nothing changed takes < 10% of the first run.
  - If it **passes**: show the user the MP4 and the numbers, then write the plans for C–G.
  - If it **fails**: show the numbers and propose (per the spec) either switching to Remotion (licence question) or the fallback of multi-layer keyframes in the CapCut draft. Wait for the user's decision.

---

## Giai đoạn C–G (phác; mỗi giai đoạn một plan riêng sau cổng B6)

> Cổng B6 đạt (08/12). Plan chi tiết: `2026-12-08-code-video-c-format-in-app.md`, `…-d-world-step.md`, `…-e-film-plan.md`, `…-f-render-check.md`, `…-g-assembly.md` (cùng thư mục). Phần phác dưới đây giữ làm lịch sử.

- **C. Format `code` trong app:**
  - `VideoFormat` thêm `"code"`; `ENABLED_VIDEO_FORMATS`, `STUDIO_STEP_KEYS.code`, `formatRules("code")`, `FORMAT_SKILL.code = "code-video"` (A2).
  - `buildEditPlan` gets `case "code"`; `recheckFormat` too.
  - Migration (append) for `videos.code_style`.
  - `shared/code-styles.ts`: 8 families → styles, a style `enabled` only when it has passed a Sunbee scene and Vietnamese text (start with cartoon, flat vector, storybook, isometric, chalk, pixel, synthwave, ink wash).
  - Style picker in the New video dialog (`video-kind.tsx`) and the studio header, with `en`/`vi` labels.
  - **Each style shows its picture in the picker, so the person can see what they are choosing** (người dùng 08/12/2026). The source is the drawing skill's own examples (MIT, attribution kept in `painter/SOURCE.md`):
    - `docs/GIFS.md`: 91 GIFs of each style being drawn, ~104 MB in all;
    - `docs/GALLERY.md`: one finished PNG per style.
    - `scripts/setup-code-video.ts` (B1) gets them at the painter's pinned commit (sparse checkout of `examples/`) into `data/code-video/style-previews/`. They are never in git and never on C:.
    - ffmpeg makes two small files from each GIF: a still `<style>.webp` (its last frame, the finished picture, ≤ 480 px wide) and a short `<style>.mp4` (≤ 6 s, muted, ≤ 480 px). A style without a GIF uses its gallery PNG as the still and has no clip.
    - `shared/code-styles.ts` gives each style its `preview` file name, e.g. `watercolor: { family: "painterly", preview: "drawing_watercolor_autumn" }`.
    - They are served by `GET /api/code-video/style-previews/:name` (name checked against the catalog, never a path).
    - In the picker, each style card shows the still; the clip plays on hover/focus, one at a time (`sound-focus` group not needed: muted). The 8 family tabs show the still of their first enabled style.
    - Test: every enabled style has a still on disk after setup, and an unknown name answers 404.
- **D. Bước "Thế giới" (tài nguyên của format `code`):**
  - AI task `codeVideo.paintWorld` (Opus): from the scene breakdown, the roster and the chosen style, it writes painter scripts based on the style's own example.
  - A place that recurs is painted once and reused; a character is one function per roster entry (the same look in every scene).
  - Layers are cut by B2, and the picture check (`asset.checkPictures`) is reused.
- **E. Kế hoạch phim + skill `code-video`:**
  - Skill `.claude/skills/code-video/` (`SKILL.md`, `rules.md`, `notes.md`) holds the motion, camera, acting and long-film pacing rules from the spec. Its own numbers live in its §2. A number that differs from `video-craft` §2 (camera push up to 180% instead of 112%, 0.5 s crossfade…) is written as an override line naming the `video-craft` line it replaces and why. A test fails on an override line without its reason, and on a `code-video` number that silently repeats or contradicts `video-craft` §2.
  - AI task `codeVideo.planFilm` fills `ScenePlan` (schema plus an `AiStructuredRequest.check`).
  - Kinds `film`, `filmReview` in `edit-skill-rules.ts`: CRAFT + FORMAT (= `code-video`) + AUDIO sections, read with `rulesFor(kind, "code")`. The shared kinds (sound, text, music, ambience, voice) then work for code videos with no change: they read `code-video` §2 through `FORMAT`.
  - The look follows the 83-style skill's own `SKILL.md` section for the chosen style (its defect list included).
- **F. Render + kiểm:**
  - Render job with progress (like Threads' build job); stills at t=0, 0.3 s, middle, end and ±0.2 s around each seam.
  - A contact sheet per 10 scenes to the AI reviewer (≤ 3 rounds); each finding has an owner (`fixStepOf`).
- **G. Lắp ráp:**
  - `buildCodePlan` lays the scene clips as the picture track, then calls the shared `finish-plan.ts` (sound, music, ambience, mix, subtitles).
  - Writer 1: MP4 directly (`assembleMp4`). Writer 2: CapCut draft holding the scene clips, through the existing CapCut writer (manual edits, two-way sync).

## Notes (filled in while executing)

- B1: done 08/12. HyperFrames 0.10.23 + gsap 3 in `data/code-video`, chrome-headless-shell 158 via `hyperframes browser ensure`, WhisperX 3.8.6 in its own venv `data/code-video/whisperx-venv`, 180 style stills + 91 clips (8.3 MB) in `style-previews/`. Every HyperFrames call needs `hyperframesEnv()`: run bare, it writes `~/.hyperframes` and `~/.cache/hyperframes` on C:.
- B3: done 08/12. **Aligner model changed** to `dragonSwing/wav2vec2-base-vietnamese` (Apache-2.0): the planned `nguyenvulebinh/wav2vec2-base-vi` has no CTC head (it heard gibberish), and the fine-tuned nguyenvulebinh models (WhisperX's default for "vi") are CC-BY-NC-4.0. Numbers are aligned as read aloud (`vi-numbers.ts`). Gate on the real takes of scenes 1–5 (the trial video has no take after scene 5), 28 word edges vs the takes' own silences: **word starts median 19 ms, max 52 ms** (all ≤ 2 frames at 30 fps); word ends median 87 ms early (CTC marks the end before the vowel dies; motion keys on starts); all 28: median 48 ms ≤ 67 ms → pass. ~15 s per scene on CPU (model load included).
- B4: done 08/12. Scene 7 (guesthouses), painted as plate + 3 cut layers in 40.6 s (4 renders of the script), composed, linted clean, rendered 8.6 s at 1080p30 in 27–38 s with 2 workers (HyperFrames reuses ~55% static frames). Stills checked: Vietnamese marks whole, the camera holds between moves, home before the end. Found on the stills, for phases D/E/F:
  - **Parallax only for layers painted apart from the ground.** Anything standing on the plate's ground (people, scooters) must keep the plate's `par` (1.0), or it slides over the pavement during a move. Depth needs separately painted far layers (sky, skyline) or a foreground frame: `code-video` rules §3 (E), painter scripts (D).
  - **A hold frames a readable sign whole or not at all** (zoom 1.45 cut "ỐP ĐIỆN THOẠI"; 1.35 fixed it): a `code-video` rule (E) and a still check (F); code cannot see the painted signs unless the painter reports their boxes (D: `c.letter` boxes → plan input).
  - **Bangers' "7" reads as "1"** under the painter's thick outline ("GIẢM 70%" → "10%"): digits on signs need another face or a thinner outline (D, font check with digits).
  - Painter scripts must reseed `c.rng` per element (one rng: leaving an element out shifted every later stroke), and the runner now writes `base.png` (the plate without the layers).
- B6: done 08/12, **gate passed**. Scenes **1–5** instead of 2–11: the trial video has no take after scene 5, so they are the only scenes with a real voice. 66 s of film, three painted worlds (hook street, wedding, singer) sharing `people.py`; film `data/scratch/code-video-b6/film-final.mp4`.
  - (a) Rendering per second of film:

    | Setting | Render time per film second |
    |---|---|
    | 1 worker | 4.64× |
    | 2 workers | 4.62× |
    | 4 workers | 3.13× |
    | **2 workers, 3 scenes at a time** | **2.65× ✓** |

    The whole run (alignment + render + assembly) is 4.75× at that setting. This PC has 4 cores; more workers per scene only fight over Chrome. Scenes rendered side by side are the gain: `renderScenes({ workers: 2, concurrency: 3 })` is the default for F.
  - (b) Painting: ~7–8 s per render of a script on CPU. A world with n layers is n + 2 renders (full, plate, one per layer): wedding 7 renders in 36–59 s, hook 27–40 s, singer 30 s.
  - (c) Word starts median 19 ms, max 52 ms (B3) ✓. Alignment takes ~13–20 s per scene because the model loads each time; batching a chapter in one load is for F.
  - (d) Size of what the AI writes: a scene plan is ~1.1k chars (~350 tokens). A world's painter script is 3–6k chars (~1–2k tokens), plus the shared figure helpers (`people.py` 4.3k chars, written once per style).
  - (e) A re-run with nothing changed: 14.2 s against 176 s, **8% ✓** (0.38× per film second, almost all of it alignment). After the wedding was repainted, only scenes 2–4 rendered again: one scene is the unit of the cache ✓.
  - Found, for D/E/F:
    - **A layer is cut as that element alone on the plate**, compared with the plate. Comparing full against "full minus this layer" left a hole wherever another layer overlapped it: the bride showed the lawn after the bouquet flew away. Fixed in `paint_runner.py`, with a test.
    - **Words must stay off painted things.** "6:40 SÁNG THỨ HAI" sat over the painted sun. Text boxes need the painter's element boxes (D) and a still check (F).
    - Subtitle lines must end where the next one starts, or two stack up. Fixed in the trial script; G's subtitle writer must do the same.
    - Hard cuts between scenes with the camera home read fine; the bouquet-throw punchline (a `move` act on its word) lands.
    - Painter: densify 4-point polygons (`Cartoon.densify(pts, 8)`), or the outline smooths them into ovals; never a pole or lamp behind a head.
