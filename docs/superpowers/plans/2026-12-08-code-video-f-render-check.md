# Render + kiểm phim `code` — Implementation Plan (giai đoạn F)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ở bước "Phim", một nút làm ra toàn bộ phim: căn từ, render từng cảnh (dùng cache), ghép bản xem thử có giọng. Sau đó phim được kiểm bằng code trước, rồi bằng AI xem ảnh chụp các khung. Mỗi lỗi có chủ của nó; lỗi của kế hoạch phim thì AI tự lập lại, tối đa 3 vòng.

**Architecture:**
- Căn từ cả chương chỉ nạp mô hình một lần. B6 đo được 13–20 s mỗi cảnh, phần lớn là thời gian nạp mô hình.
- Render dùng `renderScenes` (B5) với cấu hình B6 đã chọn: `workers: 2, concurrency: 3`.
- Ảnh chụp lấy từ MP4 bằng ffmpeg: t = 0, 0,3 s, giữa, cuối, và ±0,2 s quanh mỗi mối nối.
- **Code kiểm trước** (memory "Self-check, not agent review"), rồi AI xem một tờ ảnh chụp cho mỗi 10 cảnh.
- Mỗi lỗi có `owner`, gồm ba loại:
  - `world`: vẽ lại, chuyển về bước 2;
  - `film`: lập lại kế hoạch cảnh đó;
  - `script`: thành ghi chú cho bước 1.
- Bản xem thử ở F chỉ có giọng và phụ đề (`assembleMp4`). Nhạc và SFX đến ở G.

**Tech Stack:** HyperFrames (qua `renderScenes`), ffmpeg, WhisperX venv, React.

**Spec:** plan mẹ, phần F và Notes B6; plan E (`resolvePlan`, `planCheck`, `codeVideo.planFilm`, `rulesFor("filmReview", "code")`).

## Global Constraints

- Mọi ràng buộc của plan mẹ vẫn áp dụng.
- Mọi lệnh HyperFrames chạy với `hyperframesEnv()`.
- Một lần render cho mỗi video. Toàn app không chạy hai lần render cùng lúc: CPU có 4 lõi.
- Job đăng ký `registerBusyCounter`, để prod không đổi bản phát hành giữa chừng.
- Ảnh chụp nằm dưới `dataDir()/cache/code-video/stills/<sceneHash>/`, cache theo hash cảnh của B5. Tờ ảnh chụp gộp tới 10 cảnh nên không thuộc một cảnh: nằm cạnh phim, `dataDir()/cache/code-video/films/<videoId>-sheet-<n>.jpg`.
- Vòng AI tự sửa giống hệt video ảnh: tối đa 3 vòng, có công tắc "AI tự sửa". Tắt công tắc thì có hộp xác nhận (memory "AI review loop").

## Review Focus

1. **Cảnh chưa có giọng.** Mong đợi: không render cảnh đó, nêu tên nó. Phim dừng ở cảnh cuối của đoạn liền mạch đã đủ giọng, kế hoạch và thế giới (memory "Edit in order"). Test ở F2.
2. **Render hỏng giữa chừng** (Chrome chết, hết đĩa). Mong đợi: cảnh đã render vẫn nằm trong cache, lỗi hiện kèm tên cảnh, bấm lại thì chỉ làm phần còn thiếu. Test ở F2.
3. **Người dùng bấm "Làm phim" lần nữa khi đang render.** Mong đợi: trả về trạng thái của job đang chạy, không mở job thứ hai. Test ở F2.
4. **AI kiểm phim báo lỗi `film` cho cùng một cảnh cả 3 vòng.** Mong đợi: dừng sau vòng 3, lỗi còn lại hiện cho người dùng. Không lặp vô tận. Test ở F4.
5. **Thế giới bị vẽ lại sau khi đã render.** Mong đợi: hash cảnh đổi, cảnh đó render lại, các cảnh khác lấy từ cache. Test ở F2.

---

### Task F1: Align a whole chapter in one model load

**Files:**
- Modify: `server/modules/code-video/align.py` (many items per request), `server/modules/code-video/word-times.ts`
- Test: `server/modules/code-video/align_test.py`, `server/modules/code-video/word-times.test.ts`

**Interfaces:**
- Produces: `wordTimesMany(items: { narration: string; take: string }[]): Promise<WordTime[][]>`.
  - Same cache per item as `wordTimes`: only uncached items go to Python, in one process.
  - `wordTimes` becomes a call to it with one item.

- [ ] **Step 1: Write the failing test.** Three items with one already cached → the runner is spawned once with 2 items (a stub runner counts its calls), and the results come back in order.
- [ ] **Step 2: Implement.** Then PASS.
- [ ] **Step 3: Measure** scenes 1–5 (scratch): the time against B6's 13–20 s per scene. Write it in Notes.
- [ ] **Step 4:** Commit: `perf: align a chapter's scenes in one model load`

### Task F2: The film job — word times, render, stills, preview

**Files:**
- Create: `server/modules/film/render-job.ts`, `server/modules/film/stills.ts`, `server/modules/film/render-job.test.ts`
- Modify: `server/modules/film/routes.ts`, `src/lib/api-client.ts`

