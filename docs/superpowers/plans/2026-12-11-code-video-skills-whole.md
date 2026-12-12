# Video code dùng trọn skill vẽ và cinecode — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Video dạng `code` dùng 100% hai skill người dùng chọn:
- **Đồ họa:** phần của phong cách đã chọn trong skill vẽ, đi đủ quy trình của nó (dựng bố cục → viết script từ mẫu gần nhất → vẽ ra, tự xem ảnh, sửa 2–4 vòng theo danh sách lỗi), cộng với tài liệu bối cảnh đã chọn.
- **Phân cảnh và máy quay:** cinecode, đi đủ quy trình của nó (kịch bản phân cảnh → duyệt → dàn cảnh trên nơi chốn đã vẽ → kiểm → vòng xem tranh khung giữa + lint), dùng máy quay của cinecode.

**Architecture:**
- Gói phong cách (`style-package.ts`) cắt từ skill vẽ mọi phần thuộc phong cách. Nó thay `styleGuide()`, vốn chỉ đưa bảng hàm, danh sách lỗi và một script mẫu.
- Vòng **vẽ → xem → sửa** (`codeVideo.reviewDrawing`) chạy sau mỗi lần vẽ thế giới và bộ nhân vật. AI nhìn chính ảnh nó vẽ, trả script đã sửa hoặc "xong", tối đa 4 vòng.
- Bước Storyboard trả **kịch bản phân cảnh theo mẫu cinecode** (`screenplay` + shot list), thay cho ô bố cục + khung zoom. Người dùng duyệt ở đây; đây là chỗ hỏi duy nhất của cinecode.
- Bước Thế giới vẽ nơi chốn như một **bối cảnh (kit) của cinecode**: bức vẽ có điểm đặt người (anchors) và vùng đứng.
- Bước Phim dàn cảnh trên bức đã vẽ và đặt máy bằng **`camera.mjs` của cinecode**, chép nguyên vào Sunbee (MIT, ghi nguồn).
  - Cỡ cảnh, `on`, `move`, `angle`, `zoom`, `focus`, `offset`, `to`/`toOn`/`zoomTo`/`moveAt`/`moveDur`.
  - Rồi chạy **vòng xem tranh** của cinecode §5: tờ khung giữa mọi shot, dải 4–6 khung cho shot có chuyển động, 9 mục kiểm, lint. Sửa đến khi một lượt sạch.

**Tech Stack:** TypeScript, Express 5, better-sqlite3, Python painter (`paint_runner.py`), hàng đợi AI (ảnh đính kèm), ffmpeg. Test: `npx tsx --test <file>`.

**Spec:**
- Lời người dùng 11/12/2026:
  - "nếu tôi chọn phong cách hoạt hình thì bạn cần dùng skill đó 100%, làm đủ quy trình trong skill, kết hợp với bối cảnh được chọn, skill phân cảnh cũng vậy";
  - "máy quay dùng của cinecode, giọng đọc dùng của sunbee, đồ họa không dùng của cinecode, còn lại thì đồng ý với kế hoạch".
- Kế hoạch đã duyệt (trả lời trong phiên 11/12): Storyboard = cinecode bước 1; Thế giới = skill vẽ trọn + cách dựng kit của cinecode; Phim = cinecode bước 2–5.
- Nguồn skill:
  - skill vẽ: `data/scratch/drawing-skill/` (SKILL.md, docs/PRINCIPLES.zh.md, examples/, out/), bản Sunbee đang dùng: `server/modules/code-video/painter/`;
  - cinecode: `data/scratch/cinecode/` (`.claude/skills/cinecode/SKILL.md` + `references/`, `docs/storyboard.md`, `docs/lint.md`, `engine/film/camera.mjs`, `engine/lint/`), MIT © 2026 Zakaria Fatahi.

## Global Constraints

- Không lấy đồ họa của cinecode: không rig, không kit vẽ sẵn, không `paint/`. Mọi hình vẽ đến từ phong cách đã chọn của skill vẽ.
- Giọng đọc là của Sunbee (`speakerOf`, VieNeu), không dùng Gemini TTS. Âm thanh vẫn theo audio-mix.
- Phần skill thuộc phong cách hoặc thuộc phân cảnh được gửi **nguyên văn, không cắt**. Luật ngân sách ký tự của `edit-skill-rules.test.ts` không áp cho hai gói này.
- Luật nhà không được ghi đè phương pháp của skill. Những luật sau thôi áp cho dạng `code`:
  - ô bố cục bắt họa sĩ đặt đúng chỗ;
  - "người chính ≥ 38% khung" (nay do máy quay của cinecode và lint `subject-size`);
  - "một phần ba trên để trống" (vùng chữ được lo bằng `CAPTION_BAND` của camera.mjs);
  - giới hạn zoom 1,8 (thay bằng `clampFrame` trên kích thước bức vẽ).
