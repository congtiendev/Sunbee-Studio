---
name: capcut-editing
description: 'Skill dựng và edit video (Sunbee / CapCut, áp được cho Premiere, DaVinci…) — một cửa vào cho mọi việc dựng: QUY TRÌNH từ kịch bản → dựng cảnh → tài nguyên → giọng đọc → edit → kiểm tra (ai quyết gì, khi nào là xong, xử lý phản hồi không chắp vá), LUẬT NHÀ Sunbee ở một nơi, và 4 file chuyên sâu: sound.md (SFX, âm nền, nhạc nền, mix, LUFS, riser/whoosh/drone/braam, mọi loại video), text.md (phông, viền, bố cục chữ, tiêu đề thay phụ đề, chữ hiện theo tình huống, từ khoá sáng lên), transitions.md (chuyển cảnh: cắt thẳng, match cut, cut on action, whip pan, crash zoom, hoà hình, morph, mặt nạ, paper wipe, độ dài theo frame), motion.md (animation: keyframe, easing cubic out, so le, motion blur, zoom nhấn, bộ đếm số, thanh tiến trình, khoanh vùng, làm tối nền cho chữ). Dùng TRƯỚC mọi thay đổi pipeline video (prompt kịch bản/cảnh, tài nguyên, build-timeline, âm thanh, xuất CapCut), khi dựng bản nháp, khi người dùng báo lỗi video, hoặc nói "edit", "dựng", "CapCut", "sound effect", "SFX", "âm thanh", "nhạc nền", "âm nền", "mix", "phông chữ", "chữ xấu", "hiệu ứng chữ", "tiêu đề", "phụ đề", "chuyển cảnh", "transition", "match cut", "animation", "chuyển động", "keyframe", "easing", "zoom", "motion blur", "giật", "cứng"; hoặc gõ /capcut-editing.'
---

# Dựng và edit video (Sunbee / CapCut)

Đây là **bộ quy tắc gốc duy nhất**. Các file con (`sound.md`, `text.md`, `transitions.md`, `motion.md`), skill `nguoi-que`, bộ nhớ và hằng số trong code là chi tiết của từng phần; khi chúng mâu thuẫn với file này, file này thắng — và phải sửa cho hết mâu thuẫn ngay.

Gộp ngày 18/11/2026 từ 5 skill: `quy-trinh-dung-video`, `am-thanh-sfx`, `chu-capcut`, `chuyen-canh`, `chuyen-dong` (bản cũ: `.claude/skills-backup-2026-11-18/`).

Nguồn: hướng dẫn sửa video của người dùng (`D:\Downloads\sunbee-video-edit-revision-guide.md`, `sunbee-layout-redesign-and-rules.pdf`, 17/11/2026), các vòng review v20→v35 (bộ nhớ dự án), quy trình hậu kỳ chuẩn (khoá hình trước, làm âm sau, mix, QC trước khi giao).

---

## Các file trong skill này và khi nào đọc

| File | Nội dung | Đọc khi |
|---|---|---|
| `SKILL.md` (file này) | quy trình 6 bước, ai quyết gì, **luật nhà Sunbee** (§9), mâu thuẫn đã chốt (§10), chỗ hở trong code (§11) | **luôn đọc trước** mọi việc dựng/edit |
| `sound.md` | chọn âm theo cảm giác, 3 tầng âm, 10 loại SFX đo được, mức âm, mật độ, hồ sơ 11 loại video, tìm âm, tự kiểm; phụ lục code Sunbee | chọn/đặt/sửa SFX, âm nền, nhạc, mix; lên kế hoạch âm hành động ở bước dựng cảnh |
| `text.md` | phông AI chọn, viền/màu đọc được, bố cục chữ, tiêu đề thay phụ đề, kiểu hiện settle/fade/typewriter, từ khoá sáng lên, công thức chữ CapCut (kể cả chữ từng từ kiểu Apple) | dựng/sửa chữ, phông, phụ đề |
| `transitions.md` | cách chọn chuyển cảnh, nguyên lý đồng nhất, 18 loại kèm độ dài theo frame, keyframe/mặt nạ/mẫu CapCut, dùng ở dựng cảnh và edit | chia shot, nối shot, chuyển chương, xuất chuyển cảnh |
| `motion.md` | cách chọn chuyển động, nguyên lý easing/so le/motion blur, 17 công thức có số, bảng thời lượng theo vai trò; phụ lục mẹo CapCut khác | phần tử vào/ở/ra, zoom trong shot, đồ hoạ động, easing |
| `genre-template.md` | khung mẫu một skill thể loại (SKILL.md + script.md + edit.md), cách đồng bộ vào app | tạo/sửa skill thể loại |

**Ranh giới giữa các file (mỗi việc chỉ một nơi quyết):**
- Shot **nối** shot trước bằng gì (kể cả đẩy máy để nối/che jump cut) → `transitions.md`. Chuyển động **bên trong** shot (zoom nhấn, phần tử vào/ra, đường đi) → `motion.md`.
- Kiểu hiện **riêng của chữ** (settle/fade/typewriter, từ khoá sáng lên, chữ từng từ) → `text.md`; easing, so le, motion blur chung → `motion.md`.
- Chuyển cảnh **nào** có âm → `transitions.md`; âm **gì, mức nào, sớm bao nhiêu** → `sound.md`.
- Mọi con số dùng chung (vào 96→100%, đẩy máy ≤ 8–12%, −16 LUFS…) → **chỉ** ở §9 file này; các file con nhắc lại thì phải khớp §9.

**Việc thường gặp → đọc gì:**
- Sửa prompt kịch bản / chia cảnh: §2–3 + `transitions.md` §5 + `motion.md` §5 + `sound.md` §1–2 + `text.md` §2 + skill **`shot-design`** (chọn shot, cỡ cảnh, góc máy, ba nhịp của hành động — app đọc nó lúc phân tích, lên shot và viết prompt).
- Sửa builder / dựng bản nháp: §6 + §9 + file của phần đang sửa.
- Người dùng báo lỗi video: §8 → file của bước/phần sở hữu lỗi.

## Quy trình khi app lập kế hoạch dựng (22/11/2026, người dùng chốt)

Khi dựng, app làm đúng thứ tự: **đọc kịch bản → đọc cảnh → đọc skill → áp dụng → xem lại**.
1. **Đọc kịch bản:** `script.planEdit` nhận dàn ý cả video (mỗi cảnh một dòng: vai trò, có nhạc không, câu mở) để biết cảnh đang hỏi nằm ở chương nào, nhịp ra sao (`plan-edit-service.ts`).
2. **Đọc cảnh:** lời đọc, mô tả hình, các shot của từng cảnh.
3. **Đọc skill:** `server/modules/script/edit-skill-rules.ts` đọc **nguyên các mục luật** của skill này lúc chạy — `SKILL.md` §0, 1, 3, 9, 10; `transitions.md` §0–3, 5, 7, 8; `sound.md` §0–3, 5, 6, 8 (~31.000 ký tự) — không đọc phần nguồn học, cách làm tay trong CapCut, phụ lục về code. Đổi luật ở file .md thì kế hoạch dựng lần sau đổi theo, không phải sửa code. Không thấy thư mục skill (app cài đặt không kèm `.claude`) thì chỉ dùng luật tích hợp sẵn và ghi log.
4. **Áp dụng:** AI chọn chuyển cảnh, âm, nơi chốn cho từng shot theo luật vừa đọc; builder làm đúng kế hoạch (kiểu vào theo vai trò và ý nghĩa `entrances.ts`; chuyển cảnh toàn khung `wholeFrameLook`).
5. **Xem lại:** `edit-plan-review.ts` kiểm kế hoạch theo bảng tự kiểm (`transitions.md` §8, §9): chuyển cảnh nhìn thấy được tối đa một mỗi chương (chương = đến cảnh `transition` kế tiếp; chương dài thêm một mỗi 8 cảnh), không lặp cùng một kiểu nhìn thấy được hai lần liền, không đẩy máy ở hai shot kề nhau, match/cut on action/morph/whip pan phải có điểm nối — vi phạm thì đổi thành cắt thẳng và ghi vào lý do + log. Sau khi dựng, bộ tự kiểm của bước 3 (`plan-checks.tsx`) kiểm tiếp ở mức khung hình.

