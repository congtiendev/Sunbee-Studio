# Bước Storyboard cho video code — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Video code có bước **Storyboard** đứng sau Kịch bản và trước Thế giới. AI chia mỗi cảnh thành shot theo lời đọc, người dùng duyệt. Bước Thế giới vẽ cho vừa các shot đã duyệt. Bước Phim đặt máy đúng các shot đó.

**Architecture:**
- Module bước mới `server/modules/storyboard/` (`routes.ts`, `tasks/`, `repo.ts`, `job.ts`), mount ở `/api/storyboard`, cùng hình dạng với `world`/`film`. Ở frontend có `src/pages/main/studio/steps/storyboard/`.
- Task AI `codeVideo.storyboard` (Opus) lập vài cảnh mỗi lần, trên chỉ số từ của lời đọc (`narrationWords`).
  - Mỗi shot ghi: cỡ cảnh, góc máy, chủ thể, việc xảy ra, và "thế giới cần gì".
  - Đọc cinematic-shots (cinecode), skill thể loại, nguyên văn tài liệu bối cảnh, và bảng nhân vật.
  - Một `check` từ chối những lỗi đo được.
- Storyboard lưu theo cảnh, kèm hash đầu vào và dấu đã duyệt.
- Bước Thế giới vẽ một nơi khi ít nhất một cảnh của nơi đó có storyboard đã duyệt. AI vẽ nhận "những gì thế giới cần" của mọi cảnh đã duyệt ở nơi đó.
- Bước Phim nhận storyboard của mỗi cảnh:
  - chỗ cắt phải đúng từ của storyboard, số shot phải bằng nhau;
  - mỗi khoá cắt ghi lớp chủ thể (`subject`);
  - `planCheck` đo cỡ cảnh đạt được bằng công thức của cinematic-shots §2;
  - hash kế hoạch gồm cả storyboard.

**Tech Stack:** TypeScript, Express 5, better-sqlite3, React 19, hàng đợi AI. Test: `npx tsx --test <file>`.

**Spec:**
- Đề xuất đã được người dùng đồng ý ngày 10/12/2026 ("ok viết kế hoạch đi"). Thứ tự bước: Kịch bản → Storyboard → Thế giới → Phim. Storyboard là chữ để duyệt; thế giới vẽ theo storyboard; phim dựng đúng storyboard.
- Các plan đã làm:
  - `2026-12-08-code-video-d-world-step.md` (thế giới);
  - `2026-12-08-code-video-e-film-plan.md` (kế hoạch phim, `planCheck`).
- Skill `cinematic-shots` (rules §1–7, nguồn: cinecode `docs/storyboard.md`, `docs/lint.md`, MIT).

## Global Constraints

- **Luật nằm trong skill, không nằm trong code.** Dòng luật mới về storyboard vào `cinematic-shots/rules.md`, chỉ lấy từ nguồn thật: cinecode `docs/storyboard.md` (đọc bản gốc trên GitHub) hoặc lỗi người dùng đã báo. Nguồn ghi ở `notes.md`. Không tự bịa luật.
- `rules.md` không ghi ngày tháng. Mỗi dòng chỉ nằm ở một bộ luật. Mỗi bước đọc ≤ 12,5k ký tự luật, bước `film` ≤ 19k (`edit-skill-rules.test.ts`).
- AI nhận đầu vào nguyên văn, không cắt ngắn: tài liệu bối cảnh, skill thể loại, luật.
- Mọi lời gọi AI là một task (`defineTask` + `promptOf` + `providerFor`). Không viết prompt cứng ở chỗ khác.
- Không tin id từ client: route dùng `requireAuth` + kiểm `canAccessVideo` như `world/routes.ts`.
- Đổi schema bằng một migration mới, nối vào cuối `server/services/db/migrations.ts`. Dev server chạy nó lên data thật ngay khi lưu file.
- i18n: mọi chuỗi mới có ở cả `en.json` và `vi.json`. Bề mặt mới có kiểu `dark:`.
- Video dạng `image` không đổi gì: `STUDIO_STEP_KEYS.image` giữ nguyên, các bước của nó không đọc storyboard.
- Không commit git (người dùng). Sau mỗi task chạy tsc server và app, rồi `npm run lint`.

