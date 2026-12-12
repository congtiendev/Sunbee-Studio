# Bước "Thế giới" của video `code` — Implementation Plan (giai đoạn D)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ở bước 2 của một video `code`, mỗi nơi chốn trong bảng chia cảnh được vẽ một lần theo phong cách của video. Mỗi bức gồm tấm nền và các lớp tách rời, kèm hộp chữ và hộp từng thứ. AI viết script vẽ, Sunbee kiểm script trước khi chạy, rồi họa sĩ vẽ ra và người dùng xem, kiểm, vẽ lại.

**Architecture:**
- Một **thế giới** (`CodeWorld`) là một nơi chốn: mọi cảnh có cùng `place` (đã chuẩn hoá) dùng chung một thế giới. Cảnh không có `place` thì có thế giới riêng.
- Các nhân vật là một module `figures.py` cho mỗi cặp video + phong cách. Mỗi người trong roster là một hàm, nên đi qua cảnh nào cũng cùng một dáng.
- Hai task AI (Opus) viết code Python:
  - `codeVideo.paintFigures`: một lần;
  - `codeVideo.paintWorld`: mỗi thế giới một lần.
- **Không chạy code AI viết nếu chưa qua bộ gác `guard.py`.** Bộ gác đọc cây cú pháp (AST): chỉ cho import đúng danh sách, cấm file, mạng, tiến trình và thuộc tính dunder. Python chạy với `-I`.
- Họa sĩ (B2, đã sửa ở B6) vẽ ra `full`, `base` và từng lớp. Sunbee thêm việc báo hộp: mỗi lớp có hộp riêng, mỗi chữ có chữ và hộp của nó.
- Ảnh được kiểm bằng `asset.checkPictures` có sẵn.

**Tech Stack:** Python (`data/python`, numpy + Pillow + OpenCV đã có), `ast`. TypeScript, Express, better-sqlite3, React.

**Spec:**
- plan mẹ `2026-12-08-code-video-format.md`: phần D, Notes B4/B6;
- plan C `2026-12-08-code-video-c-format-in-app.md`: `CODE_STYLES`, `videos.code_style`, `STUDIO_STEP_KEYS.code`.

## Global Constraints

- Mọi ràng buộc của plan mẹ vẫn áp dụng.
- Mọi lời gọi AI là `defineTask` + `promptOf` + `providerFor`. Mặc định đi qua hàng đợi (`aiSource` desktop).
- Đầu vào AI không bị cắt (memory "No truncated AI inputs"). Hướng dẫn phong cách và script mẫu đi nguyên văn. Đo độ dài thật và ghi vào Notes.
- File sinh ra nằm dưới `dataDir()/code-video/worlds/<videoId>/`, không nằm trong `data/files`. Đọc file phải qua route có `canAccessVideo`.
- Luật vẽ mới (không cột đèn sau đầu, densify đa giác bốn điểm, reseed rng theo từng phần) nằm trong `rules.md` của skill `code-video` (giai đoạn E tạo skill này). Giai đoạn D tạo trước file `rules.md` với đúng §6 "Vẽ thế giới" và đọc nó bằng `rulesFor("world", "code")`.
- Họa sĩ vẽ trên CPU, không chạy hai lần vẽ cùng lúc. B6 đo được 4 lõi; tranh nhau CPU làm chậm cả hai.

## Review Focus

1. **Script AI viết có `import os`, `open(`, `__import__`, `().__class__.__bases__`, `getattr(x, "__globals__")`, `exec`.** Mong đợi: bị từ chối trước khi chạy, có lý do. Test ở D1.
2. **Script vẽ chạy mãi** (vòng lặp vô tận) hoặc ăn hết RAM. Mong đợi: bị giết sau `PAINT_TIMEOUT_MS` (180 s) và báo "vẽ quá lâu". Test ở D1.
3. **Hai cảnh ghi cùng một nơi khác nhau chút ít** ("Quán cà phê", "quán cà phê ", "Quán cà phê.") phải ra một thế giới. Mong đợi: một thế giới. Test ở D3.
4. **Lớp AI khai trong `layers` nhưng script không bao giờ bỏ qua nó** (cắt ra lớp rỗng). Mong đợi: kiểm `check` từ chối câu trả lời ở `sunbee_ai_submit`; nếu đã lọt thì họa sĩ báo lỗi lớp rỗng (đã có). Test ở D4.
5. **Đổi phong cách sau khi đã vẽ thế giới.** Mong đợi: hỏi xác nhận, các thế giới cũ đánh dấu cũ (`stale`), không xoá file cho tới khi vẽ lại xong. Test ở D6.

