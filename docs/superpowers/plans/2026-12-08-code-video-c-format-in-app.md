# Format `code` trong app — Implementation Plan (giai đoạn C)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một video mới có thể được tạo ở dạng `code`, kèm phong cách vẽ chọn từ ô chọn có ảnh mẫu. Video đó đi qua bước Kịch bản như video ảnh, và có hai bước riêng `world` / `film`; hai bước này hiện "sắp có" cho tới giai đoạn D và E.

**Architecture:**
- `"code"` là giá trị thứ ba của `VideoFormat`. Bước, luật cảnh, bộ luật riêng và bộ dựng đều đi theo format, như AGENTS.md đã tả.
- Phong cách là một cột mới `videos.code_style`. Danh mục phong cách (8 nhóm) nằm trong `shared/code-styles.ts`.
- Ảnh mẫu lấy từ `data/code-video/style-previews/`, đã có sẵn từ B1. Server trả ảnh theo tên đã có trong danh mục, không bao giờ theo đường dẫn.
- Format chỉ bật khi máy đã cài bộ máy: `GET /api/code-video/status`.

**Tech Stack:** TypeScript, Express 5, better-sqlite3, React 19 + Base UI, react-i18next. Test: `npx tsx --test`.

**Spec:**
- `docs/superpowers/specs/2026-12-08-code-video-research.md`;
- plan mẹ `docs/superpowers/plans/2026-12-08-code-video-format.md`: phần "Giai đoạn C–G" và Notes B4/B6.

## Global Constraints

- Mọi ràng buộc chung của plan mẹ vẫn áp dụng: không ghi gì lên C:, không cài gói mới, test trên `SUNBEE_DATA_DIR` nháp, chỉ đọc `data/` thật.
- **Dev server chạy migration ngay khi lưu `migrations.ts`, trên `data/` thật.** Migration mới chỉ được *thêm* một cột có thể null, không xoá hay đổi gì.
- Format `image` không đổi hành vi: `skill-split.test.ts`, `edit-skill-rules.test.ts` và `registry.test.ts` vẫn PASS.
- Gọi `videoFormat`, không gọi `format`, ở mọi chỗ mới. Phong cách gọi là `codeStyle`. Không gọi nó là `style`: chữ đó đã dùng cho skill phong cách hình.
- Mỗi khoá i18n mới phải có ở cả `en.json` lẫn `vi.json`.
- Một phong cách chỉ được `enabled` khi đã qua một cảnh Sunbee có chữ tiếng Việt. Hôm nay chỉ `cartoon` đạt (B4, B6).

## Review Focus

1. **Video cũ hoặc nhập từ file có `video_format = "code"` nhưng không có `code_style`.** Mong đợi: đọc thành `DEFAULT_CODE_STYLE` (`cartoon`), không lỗi. Test ở C2.
2. **Tên ảnh mẫu lạ hoặc có `..` gửi tới `/style-previews/:name`.** Mong đợi: 404, không đọc file ngoài thư mục. Test ở C3.
3. **Máy chưa chạy `setup-code-video.ts`.** Mong đợi: thẻ "Code" tắt, có gợi ý cách cài; server từ chối tạo video `code` với 400. Test ở C3.
4. **Bước Kịch bản của video `code` gọi `formatRules("code")`.** Mong đợi: có luật chia cảnh, không ném lỗi. Test ở C1.
5. **Một bước dùng chung đọc luật bằng `rulesFor(kind, "code")` trước khi có skill `code-video` (giai đoạn E).** Mong đợi: lỗi rõ ràng `Dạng video 'code' chưa có bộ luật riêng`, không phải đọc nhầm `capcut-editing`. Test ở C1.

---

### Task C1: `"code"` là một format

**Files:**
- Modify: `shared/video-format.ts`, `server/modules/script/schema.ts` (`formatRules`), `server/modules/script/edit-skill-rules.ts` (`FORMAT_SKILL`), `server/modules/edit-plan/build-plan.ts`, `server/services/skills/genre-sync.ts:63-66`
- Test: `shared/video-format.test.ts` (new), `server/modules/script/edit-skill-rules.test.ts`