## Review Focus

1. **Lời đọc đổi sau khi đã duyệt storyboard**, làm chỉ số từ lệch. Mong đợi: storyboard thành `stale` (mất dấu duyệt). Phim không lập kế hoạch bằng storyboard cũ. Test ở Task 2.
2. **Một nơi chốn có nhiều cảnh, mới duyệt một cảnh** (cảnh 1 ở "màn hình điện thoại", nơi này có 11 cảnh). Mong đợi: vẫn vẽ được với nhu cầu của các cảnh đã duyệt. Thế giới ghi lại các storyboard nó đã vẽ theo. Duyệt thêm một cảnh có nhu cầu mới thì bước Thế giới báo "có storyboard mới sau khi vẽ", không tự vẽ lại. Test ở Task 4.
3. **Cảnh không lời.** Mong đợi: đúng 1 shot ở từ 0, không bị từ chối vì "ít shot". Test ở Task 2.
4. **Chủ thể quá nhỏ trong bức vẽ**, zoom 1,8 không với tới cỡ storyboard ghi. Mong đợi: `planCheck` chỉ ra shot đó, nêu cỡ đạt được thật, và gợi ý báo bước Thế giới. Không phóng quá 1,8. Test ở Task 5.
5. **Video cũ đã có kế hoạch phim nhưng chưa có storyboard.** Mong đợi: kế hoạch thành `stale` vì hash đổi. "Làm phim" báo thiếu `storyboard` (`FilmMissing`), không lỗi. Test ở Task 5.

---

### Task 1: Kiểu dữ liệu, bước trong quy trình, luật đọc

**Files:**
- Create: `shared/storyboard.ts`, `shared/storyboard.test.ts`
- Modify:
  - `shared/video-format.ts` + `shared/video-format.test.ts`: `StudioStepKey` thêm `"storyboard"`, `STUDIO_STEP_KEYS.code = ["script", "storyboard", "world", "film", "render"]`.
  - `server/modules/script/edit-skill-rules.ts` + test: `RulesKind` thêm `"storyboard"` (thuộc `CODE_ONLY_KINDS`).
  - `.claude/skills/cinematic-shots/rules.md` (§8 mới), `notes.md`, `SKILL.md`.

**Interfaces:**
- Produces (`shared/storyboard.ts`):
  ```ts
  export type ShotSize = "establishing" | "wide" | "full" | "medium" | "close" | "extreme-close";
  export type ShotAngle = "eye" | "low" | "high";
  export interface StoryboardShot {
    atWord: number;          // từ mở shot (shot 1: 0)
    size: ShotSize;
    angle: ShotAngle;
    subject: string;         // ai / thứ gì, theo tên trong bảng nhân vật hoặc tên đồ vật
    action: string;          // việc xảy ra trong khung
    reaction?: boolean;      // shot phản ứng sau câu chốt
  }
  export interface SceneStoryboard {
    sceneIndex: number;
    shots: StoryboardShot[];
    /** Thế giới phải có gì cho các shot: ai đủ to để cận tới cỡ nào, thứ gì đọc được, ai đứng bên nào. */
    worldNeeds: string[];
  }
  export interface StoryboardRow { sceneIndex: number; board: SceneStoryboard | null; stale: boolean; approved: boolean }
  export interface StoryboardJobStatus { running: boolean; done: number; total: number; step?: string; scenes?: number[]; failed: { sceneIndex: number; error: string }[] }
  export const SHOT_SIZE_FRACTION: Record<Exclude<ShotSize, "establishing">, { f: number; min: number; max: number; part: number }>;
  // f / min / max lấy từ bảng cinematic-shots §2; part = phần của người: cả người 1, nửa trên 0,55, đầu vai 0,30, mặt 0,15
  export function storyboardProblems(board: SceneStoryboard, wordCount: number, narration: string): string[];
  ```