**Cùng quy trình cho âm thanh và chữ** (mỗi bước đọc đúng phần luật của nó qua `editSkillRules(kind)`, đổi file .md thì kết quả cũ trong bộ nhớ đệm tự làm lại):
- **Chọn sound** (`editPlan.pickSounds`): đọc luật nhà §9, §10 + `sound.md` §0–3, 5, 6, 8; xem lại bằng `sound-picks-review.ts`: sự việc nhỏ không dùng âm lớn (impact, braam), braam một lần mỗi video, âm meme cách nhau ≥ 8 s, riser dẫn vào cách nhau ≥ 20 s — vi phạm thì bỏ âm (im lặng tốt hơn âm sai). Mật độ theo phút và khoảng cách âm nhỏ vẫn do `finish-plan.ts` quyết cuối cùng.
- **Hiệu ứng chữ** (`editPlan.textMotion`) và **chọn phông** (`editPlan.pickFonts`): đọc luật nhà §9, §10 + `text.md` §1–3, 6 + `motion.md` §1, 2, 4; xem lại bằng `text-direction-review.ts`: từ khoá phải là đoạn nguyên văn của chữ, chỉ một, không có cho chữ một hai từ; gõ máy chỉ cho chữ đang được gõ trên màn hình (không tiêu đề, không chữ được đọc lên, ≤ 48 ký tự).
- **Nhạc nền** (`editPlan.pickMusicCues`): đọc luật nhà §9, §10 + `sound.md` §0, 2, 4, 6, 8; xem lại bằng `music-picks-review.ts`. Đoạn nhạc kịch bản đã ghi (`[NHẠC NỀN VÀO/RA]`) giữ nguyên, chỉ chọn bản nhạc. Khi AI tự chọn đoạn (video phân tích từ trước): mỗi đoạn dài ≥ 8 s, không chồng nhau (đoạn sớm hơn ở lại), tối đa 2 đoạn (hai đoạn dài nhất ở lại), nhạc dưới 40% video (đoạn ngắn nhất bỏ trước).
- **Âm nền nơi chốn** (`editPlan.pickAmbience`): đọc luật nhà §9, §10 + `sound.md` §0, 1, 2, 6, 8; xem lại bằng `ambience-picks-review.ts`: một nơi giữ một bản — cảnh ngắn (< 8 s) kẹp giữa hai cảnh cùng bản mà đổi qua lại hoặc bị hở thì lấy bản của hai cảnh kia.

---

## Dạng video và thể loại

Mỗi video có **dạng** (chọn khi tạo, không đổi được) và **thể loại** (chọn khi tạo, đổi được ở đầu trang studio):

| | Giá trị | Quyết định gì | Trong code |
|---|---|---|---|
| Dạng | `image` (từ ảnh — đang dùng), `clip` (từ clip — sắp có) | các bước studio, luật dựng cảnh, builder | `shared/video-format.ts` (`STUDIO_STEP_KEYS`), `formatRules()` (`server/modules/script/schema.ts`), `build-plan.ts` → `buildImagePlan` |
| Thể loại | `comedy`, `storytelling`, `documentary`, `ad`, `vlog` | skill kịch bản + skill dựng của thể loại | `shared/skill-resolution.ts` (`pickGenreSkill`) |

**Ba lớp quy tắc, lớp sau chỉ thêm, không cãi lớp trước (trừ khi ghi rõ):**
1. Skill này (`capcut-editing`): luật chung mọi thể loại — quy trình, luật nhà §9, âm, chữ, chuyển cảnh, chuyển động. Phần riêng của dạng ảnh (layout A–D, cutout, sprite, ảnh vẽ phong cách nhà) chỉ áp cho dạng `image`.
2. Dạng video: luật dựng cảnh của dạng (`formatRules`) và builder của dạng. Phần dùng chung của builder (giọng, SFX, nhạc, âm nền, mix, chuyển động chữ, ghép timeline) ở `finish-plan.ts` — dạng nào cũng qua đó.
3. Skill thể loại `.claude/skills/genre-<thể loại>/` (khung mẫu: `genre-template.md`): cách viết và dựng riêng của thể loại. Chỉ ghi đè luật nhà ở những dòng ghi rõ "Ghi đè luật nhà §9: …".

**Skill thể loại vào app thế nào:** `npx tsx scripts/sync-genre-skills.ts --email <tài khoản>` (hoặc nhập zip của thư mục trong Thư viện) tạo/cập nhật hai skill: "<Thể loại> · Kịch bản" (`script.md` → instructions) và "<Thể loại> · Dựng" (`edit.md` → editingStyle), gắn thể loại + dạng. Từ đó:
- **Công thức dựng mặc định theo thể loại** (`GENRE_EDIT_RECIPES`, `shared/edit-recipe.ts`; bám sound.md §6, transitions.md, motion.md): khi skill dựng của video không có `editRecipe`, bộ dựng dùng công thức của thể loại (hài = công thức gốc; kể chuyện/tài liệu mềm, hoà hình, âm rất ít với tài liệu; quảng cáo gọn, có hit ở chữ chốt; vlog whip pan + whoosh). Đổi luật ở file .md thì đổi cả bảng này; skill có công thức riêng và sửa tay vẫn thắng.
- Viết kịch bản và chia cảnh tự dùng skill của thể loại khi người dùng chưa chọn skill khác (ô chọn hiện "Theo thể loại · <tên>"); chọn "Không dùng" thì không dùng.
- Skill dựng được lưu vào phiên bản kịch bản lúc phân tích, nên bản dựng theo phân tích đó; thêm skill thể loại mới không làm đổi các phân tích cũ.
- Bước tài nguyên: skill ảnh của thể loại (nếu có) đứng sau lựa chọn riêng của video, trước mặc định của người dùng.

---

## 0. Năm nguyên tắc gốc

1. **Chỉn chu từ đầu nguồn.** Kịch bản chi tiết → dựng cảnh lên kế hoạch ĐỦ mọi thứ → bước edit chỉ việc thực hiện. Edit **không tự nghĩ ra nội dung** (thêm nhạc, thêm hình, thêm lớp âm). Edit thiếu thứ gì = lỗi ở bước trên → sửa ở bước trên.
2. **Mỗi loại quyết định thuộc đúng một bước** (bảng §1). Lỗi được sửa ở bước sở hữu nó, không vá ở bước sau.
3. **Không thêm thứ người dùng chưa yêu cầu.** Muốn thêm một lớp mới (nhạc nền, âm nền, hiệu ứng…) → hỏi trước. (Bài học: nhạc nền bị bỏ ở v31, tôi tự thêm lại ở v33 → hỏng v34.)
4. **Quy tắc chung, không vá riêng.** Mỗi lỗi người dùng báo → một quy tắc dùng cho mọi video, ghi vào file này (§8), rồi mới sửa code/prompt.
5. **Nói thật cái đã kiểm và chưa kiểm.** Số đo ≠ đã nghe/đã xem. Bản giao luôn ghi rõ phần chưa ai nghe/xem.

---

## 1. Ai quyết cái gì

| Quyết định | Bước sở hữu | Bước sau chỉ được |
|---|---|---|
| Nội dung, lời đọc, điểm hài, điểm nhấn, chương | **Kịch bản** | đọc |
| Đoạn nào có nhạc nền, tâm trạng nhạc | **Kịch bản** (ghi chú) → **Dựng cảnh** (`music`) | chọn bản nhạc, đặt vào/ra |
| Chia cảnh/shot, cỡ cảnh, chuyện máy quay, layout A–D, chuyển cảnh kiểu gì | **Dựng cảnh** | đo và đặt vị trí |
| Hình nào, hero hay phụ, hiện ở từ khoá nào, gộp/tách ảnh | **Dựng cảnh** | đặt ĐÂU, TO BAO NHIÊU (đo từ pixel) |
| Chữ nhấn trên hình (3–6 từ, 1 từ accent) | **Dựng cảnh** | chọn phông, hiệu ứng vào (AI theo tình huống) |
| Âm thanh của hành động (cái gì phát ra tiếng, chất liệu, cảm xúc) | **Dựng cảnh** | chọn file, canh frame, canh mức |
| Âm nền nơi chốn | **Dựng cảnh** (nơi chốn + có/không) | chọn bản, mức |
| Chỉ dẫn giọng (nghỉ trước câu chốt, nhấn từ, chậm hơn ở disclaimer) | **Kịch bản** | giọng đọc thực hiện |
| Ảnh đúng mô tả, đúng phong cách, đủ chuyển động | **Tài nguyên** | báo lỗi `AST_*` |
| Thời điểm, nhịp, mức âm, mix, xuất CapCut | **Edit** | — |
| Đạt/không đạt trước khi giao | **Kiểm tra** | — |