**Interfaces:**
- Consumes:
  - `resolvePlan` (E3), `listWorlds` (D3), `listVoiceoverLines(videoId)` (voiceover);
  - `wordTimesMany` (F1), `renderScenes` (B5), `assembleMp4`/`assSubtitles` (B5).
- Produces:
  - `POST /api/film/render` with `{ videoId }` → the job status. One job per video, and the app runs one render at a time (a module-level queue).
  - `GET /api/film/status?videoId=` → `{ running; phase: "align" | "render" | "stills" | "preview" | "check" | "review"; done; total; scene?; error?; readyUpTo: number }`.
  - `FilmRender = { scenes: { sceneIndex; clip; cached; stills: { atMs: number; file: string; kind: "start" | "early" | "middle" | "end" | "seam-before" | "seam-after" }[] }[]; preview: string; builtAt }`, kept in `cache/code-video/films/<videoId>.json`.
  - `GET /api/film/preview?videoId=` (MP4, Range requests) and `GET /api/film/still?videoId=&file=` (the name is checked against `FilmRender`).
  - `filmScenesInOrder(videoId): { ready: number[]; blockedAt?: { sceneIndex; missing: ("voice" | "plan" | "world")[] } }`.

- [ ] **Step 1: Write the failing tests.** Use a scratch data dir, with `renderScenes` and `wordTimesMany` stubbed by injection (`deps` argument), like D5:
  - scenes 1–3 ready and 4 without a voice → only 1–3 render, and `blockedAt` = scene 4 with `["voice"]`;
  - a second `POST` while running returns the same status;
  - a stub that fails on scene 2 → status `error` names scene 2; a re-run renders only 2 and 3;
  - stills: a 3 s clip gives kinds start, early, middle, end, plus seam-before/after for each joint.
- [ ] **Step 2: Implement.**
  - The scene's length is its take + `video-craft` §2's tail, but never shorter than the plan.
  - Subtitles break at a mark or after 7 words. A line ends where the next one starts (B6 finding). The same function is exported for G: `subtitleCuesFromWords(scenes, offsets): SubtitleCue[]` in `server/modules/film/subtitles.ts`.
- [ ] **Step 3:** PASS, lint clean. Commit: `feat: film job renders the ready scenes, takes stills and a voiced preview`

### Task F3: Code checks on the rendered film

