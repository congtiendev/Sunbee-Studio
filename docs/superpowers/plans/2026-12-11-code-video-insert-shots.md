# Insert shots and fixed staging (code video) — plan

**Why (11/12/2026, V4 scene 2):** the storyboard AI moved the bride to the foreground so the phone could be big enough
for its close shot: one painting per place + zoom ≤ 1.8 + "the subject must be big enough" made the size rule move
people, and the staging and the punchline were lost. cinecode itself redraws props for the close framing
("props are redrawn for the close framing instead", storyboard.md).

**Goal:** a tight shot on a small thing (a phone's screen, a ring) is an INSERT: painted apart as its own picture,
filmed in place of the world during that shot. The scene's staging (who is where, beside whom) is the scene
description's and never moves for a size.

## Tasks

1. `shared/storyboard.ts`: `CineShot.insert?: string` (what the close picture shows); `storyboardProblems` — an insert
   only on close / extreme-close, `on` names it; `stagingProblems(board, present, roster)` — every character of the
   scene named in `starting`, no roster name that is not in the scene in `starting`/`on`; `shotLine` shows the insert.
2. Storyboard task: schema `insert` (string|null), the check data carries each scene's characters and the roster,
   `boardsProblems` adds `stagingProblems`; prompt: staging fixed from "Thấy gì"/"Ai có mặt", a small thing in a tight
   shot → `insert`, never move or enlarge people for a size.
3. World: `CodeWorld.insert?: { shot, scene, what }`, key `insertKey(shot)`; `insertWorldsFor(boards)` added by
   `worldsOf` after its place (approved boards); the painter is told it paints an insert (`PaintWorldInput.insert`):
   the thing fills the frame, its changes (screen states) are layers; `sceneWorld(worlds, scene)` = the place's world
   with its painted inserts' layers merged in (ids `<shot>~<layer>`, plate `<shot>~base`, `CodeWorldLayer.insert`).
4. Film: every scene→world lookup goes through `sceneWorld`; `resolvePlan` carries `SceneLayer.insert`; an insert
   shot's `on` defaults to its insert's layers; the composer films an insert shot on its insert's layers only, shows
   them only during that shot and hides the world's (`L-` opacity); the planner is told insert layers show only in
   their shot.
5. Lint and rules: `subject-size` that the zoom cannot reach on a non-insert shot is owned by the storyboard ("make it
   an insert"), not the world; code-video rules §6 line on close subjects rewritten (staging kept; a small thing →
   insert); AGENTS.md.

Tests: `npx tsx --test` on the touched `*.test.ts`; `npm run lint`.