**Interfaces:**
- Produces:
  - `VideoFormat = "image" | "code" | "clip"`;
  - `VIDEO_FORMATS = ["image", "code", "clip"]`;
  - `ENABLED_VIDEO_FORMATS = ["image", "code"]`;
  - `StudioStepKey` gains `"world" | "film"`;
  - `STUDIO_STEP_KEYS.code = ["script", "world", "film", "render"]`;
  - `formatRules("code"): string`;
  - `FORMAT_SKILL.code = null`. It becomes `"code-video"` in phase E.

- [ ] **Step 1: Write the failing tests:**
  - `STUDIO_STEP_KEYS.code` deep-equals `["script", "world", "film", "render"]`.
  - `isVideoFormat("code")` is true.
  - `formatRules("code")` contains `DIRECTOR_RULE`'s first line and the words `MỘT NƠI` (the code scene rule below), and not `ASSET_LAYER_RULE`.
  - `rulesFor("sound", "code")` throws `/chưa có bộ luật riêng/`.
  - `rulesFor("plan", "code")` throws `/chỉ dành cho video dạng ảnh/`.
- [ ] **Step 2:** Run `npx tsx --test shared/video-format.test.ts server/modules/script/edit-skill-rules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `formatRules("code") = DIRECTOR_RULE + "\n" + CODE_SCENE_RULE`. `CODE_SCENE_RULE` is a new export in `schema.ts`. It states the scene contract the world step (D) depends on, in Vietnamese:
    - a scene happens in **MỘT NƠI**;
    - a place that comes back is named with the same words every time (a world is painted once per place);
    - a scene is cut where the place changes or the voice turns, not by shot.
  - `buildEditPlan` and `recheckFormat` get `case "code"`: the first throws `"Dạng video code dựng ở bước Phim."`, the second returns.
  - `genre-sync.ts` accepts `code` and labels it `"code"`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Then `npx tsc -p tsconfig.server.json --noEmit` and `npm run lint`: 0 errors. Fix every `switch` over `VideoFormat` that tsc names, plus the `Record<VideoFormat, …>` tables.
- [ ] **Step 5:** Commit: `feat: "code" video format (steps, scene rule, no rulebook yet)`

### Task C2: The style catalog and `videos.code_style`

**Files:**
- Create: `shared/code-styles.ts`, `shared/code-styles.test.ts`
- Modify:
  - `server/services/db/migrations.ts` (append id 81 `videos_code_style`: `ALTER TABLE videos ADD COLUMN code_style TEXT;`);
  - `server/services/db/videos-repo.ts`;
  - `server/routes/videos.ts` (create + patch);
  - `server/services/export-import.ts`;
  - `shared/types.ts` (`VideoSummary.codeStyle?`, `CreateVideoRequest.codeStyle?`, `UpdateVideoRequest.codeStyle?`).

**Interfaces:**
- Produces:
  - `type CodeStyleFamily = "cartoon" | "storybook" | "flat" | "paint" | "hand" | "craft" | "retro" | "screen"`;
  - `CODE_STYLE_FAMILIES: readonly CodeStyleFamily[]`, in that order;
  - `interface CodeStyle { id: string; family: CodeStyleFamily; painter: string; preview: string; enabled: boolean }`:
    - `painter` = the painter module's file stem, e.g. `cartoon`;
    - `preview` = the preview file stem, e.g. `cartoon_toaster`;
  - `CODE_STYLES: readonly CodeStyle[]`;
  - `DEFAULT_CODE_STYLE = "cartoon"`;
  - `codeStyleOf(id: unknown): CodeStyle`: an unknown id gives the default;
  - `isCodeStyle(id: unknown): id is string`;
  - `VideoSummary.codeStyle: string | null`: null for every format but `code`.

- [ ] **Step 1: Write the failing tests** in `shared/code-styles.test.ts`:
  - **Every painter style module is in exactly one family.** A painter style module is any `server/modules/code-video/painter/*.py` that is not one of `core, layers, layers_test, paint_runner, sunbee_fonts, overlay_helpers`. Read the folder in the test and compare with `CODE_STYLES.map(s => s.painter)`.
  - Every `preview` names a file `data/code-video/style-previews/<preview>.webp`. If the folder is missing, the test is skipped with a message (CI without setup).
  - `codeStyleOf("nope").id === "cartoon"`.
  - The only enabled style is `cartoon`.
  - Every family has at least one style.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement the catalog.**
  - Families are assigned by look. They are the starting point; the test keeps them complete:

    | Family | Styles |
    |---|---|
    | cartoon | cartoon, anime, comic, rubberhose, popart, spotillo, sticker |
    | storybook | storybook, twilight, grainbook, pencilbook, bluebook, colortown, dreamhills, sunlitgreen, pastelvignette, poetichalloween, crayon |
    | flat | flatvector, isometric, bauhaus, lowpoly, soft3d, aurora, morph, constructivism, letterpress, artdeco, stencil, synthwave |
    | paint | watercolor, oilpaint, gouache, oilpastel, inkpaint, penwash, drybrush, jiangnan, ukiyoe, nocturne |
    | hand | lineart, graphite, ballpoint, sketchbook, editorial, colorpencil, chalk, codex, notebook, blueprint |
    | craft | papercut, clay, stitch, perler, patch, mosaic, stainedglass, delft, shadowpuppet, silhouette, linocut, cyanotype |
    | retro | cave, petroglyph, tomb, blackfigure, illuminated, newscollage, macpaint, pixelart, vhs, crt, lineprinter |
    | screen | panel, pastelui, obsidianui, canvasboard, flexoki, grading, overlay, thermal, xray, cyberpunk |

  - `preview` is the style's example stem as found in `style-previews/` (`ls` the folder; the first file whose name starts with `<painter>_`, or the bare stem such as `bawansiqian` for inkpaint).
- [ ] **Step 4: Add the DB column and wire it through.** Migration 81, as in Files.
  - The repo maps `code_style`: when `video_format === "code"` it gives `codeStyleOf(row.code_style).id`, otherwise `null`.
  - `POST /api/videos` takes `codeStyle` only with `videoFormat: "code"`. An unknown or disabled style answers 400 `"Phong cách chưa dùng được"`.
  - `PATCH` takes `codeStyle` for a code video.
  - Export/import carries it.
  - Test in `server/routes/videos.test.ts` (new, scratch data dir, the pattern of other route tests; if there are none, test `createVideo`/`updateVideo` in the repo):
    - create a code video without a style → `codeStyle === "cartoon"`;
    - create an image video with `codeStyle` → ignored (`null`);
    - patch to `"watercolor"` (disabled) → 400.
- [ ] **Step 5:** Tests PASS, lint clean. Commit: `feat: code video styles (8 families) and videos.code_style`

### Task C3: Engine status and style previews over HTTP

**Files:**
- Create: `server/modules/code-video/routes.ts`, `server/modules/code-video/index.ts` (`codeVideoModule: FeatureModule`, `mountPath: "code-video"`, `tasks: []`), `server/modules/code-video/routes.test.ts`
- Modify: `server/modules/index.ts` (`featureModules` gets `codeVideoModule`), `server/routes/videos.ts` (create refuses `code` when the engine is not ready), `src/lib/api-client.ts`

**Interfaces:**
- Produces:
  - `engineReady(): { ready: boolean; missing: ("hyperframes" | "chrome" | "aligner" | "previews")[] }` in `server/modules/code-video/status.ts`;
  - `GET /api/code-video/status` → that object;
  - `GET /api/code-video/style-previews/:name` → `image/webp` or `video/mp4`, where `name` must be `<preview>.webp` or `<preview>.mp4` of a catalog style; anything else answers 404;
  - `apiClient.codeVideo.status()` and `apiClient.codeVideo.previewUrl(name)`.

- [ ] **Step 1: Write the failing tests** (supertest pattern of the repo's route tests if present; else call the handlers):
  - `status` with `SUNBEE_CODE_VIDEO_DIR` pointing at an empty scratch folder → `ready: false`, and `missing` contains `"hyperframes"`.
  - `/style-previews/..%2F..%2Fdb.sqlite` → 404.
  - `/style-previews/cartoon_toaster.webp` → 200 when the file exists (skipped without setup).
  - `/style-previews/unknown.webp` → 404.
  - Creating a code video with the engine missing → 400 naming `scripts/setup-code-video.ts`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - `engineReady` checks `hyperframesBin()`, the chrome folder under `codeVideoDir()/home/cache`, `alignerPython()` and `stylePreviewsDir()`.
  - Previews are served with `res.sendFile(join(stylePreviewsDir(), name))` only after `name` is found in the set built from `CODE_STYLES`. Cache header: 1 day.
- [ ] **Step 4:** PASS, lint clean. Commit: `feat: code-video status and style previews API`

### Task C4: The style picker (New video dialog + studio header)

**Files:**
- Create: `src/components/shared/code-style-picker.tsx`
- Modify:
  - `src/components/shared/video-kind.tsx` (`VideoFormatField`: the `code` card is disabled when `status.ready` is false, with hint `videoKind.codeNotReady`);
  - `src/pages/main/projects/new-video-dialog.tsx` (picker shown when `videoFormat === "code"`, value sent as `codeStyle`);
  - `src/pages/main/studio/index.tsx` (header: a compact picker for code videos, `PATCH codeStyle`);
  - `src/pages/main/studio/steps/registry.ts` (`world`, `film` → `ComingSoonStep` for now);
  - `src/pages/main/studio/types.ts` (step keys);
  - `src/messages/{en,vi}.json`.

**Interfaces:**
- Consumes: `CODE_STYLES`, `CODE_STYLE_FAMILIES`, `apiClient.codeVideo.*` (C2, C3).
- Produces: `<CodeStylePicker value onChange compact? />`.

- [ ] **Step 1: Build the picker.**
  - Family tabs in `CODE_STYLE_FAMILIES` order. Each tab shows the still of its first enabled style, else its first style.
  - A grid of style cards, each with:
    - its still (`<img loading="lazy">`);
    - its name, `codeVideo.styles.<id>`;
    - a "Chưa thử" badge when not enabled (`enabled === false` → disabled, not clickable).
  - On hover or focus the card swaps the still for a muted, looping `<video>` of `<preview>.mp4` when one exists. Only one plays at a time: the picker keeps the playing id in state.
  - `compact` (studio header): a button showing the current style's still and name, which opens the same grid in a `Popover`.
- [ ] **Step 2: Wire it in.**
  - Dialog: the picker sits under the format cards.
  - Header: changing the style asks `ConfirmDialog` when the video already has a world (phase D sets that flag; until then, no confirm).
- [ ] **Step 3: Add the labels.**
  - Format labels: `videoKind.formats.code` = "Vẽ bằng code" / "Drawn in code", and `videoKind.formatHints.code` = "Mỗi cảnh vẽ theo một phong cách, máy quay và chuyển động theo từng chữ" / its English.
  - `videoKind.codeNotReady`.
  - `codeVideo.families.<family>` and `codeVideo.styles.<id>` for every catalog id. Vietnamese names for the styles: short, e.g. watercolor "Màu nước", inkpaint "Thuỷ mặc".
  - `codeVideo.untried`.
  - `videoStudio.steps.world` / `worldHint` / `film` / `filmHint`.
- [ ] **Step 4: Check in the app** (skill `run`): the dialog shows 8 tabs, the cartoon card is selectable, other cards are greyed, hovering plays the clip. Create a code video on a scratch data dir: the studio shows 4 steps, with "Thế giới" and "Phim" showing coming soon. Light and dark mode both have borders and text.
- [ ] **Step 5:** `npm run lint` and `npm run build` (end of the phase). Commit: `feat: code style picker in the New video dialog and studio header`

## Notes (filled in while executing)

- C1–C4: done 08/12.
  - `"code"` is a format with steps script → world → film → render. World and film show "coming soon" until D/F.
  - Scene rule: `CODE_SCENE_RULE`, one place per scene, places named the same way every time.
  - Catalog: `shared/code-styles.ts`, 83 styles in 8 families, only `cartoon` enabled. Every style has a GIF clip (`drawing_<example>`).
  - Migration 81 adds `videos.code_style`.
  - `GET /api/code-video/status` and `/style-previews/:name`.
  - Picker in the New video dialog and the studio header, checked on a scratch server in light and dark mode; hovering a card plays its clip.
  - Changed after the first screenshots: the "Chưa thử" badge moved onto the picture's corner, and the format hint is shorter.
