# Chuyển động thật trong khung (giai đoạn H) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phim `code` không còn là ảnh tĩnh bị máy quay cắt/zoom, mà có chuyển động thật trong khung: nhân vật đổi dáng/biểu cảm theo lời, đám đông và thế giới sống, rồi (giai đoạn H2) nhân vật thành rối cắt giấy có khớp xoay mượt (đi, vung tay, ném đồ).

**Vì sao cần:** giai đoạn E–G cho máy quay cắt/đẩy/lia đúng luật điện ảnh, nhưng mỗi nơi chốn vẫn chỉ là MỘT bức tranh tĩnh. Cắt nhiều lần qua cùng một thứ bất động đọc như "ảnh bị zoom", không phải phim — lời người dùng (10/12/2026): *"tôi yêu cầu output video phải như 1 đoạn phim thực thụ"*.

**Architecture — hai phần, làm cả hai (người dùng chọn), H1 trước vì rẻ và dùng được engine có sẵn, H1 xong mới sang H2:**

- **H1 — đổi dáng bằng lớp đã có (`swap`/`blink`), KHÔNG đổi `shared/code-video.ts`, KHÔNG đổi bộ dựng, KHÔNG đổi `plan-check.ts`.** Cơ chế `swap` (đổi hẳn một lớp sang lớp khác, hoà 0,5 s) đã có từ giai đoạn B, đang chỉ dùng cho nội dung thẻ điện thoại. H1 dùng đúng cơ chế đó cho nhân vật: họa sĩ vẽ thêm vài dáng/biểu cảm TRỌN VẸN của nhân vật quan trọng (không tách bộ phận) và vài trạng thái của đám đông/vật xung quanh (ngồi/vỗ tay/giơ điện thoại, đèn sáng/tắt, rèm khép/mở), kế hoạch phim `swap` giữa chúng đúng nhịp lời.
- **H2 — rối cắt giấy, khớp xoay thật (việc lớn, đổi kiểu dữ liệu và bộ dựng).** Mỗi nhân vật có thêm một **bộ rig**: đầu (vài biểu cảm), thân, tay trên, cẳng tay, bàn tay (vài kiểu nắm), chân/bàn chân — mỗi mảnh một ảnh PNG trong suốt với một điểm xoay (vai/khuỷu/cổ tay/hông/gối) cùng hệ toạ độ với hình đứng. `ScenePlan` có thêm loại hành động `pose` (đổi dáng rig theo thư viện dáng nhỏ: đứng, chỉ, vẫy, ném, đi) mà bộ dựng hiểu thành các bước xoay/dời từng mảnh quanh điểm xoay của nó — TÁI DÙNG cơ chế `TimelineStep` (`kind: "act"`) đã có, không viết renderer riêng: một mảnh rig chỉ là một lớp nữa, `pose` chỉ là nhiều bước xoay/dời áp lên nhiều mảnh cùng lúc.

**Tech Stack:** Python + Pillow (họa sĩ, không đổi), bộ dựng HyperFrames hiện có (CSS/SVG transform theo `TimelineStep`), AI queue hiện có.

**Spec:** plan mẹ `2026-12-08-code-video-format.md`; giai đoạn E (`compose-scene.ts`, `ScenePlan`), F (`plan-check.ts`, `film-checks.ts`); skill `code-video`, `cinematic-shots`; bản thử đã chạy ở `data/scratch/cinecode-try` (rounds 2–3: `scenes1-5-painted.mp4`, `scenes1-5-v3.mp4`) chứng minh cả hai hướng chạy được, nhưng chưa vào app thật — kế hoạch này port nó vào kiến trúc thật của Sunbee, không copy nguyên script của bản thử.

## Global Constraints