---

## 2. Bước 1 — Kịch bản

**Viết:** văn nói, câu ngắn; hook trong 3 giây đầu; thân theo mạch logic; kết có điểm nhấn/CTA. Không bịa số liệu.

**Không gắn với nhà nước** (20/11/2026, người dùng: "hạn chế nhắc đến quốc gia trong video clip"): hệ thống giả định là app tư nhân hư cấu, tên trung tính; không dùng chữ quốc gia/quốc dân/nhà nước/chính phủ, không để cơ quan công quyền xuất hiện (kể cả tên "Cục …", "Sở …", cơ quan thuế, biển đỏ chữ vàng; công ty tư nhân là "Công ty …"), không dùng căn cước/hộ chiếu làm chìa khoá tra cứu; sau khi viết, tìm lại các chữ đó trong kịch bản VÀ trong kết quả phân cảnh (lần 20/11 sót "Cục Sổ Chuyện Ấy" ở 5 cảnh); hạn chế chính trị, luật pháp trừ khi là chủ đề (`NO_STATE_RULE`, `script/schema.ts`, nằm trong `GENRE_WRITING_RULE` nên mọi trình viết kịch bản đều có).

**Độ dài kịch bản = số ký tự LỜI ĐỌC, và thời lượng đặt ra là mức TỐI THIỂU.** Giọng "Adam bựa" đọc ~17,7 ký tự/giây (~1.060/phút, đo 20/11/2026). Ghi chú hình `[..]` và tiêu đề đoạn không được đọc nên không tính: kịch bản 9.110 ký tự tổng chỉ có 6.650 ký tự lời đọc ≈ 6,3 phút, dù mục tiêu 10 phút. Đặt 10 phút thì lời đọc phải **dài hơn hoặc bằng** 10 phút giọng (≥ `spokenCharsFor` = giây × 17,7), không dài quá 20% (`SPOKEN_MAX_OVER`); chỗ nghỉ ở các cú cắt và hình giữ thêm cộng vào trên đó. Viết ngoài khoảng đó thì app tự viết lại tối đa 2 lần, báo rõ hụt hay thừa bao nhiêu (`writeLongEnough`, `server/modules/script/spoken-length.ts`). Prompt nhận mục tiêu ở cả giây và ký tự (`targetLengthLine`); video phải đặt `targetDurationSec`, không đặt thì AI tự chọn độ dài. Đo lại sau khi viết bằng `spokenCharsOf`.

**Mở bằng một tình huống (cold open):** câu đầu không phải lời chào, tuyên bố chủ đề hay định nghĩa. Mở bằng một tình huống 8–15 giây (3–6 câu ngắn) cho thấy chủ đề đang diễn ra ("nếu X thì sao" → một khoảnh khắc trong thế giới đã có X). Có nơi chốn, nhân vật, hành động, lời thoại; kết bằng một cú bẻ hoặc câu chốt. Sau đó mới đến tiêu đề/câu hỏi chính, là một câu ĐỌC THÀNH LỜI (không chỉ là ghi chú hình, kẻo thành thẻ câm), rồi lời chào. Cách mở bài riêng của skill (chào, định nghĩa, rào trước) giữ nguyên, đặt ngay sau tình huống. Không lấy trước câu đùa đắt nhất của phần thân; thân hoặc kết nên gọi lại tình huống. **Năm phép thử** (20/11/2026, sau khi người dùng chê tình huống Tết "nhạt nhẽo và vô nghĩa"): (1) hiểu chủ đề trong hai câu đầu, nhờ thứ cụ thể đọc được trên màn hình; (2) nhân vật có điều muốn; (3) leo thang ≥ 2 nhịp rồi lật; (4) không dùng câu chốt dễ đoán nhất (im lặng, thương hại, xấu hổ); (5) cụ thể — tên, số, vật, thoại, không tính từ. Không dùng bối cảnh của các đoạn thân. Nghĩ ≥ 3 tình huống rồi chọn cái lật mạnh nhất. Code: `OPENING_RULE` (`script/schema.ts`) trong `script.fromIdea` / `script.fromDocument`; bước dựng cảnh dựng tình huống thành cảnh 1 (luật HOOK).

**Ghi chú trong ngoặc vuông** (giọng đọc bỏ qua, bước dựng cảnh đọc):
- `[hình: …]` gợi ý hình trước câu tương ứng.
- `[CHƯƠNG: …]` khi đổi chương lớn (chỉ chỗ này mới có chuyển cảnh/whoosh chương).
- `[NHẠC NỀN VÀO: tâm trạng — vì sao]` … `[NHẠC NỀN RA]` — chỉ đoạn cảm xúc kéo dài, chuỗi hình ít lời, lời kết lắng đọng; không dưới phần giải thích/đoạn hài; 0–2 đoạn.
- `[GIỌNG: …]` chỉ dẫn đọc: nghỉ 0,25–0,4 s trước câu chốt, đọc khô/deadpan, chậm hơn 5–8% ở disclaimer, nhấn **từ**.

**Xong khi:** đủ lời; mỗi câu đùa có chỗ nghỉ trước câu chốt; chương, nhạc, chỉ dẫn giọng đã ghi; không có đoạn nào "để edit tự lo".

---

## 3. Bước 2 — Dựng cảnh (trái tim của quy trình)

Mỗi cảnh phải mang đủ để edit **không phải đoán**:

| Mục | Nội dung bắt buộc |
|---|---|
| `narration` | Nguyên văn lời đọc của cảnh |
| Vai trò + cảm xúc | `narrativeRole`, `heroMoment`, cảm xúc của cảnh (vui/hài/giải thích/nghiêm túc/ngượng/căng) |
| Shots | cỡ cảnh, góc, chuyển động máy, mục đích, thời lượng, kỹ thuật — chọn theo skill `shot-design` (người xem cần thấy gì → cỡ cảnh; đặt người xem ở đâu → góc; mở đầu – diễn biến – kết thúc); **layout A–D**; **chuyển vào shot**: loại + điểm nối + lý do — theo `transitions.md` §5 (mặc định cắt thẳng; match/cut on action/morph phải có ảnh hai shot khớp) |
| Hình (`requiredAssets`) | mỗi shot ≤ 1 hero + 2–3 phụ; vào–ở–ra, đường đi, dữ liệu đồ hoạ, tách lớp theo `motion.md` §5; từ khoá trong lời mà hình hiện đúng lúc đó; một khối thông tin = MỘT ảnh; cách tạo ảnh theo skill `image-assets`; nhân vật đủ chuyển động đầu–vai–tay |
| Chữ trên hình | 3–6 từ, một từ accent, thay phụ đề trùng nghĩa |
| Âm thanh hành động | mỗi hành động phát ra tiếng: **chức năng · chất liệu · cỡ · chuyển động · cảm xúc** (khung 5 lớp của hướng dẫn §8.1); hành động không có tiếng thì không ghi |
| Nơi chốn | cảnh diễn ra ở đâu, nghe như thế nào (để chọn âm nền) — hoặc "trừu tượng" |
| Nhạc nền | `music {use, mood, reason}` theo ghi chú kịch bản |

**Xong khi:** mọi cảnh đủ các mục trên; không có shot "người dẫn đứng trơ trên nền trống quá 2,5 s"; ≤ 3–4 hình mới / 10 s; hình giữ ≥ 1,2 s (sơ đồ 1,8 s).

---

## 4. Bước 3 — Tài nguyên

- Luật tạo tài nguyên hình — lên shot & tách lớp, vẽ sẵn hay tách rời nhân vật, sprite sheet, gom item, tái sử dụng nền/sprite, ảnh thật, viết prompt ảnh, ghi chú `[ẢNH THẬT]` của kịch bản: skill **`image-assets`**. Skill này chỉ lo phần dựng/edit.
- Làm ĐÚNG và ĐỦ những gì cảnh đã lên kế hoạch; thiếu thì báo về bước dựng cảnh, không tự bù.
- Ảnh lệch phong cách (`AST_STYLE_MISMATCH`), ảnh ít chuyển động (`AST_LOW_MOTION`), ảnh mờ (`AST_NEEDS_REPLACEMENT`) → **tạo lại ảnh**, không dùng mẹo dựng che đi.
- Âm thanh: mỗi ý âm của cảnh phải có file trong thư viện; thư viện thiếu (vd. âm nền văn phòng/phố/mưa) → báo người dùng bổ sung, không lấy âm gần giống.