- Tài liệu bối cảnh vẫn gửi nguyên văn (luật nhà: không cắt đầu vào AI). Lời dặn đi kèm theo bước 1 của skill vẽ: "bức vẽ minh họa đúng nội dung", chỉ vẽ chi tiết hợp nơi chốn.
- Mỗi chỗ khác skill được ghi trong notes.md của `code-video` (mục "Chỗ khác skill"):
  - diễn viên là lớp tranh đã vẽ (đổi dáng, hiện, trượt), không có rig đi lại;
  - giọng VieNeu;
  - âm thanh audio-mix.
- Vòng xem tranh dùng đúng con số của skill: vẽ–xem–sửa "一般改 2–4 轮" (ít nhất 1 lượt xem, tối đa 4 vòng sửa); cinecode §5: lặp đến khi một lượt không còn lỗi (chặn ở 4 lượt, báo phần còn lại cho người dùng).
- Mọi việc AI vẫn qua hàng đợi (`aiSource` desktop) và kèm ảnh khi cần xem.
- Test chạy trên data scratch (`SUNBEE_DATA_DIR`), không chạy trên `data/` thật.

## Review Focus

1. **Không bao giờ dừng:** một phong cách khác cartoon (pixelart, storybook) cũng phải có gói phong cách đầy đủ và vòng xem. Phong cách thiếu ảnh mẫu thì gửi script mẫu, không lỗi.
2. **Câu trả lời xấu ở một vòng sửa:** script vòng sau chạy lỗi thì giữ bản tốt trước đó, không mất thế giới đã vẽ.
3. **Kịch bản phân cảnh không có nơi chốn đã vẽ:** bước Phim báo cảnh thiếu thế giới, không đặt máy lên bức trống.
4. **Camera với lớp không phải người** (điện thoại, thẻ): coi là không mặt (`faceless`), crop theo `zoom`/`focus` như cinecode.
5. **Storyboard cũ** (có `sketch`/`frame`) vẫn đọc được để xem, nhưng bị coi là cũ và lập lại theo mẫu mới.

---

### Task 0: Phân tích cảnh (bước 1) của video code theo cinecode

Hiện tại `formatRules("code")` = `DIRECTOR_RULE` (luật đạo diễn của video ẢNH: phân shot, template A–D, mật độ icon 2,5 s, box…) + `CODE_SCENE_RULE`. Mỗi cảnh vì thế ghi `shotSize`/`cameraMovement` ("Cực cận · Zoom"), và "Hướng hình ảnh" quyết luôn máy và bố cục ("máy đẩy chậm…", "chiếm gần trọn khung"). Theo cinecode, cỡ khung và chuyển máy thuộc shot của kịch bản phân cảnh (bước Storyboard); bố cục thuộc bước 1 của skill vẽ.

**Files:**
- Modify: `server/modules/script/schema.ts`:
  - `formatRules("code")` không còn `DIRECTOR_RULE`;
  - `CODE_SCENE_RULE` viết lại theo cinecode §1 ("Locations and times", "Write for what the rigs can do": mỗi cảnh có một cú xoay thấy được khi tắt tiếng; dòng ngắn, một cảm xúc một dòng), nguyên văn phần áp được:
    - mỗi cảnh: `place`, giờ trong ngày (`time`, 8 giờ của cinecode: dawn…night), ai có mặt và làm gì, cú xoay thấy được;
    - `visualDescription` = chuyện xảy ra trên hình, KHÔNG ghi cỡ khung, chuyển máy hay bố cục.
  - `breakdownSchemaFor("code")`: bỏ `shotSize`, `cameraMovement`, thêm `time`.
- Modify: thẻ cảnh ở bước 1 (`result/…`): video code không hiện "Cực cận · Zoom"; hiện nơi chốn + giờ.
- Test: `schema.test.ts`: `breakdownSchemaFor("code")` không có `shotSize`/`cameraMovement`, có `place` + `time`; `formatRules("code")` không chứa "PHÂN SHOT". Video ảnh không đổi (snapshot prompt cũ giữ nguyên).