- Không sửa `finish-plan.ts` theo format (luật cũ, AGENTS.md "Changing the edit builder").
- `planCheck`/`film-checks.ts` vẫn đo được mọi lỗi cũ (biển bị cắt, chữ đè, giữ máy ngắn…) sau khi thêm `pose`; test cũ không đổi kết quả.
- Mỗi rule mới của skill nằm trong `rules.md` (code-video hoặc cinematic-shots), không hard-code số liệu ở chỗ khác — đúng yêu cầu người dùng cho skill phân cảnh, áp dụng tiếp ở đây.
- H1 không đổi một dòng code ở `shared/code-video.ts`, `compose-scene.ts`, `plan-check.ts` — chỉ đổi rules.md (họa sĩ vẽ gì, AI lập kế hoạch dùng swap thế nào) + prompt của `codeVideo.paintWorld`/`paintFigures` nếu cần thêm input. Nếu H1 hoá ra cần đổi code, đó là dấu hiệu phạm vi lạc sang H2 — dừng và ghi lại.
- H2 không phá layout của H1: một lớp rig vẫn là một `SceneLayer` bình thường (có `par`, `box`), chỉ thêm cách nó cử động.
- Mỗi task có test trước (TDD, theo lệ toàn bộ phiên này), `npx tsc` + `npm run lint` sạch sau mỗi task.

## Review Focus

1. **`swap` giữa hai dáng nhân vật làm lớp "nhảy" vị trí vì hai bức vẽ không cùng gốc chân.** Mong đợi: mọi dáng của một nhân vật neo cùng điểm (giữa hai bàn chân), như `figures.py` đã quy ước. Test ở H1.1.
2. **Đổi dáng khi lời đang nói chuyện khác, không khớp nhịp.** Mong đợi: `swap` dáng chỉ đặt ở từ mà lời thật sự nhắc tới hành động đó (lục soát lại chữ trước khi đặt). Test ở H1.2 (kiểm bằng mắt + planCheck).
3. **`pose` xoay một mảnh ra ngoài khung hoặc đè lên biển đã vẽ.** Mong đợi: `planCheck` đo được hộp mới của mảnh sau khi xoay/dời, áp đúng luật an toàn/biển cũ. Test ở H2.3.
4. **Một pose xoay cẳng tay mà không xoay bàn tay theo, tay rời khỏi cổ tay.** Mong đợi: mỗi mảnh con kế thừa phép xoay của mảnh cha theo chuỗi khớp (vai→khuỷu→cổ tay), không tính rời. Test ở H2.2.
5. **Walk cycle làm chân "trượt" trên nền thay vì bước.** Mong đợi: đo bằng mắt trên still; không có phép đo tự động cho việc này (giống `golden-frames.ts` không đo diễn xuất) — ghi nhận là giới hạn đã biết, không chặn bàn giao.

---

## H1 — Nhân vật đổi dáng, thế giới sống (dùng engine có sẵn)

### Task H1.1: Luật vẽ nhiều dáng cho một nhân vật

**Files:**
- Modify: `.claude/skills/code-video/rules.md` §6 (vẽ thế giới)
- Test: `.claude/skills/code-video/edit-skill-rules.test.ts`? — không, test luật nằm ở `server/modules/script/edit-skill-rules.test.ts` (đã có, không cần test mới trừ khi đổi số mục đọc)

**Interfaces:**
- Không đổi interface code. Chỉ thêm đoạn luật: *"Nhân vật xuất hiện từ 2 cảnh trở lên với cảm xúc đổi (tái mặt, giận, ngại) hay hành động đổi (chỉ tay, cầm đồ) vẽ thêm TRỌN VẸN dáng đó là một lớp riêng cùng tên gốc + hậu tố (`groom_sweat`, `co_dau_point`), neo đúng điểm giữa hai bàn chân như dáng gốc, cùng tỉ lệ. Khai trong `layers` như một lớp bình thường."*
- Thêm luật cho đám đông/vật xung quanh: *"Một nơi có đám đông hay vật đổi trạng thái theo lời (vỗ tay, giơ điện thoại, đèn nhấp nháy, rèm lay) vẽ mỗi trạng thái là một lớp đầy đủ ở ĐÚNG VỊ TRÍ của trạng thái trước, chỉ đổi phần cần đổi."*