**Xong khi:** mọi tài nguyên của các cảnh định dựng đã có, đã qua kiểm `AST_*`.

---

## 5. Bước 4 — Giọng đọc

- Tốc độ 1,0×, không time-stretch; nhịp nghỉ do dấu câu/chỉ dẫn `[GIỌNG]`, không kéo clip.
- Giọng là chủ thể: −16 LUFS, true peak ≤ −2 dBTP sau khi chỉnh (±6 dB).

- Giọng mặc định theo thể loại (`GENRE_DEFAULT_VOICE`): video hài đọc bằng "Adam bựa" khi video chưa chọn giọng riêng.
- Video dạng ảnh: mở bước 3 là tự đọc các cảnh chưa có giọng, không chờ bấm nút.

**Xong khi:** mọi cảnh định dựng đã có giọng khớp lời hiện tại (hash khớp).

---

## 6. Bước 5 — Edit (thực hiện, không sáng tác)

**Cổng vào:** video làm LẦN LƯỢT. Một cảnh chỉ được dựng và xuất khi nó cùng mọi cảnh trước nó đã có hình cho mọi shot; dừng ở cảnh đầu tiên còn thiếu hình, không nhảy qua chỗ trống. Cảnh chưa lồng tiếng VẪN được xuất CapCut theo thời lượng ước tính (người dùng dựng chính trên CapCut, chốt 19/11/2026); bản xuất ghi rõ cảnh nào chưa có giọng, lồng tiếng xong thì xuất lại. (Bài học cũ: bản cảnh 37–46 v34 xuất ra không giọng, không hình — giờ cổng hình chặn trường hợp đó.)

**Thứ tự cố định — khoá hình trước, làm âm sau:**

1. **Đặt giọng** và nhịp: cắt đúng khoảng nghỉ; **đồng bộ là bất khả xâm phạm** (một cắt không lệch khỏi lời > 0,15 s); giữ hình đủ lâu chỉ bằng cách kéo dài khoảng nghỉ ĐÃ CÓ (≤ 0,5 s/cắt).
2. **Hình:** layout A–D và các quy tắc bố cục (`layout-rules-from-manual-edit` trong bộ nhớ); đặt theo pixel thật (alpha box); không đè mặt/tay/phụ đề; push-in ≤ 8–12%, không cắt nửa mặt.
   - **Claude dàn khung** (`editPlan.placeLayers`, Sonnet, mức vừa, AI gắn trong Sunbee):
     - Đọc luật bố cục của nhà (`HOUSE_LAYOUT_RULE`), câu vị trí và khung gợi ý của bước lên shot, rồi trả khung số cuối cho từng lớp.
     - Bộ dựng đặt đúng theo khung đó và không dàn lại. Khung của Claude thắng cả cạnh cắt của ảnh: chỉ dán lớp vào mép khung khi khung chạm mép đó.
     - Đổi luật bố cục thì sửa `HOUSE_LAYOUT_RULE` (hoặc prompt trong Cài đặt → Prompts), không thêm code dàn trang.
   - Đồ vật có sẵn trong cảnh (đặt trên bàn, cầm tay, không đi vào, lời không nhắc) có mặt ngay từ cú cắt, không hiệu ứng vào.
   - Danh sách có khung số: nhận theo hình học (cùng mép trái, xếp dọc). Icon đi với dòng cùng hàng. Không chia trang, không tắt sau khi đọc.
   - Hai nhịp của một động tác: đổi khung tức thì, cùng đáy, không mờ.
   - Vật mang nghĩa đang quay (vòng loading…): nhãn `spins`, xoay đều.
   - Chữ đã tắt sau khi đọc thì không hiện lại ở shot sau.
3. **Chữ và chuyển động:** heading → hình → phụ đề từ trên xuống; `text.md` (chữ) và `motion.md` §6 (easing, thời lượng theo frame, so le theo lời); vào 96→100% + mờ 5–7 frame; không bounce/spin/rung.
4. **Chuyển cảnh:** đúng kiểu dựng cảnh đã ghi, theo `transitions.md` §6 (độ dài theo frame, keyframe trên mọi lớp, âm cùng tính chất); paper wipe chỉ ở chương.
5. **Âm thanh** (chỉ sau khi hình đã khoá), `sound.md` + hướng dẫn sửa video §8:
   - SFX theo hành động đã lên kế hoạch; cùng sound chỉ lặp khi cùng ý nghĩa; cùng tình huống cùng họ âm.
   - Canh thời điểm: chạm/UI đúng frame ±1; whoosh trước chuyển động 2–3 frame; âm hài sau từ cuối câu chốt 2–4 frame; không đè phụ âm đầu câu.
   - Âm nền nơi chốn (khi cảnh đã ghi nơi chốn và thư viện có bản khớp), rất nhỏ.
   - Nhạc nền: chỉ đoạn cảnh đã ghi; vào ở chỗ cắt, ra sau câu cuối của đoạn; đoạn cuối video canh lùi bản nhạc kết đúng khung cuối; ở đoạn có nhạc thì bỏ drone/tích tắc.
6. **Mix:** theo §9 (giọng và tổng −16 LUFS, true peak ≤ −1,5 dBTP, SFX trung bình ~9 dB dưới giọng, fade 10–30 ms chống click); đo bằng ffmpeg trên bản trộn thật.
7. **Xuất CapCut:** ngữ nghĩa phải giống timeline (vd. keyframe âm lượng của CapCut THAY âm lượng đoạn → phải nhân sẵn).
   - Mỗi lần xuất là **phiên bản kế tiếp** của video, tên dự án "V3_canh1-5_<tên video>": phiên bản đứng đầu vì CapCut chỉ hiện ~8 ký tự đầu và ~8 ký tự cuối.
   - Xuất xong thì **xoá các bản cũ** của cùng video.
   - Bản cũ có chỉnh tay mà Sunbee đọc được nhưng chưa kéo về thì giữ lại và ghi trong thông báo xuất.

**Mọi thay đổi thời gian sau khi đã làm âm** (cắt khoảng lặng, chỉnh tay) → làm lại âm và mix cho đoạn bị ảnh hưởng, chạy lại kiểm tra.

---

## 7. Bước 6 — Kiểm tra trước khi giao

**Tự động (phải sạch hoặc có lý do):** các mã `diag` của builder; đo mix (`AUD_MIX_*`); nhịp (`VIS_TOO_FAST`, `VIS_TOO_DENSE`, `PACE_HOLD`); bố cục (`LAY_*`, `GEO_*`); chữ (`TXT_*`).

Bước 3 HIỆN các mã này trong khung "Bộ dựng tự kiểm" (`plan-checks.tsx`), nhóm theo bước phải sửa và ghi cảnh, shot của từng lỗi. Việc soát bước dựng vì thế KHÔNG cần người hay agent soát bằng mắt: một lỗi agent tìm được mà khung này không báo là thiếu phép kiểm, và phải thêm phép kiểm đó vào `frame-checks.ts` (hoặc vào builder) TRƯỚC khi sửa lỗi.

Các phép kiểm trên khung hình đã dựng (`edit-plan/frame-checks.ts`, chạy cả sau khi chỉnh tay):

| Mã | Bắt lỗi gì |
|---|---|
| `GEO_OFF_FRAME` | lớp tràn ra ngoài khung |
| `GEO_LOW_BUST` | người cắt ở đáy khung quá thấp (< 32%), phụ đề đè lên mặt |
| `GEO_HUGE_ITEM` | vật lơ lửng cao trên 80% khung |
| `GEO_SIZE_JUMP` | cùng hình hoặc cùng nhân vật trên cùng nền đổi cỡ ở cú cắt |
| `GEO_COVERS_FRAME` | một lớp che các lớp khác |
| `GEO_TEXT_ON_SUBTITLE` | chữ đè dải phụ đề |
| `PLAN_NO_BOX` | cảnh lên shot theo bản cũ (chưa có box) |