- [ ] Test trước, fail, làm, pass.

### Task 1: Gói phong cách trọn vẹn

**Files:**
- Create: `server/modules/world/style-package.ts`
- Create: `server/modules/world/style-package.test.ts`
- Modify: `scripts/setup-code-video.ts` (phần style-guides): chép thêm cho mỗi phong cách:
  - mục `画风与范例` của nó;
  - mục `一、流程`;
  - dòng `作画要点`;
  - mọi script mẫu và ảnh `out/<mẫu>.png` của phong cách vào `data/code-video/style-guides/<style>/`.
- Modify: `server/modules/world/style-guide.ts`: `styleGuide()` gọi gói mới. `SUNBEE_GUIDE_NOTES` giữ nguyên (phông tiếng Việt).

**Interfaces:**
- Produces: `stylePackage(painter: string): { text: string; examples: { name: string; script: string; picture: string | null }[] }`. `text` gồm, theo thứ tự:
  1. mục phong cách trong 画风与范例;
  2. 一、流程;
  3. 接口速查 của phong cách;
  4. 毛病清单 của phong cách;
  5. dòng 作画要点;
  6. ghi chú Sunbee.

  Mỗi phần nguyên văn.

- [ ] Test: `stylePackage("cartoon").text` chứa "一、流程", "渲染并自己看图", "卡通手绘" ở 作画要点, "毛病清单"; `examples` có `cartoon_toaster` với `picture` là đường dẫn có thật.
- [ ] Chạy, thấy fail (hàm chưa có). Viết `stylePackage` từ các tệp setup đã chép. Chạy lại, pass.
- [ ] Test phong cách chưa có ảnh mẫu: `picture: null`, không ném lỗi.

### Task 2: Vòng vẽ → xem → sửa cho thế giới

**Files:**
- Create: `server/modules/world/tasks/review-drawing.ts` (task `codeVideo.reviewDrawing`, Opus):
  - đầu vào: gói phong cách, nội dung cần vẽ (như `paintWorld`), script đang có, ảnh vẽ ra (full + từng lớp đặt trên nền thành một tờ), ảnh mẫu của phong cách;
  - đầu ra: `{ problems: string[]; done: boolean; script?: string; layers?: Layer[] }`.
- Modify: `server/modules/world/tasks/paint-world.ts`:
  - prompt dùng gói phong cách, bước 1 của skill (bố cục) viết vào hướng dẫn;
  - bỏ "Bố cục đã duyệt" (ô của storyboard);
  - "THẾ GIỚI CẦN" giữ ở dạng danh sách việc diễn ra, không phải ô vị trí.
- Modify: `server/modules/world/job.ts`:
  - sau `paintWorld`: tờ xem (`drawing-sheet.ts`), rồi `reviewDrawing`;
  - nếu chưa `done`: vẽ script mới (vẽ lỗi thì giữ bản trước), tối đa 4 vòng;
  - giữ `paint-v1`, `paint-v2`… để so; ghi `problems` của mỗi vòng vào hàng `code_worlds` (cột mới `review_json`, migration mới).
- Create: `server/modules/world/drawing-sheet.ts`: ảnh full + lưới lớp (mỗi lớp trên nền) ra một JPEG.
- Test: `review-drawing.test.ts`, `job.test.ts`:
  - vòng 1 trả `done: false` + script → vẽ lại → vòng 2 `done: true`: hai bản vẽ, bản cuối được dùng;
  - script vòng 2 lỗi → bản vòng 1 được giữ, lỗi được ghi.

- [ ] Test trước, chạy thấy fail. Làm. Pass.
- [ ] Bước Thế giới trên trang: mỗi thế giới hiện "Vòng xem: n — lỗi đã sửa", bấm xem `problems` từng vòng.

### Task 3: Bộ nhân vật theo skill, có đủ dáng, cùng vòng xem

**Files:**
- Modify: `server/modules/world/tasks/paint-figures.ts`:
  - chữ ký mới `def <tên>(c, x, y, s=1.0, mood="smile", facing="front", pose="stand")`;
  - `facing` thêm `back`;
  - `pose`: stand, bow (cúi nhìn xuống), hold (giơ một tay cầm đồ trước ngực), sit;
  - dùng gói phong cách;
  - hướng dẫn nhắc đúng phần của phong cách: người theo tỉ lệ và cách dựng của phong cách (cartoon: tay trước thân sau, giấu vai, nét khuất sáng đậm).
