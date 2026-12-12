# Code video in 1 hour — plan

Goal (the user, 12/12/2026): a 10-minute code video (≈84 scenes) from approved script to MP4 in **1 hour**, quality unchanged (same models, same review loops, same painter output). AI source: **the Claude desktop queue** (the user's choice, not the API).

## Where the time went (video aa2b699c, 11–12/12)

| Work | Count × each | Serial total | Runs today |
|---|---|---|---|
| Painter runs | 138 × median 115 s | 5.7 h | one at a time, app-wide (`painterTurn`) |
| World scripts (AI) | 72 × 3.6 min | 4.3 h | 3 at a time (`WORLD_CONCURRENCY`) |
| Drawing reviews (AI) | 136 × 0.8 min | 1.8 h | inside the 3 |
| Storyboards (AI) | 85 × 1.1 min | 1.6 h | `PLAN_CONCURRENCY` 3 |
| Sketches (AI, SVG) | 79 × ~2 min | 2.6 h | after each board, before worlds |
| Worker deaths / server stops | — | ~4 h | nothing restarted them |

AI work is ≈10 h serial: an hour needs ≈12 requests answered at once. The painter is ≈5.7 h serial: an hour needs ≈6× less painter time.

## Tasks (each with its test first; painter output checked pixel-identical)

1. **Painter pool** — `painterTurn` → a pool of `PAINTER_CONCURRENCY` (default `max(2, cpus/2 − 1)`, 5 on this 12-thread PC). Test: never more than N runs at once; order kept per world.
2. **Layers once, at the end** — review rounds paint `full` only; `base` + each layer are painted once, from the version kept. Same script + seed → same PNGs. Test: a 3-round world calls the painter for layers once; the kept files equal today's byte for byte (golden world in scratch).
3. **Layer draws in parallel inside one run** — `paint_runner.py` draws full/base/each layer in a process pool (they are independent `draw(skip)` calls). Test (`painter_test.py`): outputs identical to the serial runner.
4. **More AI at once** — `WORLD_CONCURRENCY` 3 → 10, storyboard and film-plan batches 3 → 8. Painting no longer blocks the AI slot (the slot is freed while the painter runs). Test: the job keeps 10 requests queued while worlds are painted.
5. **Sketches off the critical path** — a scene's sketches are drawn beside the next boards and worlds; nothing waits for them (worlds need the approved board only). Test: world job starts for an approved board with no sketch.
6. **Queue workers that keep up and stay alive** — `/sunbee-workers`: up to 12 Opus workers (was 3), a worker takes up to 6 tasks then hands over; the waiting loop restarts dead/finished workers while requests wait, and Sunbee shows "hàng đợi đang chờ, không có worker" when a request waits > 2 min. Test (queue repo): `stale` requests are reported.
7. **Measure the film step** — time plan / render / contact-sheet passes on the same video; fix what dominates.
8. **Phase timings** — each job records start/end per scene; a line on the steps shows wall time, so the 1 h is measured, not guessed.

## Expected

Painter 5.7 h → ≈0.6–1 h (pool 2.9× measured + layers once ≈2×), AI 10 h at 10–12 parallel → ≈1 h, both overlapping. Realistic first result: **≈1.5 h**; the remaining gap comes from task 3 and the film measurements. Plan usage limits of the Claude subscription may cap 12 parallel workers — if so it shows as waiting requests (task 6), not as silent stalls.

## Order

Tasks 1–2–4 first (largest gain), then 5–6, then 3, 7, 8. Code changes restart the dev server (cancels running jobs): start after the current video's worlds finish.
