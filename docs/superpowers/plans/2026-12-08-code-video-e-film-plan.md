# Kế hoạch phim + skill `code-video` — Implementation Plan (giai đoạn E)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** AI điền `ScenePlan` (B4) cho từng cảnh của một video `code`: dùng lớp nào, máy quay đi đâu, nhân vật làm gì, chữ nào hiện, tất cả neo theo chỉ số từ. Luật nằm trong skill `code-video`. Code kiểm mọi thứ đo được trước khi nhận câu trả lời.

**Architecture:**
- Skill `.claude/skills/code-video/` có đủ bốn file như các skill khác (`SKILL.md`, `rules.md`, `notes.md`, `how-to.md`). §6 đã có từ D.
- Bộ đọc luật (`edit-skill-rules.ts`) thêm hai loại:
  - `film`: lập kế hoạch;
  - `filmReview`: kiểm phim, dùng ở F.
  - Cả hai đọc video-craft + FORMAT (= `code-video`). Các loại dùng chung (sound, music, ambience, voice, text) đọc `code-video` §2 qua FORMAT mà không phải đổi gì.
- Task `codeVideo.planFilm` (Opus) lập vài cảnh mỗi lần.
  - Đầu vào là lời đọc đã đánh số từ, kèm các lớp, hộp chữ và hộp lớp của thế giới.
  - Một `check` từ chối kế hoạch có lỗi đo được:
    - máy dừng cắt đôi tấm biển;
    - chữ đè lên thứ đã vẽ;
    - chữ còn trên màn hình khi máy đi;
    - quá giới hạn.
- Kế hoạch lưu theo cảnh, kèm hash của đầu vào. Lời đọc, thế giới hay luật đổi thì kế hoạch thành cũ.

**Tech Stack:** TypeScript, better-sqlite3, the AI queue. Test: `npx tsx --test`.

**Spec:**
- plan mẹ, phần E, Notes B4/B6;
- plan D: `CodeWorld`, `Painted.boxes`/`texts`, `rules.md` §6;
- `shared/code-video.ts`.

## Global Constraints

- Mọi ràng buộc của plan mẹ vẫn áp dụng.
- `rules.md` không ghi ngày tháng hay tên phiên bản. Mỗi dòng chỉ nằm ở một bộ luật (`edit-skill-rules.test.ts` kiểm).
- Số nào khác `video-craft` §2 thì ghi thành **dòng ghi đè**. Dòng đó bắt đầu `Ghi đè video-craft §2:`, trích đúng dòng bị thay, rồi `— vì …`.
- Mỗi bước đọc không quá 12,5k ký tự luật (`filmReview` được 22k), như test hiện có.
- Chỉ số từ đếm như `word-times.ts`: tách lời đọc theo khoảng trắng, sau `voiceText`/`stripVoiceCues`. Cùng một hàm `narrationWords(narration)` dùng cho đánh số (E) và căn từ (B3), không có bản thứ hai.

## Review Focus

1. **Lời đọc đổi sau khi đã lập kế hoạch**, làm chỉ số từ lệch. Mong đợi: kế hoạch thành `stale` (hash), không render bằng chỉ số cũ. Test ở E3.
2. **Cảnh không có lời.** Mong đợi: kế hoạch dùng `atWord: 0` cho mọi khoá và độ dài theo `video-craft` §2 (cảnh không lời có chữ 1,5 s + 0,32 s mỗi chữ, tối đa 6 s; không chữ ≤ 1,5 s). Test ở E2.
3. **Biển ở sát mép khung** hoặc lớn hơn khung nhìn ở độ zoom đã chọn. Mong đợi: `check` chỉ ra khoá máy đó và mức zoom cao nhất còn giữ biển trọn vẹn. Test ở E2.
4. **AI dùng lớp không có trong thế giới** hoặc `swap` tới lớp không tồn tại. Mong đợi: bị từ chối, nêu tên lớp. Test ở E2.
5. **Lời đọc có số** ("214", "6:40"). Mong đợi: một chữ viết là một từ được đánh số, khớp với cách B3 gộp từ đọc thành tiếng. Test ở E2.