---

### Task D1: The script guard and a time limit

**Files:**
- Create: `server/modules/code-video/painter/guard.py`, `server/modules/code-video/painter/guard_test.py`
- Modify: `server/modules/code-video/painter/paint_runner.py` (guard every script and every world-folder module it imports, before exec), `server/modules/code-video/paint.ts` (`-I`, timeout)

**Interfaces:**
- Produces:
  - `guard.check(source: str, allowed_local: set[str]) -> list[str]`: the problems found; empty means it passes;
  - `python guard.py --check <file> [--local name,...]` prints JSON `{ok, problems}`;
  - `paintScript(..., { timeoutMs?: number })`, with default `PAINT_TIMEOUT_MS = 180_000`;
  - `checkPainterScript(source: string, local: string[]): string[]` in `paint.ts`. It runs the guard on the text with `spawnSync` (answer checks are synchronous, `CheckFn` in `answer-checks.ts`), and phase D4's `check` uses it.

- [ ] **Step 1: Write the failing tests** in `guard_test.py` (unittest, like `layers_test.py`):
  - **Passes:** `data/scratch/code-video-b6/wedding.py` (copy it into `__fixtures__/world_ok.py`) and `people.py` (as `figures.py`), with `local={"figures", "people"}`.
  - **Refused:**
    - `import os`;
    - `from subprocess import run`;
    - `open("x")`;
    - `__import__("os")`;
    - `exec("1")` and `eval("1")`;
    - `compile`;
    - `().__class__.__bases__`;
    - `getattr(c, "__dict__")`;
    - `globals()`;
    - `import random`, refused because the rng must be `c.rng` and seeded;
    - `import requests`.
    - Each problem names the line.
  - **Allowed imports:** `numpy`, `math`, `PIL` (`Image`, `ImageDraw`, `ImageFilter`), every painter module in `painter/` (by file stem), `os.path`-free `sys` (refused), and the names in `allowed_local`.
- [ ] **Step 2:** `data/python/Scripts/python.exe -I server/modules/code-video/painter/guard_test.py`. Expected: FAIL.
- [ ] **Step 3: Implement the guard.**
  - Walk the AST and refuse:
    - any `Import`/`ImportFrom` outside the allowed set;
    - any `Name` in `{open, exec, eval, compile, __import__, globals, locals, vars, input, breakpoint, getattr, setattr, delattr}`;
    - any `Attribute` whose name starts and ends with `__`;
    - any string constant beginning `__` passed as a call argument.
  - `paint_runner.py` guards the main script and every `.py` in its folder before exec. Today the painter scripts do `sys.path.insert(0, …)`; that becomes the runner's job: it puts the script's folder on the path, and the AI scripts are told not to.
  - Every B6 trial script is edited the same way, so the fixtures pass.
- [ ] **Step 4: Add the time limit.** `paint.ts` spawns with `-I` and kills the child after `timeoutMs`, rejecting with `"Họa sĩ vẽ quá lâu (> 180 s)"`. Test in `paint.test.ts` with a fixture whose `draw` loops forever and `timeoutMs: 2000`.
- [ ] **Step 5:** All PASS. Commit: `feat: guard painter scripts before running them, with a time limit`

### Task D2: The painter reports where things are, and a digit-safe sign font