- `rulesFor("storyboard", "code")` = cinematic-shots §1, 2, 3, 5, 6, 7, 8 + code-video §1.

- [ ] **Step 1: Viết test hỏng.**
  - `video-format.test.ts`: `STUDIO_STEP_KEYS.code` là `["script","storyboard","world","film","render"]`, `.image` không đổi.
  - `storyboard.test.ts`, `storyboardProblems` báo lỗi khi:
    - shot đầu không ở từ 0;
    - `atWord` không tăng dần, hoặc ≥ số từ;
    - cảnh ≥ 4 s ước tính (ký tự đọc ÷ `SPOKEN_CHARS_PER_SECOND`) có ít hơn 3 shot;
    - có hơn 7 shot;
    - một shot ngắn hơn 1,2 s ước tính;
    - hai shot liền nhau cùng cỡ, cùng chủ thể, cùng góc ("cắt trùng");
    - cú cắt rơi giữa cụm từ: từ trước nó không kết bằng `. , ! ? … : ;`;
    - cảnh không lời có khác 1 shot ở từ 0.
  - Mỗi lỗi ghi số shot.
  - `edit-skill-rules.test.ts`: `rulesFor("storyboard","code")` có `## 8.` của cinematic-shots, ≤ 12,5k. `rulesFor("storyboard","image")` ném lỗi.
- [ ] **Step 2:** Chạy `npx tsx --test shared/storyboard.test.ts shared/video-format.test.ts server/modules/script/edit-skill-rules.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết `shared/storyboard.ts`, đổi `video-format.ts` và `edit-skill-rules.ts`.**
  - Đọc cinecode `docs/storyboard.md` gốc (https://github.com/zakariaf/cinecode).
  - Viết cinematic-shots §8 "Storyboard và thế giới" chỉ từ nguồn đó và từ lỗi rạp cưới (đã có ở code-video §6 thì trỏ tới, không chép lại). Nội dung:
    - storyboard viết gì cho mỗi shot;
    - `worldNeeds` ghi gì: chủ thể cận nhất cần cao bao nhiêu phần khung theo §2; thứ phải đọc được; bên trái/phải của người nói chuyện.
  - Nguồn từng dòng ghi vào `notes.md`.
- [ ] **Step 4:** Chạy lại lệnh Step 2. Expected: PASS. Rồi chạy `npx tsx --test server/modules/script/skill-split.test.ts`. Expected: PASS (dạng ảnh đọc không đổi).

### Task 2: Lưu storyboard, hash, duyệt

**Files:**
- Modify: `server/services/db/migrations.ts`: migration mới tạo `code_storyboards(video_id TEXT, scene_index INTEGER, board_json TEXT, input_hash TEXT, approved_at TEXT, updated_at TEXT, PRIMARY KEY(video_id, scene_index))`.
- Create: `server/modules/storyboard/repo.ts`, `server/modules/storyboard/rows.ts`, `server/modules/storyboard/rows.test.ts`

**Interfaces:**
- Produces:
  ```ts
  saveBoard(videoId: string, board: SceneStoryboard, inputHash: string): void; // lưu thì bỏ dấu duyệt
  approveBoards(videoId: string, sceneIndexes: number[]): void;
  listBoards(videoId: string): { board: SceneStoryboard; inputHash: string; approvedAt: string | null }[];
  boardInputHash(scene: Pick<ScriptScene, "narration" | "visualDescription" | "characters">, rules: string | null, setting: string | null, genre: string | null): string;
  storyboardRows(caller: Caller, videoId: string): StoryboardRow[]; // stale = hash khác; approved = có dấu duyệt và không stale
  approvedBoard(rows: StoryboardRow[], sceneIndex: number): SceneStoryboard | null;
  ```
- [ ] **Step 1: Viết test hỏng** `rows.test.ts`, dùng thư mục dữ liệu tạm dưới `data/scratch` như `world/job.test.ts`:
  - lưu rồi duyệt → `approved: true`;
  - lưu lại → `approved: false`;
  - đổi lời đọc của cảnh → `stale: true, approved: false`, `approvedBoard` trả `null`;
  - cảnh chưa có storyboard → `board: null`.
- [ ] **Step 2:** Chạy `npx tsx --test server/modules/storyboard/rows.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Viết migration, repo, rows. Migration chạy lên data thật khi lưu: chỉ `CREATE TABLE IF NOT EXISTS`, không gì phá hủy.
- [ ] **Step 4:** Chạy lại lệnh Step 2. Expected: PASS.