- [ ] **Step 1: Đọc `.claude/skills/code-video/rules.md` §6 hiện tại, viết đoạn luật trên vào đúng mục, có ví dụ ngắn.**
- [ ] **Step 2: Chạy `npx tsx --test server/modules/script/edit-skill-rules.test.ts`.**

Run: `npx tsx --test server/modules/script/edit-skill-rules.test.ts`
Expected: PASS (độ dài §6 vẫn dưới hạn mức của bước `world`; nếu vượt, cắt bớt câu chữ chứ không bớt luật).

- [ ] **Step 3: Commit.**

### Task H1.2: Luật lập kế hoạch dùng `swap` để diễn

**Files:**
- Modify: `.claude/skills/cinematic-shots/rules.md` (thêm §8) HOẶC `.claude/skills/code-video/rules.md` §4 (Diễn) — quyết định: đặt ở code-video §4 vì đã có đề mục "Diễn: pop, swap, move, blink", chỉ mở rộng nó cho nhân vật thay vì chỉ thẻ.
- Test: `server/modules/script/edit-skill-rules.test.ts` (độ dài, không hai nơi trùng dòng)

**Interfaces:**
- Luật mới, không đổi code: *"`swap` dùng cho dáng/biểu cảm nhân vật đúng lúc lời nhắc tới cảm xúc hay hành động đó (không sớm hơn, không trễ hơn 1 từ); dáng mới giữ nguyên tới khi lời sang ý khác hoặc cảnh hết. Một nhân vật không đổi dáng quá 1 lần mỗi 2 s. Đám đông đổi trạng thái qua `swap` cùng lúc, không để nửa nhóm còn dáng cũ."*

- [ ] **Step 1: Viết đoạn luật vào `.claude/skills/code-video/rules.md` §4.**
- [ ] **Step 2: `npx tsx --test server/modules/script/edit-skill-rules.test.ts`.**

Run: `npx tsx --test server/modules/script/edit-skill-rules.test.ts`
Expected: PASS

- [ ] **Step 3: Commit.**

### Task H1.3: Thử thật trên 1 cảnh của video V4

**Files:** không có file mã nguồn mới; dùng script scratch có sẵn (`data/scratch/v4-code/*.ts`) để vẽ lại một thế giới có thêm dáng, lập lại kế hoạch cảnh đó, dựng thử.

**Interfaces:**
- Dùng nguyên `startPaint`, `startPlan`, `startMake` đã có; input chỉ khác ở chỗ prompt giờ có luật H1.1/H1.2.

- [ ] **Step 1: Chọn 1 cảnh có nhịp cảm xúc rõ (cảnh 2: chú rể tái mặt) để thử trước.**
- [ ] **Step 2: Vẽ lại thế giới "rạp cưới ngoại thành" với `ghi chú` yêu cầu thêm lớp `chu_re_sweat` biến cảnh toàn thân (không chỉ các vệt mồ hôi rời rạc như hiện tại).**
- [ ] **Step 3: Lập lại kế hoạch cảnh 2, kiểm bằng mắt: dáng có đổi đúng nhịp, không giật, không lệch chân không.**

Run: xem `scenes1-5-painted.mp4` tương ứng hoặc dựng lại qua app thật, xem still trước/sau swap.
Expected: nhân vật đổi cả dáng (không chỉ thêm vệt mồ hôi rời) đúng lúc lời nhắc, chân vẫn đứng đúng chỗ cũ.

- [ ] **Step 4: Nếu đạt, báo người dùng xem trước khi lan ra cả 5 cảnh. Không tự ý làm cả video.**

---

## H2 — Rối cắt giấy, khớp xoay (việc lớn — chỉ bắt đầu sau khi H1 được duyệt)

### Task H2.1: Kiểu dữ liệu cho một "rig" nhân vật

**Files:**
- Modify: `shared/code-video.ts`
- Test: `shared/code-video.test.ts` (tạo nếu chưa có) hoặc `server/modules/code-video/compose-scene.test.ts`

