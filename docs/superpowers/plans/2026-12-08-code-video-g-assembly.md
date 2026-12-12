# Lắp ráp phim `code`: âm thanh chung, MP4, CapCut — Implementation Plan (giai đoạn G)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một video `code` ra thành phim hoàn chỉnh. Hình là clip các cảnh. Âm thanh (giọng, SFX, nhạc, âm nền, mix) do `finish-plan.ts` dùng chung lo. Phim xuất thành MP4 trực tiếp, hoặc thành bản nháp CapCut có chỉnh tay và đồng bộ hai chiều như video ảnh.

**Architecture:**
- `buildCodePlan` (`edit-plan/build-code.ts`) xếp các clip cảnh thành rãnh hình (media `video`, lớp 0, `fit: cover`).
  - Giọng và phụ đề lấy từ mốc từ, dùng `subtitleCuesFromWords` của F2.
  - Phần còn lại giao cho `finishPlan`.
  - `buildEditPlan` gọi nó ở `case "code"`. Theo AGENTS.md, không thêm code riêng của format vào `finish-plan.ts`.
- **Bộ ghi 1** (`assembleTimeline`) làm MP4 từ chính `Timeline` đó:
  - hình: ghép nối thẳng, không mã hoá lại;
  - âm: mọi `AudioClip` với mức, fade, khoá âm lượng, tốc độ;
  - phụ đề: đốt vào hình.
- **Bộ ghi 2** là `writeCapcutDraft` có sẵn (đã nhận media `video`, Threads đang dùng).
- Bản xuất hiện ở bước Phim. Format `code` được giới thiệu trong AGENTS.md.

**Tech Stack:** ffmpeg, the existing timeline/finishPlan/CapCut writer.

**Spec:**
- plan mẹ, phần G;
- plan F: `FilmRender`, `subtitleCuesFromWords`;
- AGENTS.md "Changing the edit builder" (registry, regression).

## Global Constraints

- Mọi ràng buộc của plan mẹ vẫn áp dụng.
- Video `image` giữ nguyên:
  - `scripts/layout-regress.ts --compare <baseline>` ra 0 lớp đổi chỗ;
  - `bed-reviews.test.ts`, `skill-reviews.test.ts` và `registry.test.ts` PASS.
- `finish-plan.ts` không có `if (format === …)`. Cái gì riêng của code đi qua chỗ có sẵn: `FinishContext.beforeAssemble`, hoặc dữ liệu mà bộ dựng đưa vào.
- Bản trộn đạt mục tiêu −16 LUFS của nhà như video ảnh (`audio-levels.ts`), đo trên MP4 xuất ra.
- Xuất ra thư mục xuất mà video ảnh đang dùng. Bản nháp CapCut theo luật phiên bản (memory "CapCut draft versions").

## Review Focus

1. **Một âm thanh kéo dài quá cảnh cuối.** Mong đợi: phim dài theo `cursor` của `finishPlan`, cảnh cuối giữ khung cuối (`tpad`), không ra màn đen. Test ở G2.
2. **Chỉnh tay trong CapCut rồi kéo về** (`applyEdits`). Mong đợi: một clip cảnh bị dời hay cắt vẫn là clip đó, không bị coi là ảnh. Test ở G3.
3. **Tốc độ ≠ 1 hoặc `sourceStartMs` > 0 trên một âm.** Mong đợi: MP4 nghe giống bản nháp CapCut, và độ dài đúng `durationMs`. Test ở G2.
4. **Phụ đề có cue rỗng hoặc chồng giờ** sau khi chỉnh tay. Mong đợi: bỏ cue rỗng, cue trước kết thúc ở chỗ cue sau bắt đầu. Test ở G2.
5. **Xuất khi chưa render đủ cảnh.** Mong đợi: xuất tới cảnh cuối của đoạn liền mạch đã render, và nói rõ dừng ở đâu (memory "Edit in order"). Test ở G1.

---

### Task G1: `buildCodePlan`

**Files:**
- Create: `server/modules/edit-plan/build-code.ts`, `server/modules/edit-plan/build-code.test.ts`
- Modify: `server/modules/edit-plan/build-plan.ts` (`case "code"` → `buildCodePlan`; `recheckFormat("code")` → `checkFrame`-free return), `server/modules/edit-plan/rules/registry.ts` (only if a new rule writes a layer property: none expected)

**Interfaces:**
- Consumes: `FilmRender` (F2), `subtitleCuesFromWords` (F2), `finishPlan`/`FinishContext` (`finish-plan.ts`), `loadPlanSetup`, `textFontsFor`, `listVoiceoverLines`.
- Produces: `buildCodePlan(caller, setup: PlanSetup, range: SceneRange): Promise<EditPlanResponse>`. It hands `finishPlan`:
  - `visual`: one `VisualClip` per scene, role `background`, fit `cover`, layer 0, `origin.sceneIndex`;
  - `voiceClips` `vo-<index>` at each scene start;
  - `subtitles`, equal to `speech`;
  - `texts: []` (words are in the picture);
  - `scenes`: `EditPlanScene` per scene;
  - `pickedSfx` from the scene's picked sounds;
  - `cursor`: the last scene's end.

- [ ] **Step 1: Write the failing tests.** Scratch DB, a 3-scene code video with a `FilmRender` fixture and AI offline (`SUNBEE_AI_OFFLINE=1`, cached answers only: the sound/music steps then fall back as they do for image videos):
  - 3 video clips back to back from 0;
  - voice clips at the same starts;
  - every subtitle ends ≤ the next one's start;
  - `validateTimeline` returns no problems;
  - a scene without a render stops the plan before it, with a warning naming it.