### Task 3: Task AI `codeVideo.storyboard`, job, route

**Files:**
- Create:
  - `server/modules/storyboard/tasks/storyboard.ts` (+ `index.ts`), `tasks/storyboard.test.ts`;
  - `server/modules/storyboard/job.ts`, `job.test.ts`;
  - `server/modules/storyboard/routes.ts`, `index.ts`.
- Modify: `server/modules/index.ts` (thêm `storyboardModule` vào `stepModules`, sau `scriptModule`).

**Interfaces:**
- Consumes: Task 1 (`storyboardProblems`, `rulesFor("storyboard","code")`); Task 2 (repo, rows); `loadScriptContext`, `genreSkillContext` (`film/plan-job.ts`), `narrationWords`.
- Produces:
  ```ts
  export const STORYBOARD_BATCH = 4;
  export interface StoryboardInput {
    scenes: { index: number; visualDescription: string; narration: string; place: string; characters: SceneCharacter[] }[];
    roster: { name: string; look: string }[];
    genre: string; genreSkill: string | null; setting: string | null; rules: string | null;
    note?: string | null; provider: ProviderKey; model?: string; effort?: AiEffort;
  }
  export function storyboardText(input: Omit<StoryboardInput, "provider">): string;
  export const storyboardTask; // key "codeVideo.storyboard", module "storyboard", check kind "codeVideo.storyboard"
  startStoryboard(caller, videoId, opts: { scenes?: number[]; toScene?: number; note?: string }, writer?): StoryboardJobStatus;
  storyboardStatus(videoId): StoryboardJobStatus; waitForStoryboard(videoId): Promise<void>;
  ```
- Routes:
  - `GET /api/storyboard?videoId=` → `StoryboardRow[]`
  - `GET /api/storyboard/status?videoId=`
  - `POST /api/storyboard/make {videoId, scenes?, toScene?, note?}`
  - `POST /api/storyboard/approve {videoId, scenes}`
- [ ] **Step 1: Viết test hỏng.**
  - `storyboard.test.ts`:
    - `storyboardText` chứa nguyên văn tài liệu bối cảnh, skill thể loại, luật, và lời đọc đánh số `0:từ 1:từ …`;
    - answer check `codeVideo.storyboard` trả lỗi của `storyboardProblems` theo từng cảnh.
  - `job.test.ts` (writer giả):
    - chỉ lập cảnh thiếu hoặc stale; `toScene: 1` chỉ lập cảnh 1;
    - writer ném lỗi → cảnh nằm trong `failed`, các lô khác vẫn chạy;
    - `step` và `scenes` nêu lô đang chạy (cho con trỏ sống).
- [ ] **Step 2:** Chạy `npx tsx --test server/modules/storyboard/tasks/storyboard.test.ts server/modules/storyboard/job.test.ts`. Expected: FAIL.
- [ ] **Step 3: Viết task, job, route.**
  - System prompt mặc định nói ba điều:
    - chia shot theo luật được cho, gắn vào chữ của lời đọc;
    - `worldNeeds` là điều bước vẽ phải làm được;
    - nhân vật gọi đúng tên trong bảng.
  - Schema có `plans[]` theo cảnh. Model là `writingModelFor`.
  - Job chạy `PLAN_CONCURRENCY` lô cùng lúc, như `film/plan-job.ts`.