**Files:**
- Create: `server/modules/film/film-checks.ts`, `server/modules/film/film-checks.test.ts`
- Modify: `.claude/skills/code-video/rules.md` §11 (each code in brackets on its rule's line), and wherever `edit-skill-rules.test.ts` reads the builder's rule codes from (`server/modules/edit-plan/rules/registry.ts` today: read both tests first; a check code that moves nothing may need only the rulebook side)

**Interfaces:**
- Produces: `filmChecks(render: FilmRender, plans: ScenePlan[], words: WordTime[][]): EditPlanDiagnostic[]`, with `owner` set and `fixStepOf` mapping `world` → step 2 and `film` → step 3. Checks:
  - `CODE_SIGN_CUT` (film): what `planCheck` checks, run again on the resolved plan.
  - `CODE_TEXT_MOVING` (film): a text on screen while the camera moves.
  - `CODE_STILL_TOO_LONG` (film): no camera move, act or text change for longer than `code-video` §5's hold limit.
  - `CODE_SEAM_NOT_HOME` (film): the first frame of a scene differs from its `base.png` resized, with SSIM < 0.9 against the plate; that means the camera was not home.
  - `CODE_BLANK_FRAME` (world): a still that is ≥ 95 % one colour.
  - `CODE_TEXT_UNREADABLE` (film): an on-screen text box whose contrast with the pixels under it is < 3 : 1, measured on the still.

- [ ] **Step 1: Write the failing tests.** One fixture per code, built from small plans + generated PNGs, and the B6 film passes clean. Every code is listed in `registry.ts` and in the three rulebooks (`edit-skill-rules.test.ts` already fails when they disagree).
- [ ] **Step 2: Implement.** Then PASS, lint clean. Commit: `feat: code checks of the rendered film`

### Task F4: AI review of contact sheets, with up to 3 fixing rounds

**Files:**
- Create: `server/modules/film/tasks/review-film.ts`, `server/modules/film/contact-sheet.ts`, `server/modules/film/review-loop.ts`, `server/modules/film/review-loop.test.ts`

**Interfaces:**
- Produces:
  - `contactSheet(stills, labels): string` (PNG): ≤ 10 scenes, one row each, its stills in time order, every cell labelled `C<scene> · <kind> · <s>`, at 1920 px wide.
  - Task `codeVideo.reviewFilm` (Opus). Input: the sheet image, each scene's narration and plan summary, the code check results already found (so it does not repeat them), and `rulesFor("filmReview", "code")`. Output: `{ findings: { sceneIndex: number; owner: "world" | "film" | "script"; problem: string; fix: string }[] }`.
  - `reviewLoop(videoId, { autoFix: boolean })`. For up to 3 rounds:
    1. checks + review;
    2. `film` findings → `POST plan` for those scenes with `note` = the findings;
    3. re-render (cache keeps the rest).
    - It stops when a round has no `film` finding.
    - `world`/`script` findings never loop: they become notes for steps 2/1.

- [ ] **Step 1: Write the failing tests** (stubs):
  - a stub reviewer that always finds a film problem in scene 2 → exactly 3 rounds, and the finding stays;
  - one that finds a world problem → 1 round, a note on the world (`CodeWorld.note`), no replan;
  - `autoFix: false` → 1 round, no replan.
- [ ] **Step 2: Implement.** Then PASS, lint clean. Commit: `feat: AI review of the film by contact sheet, fixing its own plans up to 3 rounds`

### Task F5: The film step UI

**Files:**
- Create: `src/pages/main/studio/steps/film/index.tsx`, `film-scenes.tsx`, `film-player.tsx`, `use-film.ts`
- Modify: `src/pages/main/studio/steps/registry.ts` (`film` → the new step), `src/messages/{en,vi}.json`

- [ ] **Step 1: Build the step.**
  - **Top:** "Làm phim", which plans the missing scenes, renders, checks and reviews. Beside it the "AI tự sửa" switch (off → `ConfirmDialog`), a progress line from `status`, and the blocked scene with what it lacks, linking to step 1/2.
  - **Player:** the preview MP4 in sound group `studio-editor`, with a scene strip under it; a click jumps to the scene.
  - **Scenes:** one row per scene, showing:
    - its stills, small;
    - plan state (fresh/stale);
    - cached or rendered time;
    - findings grouped by owner;
    - per scene, "Lập lại" with a note, and for a world finding "Sang bước 2".
- [ ] **Step 2: Check in the app** (scratch data, queue answered in-session) on a 5-scene video:
  - make the film;
  - change one narration word in step 1, then make it again: only that scene re-plans and re-renders;
  - repaint a world: only its scenes re-render.
  - Dark and light both readable.
- [ ] **Step 3:** `npm run lint`. Commit: `feat: the film step — make, watch and fix the film`

## Notes (filled in while executing)

- F1: done 09/12. `wordTimesMany` sends every uncached scene of a chapter to ONE `align.py` run (`{items}`; the model loads once, a take that fails answers its own error → `AlignItemError.index`, the others are cached). Scenes 1–5 of B6 (123 words, real takes): **39.4 s = 7.9 s a scene** against 13–20 s per scene before; the word times are byte for byte B6's; a second run 3 ms (cache).
- F2: done 09/12. `render-job.ts`: the scenes ready in order (voice, fresh plan, painted world; `filmScenesInOrder` names the first blocked scene and what it lacks), one aligner run, `renderScenes` (2 workers × 3 scenes; it now names a failed scene — `SceneRenderError` — and starts nothing after it, the ones in flight finish and stay cached), stills (`stills.ts`: 0, 0.3 s, middle, end, 0.2 s each side of a cut, cached per scene hash) and the voiced preview with subtitles (`subtitles.ts`, `subtitleCuesFromWords` for G). A scene lasts its take + video-craft §2's tail (0.5 s, 1 s on a feeling). One film job at a time in the app. Routes: `POST /render`, `POST /make`, `GET /status` (the planning job's moved to `/plan-status`), `GET /film`, `/preview`, `/still`.
- F3: done 09/12. `film-checks.ts`, 7 codes on their lines in code-video rules.md (`CODE_HOLD_TOO_SHORT` added: plan E left the 0.04 s hold to F). Owners `world` → step 2, `film` → step 3 (`fixStepOf`). Measured on scratch with the real pieces: **B6's hand plans (E2 fixture) — clean**; the AI trial (e3-try) — exactly its known faults: "CÒN BẠN?" on screen while the camera pushes over the traffic light, holds of 0.6 s (scene 1) and 0.5 s (scene 4). Checks take ~8 s for 40 s of film. The first measure flagged white outlined words on a pale sky as unreadable: readability now counts the outline.
- F4: done 09/12. `reviewLoop` (3 looks, fixes after the first two; world → the world's note, script → the review file), `contactSheet` (one row a scene, 6 stills, labels in Readex Pro, 1920 wide; the trial's sheet reads well), task `codeVideo.reviewFilm` (Opus, one call per sheet of ≤ 10 scenes, told what the code found, answers checked: scenes on the sheet, problem and fix said), `make-job.ts` ("Làm phim": plan what is missing → render → check → review, with the video's "AI tự sửa").
- F5: done 09/12. `steps/film/` (index, `film-player.tsx`, `film-scenes.tsx`, `use-film.ts`). "Làm phim" now reads the narration a scene lacks first (`voiceMissing`, phase `voice`): a code video has no step that reads it. Checked in the app on scratch (B6 scenes 1–5, queue answered by hand): AI tự sửa fixed 2 faults in 2 looks, a changed word re-read/planned/rendered scene 4 only, a repainted world rendered scene 1 only, "Lập lại" with a note planned scene 5; vi/en, light/dark.