**Interfaces — Produces (dùng ở H2.2, H2.3):**
```ts
/** Một điểm xoay của một mảnh rig, toạ độ trong hệ của hình đứng gốc (0,0 = giữa hai bàn chân). */
export interface RigJoint { x: number; y: number }
/** Một mảnh của rig: lớp ảnh bình thường + điểm nó xoay quanh (điểm nối với mảnh cha). */
export interface RigPart extends SceneLayer { joint: RigJoint; parent?: string /* id của RigPart cha, vd cẳng tay→tay trên */ }
/** Một dáng trong thư viện dáng nhỏ: mỗi mảnh xoay/dời bao nhiêu so với dáng đứng, theo mili-giây để vào/ra dáng. */
export interface RigPose { name: "idle" | "point" | "wave" | "throw" | "walk"; parts: Record<string, { rotateDeg?: number; dx?: number; dy?: number }>; enterMs: number }
```

- [ ] **Step 1: Viết test xác nhận `RigPart`/`RigPose` export đúng hình dạng (chỉ kiểm kiểu, dùng `satisfies` hoặc một object mẫu).**
- [ ] **Step 2: Chạy test, phải FAIL (chưa có export).**

Run: `npx tsx --test shared/code-video.test.ts`
Expected: FAIL — "RigPart is not exported"

- [ ] **Step 3: Thêm các interface trên vào `shared/code-video.ts`.**
- [ ] **Step 4: Chạy lại test, PASS.**
- [ ] **Step 5: Commit.**

### Task H2.2: Bộ dựng xoay một chuỗi khớp (vai→khuỷu→cổ tay)

**Files:**
- Modify: `server/modules/code-video/compose-scene.ts`
- Test: `server/modules/code-video/compose-scene.test.ts`

**Interfaces:**
- Consumes: `RigPart`, `RigPose` (H2.1).
- Produces: `sceneTimeline` phát thêm `TimelineStep` cho mỗi `RigPart` khi plan có hành động `pose`: mảnh con áp phép xoay/dời của mảnh cha trước, rồi áp phép riêng của nó (ma trận nhân chuỗi, không phải cộng dồn rời rạc).

- [ ] **Step 1: Viết test "cẳng tay xoay theo cả phép xoay của tay trên nó gắn vào, không tính rời": dựng 2 `RigPart` cha–con với `joint` khác nhau, một `pose` xoay tay trên 30°, kiểm `TimelineStep` của cẳng tay có áp đúng phép ghép (tịnh tiến theo điểm xoay của cha + góc cộng dồn).**
- [ ] **Step 2: Chạy test, FAIL.**

Run: `npx tsx --test server/modules/code-video/compose-scene.test.ts`
Expected: FAIL — hành động `pose` chưa được xử lý

- [ ] **Step 3: Thêm xử lý `pose` trong `sceneTimeline`: với mỗi mảnh có `parent`, tính biến đổi tuyệt đối bằng cách nhân biến đổi của cha rồi mới áp biến đổi riêng; mảnh gốc (không `parent`) coi `par` của thế giới như trước.**
- [ ] **Step 4: Chạy lại, PASS. Chạy toàn bộ `compose-scene.test.ts` cũ, vẫn PASS (không phá `pop`/`swap`/`move`/`blink`/camera).**
- [ ] **Step 5: Commit.**

### Task H2.3: `planCheck` đo được hộp mới của một mảnh sau `pose`

**Files:**
- Modify: `server/modules/film/plan-check.ts`
- Test: `server/modules/film/plan-check.test.ts`

**Interfaces:**
- Consumes: hộp gốc của mảnh (từ thế giới) + `RigPose` áp dụng.
- Produces: hộp mới dùng lại trong mọi phép đo đã có (biển bị cắt, chữ đè, an toàn) — không viết phép đo riêng, chỉ tính lại hộp trước khi gọi các hàm cũ.