**Files:**
- Modify: `server/modules/code-video/painter/paint_runner.py`, `server/modules/code-video/paint.ts` (`Painted`), `server/modules/code-video/painter/sunbee_fonts.py`
- Test: `server/modules/code-video/paint.test.ts`, `server/modules/code-video/painter/layers_test.py`

**Interfaces:**
- Produces:
  - `Painted.boxes: Record<string, FrameBox>`: each layer's opaque area, in frame fractions;
  - `Painted.texts: { words: string; box: FrameBox }[]`: every text the script painted (sign, badge, label), with words in NFC;
  - `FrameBox` comes from `shared/code-video.ts`.

- [ ] **Step 1: Write the failing tests:**
  - A fixture script writes `c.letter("GIẢM 70%", 400, 300, 60)` and a badge `"7"` at (900, 200). The answer's `texts` has both:
    - the first box contains (400/1920, 300/1080);
    - each box has `w > 0` and `h > 0`.
  - `boxes.disc` of the overlap fixture (B6) is about the disc's square: ±2 px.
  - **Digits stay apart.** The sign font with the painter's default outline paints "1" and "7" at 80 px. The two glyph pictures differ in more than 20% of their inked pixels. This is the B4 finding: Bangers' 7 read as 1.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - **Text boxes.** The runner wraps the painter classes' text methods (`letter`, `text`, `badge`, and any method named in `TEXT_METHODS` of each style module). The wrapper records the words, then the box: the difference of the painter's canvas before and after the call, so it is exact whatever the font.
  - **Layer boxes** come from each cut layer's alpha.
  - **The sign font.** If Bangers fails the digit test, `vi_sign` moves to the first font in `data/cache/cover-fonts` that writes Vietnamese and passes it. Write the font chosen in Notes.
- [ ] **Step 4:** PASS. Commit: `feat: painter reports layer and text boxes; digit-safe sign font`

### Task D3: Worlds — grouping, storage, the style guide

**Files:**
- Create:
  - `server/modules/world/worlds.ts`, `worlds.test.ts`, `repo.ts`;
  - `scripts/setup-code-video.ts` (modify): part `style-guides`.
- Modify: `server/services/db/migrations.ts` (append id 82 `code_worlds`)

**Interfaces:**
- Produces:
  - `placeKey(place: string | undefined, sceneIndex: number): string`: NFC, lowercased, trimmed, end marks dropped, spaces collapsed. An empty place gives `scene-<index>`.
  - `worldsFor(scenes: ScriptScene[]): { key: string; place: string; scenes: number[] }[]`, in first-appearance order.
  - `interface CodeWorld { id; videoId; key; place; scenes: number[]; codeStyle; status: "new" | "painting" | "painted" | "failed" | "stale"; script: string | null; layers: { id; what; par; groundPar: boolean }[]; painted: (Painted & { dir: string }) | null; error: string | null; note: string | null; updatedAt }`.
  - Repo: `listWorlds(videoId)`, `saveWorld(w)`, `markStale(videoId)`, `figuresOf(videoId, codeStyle): { source: string } | null`, `saveFigures(...)`.
  - Table `code_worlds`: `id, video_id, key, code_style, json, updated_at`, with UNIQUE(`video_id`, `key`, `code_style`). Table `code_figures`: `video_id, code_style, source, updated_at`, with PK (`video_id`, `code_style`).
  - `styleGuide(painter: string): { guide: string; example: string }`. It reads `data/code-video/style-guides/<painter>.md` and `<painter>.example.py`.

- [ ] **Step 1: Write the failing tests:**
  - `worldsFor` on places `["Quán cà phê", "quán cà phê.", "", "Nhà ga"]` gives 3 worlds: the café (scenes 1 and 2), `scene-3`, and the station.
  - The repo round-trips a world on a scratch DB.
  - `markStale` sets every world of the video to `stale` and keeps `painted`.