**Hồi quy (so với bản tốt gần nhất):** độ lệch cắt so với giọng ≤ 0,15 s; các quy tắc cũ trong §8 vẫn giữ; diff draft theo segment id.

**Chỉ người làm được — ghi rõ là chưa kiểm nếu chưa ai làm:** nghe solo track SFX; nghe cả bản ở 1,0×; xem ở cỡ điện thoại; hiệu ứng/chuyển cảnh CapCut thật.

**Báo cáo giao:** tên bản, cảnh, cái đã đổi, số đo, cái chưa kiểm, cái cần người dùng quyết.

---

## 8. Khi người dùng báo lỗi

1. Phân loại lỗi thuộc bước nào (bảng §1).
2. Viết quy tắc chung (không gắn với cảnh cụ thể; dấu hiệu lấy từ kịch bản hoặc chính hình).
3. **Đối chiếu với các quy tắc đã có** — mâu thuẫn thì lời mới nhất của người dùng thắng, và sửa/xoá quy tắc cũ ở mọi nơi (file này, bộ nhớ, skill con, prompt, hằng số).
4. Sửa ở bước sở hữu (prompt kịch bản/cảnh, tài nguyên, hoặc builder).
5. Sửa luôn dữ liệu video hiện tại nếu nguyên nhân ở thượng nguồn.
6. Dựng lại, chạy §7, rồi mới giao.

### Lỗi bản v2 (19/11/2026) → luật (mọi video)

| Lỗi người dùng báo | Nguyên nhân | Luật / chỗ trong code |
|---|---|---|
| Nhân vật mở đầu lặp một động tác | Sprite "liếc mắt + 1 khung chớp mắt" bị gắn `loop` | Có đổi trạng thái (từ…sang, liếc, nhướng, giơ/hạ tay) thì `once`, kể cả khi có chớp mắt. Sửa ở lời dặn `tagElements` và `CHANGE_OF_STATE` |
| Intro quá nhanh, không kịp đọc | Cảnh không lời bị ép 1,5 s | Cảnh không lời có chữ giữ đủ thời gian đọc (`SILENT_READ_*`) |
| Intro không có giọng | Phân tích tách câu hook thành thẻ tiêu đề câm | Lời dặn `script.analyze` "KHÔNG CẢNH CÂM CÓ CHỮ"; bước dựng báo `SCENE_SILENT_WORDS` |
| Intro nhạt: người dẫn chào rồi nêu chủ đề | Prompt kịch bản chỉ dặn "có hook"; skill kênh dặn "mở bài bằng tuyên bố chủ đề" | Kịch bản mở bằng một tình huống, phần mở của skill đặt sau nó (`OPENING_RULE`, §2) |
| Người và laptop lơ lửng trên mặt bàn | Vị trí lấy theo con số trong câu chữ ("mặt bàn ~65%") | Claude dàn khung NHÌN ảnh nền và ảnh từng lớp (`editPlan.placeLayers`, vision); khung số thắng cạnh cắt của ảnh |
| Đĩa/giỏ lơ lửng trên mép xa bàn, trước sofa (V4 cảnh 10) | AI dàn khung đã được dặn "đáy = mặt bàn" nhưng vẫn đặt sai | AI ghi `restsOn` (mặt đặt + dải dọc mặt trên của nó trong ảnh nền, `flat`) TRƯỚC khi vẽ khung; code kéo đáy vật vào dải đó, vật nằm phẳng nằm trọn trong mặt (`seatOnSurfaces`) |
| Tay cầm điện thoại vẽ đi vào từ góc mà đặt giữa khung, lộ vết cắt tay áo (V4 cảnh 1) | Cạnh cắt thứ hai (tay áo cắt 15% cạnh trái, 29% cạnh dưới) bị coi là "chạm sượt" | Tay áo cắt ở hai cạnh = vào từ GÓC: cả hai cạnh dán vào mép khung (`limbCutSides`, `LIMB_SECOND_SIDE` 0,25) |
| Ảnh ghi "ảnh đơn" mà ChatGPT vẽ lưới 4×3, hiện 12 người một lúc (V4 cảnh 3) | Bộ dựng chỉ tin chữ | Bộ dựng nhìn ảnh: lưới có khe trong suốt, các ô cùng cỡ → tự cắt từng khung đã xoá nền (`sheetGridInImage`) |
| Biểu cảm (má hồng) to đùng giữa khung | Kế hoạch gọi nó là "trang trí quanh chữ" | Nhãn `onFace` → dán lên mặt nhân vật, cỡ theo khung người (`LAY_FACE_MARK`) |
| Có 1 hình minh hoạ mà người dẫn bị đẩy vào góc | Theo câu vị trí của kế hoạch | Người dẫn + ≤ 1 hình → ra giữa; hình lên trên đầu; chữ vướng người lên dải tiêu đề (`LAY_PRESENTER_CENTRE`) |
| 3 item quá nhỏ, khung trống | Khung chữ rộng hơn chữ, không ai phóng | Danh sách: khung dòng = bề rộng chữ; cả khối phóng cùng tỉ lệ cho lấp phía trống (`LAY_LIST_FILLS`). Bộ tự kiểm báo `GEO_SPARSE_ITEMS` |
| Hình nổi bật mới hiện mà 3 item cũ vẫn ở | Shot nối khung giữ mọi lớp cũ | Hình nổi bật mới: hình và chữ minh hoạ cũ rời khung, hình mới chiếm chỗ, cao ≥ 40% (`LAY_HERO_TAKES_STAGE`) |
| Sprite giật lag | Các ô vẽ lệch cỡ và lệch chỗ; khung "vừa nói vừa làm" tới 450 ms | Khớp hình từng khung (chỉnh cỡ ≤ 15% + dò dịch theo viền, `registerInPlace`); cỡ theo thân người điển hình (`subjectShare`); mỗi khung ≤ 250 ms |
| Shot qua quá nhanh | Ngưỡng giữ thấp, cắt giữa câu | Xem **Nhịp** ở §9 (nâng lên 22/11, V4) |
| Nhân vật bị bé quá | Không có cỡ tối thiểu theo cỡ cảnh | Người cao tối thiểu: nửa người 72%, cận 85%, toàn thân 62% khung, phóng quanh đáy (`PERSON_MIN_HEIGHT`, `LAY_PERSON_SIZE`) — chỉ khi shot có MỘT người (xem bản V3) |

### Lỗi bản V3 (20/11/2026, intro mới) → luật (mọi video)

| Lỗi thấy trong mp4 | Nguyên nhân | Luật / chỗ trong code |
|---|---|---|
| Shot intro 0,35–0,8 s; "Ba giây im lặng" cả cảnh 2,5 s, không giây im lặng nào | Giờ chia theo tỉ lệ giọng; giọng 1 s cho 3 shot thì ép shot; chỉ kéo dài được khi cú cắt rơi đúng chỗ nghỉ | Mỗi shot có mức cần: 1,5 s; chữ/phản ứng/POV/hành động 2 s; hai người 2,5 s. Giờ chia theo max(dự kiến, mức cần). Giọng ngắn hơn tổng mức cần thì hình chạy tiếp sau lời đọc, tối đa 4 s (`needOf`, `SCENE_HOLD_MAX_MS`, `PACE_SCENE_HOLD`) |
| Ông bố ngồi sau mâm đầu to gấp đôi hai người ngồi trước | Luật cỡ tối thiểu kéo cả ba lên cùng chiều cao; ảnh cắt ở bụng và ảnh cắt ở hông cùng cao thì đầu khác cỡ | Cỡ tối thiểu chỉ cho shot một người. Nhiều người: Claude so cỡ bằng ĐẦU trong ảnh, người xa không to hơn người gần (`HOUSE_LAYOUT_RULE`) |
| Tay POV cầm điện thoại hở 3% trên đáy khung, bị báo "vật phóng quá cỡ" | Ảnh tay vẽ có lề dưới tay áo nên không nhận là "cắt ở đáy"; chỉ tựa ở 0,97 | Khung kế hoạch chạm đáy khung hình thì mép dưới hình dính mép khung (`onBottomEdge`) |

### Lỗi bản V4 (22/11/2026, cảnh 1–5 xuất ra mp4) → luật (mọi video)