- [ ] **Step 1: Viết test "một `pose` xoay bàn tay ra khỏi khung bị từ chối, nêu rõ mảnh nào": dáng `throw` dời bàn tay ra ngoài 0–1, mong `planCheck` trả lỗi tên mảnh + từ.**
- [ ] **Step 2: Chạy test, FAIL (chưa kiểm `pose`).**

Run: `npx tsx --test server/modules/film/plan-check.test.ts`
Expected: FAIL

- [ ] **Step 3: Thêm kiểm tra: với mỗi hành động `pose`, tính hộp mới của từng mảnh bị ảnh hưởng, áp lại hàm `whole`/`unseen`/an toàn đã có.**
- [ ] **Step 4: Chạy lại, PASS. Chạy cả file, mọi test cũ vẫn PASS.**
- [ ] **Step 5: Commit.**

### Task H2.4: Luật vẽ một bộ rig (thay `figures.py` một hàm thành nhiều mảnh)

**Files:**
- Modify: `.claude/skills/code-video/rules.md` (mục mới, ví dụ §6b hoặc gộp vào §6)
- Modify: `server/modules/world/tasks/paint-figures.ts` (schema trả về đổi từ "một script" sang "nhiều mảnh + joint", cần test riêng)
- Test: `server/modules/world/tasks/paint-figures.test.ts` (nếu có) hoặc test guard hiện có

- [ ] **Step 1: Đọc `paint-figures.ts` hiện tại, viết test cho schema mới (mỗi nhân vật trả về danh sách mảnh với `joint`), FAIL trước.**
- [ ] **Step 2: Sửa schema + hàm kiểm (`figuresProblems` hay tương đương) cho khớp. PASS.**
- [ ] **Step 3: Viết luật vẽ rig vào rules.md: mỗi mảnh vẽ bằng đúng phong cách, điểm xoay đặt ở khớp thật (giữa hai nét vẽ tay trên/cẳng tay chồng nhau đủ để không hở khi xoay).**
- [ ] **Step 4: Commit.**

### Task H2.5: Thư viện dáng nhỏ dùng chung (đi, chỉ, vẫy, ném)

**Files:**
- Create: `shared/rig-poses.ts` (hằng số `RigPose` cho `walk`, `point`, `wave`, `throw`, `idle` — giá trị góc/dời đo bằng tay trên vài still, không phải suy luận)
- Test: `shared/rig-poses.test.ts`

- [ ] **Step 1: Viết test mỗi dáng có đủ các mảnh chuẩn (tay trên, cẳng tay, bàn tay, chân…) hoặc bỏ qua mảnh không ảnh hưởng, không góc nào vượt biên độ khớp người thật (vd khuỷu tay không gập ngược).**
- [ ] **Step 2–4: Viết hằng số, chạy test, commit.**

### Task H2.6: Thử thật — cảnh ném hoa (cảnh 3) bằng rig

**Files:** scratch scripts, không phải mã nguồn chính.

- [ ] **Step 1: Vẽ rig cho `co_dau` (đủ để ném: thân, 2 tay).**
- [ ] **Step 2: Lập kế hoạch cảnh 3 với hành động `pose: throw` đúng từ "ném".**
- [ ] **Step 3: Dựng thử, xem still liên tiếp quanh lúc ném — tay có đà, không rời khớp, bó hoa rời tay đúng lúc.**
- [ ] **Step 4: Báo người dùng xem trước khi lan rộng.**

---

## Ghi chú thực thi

- H1 xong, chạy thật, có video cho người dùng xem TRƯỚC khi bắt đầu H2 — dù người dùng đã duyệt "làm cả 2", việc dừng lại xem H1 trước khi đổi kiểu dữ liệu (H2) tránh làm lại nếu H1 đã đủ "như phim".
- Không chép nguyên script của `data/scratch/cinecode-try` vào mã nguồn chính; nó chỉ là tài liệu tham khảo đã bị xoá sau khi dùng xong (theo luật dọn file tạm).
- `npx tsc -p tsconfig.server.json --noEmit` + `npm run lint` sau mỗi task, không gộp cuối.