- [ ] **Step 2: Implement.**
  - **The setup part `style-guides`** cuts, from the drawing skill's `SKILL.md` at the pinned commit:
    - the style's block in "二、接口速查", from its `**<名> \`Class\`**` line to the next one;
    - its block in "三、毛病清单".
    - It writes them to `<painter>.md` in the skill's own words, Chinese kept; the AI reads it.
    - It copies the style's example script as `<painter>.example.py`.
    - Every one of the catalog's painter stems must get both files, or the part fails naming the missing ones.
  - Measure the longest guide + example and write it in Notes. Nothing is cut.
- [ ] **Step 3:** PASS, lint clean. Commit: `feat: code worlds (one per place), their storage and the style guides`

### Task D4: The AI paints — figures and worlds

**Files:**
- Create: `server/modules/world/tasks/paint-figures.ts`, `server/modules/world/tasks/paint-world.ts`, `server/modules/world/tasks/index.ts`, `server/modules/world/tasks/paint-world.test.ts`
- Create: `.claude/skills/code-video/SKILL.md` (index stub) and `.claude/skills/code-video/rules.md` with **§6 Vẽ thế giới** only. Its lines:
  - reseed `c.rng` per element;
  - densify 4-point polygons;
  - no pole or lamp behind a head;
  - anything standing on the ground is painted on the plate or keeps the ground's `par`;
  - signs in the sign font;
  - every element the film may move is a layer;
  - at most 8 layers;
  - draw the place empty enough for words in the upper third.
  - Modify: `server/modules/script/edit-skill-rules.ts` (`FORMAT_SKILL.code = "code-video"`; kind `world` reads FORMAT §6 only; `IMAGE_ONLY_KINDS` unchanged).
  - Setting `FORMAT_SKILL.code` changes C1's test: `rulesFor("sound", "code")` now fails on the missing `code-video` §2 (the existing "section a step needs is missing" error) instead of "chưa có bộ luật riêng". Update that assertion; E1 writes §2 and makes it return text.

**Interfaces:**
- Consumes: `styleGuide` (D3), `checkPainterScript` (D1), `loadScriptContext` (roster, setting), `rulesFor("world", "code")`.
- Produces:
  - Task `codeVideo.paintFigures` (Opus, `writingModelFor`). Input: roster `{ name; look }[]`, the style guide + example, the rules. Output: `{ source: string }`, a module with one function per roster entry: `def <slug>(c, x, y, s=1.0, mood="smile", facing="front")`, where `<slug>` = `figureSlug(name)`, an ASCII identifier.
  - Task `codeVideo.paintWorld` (Opus). Input:
    - the place;
    - each scene's `visualDescription` and narration that happens there;
    - the characters there;
    - the figures module's function names;
    - the setting details;
    - the style guide + example;
    - the rules.
  - Its output: `{ script: string; layers: { id: string; what: string; par: number; groundPar: boolean }[] }`.
  - The request's `check` (`AiStructuredRequest.check`, kind `codeVideo.world` registered with `registerAnswerCheck` in `services/ai/answer-checks.ts`; the task runs the same function on an API answer) refuses an answer when:
    - the guard finds a problem;
    - a layer id is not a Python identifier;
    - a layer id never appears in the script as `'<id>' not in skip` or `"<id>" not in skip`;
    - there are more than 8 layers;
    - `par` is outside `PARALLAX_MIN`–`PARALLAX_MAX`, or `groundPar && par !== 1`.