- [ ] **Step 2: Implement.** Then PASS. Run `skill-reviews.test.ts`, `bed-reviews.test.ts` and `registry.test.ts`: PASS.
- [ ] **Step 3:** Commit: `feat: buildCodePlan lays the scene clips and hands sound to finishPlan`

### Task G2: Writer 1 — the MP4 from the timeline

**Files:**
- Modify: `server/modules/code-video/assemble.ts` (`assembleTimeline`), `server/modules/code-video/assemble.test.ts`

**Interfaces:**
- Produces: `assembleTimeline(timeline: Timeline, out: string, opts?: { subtitles?: boolean }): Promise<void>`.
  - The video clips are concatenated with stream copy, and the last one is padded to `timeline.durationMs`.
  - Each `AudioClip` becomes:
    - `atrim` from `sourceStartMs`;
    - `atempo` for `speed`;
    - `volume` with `volumeKeyframes` as a `volume='…':eval=frame` expression;
    - `afade` in and out;
    - `adelay` to `startMs`.
  - Then `amix normalize=0`, then a limiter at −1 dBTP. There is no second `loudnorm`: `finishPlan` already set the levels.
  - Subtitles come from `timeline.subtitles` + `subtitleStyle` as ASS, with empty cues dropped and overlaps trimmed.

- [ ] **Step 1: Write the failing tests:**
  - **Keyframes and fades:** a timeline with a voice (1 s sine) and a music clip with `volumeKeyframes` [0 → 1, 500 → 0.2] and a 300 ms fade-out. The output's RMS of the music in 0–400 ms is > 3× that in 600–900 ms (measure with `astats` on the rendered audio).
  - **Length:** the output length equals `durationMs` ±40 ms, also when an SFX rings past the last clip.
  - **Speed and source start:** speed 1.25 with `sourceStartMs: 500` gives the right part of a known tone (frequency marker).
  - **Subtitles:** an empty subtitle cue doesn't break ASS.
- [ ] **Step 2: Implement.** Then PASS.
- [ ] **Step 3: Measure on a real chapter.** The B6 scenes (scratch), built by G1 with sound picked from the queue, give a MP4 at −16 ±1 LUFS (`ebur128`). Write the number in Notes.
- [ ] **Step 4:** Commit: `feat: MP4 straight from a code video's timeline (sound mix, fades, subtitles)`

### Task G3: Writer 2 — CapCut draft, edits, sync

**Files:**
- Modify: `server/modules/edit-plan/routes.ts` (the export route takes a code video: build with `buildEditPlan`, write with `writeCapcutDraft`, same versioning), whatever `applyEdits`/pull code assumes `image` media for background clips (find with `grep -rn "kind === \"image\"" server/modules/edit-plan`)
- Test: `server/modules/edit-plan/code-export.test.ts`

- [ ] **Step 1: Write the failing tests** (scratch CapCut drafts folder via the env var the writer's tests use):
  - **Draft contents:** writing a 3-scene code timeline gives a draft whose main video track has 3 video segments with the clips' paths and durations, plus audio tracks for voice and music.
  - **Hand edit pulled back:** a clip trimmed by 500 ms in `draft_content.json` comes back by `applyEdits` as that scene's clip, shorter by 500 ms.
- [ ] **Step 2: Implement.** Then PASS. Re-run the regression of the global constraints: 0 layers changed.
- [ ] **Step 3:** Commit: `feat: code videos export to CapCut and take hand edits back`

### Task G4: Export from the film step, docs, the phase's checks

**Files:**
- Modify:
  - `src/pages/main/studio/steps/film/index.tsx` ("Xuất MP4", "Xuất CapCut", the last export's file and score);
  - `server/modules/film/routes.ts` (`POST /api/film/export` with `{ videoId, to: "mp4" | "capcut" }`);
  - `AGENTS.md` (a "Code videos" bullet: format, worlds, film plan, render, assembly, the commands, the skill);
  - memory `video-format-genre.md`;
  - `src/messages/{en,vi}.json`.

- [ ] **Step 1: Add the exports and the docs.** The exports run as a phase of the film job (`phase: "export"`), and the MP4 is served for download.
- [ ] **Step 2: Run the whole thing in the app** on a scratch copy of a real video (read-only source), queue answered in-session:
  1. New video, format code, cartoon;
  2. script;
  3. worlds;
  4. film;
  5. export MP4 and CapCut.
  - Open the CapCut draft (memory "CapCut UI is never background": only when the user is away, else just write it).
  - Show the user the MP4.
- [ ] **Step 3:** `npm run lint`, `npm run build`, every `code-video`/`film`/`world` test and the image regression gate. Then a whole-branch review by a fresh reviewer, with the plans' rulings. Commit: `feat: code videos export to MP4 and CapCut from the film step`

## Notes (filled in while executing)

- G1: done 09/12: `buildCodePlan` lays the film's own clips (the take each was timed on), stops at the first scene not rendered or made from other words (`notRendered`).
- G2: done 09/12: B6 scenes 1–5 (39.5 s, scratch), built with sound picked through the queue (1 drone, then dropped under the music; 1 music cue 0–17.5 s; morning birds over the wedding): **MP4 −16.4 LUFS, true peak −4.5 dBFS** (mix check on the plan: −16.3 LUFS). Found on the way: the sound/music/ambience steps read the image video's rules for every format — now `rulesFor(kind, format)`.