| Lỗi thấy trong mp4 | Nguyên nhân | Luật / chỗ trong code |
|---|---|---|
| Bàn tay cầm điện thoại lơ lửng góc trên bên phải, ống tay áo kết thúc giữa không trung; bàn tay đặt trên bàn có ống tay phẳng cụt giữa khung | Ống tay là một đường cắt hẹp (15–40% cạnh ảnh) nên bộ nhận cạnh cắt (đòi 45–60% cạnh) coi như ảnh nguyên; khung của Claude thắng cạnh cắt nên không dán vào mép | Tay/cánh tay/vật cầm trong tay (`isLimbDescription`) đọc cạnh cắt theo đoạn chạm mép ảnh ≥ 8% cạnh (`limbCutSides`, `FrameHints.limb`): cạnh chạm mạnh nhất dán vào mép khung dù khung vẽ ở đâu (`LAY_LIMB_ON_EDGE`). Claude dàn khung cũng được dặn trong `HOUSE_LAYOUT_RULE` |
| Đèn treo ở nền nằm đúng đỉnh đầu ông bố, bà mẹ trong cảnh cận (cảnh 1, 4, 5), thành cái mũ vàng | Đầu người đặt giữa khung không nhìn vật treo/dựng của nền; luật "người dẫn ≤ 1 hình thì ra giữa" lại kéo người về giữa dù Claude đã dời đi, vì bàn tay cầm điện thoại bị tính là hình minh hoạ; chỉ dặn trong prompt thì Claude vẫn đặt giữa | (1) Tay/cánh tay vào từ mép không tính là hình minh hoạ và có nó thì người không bị kéo về giữa. (2) Claude phải điền `backdropNotes` (vật treo/dựng của nền nằm ở dải x nào) TRƯỚC khi vẽ khung. (3) Kiểm tự động `head-clearance.ts`: đọc ảnh nền, thấy thứ không phải tường ở sát đỉnh đầu thì dịch người ngang tới ±28% khung (`LAY_HEAD_CLEAR`) — NHƯNG chỉ khi shot còn tay/đồ vật khác; **MỘT người không có item nào thì ở GIỮA khung (trừ khi bị cắt ở mép)**, luật của người dùng 22/11, nên chỉ cảnh báo. Không dịch được thì cảnh báo "tạo lại nền cận" (giữa-trên khung để trống, đồ trang trí lệch ra hai bên) |

Thứ tự ưu tiên khi dàn khung:
1. Cái thấy trong ảnh.
2. Luật bố cục của nhà (`HOUSE_LAYOUT_RULE` cùng các luật cứng ở trên).
3. Câu vị trí của kế hoạch shot.

Lớp có khung số không bị code dàn trang cũ dời hay thu lại; ví dụ luật cũ "thu người cho khỏi chạm tiêu đề" đã tắt với lớp có khung.

Giọng mặc định của video hài: **"Adam bựa"**, giọng của video gốc. "Adam" thường đọc nhanh hơn khoảng 14%.

### Nhật ký quy tắc đã đảo chiều (đừng lặp lại)

| Ngày | Trước | Sau (đang áp dụng) |
|---|---|---|
| 17/11 | Hiệu ứng chữ bay/nảy/rung theo từng từ | Vào nhẹ 96→100%, một từ accent |
| 17/11 | Template A "người dẫn luôn bên trái" | Người dẫn đứng phía mình nhìn/chỉ vào nội dung; không có item thì đứng giữa |
| 18/11 (v30/31) | Cắt dời sang khoảng nghỉ sau, shot mượn thời gian | Đồng bộ bất khả xâm phạm, chỉ kéo dài khoảng nghỉ sẵn có |
| 18/11 (v31) | Nhạc nền phủ cả video | Bỏ nhạc nền |
| 19/11 | Xuất CapCut bỏ cảnh chưa có giọng | Xuất mọi cảnh đã đủ hình (làm lần lượt); cảnh chưa có giọng xuất theo ước tính, có ghi chú |
| 18/11 (v33→v35) | Tôi tự thêm lại nhạc nền phủ cả video | Nhạc chỉ ở đoạn kịch bản ghi cần, vào/ra tự nhiên, không chồng drone |

---

## 9. Luật nhà Sunbee — số liệu chung (chỉ ở đây)

Nguồn: hướng dẫn sửa video của người dùng (17/11), các vòng review v20→v35. Video ngoài Sunbee: dùng làm điểm xuất phát, không bắt buộc.

**Vùng an toàn:** trái/phải/trên 6%, dưới 7%; padding nội bộ ≥ 3%. (Phong cách hình, ảnh thật, sprite, item: skill `image-assets`.)

**Bố cục:** mỗi thời điểm một điểm nhìn chính; mỗi shot ≤ 1 hero + 2–3 icon phụ; template A–D và các quy tắc bố cục trong bộ nhớ `layout-rules-from-manual-edit`; heading → hình → phụ đề từ trên xuống; không đặt item đè mặt, tay đang diễn, phụ đề.

**Chuyển động của hình/item** (`motion.md`):
- Vào: 94/96 → 100% + mờ → rõ trong 5–7 frame; vượt tối đa 3% (≤ 103%); easing ra (vào nhanh, dừng chậm).
- Ra: mờ 100 → 0 trong 4–6 frame, hoặc biến thành vật kế tiếp.
- Không: nảy mạnh, xoay, bay vào từ nhiều hướng, rung liên tục (trừ đồ vật hỗn loạn khi lời nói "rung lắc liên tục").
- Không dùng CÙNG một kiểu vào cho hồ sơ, cảnh báo, câu đùa và kết luận.

**Chữ** (`text.md`):
- Hook/chữ nhấn 3–6 từ, một khối chữ chính, MỘT từ nhấn màu; hiện 2–4 frame trước từ khoá (code: 3 frame); giữ 0,4–0,7 s sau khi được nói rồi tắt (code: 0,55 s, tối thiểu 1 s).
- Tiêu đề thay phụ đề trùng nghĩa, không hai lớp cùng nội dung.
- Phụ đề 1–2 dòng, cỡ ~4,5–5,5% chiều cao, vùng đáy cố định, căn giữa cả khung, vào 3–5 frame, không typewriter.
- Không thêm SFX chỉ vì chữ có hiệu ứng.

**Máy quay và cắt** (`transitions.md`, `motion.md`):
- Đẩy/kéo máy ≤ 8–12%; không cận đặc cắt nửa mặt.
- Mặc định cắt thẳng; paper wipe 6–8 frame chỉ khi đổi chương lớn; không hoà hình hai shot có người cùng vị trí.
- Cú cắt không lệch khỏi lời > 0,15 s; kéo dài khoảng nghỉ ĐÃ CÓ (xem **Nhịp** bên dưới: ≥ 0,4/0,7 s mỗi cú cắt, ≤ 0,8/1,5 s).