- [ ] **Step 1: Write the failing tests** (`check` only, no AI):
  - a good answer (B6's wedding script + its 5 layers) passes;
  - each refusal case above gives its reason.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement both tasks.**
  - Prompts are in Vietnamese and tell the AI that:
    - the script follows the style guide;
    - figures come from `figures`, never redrawn;
    - `draw(skip)` leaves out exactly the named layers;
    - no `sys.path` lines (D1).
  - The style guide and example go whole.
  - `maxTokens` from `limits.ts`, about a 6k-char script.
- [ ] **Step 4:** PASS, lint clean. Commit: `feat: AI tasks write the figures and each world's painter script`

### Task D5: The world job and API

**Files:**
- Create: `server/modules/world/routes.ts`, `server/modules/world/job.ts`, `server/modules/world/index.ts` (`worldModule: StepModule`, key `world`, `mountPath: "world"`)
- Modify: `server/modules/index.ts` (`stepModules` gets `worldModule` after `assetsModule`), `src/lib/api-client.ts`, `server/routes/videos.ts` (PATCH `codeStyle` → `markStale`)

**Interfaces:**
- Produces:
  - `GET /api/world?videoId=` → `CodeWorld[]` plus `{ figures: boolean }`. Worlds for places not yet painted are listed as `new` from `worldsFor`.
  - `POST /api/world/paint` with `{ videoId, keys?: string[], note?: string }` starts the job and answers `{ jobId }`.
  - `GET /api/world/file?videoId=&key=&name=` serves `full|base|<layer>.png`, the name checked against the world's files.
  - The job: figures first when missing, then each asked world in order, ONE painter run at a time.
    - A world whose painter fails is asked again **once** with the painter's error added to the input (`retryOf: { script, error }`), then marked `failed` with the error.
    - Progress is an in-memory job per video, as in Threads' `build-job.ts` (a `Map<videoId, status>`, `registerBusyCounter` so prod waits for it before switching releases), polled by `GET /api/world/status?videoId=` → `{ running, done, total, step, error? }`.
  - `requireVideoAccess` on every route.

- [ ] **Step 1: Write the failing test** (`job.test.ts`, scratch data dir):
  - `providerFor` is stubbed to answer the B6 wedding script for every world;
  - a 2-world video ends with both `painted`, files on disk, `boxes` and `texts` saved.
  - A stub answering a script that raises → retried once → `failed` with the painter's message.
- [ ] **Step 2: Implement.** Then PASS, lint clean. Commit: `feat: world painting job and API`

### Task D6: Picture check and the step UI

**Files:**
- Create: `src/pages/main/studio/steps/world/index.tsx`, `world-card.tsx`, `use-worlds.ts`
- Modify:
  - `server/modules/world/routes.ts` (`POST /api/world/check` → runs `asset.checkPictures` per world: picture = `full.png`, description = the world's scenes' `visualDescription` joined, roster = its characters; kept on the world as `check: PictureVerdict | null`, keyed by the painted files' hash);
  - `steps/registry.ts` (`world` → the new step);
  - `src/messages/{en,vi}.json`.

- [ ] **Step 1: Build the UI.** One card per world, showing:
  - the place;
  - its scenes ("Cảnh 2, 3, 4");
  - the full picture;
  - a strip of layer thumbnails on a checkerboard, each with its `what`;
  - the check's `problems`, in red, with `seen` under them;
  - "Vẽ lại" with an optional note, sent as `note`.
  - At the top: "Vẽ tất cả" (only `new`/`failed`/`stale`), progress per world, and the style (with the same `CodeStylePicker compact`). Changing it confirms ("Các thế giới đã vẽ sẽ phải vẽ lại").
  - `onComplete` once every world is `painted`.
- [ ] **Step 2: Check in the app** on a scratch data dir with the queue answered in-session (memory "One queue task: do it myself"): paint a 3-world script; see the cards; "Vẽ lại" one with a note; change the style → cards go `stale`. Light and dark both readable.
- [ ] **Step 3:** `npm run lint`. Commit: `feat: the world step — paint, check and repaint each place`

### Task D7: Style trial (to enable more styles)

**Files:**
- Create: `scripts/code-video-style-trial.ts`

- [ ] **Step 1: Write the trial script.** `SUNBEE_DATA_DIR=data/scratch/<x> npx tsx scripts/code-video-style-trial.ts --style <id>`. It refuses outside `data/scratch`.
  - It runs `paintFigures` + `paintWorld` for a fixed trial place: a Vietnamese street corner, one person, a shop sign `ĐIỆN THOẠI GIẢM 70%`, a badge with `214`.
  - It goes through the queue.
  - It writes `full.png` and the layers to `data/scratch/style-trials/<id>/`, plus `report.json`: painting time, guard problems, texts found and whether each equals what was asked.
- [ ] **Step 2: Try the first batch.** Run it for flatvector, storybook, isometric, chalk, pixelart, synthwave, inkpaint (the plan mẹ's first 8, minus cartoon). Show the user the stills.
  - A style the user approves gets `enabled: true` in `CODE_STYLES`, and the C2 test's "only cartoon" assertion becomes the approved list.
  - Write each result in Notes.

## Notes (filled in while executing)

- D1: bộ gác cấm thêm theo tên các hàm đọc/ghi file (`save`, `gif`, `open`, `truetype`, hàm file của numpy), tên module mà module họa sĩ tự import (`cartoon.os`…), `type`/`super` và mọi chuỗi có "__". Script B6 bỏ dòng `sys.path`/`import os`.
- D2: phông biển/comic là Anton (Bangers viết số 7 giống số 1: độ trùng mặt nạ 1/7 = 0,842; Anton 0,70). Hộp chữ đo bằng cách phát lại lần lượt các lời gọi chữ ngoài cùng trên một khung mới cùng tham số, mỗi hộp = chỗ ảnh ghép đổi so với lần trước. 12/83 phong cách không có `composite()` → `texts: []`. Đo thử: hook 17 s (7 chữ), wedding 14 s, singer 9 s.
- D3: hướng dẫn phong cách cắt đủ 83/83. Dài nhất: pencilbook, 47 070 ký tự hướng dẫn + mẫu (mẫu 40 137); cartoon 5 287 + 15 326 = 20 613. Đi nguyên văn, không cắt. Script mẫu có thêm 2 dòng đầu nói rõ: nó tự thêm đường dẫn và tự lưu ảnh, script cho Sunbee thì không. `markStale` đánh dấu mọi thế giới của video, mọi phong cách. Kiểu dùng chung (`CodeWorld`, `PaintedWorld`, `FrameBox`) ở `shared/code-world.ts`.
- D6: thử trong app (dữ liệu thử, hàng đợi trả lời ngay trong phiên): 3 thế giới vẽ xong, "Vẽ lại" kèm ghi chú, "Kiểm ảnh với mô tả" bắt được lỗi nhà tràn khỏi khung cửa. Vẽ lại kèm ghi chú gửi script hiện tại (`base`); ảnh lớp chỉ hiện hộp của lớp; prompt nhân vật đổi tên nét mặt sang nét phong cách có.
- D7: thử 7 phong cách cùng một góc phố (Minh, biển "ĐIỆN THOẠI GIẢM 70%", huy hiệu "214"):

  | Phong cách | Vẽ | Chữ | Ghi chú |
  |---|---|---|---|
  | flatvector | 7,7 s | ✗ ✗ | không có hàm chữ; người không mặt |
  | storybook | 10,3 s | ✓ ✓ | `write(font='vi_sign')`; không có `composite()` → bộ đo chữ thêm `PICTURE` (journey) |
  | isometric | 88 s | ✓ ✓ | `sign()`; người nhỏ, khó đọc nét mặt |
  | chalk | 107 s | ✓ ✓ | `text(font=)`; chậm |
  | pixelart | 1,1 s | ✓ ✓ | phông 3×5 không dấu → Sunbee cài phông 5×7 đủ dấu (`sunbee_pixel_font.py`) |
  | synthwave | 57 s | ✓ ✓ | `caption(font=)`; luôn là đêm neon, nhiễu VHS trong nền |
  | inkpaint | 57 s | ✓ ✓ | `title_vertical` chỉ viết dọc, phông CJK → AI phải vá phông trong script |

  Người dùng duyệt **storybook** và **pixelart** (9/12/2026), bật trong `CODE_STYLES`. Chữ gần màu giấy (kem trên biển) giờ vẫn đo được hộp (ngưỡng 6 khi không có điểm nào đổi quá 24). Còn mở cho E: "found" chỉ nghĩa là chữ đã được truyền vào hàm, không kiểm nét chữ thật sự ra (phông thiếu chữ vẫn báo ✓).