- [ ] **Step 4:** Chạy lại lệnh Step 2. Expected: PASS.

### Task 4: Bước Thế giới vẽ theo storyboard

**Files:**
- Modify:
  - `server/modules/world/tasks/paint-world.ts` (+ test): `PaintWorldInput.storyboard?: { sceneIndex: number; shots: StoryboardShot[]; worldNeeds: string[] }[]`. `paintWorldText` thêm khối "STORYBOARD ĐÃ DUYỆT".
  - `server/modules/world/job.ts` (+ test).
  - `shared/code-world.ts`: `CodeWorld.boards?: string[]`, là các hash storyboard nó vẽ theo.
  - Migration: cột `boards_json` của `code_worlds`.
  - `world/worlds.ts` / `worldList`: `newBoards: boolean`, nghĩa là có storyboard đã duyệt mới sau khi vẽ.
- [ ] **Step 1: Viết test hỏng.**
  - `paint-world.test.ts`: `paintWorldText` có mọi `worldNeeds` và cỡ của từng shot.
  - `job.test.ts`:
    - nơi chốn chưa có cảnh nào được duyệt → không vẽ, `failed`/`skipped` ghi "chưa duyệt storyboard";
    - có một cảnh được duyệt → AI vẽ nhận đúng storyboard đó;
    - duyệt thêm cảnh sau khi vẽ → `newBoards: true`.
- [ ] **Step 2:** Chạy `npx tsx --test server/modules/world/tasks/paint-world.test.ts server/modules/world/job.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Viết code. Với nơi chưa có cảnh nào được duyệt, status job ghi lý do (`skipped`, thêm vào `CodeWorldJobStatus`).
- [ ] **Step 4:** Chạy lại lệnh Step 2. Expected: PASS.

### Task 5: Bước Phim đi đúng storyboard

**Files:**
- Modify:
  - `shared/code-video.ts`: `CameraKey.subject?: string`, là lớp chủ thể của shot, có ở khoá cắt và khoá đầu.
  - `server/modules/film/tasks/plan-film.ts` (+ test): `PlanFilmScene.storyboard: SceneStoryboard`; `filmPlanText` ghi từng shot; schema thêm `subject`.
  - `server/modules/film/plan-check.ts` (+ test).
  - `server/modules/film/plan-job.ts` (+ test): `planInputHash` thêm storyboard; cảnh không có storyboard đã duyệt → `skipped`.
  - `shared/film.ts`: `FilmMissing` thêm `"storyboard"`.
  - `server/modules/film/render-job.ts` (`filmScenesInOrder`): báo thiếu `storyboard`.
  - `server/modules/film/make-job.ts`: "Làm phim" không tự lập storyboard; cảnh thiếu thì dừng ở đó và nêu tên.
- [ ] **Step 1: Viết test hỏng.** `plan-check.test.ts` từ chối khi:
  - số khoá cắt khác số shot − 1;
  - cú cắt ở từ khác từ của storyboard;
  - `subject` không phải lớp của thế giới;
  - cỡ đạt được (zoom × phần của chủ thể trong hộp lớp ÷ chiều cao khung, phần theo `SHOT_SIZE_FRACTION`) nằm ngoài khoảng chấp nhận của cỡ storyboard ghi. Lời từ chối nêu cỡ đạt được thật và "báo bước Thế giới" khi zoom 1,8 vẫn không tới.

  `plan-job.test.ts`:
  - kế hoạch cũ thành stale khi storyboard đổi, hoặc khi kế hoạch có từ trước khi có storyboard;
  - cảnh chưa duyệt storyboard bị `skipped`.
- [ ] **Step 2:** Chạy `npx tsx --test server/modules/film/plan-check.test.ts server/modules/film/tasks/plan-film.test.ts server/modules/film/plan-job.test.ts server/modules/film/render-job.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Viết code. Thêm vào cinematic-shots §7 (tự kiểm) một dòng "đi đúng storyboard đã duyệt", lấy từ cinecode.
- [ ] **Step 4:** Chạy lại lệnh Step 2, rồi chạy cả thư mục `server/modules/film`. Expected: PASS.