- Create: `server/modules/world/cast-sheet.ts`: tờ mọi nhân vật × mọi `facing` × `pose` (như `cinecode cast-sheet`).
- Modify: `job.ts`: bộ nhân vật đi qua `reviewDrawing` với tờ đó trước khi vẽ thế giới nào.
- Test: `figuresProblems` đòi đủ tham số mới; tờ nhân vật vẽ được với fixture.

- [ ] Test trước, fail, làm, pass.

### Task 4: Storyboard = kịch bản phân cảnh của cinecode

**Files:**
- Modify: `shared/storyboard.ts`:
  - `SceneStoryboard` thành `{ sceneIndex, place, time, lengthS, shots: CineShot[], note }`;
  - `CineShot = { id: string /* "2.3" */, atWord: number, size, move, angle, on: string[], action: string, note: string, pad?: number }`, đúng từ vựng `docs/storyboard.md` (Shots, Camera);
  - bỏ `sketch`, `frame`, `sketchProblems`;
  - `storyboardProblems` giữ các luật đo được của cinecode lint áp được trước khi có tranh: `timing` (shot < 1,2 s), cut-jump theo cỡ + chủ thể, shot đầu ở từ 0, cắt giữa cụm.
- Modify: `server/modules/storyboard/tasks/storyboard.ts`:
  - hướng dẫn = cinecode SKILL §1 ("The story") + §2 phần dàn cảnh và cỡ khung + `docs/storyboard.md` mục Shots/Camera/Timing rules + `references/storyboard-quick.md`, nguyên văn, bỏ các danh sách rig/kit (đồ họa không dùng của cinecode — ghi rõ trong prompt);
  - đầu ra theo `screenplay.md`: logline, nhân vật (nhìn thế nào), nơi chốn + giờ + độ dài, rồi shot `<cảnh>.<shot>`.
- Modify: `rows.ts`, `job.ts` (bỏ `layout` từ storyboard khác), trang `steps/storyboard/`:
  - xoá `sketch-view.tsx` và phần phác thảo;
  - hiện kịch bản phân cảnh: shot id, cỡ, move, on, việc;
  - shot bấm được như hiện nay; khi thế giới đã vẽ thì hiện khung giữa của shot từ tờ xem của bước Phim.
- Docs: cinematic-shots không còn đọc lúc chạy; SKILL.md của nó ghi "đã thay bằng cinecode đọc nguyên văn".
- Test: `storyboard.test.ts`, `rows.test.ts`, `job.test.ts` theo dạng mới; storyboard cũ có `sketch` → `stale`.

- [ ] Test trước, fail, làm, pass.

### Task 5: Máy quay của cinecode

**Files:**
- Create: `server/modules/film/cine-camera/camera.mjs` (chép nguyên `engine/film/camera.mjs` + `util.mjs` + các hằng `LENS…` nó cần, đầu tệp ghi MIT © 2026 Zakaria Fatahi, nguồn và commit).
- Create: `server/modules/film/cine-camera/index.ts`: bọc kiểu dữ liệu.
  - Đổi mỗi lớp của thế giới thành `subject { box, head, hh, face }`:
    - lớp người: đầu lấy từ hộp đầu mà bộ nhân vật trả về;
    - lớp đồ vật: `faceless`.
  - Kích thước bức vẽ là "set" để `clampFrame`.
  - `buildCamera` trả khung theo thời gian.
- Modify: `figures.py` contract (Task 3): mỗi hàm trả `(head_x, head_y, head_size)`. `paint_runner.py` ghi hộp đầu của mỗi lớp người vào `boxes`.
- Modify: render của bước Phim (`code-video/compose`): đọc khung của camera thay cho khoá `{x, y, zoom}` + drift. Bỏ `CAMERA_ZOOM_MAX` và `CAMERA_DRIFT_*` cho dạng code.
- Test: `cine-camera.test.ts`:
  - cùng đầu vào thì `frameSubjects` cho khung như cinecode (so với một ca chạy thẳng `camera.mjs` gốc);
  - `medium` một người: chủ thể ≈ 75% chiều cao (±tolerance của cinecode);
  - lớp không mặt + `zoom 1.6`: crop như tài liệu;
  - `push-in` `to: close`: khung đầu ≠ khung cuối.

- [ ] Test trước, fail, làm, pass.

### Task 6: Bước Phim = dàn cảnh + kiểm + vòng xem tranh của cinecode