**Nhịp (chốt 19/11/2026, chậm lại 22/11/2026 theo phản hồi V4: "tốc độ hơi nhanh, người xem chưa kịp nhìn, giảm tốc độ lại, tăng thời gian, có ngắt nghỉ, không cắt ngang"):**
- Hình mới giữ ≥ 2,2 s (`MIN_HOLD_MS`; trước là 1,5 s); hình có chữ cần đọc 3 s; sơ đồ, nhiều người, câu chuyện máy 3,2 s; nhịp cảm xúc (phản ứng, góc nhìn POV vào thứ quan trọng, cú sốc) 2,6 s.
- Cú cắt chỉ rơi giữa hai cụm lời: ưu tiên chỗ giọng nghỉ (cuối câu hơn dấu phẩy); giọng không nghỉ thì cắt ở chỗ NHỎ NHẤT của âm lượng gần ranh giới cụm (giữa hai từ luôn có một chỗ trũng, `valleyNear`, ±250 ms) và chèn nghỉ 0,3 s ở đó như dấu phẩy — không bao giờ cắt ngang từ đang đọc (V4 19:03: hình đổi giữa lời ở 9,7 s). Kiểm bằng cách đối chiếu mọi cú cắt với chỗ nghỉ của file giọng. **Chỗ nghỉ THẬT của giọng (dấu phẩy, dấu chấm) luôn được ưu tiên, kể cả xa hơn một chút; chỗ trũng giữa hai từ chỉ là phương án cuối** — chèn im lặng vào giữa một cụm làm giọng bị vấp (V4 20:25, giây 8–9: "là bố của | bạn gái Tùng" bị ngắt 0,3 s, trong khi chỗ nghỉ thật là dấu phẩy sau "Tùng"). Mỗi lần xem video xuất, nghe/kiểm chỗ giọng bị ngắt giữa cụm danh từ.
- **Ngắt nghỉ thật ở mỗi cú cắt giữa các cụm:** chỗ nghỉ của giọng được kéo cho ≥ 0,7 s cuối câu, ≥ 0,4 s ở dấu phẩy (`SENTENCE_BREATH_MS`, `COMMA_BREATH_MS`; chèn im lặng vào giọng tại chỗ nghỉ có thật, không bao giờ trên một từ; chẩn đoán `PACE_BREATH`). Cuối cảnh hình giữ thêm 0,7 s sau từ cuối (`VOICE_TAIL_MS`).
- Thiếu thời gian thì kéo dài khoảng nghỉ có sẵn: ≤ 0,8 s ở dấu phẩy, ≤ 1,5 s ở cuối câu; hình chạy tiếp sau lời đọc (shot cuối là nhịp câm) tối đa 1 s khi không có âm nào, 2 s khi shot cuối có sound effect (`SCENE_HOLD_MAX_MS`, `SCENE_HOLD_SOUND_MAX_MS`; V4 19:03: gần nửa video — 21 s giọng trong 41 s — là hình tĩnh không ai nói, rồi 3 s vẫn "chậm quá"). Hình tĩnh không ai nói và không âm nào là thứ chậm nhất trên màn hình. Hình giữ dài mà lời ngắn là dấu hiệu lên quá nhiều shot: sửa ở bước lên shot (≤ lời ÷ 2,2 shot, skill `shot-design` §6), không sửa ở đây.
- **Đồ vật giữ đúng cỡ thật** (22/11, V4 cảnh 8: điện thoại \"nằm úp cạnh đĩa quýt, dài ~0,8 đường kính đĩa\" ra cao 87% khung đè lên đĩa). Lời ghi cỡ so với một vật khác trong shot (\"~0,8 đường kính đĩa\", \"1,2 lần cái cốc\") thì bộ dựng đưa về đúng tỉ lệ đó; không đồ vật nào cao quá 60% khung (`item-size.ts`, `LAY_ITEM_SIZE`). Người, chữ, hình phủ kín khung không tính.
- **Âm rơi đúng chữ** (22/11, V12: \"sound ghép bị lệch\" — meme của câu chốt cuối nằm ở đầu shot 25,1 s thay vì sau \"Trần Thị Linh\" 26,5 s). Chữ đầu của cue được ước theo độ dài dòng nên có thể rơi trước cú cắt: tìm từ 0,4 s trước shot. Âm hài/meme (và mọi meme phản ứng ở video hài) tìm chữ trong cả cảnh và rơi SAU chữ cuối, không trước đầu shot; âm hành động giữ trong shot của nó. Shot bị bỏ thì âm có cue chuyển sang shot giữ lại trước nó. Không tìm thấy chữ → `AUD_CUE_MISSED`.
- **Âm thanh phát HẾT** (22/11, V10: \"đoạn cuối đang bị cắt ngang… sound cần phát hết đã chứ\" — \"dun dun dun\" ở shot cuối bị cắt sau 1,8 s trong 5 s). Mỗi hiệu ứng chạy đến hết phần kêu + đuôi của nó (`SOUND_PLAYOUT_MAX_MS` 8 s, riêng braam 6 s), không bị cú cắt hay cuối video cắt ngang; hình cuối giữ thêm cho tới khi âm cuối kêu xong + 0,2 s (`PACE_SOUND_TAIL`).
- **Video HÀI: âm meme là lựa chọn đầu tiên** (22/11, người dùng: \"video hài thì sound nên ưu tiên dùng sound meme\"). Mọi phản ứng/cảm xúc của nhân vật và mọi câu chốt mang âm meme đúng sắc thái (ngượng → awkward, toát mồ hôi/nuốt/sợ → nervous, liếc/nghi → alert, bối rối → confused, thất vọng → fail, câu đùa → gag); âm thật chỉ cho đồ vật/thao tác không mang cảm xúc. Kế hoạch dựng (`script.planEdit`) ghi fn \"hài/meme\"; AI chọn âm được dặn như vậy; bộ dựng ép theo cảm xúc nếu AI chọn im lặng hay âm thật (`meme-sounds.ts`). Meme cách nhau ≥ 3,5 s ở video hài (8 s ở thể loại khác, `memeGapFor`).
- **Lặng lâu thì chuyển cảnh luôn, shot dư thì bỏ** (22/11, V4 V10: 9,5 s im trong 33,7 s; người dùng: \"đừng sửa đi sửa lại\"). Cảnh dài bằng giọng của nó (+ đuôi 0,5 s; shot cuối có sound effect thêm 0,5 s), không giữ hình im sau lời. Bộ dựng bỏ shot (`shot-trim.ts`, `PACE_DROP_SHOT`): (1) shot lặp đúng hình của shot trước trong cảnh; (2) quá số shot giọng chở được — mỗi đoạn giọng giữa hai chỗ nghỉ thật ≥ 1,5 s là một shot — thì bỏ trước shot gần giống shot ngay trước (cùng người, khác cỡ một nấc: hai shot đó cắt nhau như bị vấp), rồi tới shot câm cuối cảnh. Shot bị bỏ vẫn nằm trong kế hoạch; sửa gốc ở bước lên shot.
- ≤ 3–4 hình chính / 10 s.
- Cảnh không lời có chữ là thẻ để ĐỌC: 1,5 s + 0,32 s mỗi chữ (≤ 6 s). Cảnh không lời không chữ ≤ 1,5 s.
- Thời lượng video do lượng lời quyết định. Video ngắn bất thường thì so lời của kịch bản và giọng đọc trước khi sửa bộ dựng (bài học: 5 cảnh 20 s là do lời ít và giọng "Adam" đọc nhanh, không phải bộ dựng cắt). Tốc độ đọc của giọng KHÔNG đổi (1,0×, không time-stretch); chậm lại bằng nghỉ và giữ hình.

**Giọng:** 1,0×, không time-stretch; nghỉ 0,25–0,4 s trước câu chốt; disclaimer chậm hơn 5–8%.

**Âm** (`sound.md`):
- Giọng ≈ −16 LUFS (true peak ≤ −2 dBTP sau chỉnh ±6 dB); bản trộn tổng −16 LUFS, true peak ≤ −1,5 dBTP.
- SFX theo nghĩa, đúng hành động; cùng sound chỉ lặp khi cùng ý nghĩa; whoosh sớm 2–3 frame (~80 ms); chạm/UI đúng frame ±1; âm hài/meme sau từ cuối câu chốt 2–4 frame, không đè lời; fade 10–30 ms.
- Mức SFX: trung bình ~9 dB dưới giọng khi đang nói (~4 dB trong khoảng nghỉ), đỉnh ≥ 8 dB dưới đỉnh giọng (≥ 4 dB trong khoảng nghỉ) — đo theo mức trung bình phần đang kêu, không chỉ theo đỉnh (§10 #2).
- **Không có đoạn ≥ 1,5 s vừa không giọng vừa không âm** (V4 22/11: \"một số cảnh bị im lặng, không thu hút người xem\"; mix có 9,7 s trong 34 s là lỗ im lặng). Mỗi shot CÂM có ít nhất một âm thật của việc đang thấy trong hình (`script.planEdit`, lời dặn \"shot CÂM\"); âm nền nơi chốn chạy liền qua mọi cảnh cùng nơi (20 dB dưới giọng, `AMBIENCE_UNDER_VOICE_DB`) để các cú cắt nối nhau, không để khoảng im trơ. Bộ dựng báo `AUD_DEAD_AIR` (`dead-air.ts`) kèm các mốc giây. Thư viện có hai bản room tone TẠO BẰNG MÁY (`nature/room-tone-*`) làm nền tạm; thay bằng ghi âm thật khi có.
- Mật độ: pop ≤ 1 lần/5 s, cùng nghĩa cách ≥ 5 s, meme cách ≥ 8 s, âm nặng cách ≥ 30 s, âm nhấn độc lập cách ≥ 0,6 s, giới hạn số âm mỗi phút theo công thức (§10 #1; chi tiết `sound.md` §5).
- Nhạc nền chỉ ở đoạn kịch bản ghi `[NHẠC NỀN VÀO/RA]`, dưới giọng 10–16 dB, vào ở chỗ cắt, ra sau câu cuối; không drone/tích tắc dưới nhạc. Không tự thêm lớp âm người dùng chưa yêu cầu.

---

## 10. Mâu thuẫn giữa các nguồn — đã chốt

Người dùng chốt ngày 18/11/2026: **theo review v33 (cách code đang làm)** cho cả hai. Hướng dẫn sửa video (17/11) ở hai điểm này không còn áp dụng.

| # | Nguồn A (không áp dụng) | Nguồn B | Đã chốt |
|---|---|---|---|
| 1 | Hướng dẫn sửa video §8.4: "không áp giới hạn cứng về số lượng sound — mọi animation đều được sonify đúng cách, miễn đúng hành động, đúng sắc thái, mix dưới giọng" | `sound.md` §5: pop ≤ 1 lần/5 s, meme cách ≥ 8 s, âm nặng cách ≥ 30 s; code: `maxPerMinute`, `PLAIN_POP_GAP_MS` 5 s | **B** — giữ giới hạn mật độ của `sound.md` §5 và code |
| 2 | Hướng dẫn sửa video §8 "Mức âm": đỉnh SFX thấp hơn giọng đang nói 10–14 dB | Review v33 (`sound.md` §4, code): mức trung bình SFX ~9 dB dưới giọng, đỉnh ≥ 8 dB dưới đỉnh giọng (trong khoảng nghỉ ~4 dB) — vì đo theo đỉnh làm âm mềm bị chìm | **B** — mức trung bình ~9 dB / đỉnh ≥ 8 dB dưới giọng |

Đã giải quyết khi gộp (không còn mâu thuẫn): whoosh sớm 2–3 frame = ~80 ms (`sound.md` = `transitions.md`); chữ trượt lên nảy và chữ từng từ kiểu Apple có nảy chỉ dùng ngoài Sunbee (`text.md` §5); đẩy máy để nối shot thuộc `transitions.md`, zoom nhấn trong shot thuộc `motion.md`; nhạc nền trong `sound.md` §2 theo luật nhà "chỉ ở đoạn cần".

---

## 11. Chỗ hở hiện tại trong code (kiểm 18/11/2026)

**P0 — làm quy trình này thành thật:**
1. ~~Âm hành động, nơi chốn chưa lên kế hoạch~~ — **xong 18/11** (đợt B): task `script.planEdit` (`plan-edit-service.ts`, nút "Lên kế hoạch dựng" ở bước kịch bản; tự chạy sau mỗi lần phân tích) ghi vào cảnh `place`, `bed`, `voiceDirection`, vào shot `transitionIn`, `sounds`. Khi phiên bản có kế hoạch, builder **chỉ** làm theo: âm ở đúng cụm từ (`kind: "planned"`, AI chỉ chọn file), nền căng/tích tắc theo `bed`, âm nền theo `place` ("" = không), đẩy máy theo `pushIn`, chuyển cảnh theo `PLANNED_TRANSITIONS` kèm âm. Phiên bản chưa có kế hoạch: như cũ.
2. ~~Chỉ dẫn giọng, chuyển cảnh~~ — **xong phần kế hoạch**; chỉ dẫn giọng mới lưu và hiển thị, giọng đọc (TTS) chưa dùng. Chuyển cảnh toàn khung (mọi lớp) **xong 22/11** (`wholeFrameLook`): crashZoom/whipPan bằng máy ≤ 112%, hoà hình/mờ đen bằng mờ ra rồi hiện dần, wipe bằng trượt vào; mọi lớp tham gia kể cả khi đổi nền (mẫu CapCut chỉ trên track nền). QA ghi `TRANS_WHOLE_FRAME`.
3. ~~Cổng vào edit~~ — **xong 18/11**, đổi 19/11:
   - `picture-gate.ts` dừng ở cảnh đầu tiên còn thiếu hình (làm lần lượt).
   - `export-gate.ts` bỏ cảnh có shot chưa có hình.
   - Cảnh chưa có giọng vẫn được xuất và có ghi chú. Route trả 409 khi không có cảnh nào đủ hình.
4. ~~Trần true peak −1~~ — **xong**: `MIX_PEAK_CEILING_DB` = −1,5.
5. ~~Chỉnh tay không đo lại~~ — **xong**: `buildEditedPlan` đo lại bản trộn (chỉ báo, không tự hạ âm đã chỉnh tay) và nhịp hình; `QA_AFTER_EDITS` nói rõ kiểm tra bố cục/chữ là của bản trước chỉnh tay.
6. ~~"Giọng đang nói" suy từ phụ đề~~ — **xong**: timeline có `speech` (mọi dòng lời, kể cả khi tắt phụ đề hay tiêu đề ẩn phụ đề); mức SFX, nhạc, khoảng lặng và ripple đọc từ đó.

**P1 — sửa tay làm hỏng thứ khác:**
- ~~Ripple/cắt ngắn làm hỏng keyframe, âm nền~~ — **xong 18/11** (đợt C): `retime.ts` — clip co giãn theo ripple giữ trọn chuyển động; clip bị cắt giữ phần còn lại, nội suy mép, giữ mờ ra ở mép mới; âm nền/nền căng co giãn theo đoạn nó nằm dưới.
- ~~Nhạc từ CapCut nhân dồn, xoá một đoạn tắt cả~~ — **xong**: đọc nhạc một lần (tỉ lệ trung vị), chỉ "tắt nhạc" khi xoá hết; xoá một phần được liệt kê, không áp. Thanh âm lượng CapCut vẫn không nghe thấy ngay trong CapCut (keyframe) — có hiệu lực khi xuất lại.
- ~~SFX gắn theo id phụ đề~~ — **xong**: mốc theo `speech` (lời nói, kể cả khi tắt/ẩn phụ đề). Đọc lại giọng làm đổi cách tách dòng thì vẫn có thể mồ côi.

**P2 — một quy tắc ở hai nơi / timeline ≠ CapCut:**
- ~~Hằng số trùng~~ — **xong phần thật sự trùng**: `OUTRO_MS` (text-motion) dùng cho cả hình; `MIN_CLIP_MS` ở `shared/timeline.ts`; âm thêm tay dùng `PICKED_SFX_MAX_MS`; hằng số âm gom ở `audio-levels.ts`. Còn lại là tinh chỉnh riêng từng lớp (crossfade nhạc/âm nền) hoặc giá trị mặc định của recipe — cố ý để riêng.
- ~~Hai ngưỡng nhịp~~ — **xong**: `VIS_TOO_FAST` kiểm sơ đồ theo `DIAGRAM_MIN_MS` (1,8 s), hình thường 1,2 s — cùng ngưỡng builder giữ hình.
- Nội suy keyframe ở `text-motion`: builder lấy mẫu đường cong (cubic out) thành nhiều keyframe tuyến tính, nên khớp bản xuất; chỉ lệch nếu sau này dùng trường `easing` của keyframe.
- CapCut intro chồng lên keyframe; hệ số chữ ×1,35 chỉ có ở bản xuất; transform gốc lấy ở t=0.
- Không có sổ đăng ký quy tắc: mã `diag` nằm rải trong 4.400 dòng → nên có danh mục mã ↔ mục trong file này.

**Từ `transitions.md` và `motion.md`** (chi tiết ở phụ lục của từng file):
- Chuyển cảnh: theo kế hoạch (`transitionIn`), mẫu CapCut trên track nền khi đổi nền **và** toàn khung cho mọi lớp. **Còn thiếu:** mask wipe thật (cần keyframe mặt nạ CapCut) và hoà hình chéo thật (hai clip chồng nhau).
- Chuyển động: kiểu vào theo vai trò, ý nghĩa và tính chất video (`entrances.ts`, 5–7 frame theo §9, chữ không nảy), easing `cubicOut`/`backOut`. **Còn thiếu:** motion blur, bộ đếm, thanh tiến trình, khoanh vùng.
- Âm: nền căng và âm nền theo kế hoạch khi có; thư viện chưa có âm nền nơi chốn khớp (văn phòng, phòng ngủ, phòng khách…).