---

### Task E1: Skill `code-video` and the reading kinds

**Files:**
- Create/complete: `.claude/skills/code-video/SKILL.md`, `rules.md`, `notes.md`, `how-to.md`
- Modify: `server/modules/script/edit-skill-rules.ts` (`WANTED.film`, `WANTED.filmReview`, `RulesKind`), `server/modules/script/edit-skill-rules.test.ts`, `server/modules/code-video/compose-scene.ts` (text entrance per video-craft)
- Modify: `shared/code-video.ts` (constants named by the skill's lines)

**Interfaces:**
- Produces:
  - `RulesKind` adds `"film" | "filmReview"`. `rulesFor("film", "code")` and `rulesFor("filmReview", "code")` return text. With `"image"`, both throw (`CODE_ONLY_KINDS`).
  - `rules.md` sections:
    - §1 Ai quyết gì;
    - §2 Số riêng (override lines);
    - §3 Máy quay và thị sai;
    - §4 Diễn: pop / swap / move / blink, when each;
    - §5 Nhịp phim dài;
    - §6 Vẽ thế giới (from D);
    - §11 Lỗi đã gặp.

- [ ] **Step 1: Write the failing tests** in `edit-skill-rules.test.ts`:
  - `rulesFor("film", "code")` contains `code-video` §3 and `video-craft` §2.
  - The text is ≤ 12.5k chars; `filmReview` is ≤ 22k.
  - Every line of `code-video/rules.md` §2 that has a number which also appears in `video-craft` §2 with another value starts with `Ghi đè video-craft §2:` and has `— vì`. Find these by parsing the numbers with their units (`%`, `s`, `ms`, `frame`) next to the same keyword: đẩy máy, pop, chữ vào, chuyển cảnh.
  - A line saying the same as a `video-craft` line fails the "one rulebook" test that already exists.
  - `rulesFor("film", "image")` throws.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Write the rules.**
  - Rules are short and numbered, in Vietnamese.
  - §2 carries the B4/B6 numbers:
    - move 0.6–0.9 s, ease `power2.inOut`, then a hold;
    - home 0.5 s before the scene ends;
    - par 0.8 / 1.0 / 1.1–1.25, and 0 for screen-fixed;
    - pop 0.85 → 1 in 0.35 s, with no overshoot (override of video-craft's illustration pop 65 → 107 → 100 %, because a painted thing comes into a world, it does not pop over a picture);
    - swap crossfade 0.5 s.
  - **Zoom:** measure first (Step 4), then write the override of `≤ 112%`.
  - **Words come in as video-craft says** (96 → 100 % + fade in 6 frames): no override. Change `compose-scene.ts` text steps to that, and update its test.
  - §3/§5/§11 carry the B4/B6 findings from the plan mẹ's Notes:
    - parallax only for layers painted apart from the ground;
    - a hold frames a readable sign whole or not at all;
    - words off painted things;
    - words about one place leave before the camera goes;
    - hard cuts at seams with the camera home.
  - `notes.md` holds where each came from (B4/B6, dates); `how-to.md` holds the manual run (`scripts/code-video-chapter.ts`).
- [ ] **Step 4: Measure the zoom limit.**
  - Render one B6 world (scratch) at zoom 1.2, 1.35, 1.5 and 1.8 with a 1× plate. Take stills.
  - Compare sharpness: Laplacian variance of a 400 × 400 crop of a face, against the 1.0 frame.
  - `CAMERA_ZOOM_MAX` = the highest zoom that keeps ≥ 60 % of the 1.0 sharpness. Write it in `shared/code-video.ts`, in the §2 override line with its reason, and in Notes.
- [ ] **Step 5:** PASS (`edit-skill-rules.test.ts`, `skill-split.test.ts`, `compose-scene.test.ts`), lint clean. Commit: `feat: code-video rulebook and the film/filmReview reading kinds`

### Task E2: `codeVideo.planFilm` and its check

**Files:**
- Create:
  - `server/modules/film/tasks/plan-film.ts`, `server/modules/film/tasks/index.ts`;
  - `server/modules/film/plan-check.ts`, `server/modules/film/plan-check.test.ts`;
  - `shared/narration-words.ts`.
- Modify: `server/modules/code-video/word-times.ts` (use `narrationWords`)

**Interfaces:**
- Consumes: `CodeWorld` (D3), `ScenePlan`/constants (`shared/code-video.ts`), `rulesFor("film", "code")`, `loadScriptContext` (genre skill, setting), `sceneTimeline` (B4) for the camera's real states.
- Produces:
  - `narrationWords(narration: string): string[]`. It is the split `word-times.ts` aligns with.
  - `planCheck(input: PlanCheckInput, plans: ScenePlanDraft[]): string[]`, registered as answer check kind `codeVideo.film`.
    - `PlanCheckInput = { scenes: { index: number; words: number; layers: { id: string; box: FrameBox; par: number }[]; texts: { words: string; box: FrameBox }[] }[] }`.
    - `ScenePlanDraft = Omit<ScenePlan, "durationMs" | "layers"> & { sceneIndex: number; layers: { id: string; par?: number }[] }`: the AI picks layers by id; file and box come from the world, and `par` from the world unless given.
  - Task `codeVideo.planFilm`. Input: `{ scenes: { index; narration words numbered "0:Sáu 1:giờ …"; world: { place; layers: { id; what; par; box }[]; texts; picture: base.png + full.png as images } }[]; genre; rules }`. Output: `{ plans: ScenePlanDraft[] }`. Up to `FILM_PLAN_BATCH = 4` scenes a call.

- [ ] **Step 1: Write the failing tests** in `plan-check.test.ts`, one per refusal, each naming the scene and the key:
  - **Sign cut:** a painted text at x 0.88–0.99, and a camera key at `{x:0.3, zoom:1.4}` that cuts it, gives `"cảnh 3 · máy ở từ 5 cắt ngang biển \"GIẢM 70%\" (zoom tối đa còn trọn: 1.2)"`.
  - **Word over a painted thing:** a SceneText box overlapping a painted text box, or covering > 20 % of a layer's box.
  - **Word on screen during a move:** a text on screen (atWord … untilWord or end) while a camera move runs.
  - **Out of range:** `atWord ≥ words`; `untilWord ≤ atWord`; an unknown layer; `swap` to an unknown layer; a zoom over `CAMERA_ZOOM_MAX`; a text box outside the safe area (video-craft §2: 6 % sides/top, 7 % bottom).
  - A scene with no words where every `atWord` is 0 passes.
  - The B6 hand plans for scenes 1–5 (`data/scratch/code-video-b6/chapter.json`, copied to `__fixtures__`) pass.
  - `narrationWords("Số người: 214. Hết.")` has 4 items, and `word-times.test.ts` still passes.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - The camera's view at each hold is computed with `sceneTimeline` (shared math, no copy).
  - A sign is whole when its box is inside the view or wholly outside it.
  - The task runs `planCheck` on an API answer too, and asks again once with the problems.
- [ ] **Step 4:** PASS, lint clean. Commit: `feat: AI film plan per scene, with checks of what can be measured`

### Task E3: Plans stored, the film API (plan only)

**Files:**
- Create: `server/modules/film/repo.ts`, `server/modules/film/routes.ts`, `server/modules/film/index.ts` (`filmModule: StepModule`, key `film`, mountPath `film`), `server/modules/film/plan-job.ts`, `server/modules/film/plan-job.test.ts`
- Modify: `server/services/db/migrations.ts` (append id 83 `code_scene_plans`: `video_id, scene_index, plan_json, input_hash, updated_at`, PK (video_id, scene_index)), `server/modules/index.ts` (`stepModules` gets `filmModule` after `worldModule`), `src/lib/api-client.ts`

**Interfaces:**
- Produces:
  - `planInputHash(scene, world, rulesText): string`: sha of narration words, world files' shas and the rules text.
  - `GET /api/film/plans?videoId=` → `{ sceneIndex; plan: ScenePlanDraft | null; stale: boolean }[]`.
  - `POST /api/film/plan` with `{ videoId, scenes?: number[], note?: string }` starts a job (same in-memory pattern as D5). `scenes` absent means every scene without a fresh plan. A scene whose world is not `painted` is skipped and named in the status.
  - `resolvePlan(draft, world, durationMs): ScenePlan` fills file/box/par from the world. F uses it.

- [ ] **Step 1: Write the failing tests** (scratch DB, provider stubbed):
  - 6 scenes plan in 2 calls.
  - Changing scene 2's narration makes only its plan `stale`.
  - `resolvePlan` keeps the world's `par` unless the draft sets one, and gives absolute layer files.
- [ ] **Step 2: Implement.** Then PASS, lint clean.
- [ ] **Step 3: Try it for real** on a scratch copy holding the B6 worlds and scenes 1–5:
  - plan through the queue (answer in-session);
  - render with `scripts/code-video-chapter.ts`;
  - put the AI plans' stills beside B6's hand plans' stills.
  - Write in Notes what the AI did worse or better, and the char size of the input and the answer.
- [ ] **Step 4:** Commit: `feat: film plans stored per scene, stale on change; plan job and API`

## Notes (filled in while executing)

- E1: done 09/12. Skill `code-video` complete (§1–§5, §11 + D's §6; `notes.md`, `how-to.md`); `film` reads video-craft §2, §4, §6 + code-video §1–5, §11 (11.0k chars), `filmReview` video-craft §1–6, §12 + the same (16.2k). Overrides: camera push (video-craft §6 → up to 180%) and pop (§2 → 85 → 100% in 0.35 s); words follow video-craft as written (`compose-scene.ts`: 3 frames early, 96 → 100% in 6 frames, out in 5). **Zoom limit measured**: the plan's Laplacian measure falls under 60% already at 1.1 on all three B6 worlds (it measures the paper grain), so the outline steepness (p98 Sobel) was used: 67–75% at 1.8 → `CAMERA_ZOOM_MAX` stays 1.8 (table in `code-video/notes.md`). A deeper zoom needs plates painted larger than the frame.
- E2: done 09/12. `narrationWords` (one split for plans and alignment), `planCheck` (`codeVideo.film`) and `codeVideo.planFilm` (asks again once with the faults). The B6 hand plans broke two house rules — three words at 4–5% from the edge (safe area 6%) and "9:00" on screen during the push — so the fixture is those plans brought within the rules. Words written on a screen-fixed card/phone (par 0) count as the card's.
- E3: done 09/12. `code_scene_plans` (migration 83), `/api/film/plans|plan|status`, `resolvePlan`. Tried for real on scratch: B6's three worlds and scenes 1–5 planned through the queue (answered in-session), both answers taken at the first submit (the check refused nothing), rendered with `code-video-chapter.ts` (37.1 s, 2.84× per film second, no step dropped), stills beside B6's hand plans (`data/scratch/e3-try/stills/sheet-*.jpg`):
  - Better: "6:40 SÁNG THỨ HAI" put top-right, off the painted sun (the hand plan sat on it, a B6 finding); the push on "bạn" in scene 1 (hand: none) keeps the numbered badges whole or out; fans pop on the word naming them.
  - Worse, and not seen by the check: (1) "CÒN BẠN?" lands on the traffic light after the push — the light is painted on the plate, and only layers and painted words have boxes; (2) scene 4's second push (word 10) starts 1.8 s before the end, holds 0.04 s and turns home — the check counts words, not seconds. Both go to F: a still check of words over the plate's drawing, and a hold-length check once the words are timed (≥ ~1.5 s of hold before the camera turns home, else drop the key).
  - Sizes: the request is ~23k chars for 4 scenes (rules 11k, instructions, 2 worlds' layer and word lists) and ~21k for 1 scene, plus 2 pictures per world; the answer ~0.4–1.1k chars per scene (2.7k for 4 scenes).