**Files:**
- Modify: `server/modules/film/tasks/plan-film.ts`:
  - kế hoạch mỗi cảnh = beats theo cinecode trên lớp đã vẽ:
    - `say` = lời đọc theo từ;
    - `do`: `pose` (đổi lớp dáng), `appear`/`hide`, `slide` (trượt lớp);
    - camera mỗi shot theo `docs/storyboard.md`;
  - hướng dẫn = cinecode SKILL §2 (staging rules áp được) + `docs/storyboard.md` (Camera, Beats, Timing rules) nguyên văn.
- Modify: `planCheck`: chạy các luật lint của cinecode áp được cho tranh tĩnh nhiều lớp:
  - `subject-size`, `edge-cut`, `tangent`, `halo`, `caption-face`, `cut-jump`, `continuity`, `axis`, `timing`;
  - luật gắn với rig (`floating`, `inside-solid`, `in-water`, `collision`, `teleport`, `scale`) ghi là không áp, có lý do trong notes;
  - port từ `engine/lint/rules.mjs` (MIT, ghi nguồn).
- Create: `server/modules/film/contact-loop.ts`, task `codeVideo.reviewSheet` (Opus): tờ khung giữa mọi shot của cảnh (`stills.ts` sẵn có), dải 4–6 khung cho shot có move/đổi dáng.
  - AI kiểm theo 9 mục của `references/review.md` (nguyên văn), trả `shot: lỗi → sửa`.
  - Sửa camera/beats thì Sunbee lập lại và vẽ lại các shot đó và hàng xóm.
  - Lỗi của tranh thì thành ghi chú cho bước Thế giới.
  - Lặp đến khi một lượt sạch, chặn ở 4.
  - Thay `reviewLoop` cũ cho dạng code.
- Modify: trang `steps/film/`:
  - mỗi cảnh hiện tờ khung giữa;
  - lượt xem nào, lỗi gì, đã sửa gì;
  - lint (giữ có chủ ý thì kèm lý do như `"lint": { "allow" }`).
- Test: `contact-loop.test.ts`:
  - lượt 1 có lỗi → camera đổi → lượt 2 sạch → dừng;
  - lỗi tranh → note bước 3;
  - 4 lượt chưa sạch → dừng, báo phần còn lại.

- [ ] Test trước, fail, làm, pass.

### Task 7: Tài liệu và dọn

- [ ] AGENTS.md: thay đoạn storyboard/world/film của dạng code theo cách mới (gói phong cách, vòng xem, kịch bản phân cảnh, camera cinecode, vòng xem tranh).
- [ ] `.claude/skills/code-video/notes.md`: mục "Chỗ khác skill" (ba chỗ ở Global Constraints) và nguồn MIT của cinecode.
- [ ] rules.md của code-video: bỏ các dòng §6 đã thôi áp (ô bố cục, 38%, một phần ba trên); `edit-skill-rules.test.ts` cập nhật.
- [ ] `npx tsc -p tsconfig.server.json`, `npx tsc -p tsconfig.app.json`, eslint các tệp đã sửa, mọi test đã sửa chạy xanh.

### Task 8: Thử trên V4, đúng thứ tự cũ (mỗi bước đưa người dùng xem trước bước sau)

Người dùng 11/12: "nên dựng lại cảnh và vẽ lại storyboard sau đợt sửa này". Mọi thứ làm theo cách cũ được làm lại, kể cả cảnh 1 đã duyệt và đã vẽ.

- [ ] Huỷ việc hàng đợi `979aa8d3` (vẽ rạp cưới cũ).
- [ ] Phân tích cảnh lại (bước 1, cách của Task 0). Lời đọc không đổi thì giọng đã đọc được giữ (hash theo chữ). Đưa người dùng xem danh sách cảnh mới.
- [ ] Bộ nhân vật mới + tờ nhân vật sau vòng xem → đưa người dùng xem.
- [ ] Lập lại storyboard cảnh 1 và cảnh 2 theo mẫu cinecode. Storyboard cũ thành "cũ", dấu duyệt cũ mất → người dùng duyệt lại.
- [ ] Vẽ lại thế giới "màn hình điện thoại" (cảnh 1) và vẽ thế giới rạp cưới (cảnh 2), mỗi cái qua vòng xem (2–4 vòng) → đưa xem.
- [ ] Phim cảnh 1–2: camera cinecode + vòng xem tranh → đưa xem.