### Task 6: Giao diện bước Storyboard

**Files:**
- Create:
  - `src/pages/main/studio/steps/storyboard/index.tsx`, `use-storyboard.ts`, `scene-board.tsx`;
  - `shot-frame.tsx`: khung 16:9 nhỏ, vẽ một hình người theo `SHOT_SIZE_FRACTION` của cỡ cảnh, bằng CSS/SVG trong component, không phải icon dùng chung.
- Modify:
  - `steps/registry.ts` (thêm bước);
  - `src/lib/api-client.ts`;
  - `src/messages/{en,vi}.json`: `videoStudio.steps.storyboard`, `storyboardHint`, `videoStudio.storyboard.*`.
- Màn hình:
  - Mỗi cảnh một thẻ:
    - lời đọc, các từ cắt được tô;
    - danh sách shot (khung cỡ cảnh, góc, chủ thể, việc, nhãn "phản ứng");
    - "Thế giới cần";
    - trạng thái: chưa có / cũ / chờ duyệt / đã duyệt.
  - Nút:
    - "Lập storyboard" (mọi cảnh còn thiếu, hoặc "đến cảnh N");
    - "Lập lại" có ghi chú, cho từng cảnh;
    - "Duyệt" từng cảnh và "Duyệt tất cả".
  - Lúc job chạy: `LiveCursors` như bước Thế giới, thẻ của lô đang làm có hiệu ứng đang viết.
  - `requiresCompletion: false`. Bước Thế giới hiện một dòng nhắc khi nơi chốn chưa có cảnh nào được duyệt.
- [ ] **Step 1:** Viết giao diện. Chạy `npx tsc -p tsconfig.app.json --noEmit` và `npm run lint`. Expected: sạch.
- [ ] **Step 2:** Mở `http://localhost:5174/studio?video=aa2b699c-88a2-4505-8a3d-f8216fdec958&step=storyboard`. Expected: thanh bước có "Storyboard" giữa Kịch bản và Thế giới; video dạng ảnh không có bước này.

### Task 7: Tài liệu

- [ ] Sửa `AGENTS.md`, phần video code:
  - thêm bước 2 Storyboard (module, task, bảng, luật đọc, duyệt, stale);
  - đánh số lại Thế giới thành bước 3, Phim thành bước 4;
  - phần vẽ đọc storyboard đã duyệt;
  - `planCheck` đo cỡ cảnh.
- [ ] Viết `SKILL.md` của cinematic-shots: nêu bước Storyboard (`codeVideo.storyboard`) là bước thứ ba đọc skill.

### Task 8: Chạy thử cảnh 1 (dữ liệu thật, qua app)

Người dùng đã đồng ý xoá và vẽ lại. Các bước dưới đây có hai điểm DỪNG CHỜ người dùng.

- [ ] Xoá thế giới, nhân vật, kế hoạch phim cũ của video `aa2b699c-…`: hàng trong `code_worlds`, `code_figures`, `code_scene_plans`, và thư mục ảnh `data/code-video/worlds/aa2b699c-…/`.
- [ ] "Lập storyboard đến cảnh 1" qua API của dev server. Trả lời hàng đợi ngay trong phiên này.
- [ ] Gửi storyboard cảnh 1 cho người dùng. **DỪNG, chờ duyệt.**
- [ ] Duyệt cảnh 1, rồi chỉ vẽ thế giới "màn hình điện thoại" (cùng nhân vật). Cho người dùng xem ảnh. **DỪNG, chờ đồng ý.**
- [ ] "Làm phim đến cảnh 1", không phụ đề. Gửi bản xem cho người dùng.
- [ ] Xoá file nháp trong `data/scratch/v4-code/` khi xong.
