# Ghi chép: bài học, nguồn và lịch sử của skill capcut-editing

> File này là **lịch sử và lý do**: nguyên văn thân của SKILL.md cũ (trước khi tách ra `rules.md`) — các lỗi người dùng đã báo, nguồn học, quy trình cũ, chỗ hở trong code. App **không đọc** file này. Luật đang áp dụng nằm ở `rules.md`; khi file này và `rules.md` lệch nhau, `rules.md` thắng.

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
   - **Claude dàn khung** (`editPlan.composeShot`, Opus, mức vừa, AI gắn trong Sunbee; thay `placeLayers` từ 29/11/2026 — cảnh đã dàn bằng `placeLayers` giữ bản cũ đến khi đổi):
     - Mỗi khung một lần nhìn: đọc luật bố cục của nhà (`HOUSE_LAYOUT_RULE`, mỗi gạch đầu dòng có mã B1, B2… theo thứ tự), câu vị trí và khung gợi ý của bước lên shot, xem ảnh cảnh mẫu, ảnh nền, ảnh từng lớp; trả cho từng lớp: khung số cuối, hướng, cỡ người nhìn thấy trong ảnh, lớp nó thuộc về (dấu trên mặt, bong bóng của ai, dấu trên vật, vật cầm tay, nhãn của hình nào) và mã luật đã dùng.
     - Câu trả lời thiếu lớp, ghi sai có/không có ảnh mẫu, hay chỉ quan hệ ra ngoài shot thì bị trả lại và hỏi lại (worker hàng đợi bị trả lại ngay lúc nộp).
     - Lưu theo shot: đổi một shot chỉ dàn lại shot đó, các shot đã dàn của cảnh được gửi kèm làm mốc.
     - Bộ dựng đặt đúng theo khung đó và không dàn lại. Khung của Claude thắng cả cạnh cắt của ảnh: chỉ dán lớp vào mép khung khi khung chạm mép đó.
     - Đổi luật bố cục thì sửa `HOUSE_LAYOUT_RULE` (hoặc prompt trong Cài đặt → Prompts), không thêm code dàn trang.
     - **Shot có ảnh cảnh mẫu** (28/11/2026, skill `image-assets` §8): ảnh mẫu là **bố cục đích**. Claude nhận ảnh mẫu cùng các ảnh lớp.
       - Mỗi lớp đặt đúng chỗ và cỡ của nó trong ảnh mẫu.
       - Claude ghi hướng nhìn (`facing`) của từng người.
       - Bộ dựng tìm lại từng lớp trong ảnh mẫu bằng điểm ảnh (OpenCV `locate`: so đường viền, nhiều cỡ, cả bản lật) để khung chính xác.
       - Lớp khớp ảnh mẫu ở dạng lật thì lật lại; người quay khác hướng ảnh mẫu thì lật (`LAY_FACING_FROM_THUMBNAIL`).
       - Người ngồi sau bàn vẫn ăn theo mép bàn thật của nền.
       - Các luật tự dời (như tách hình dính nhau) không đẩy lớp đã theo ảnh mẫu: dấu X đè lên vật là cố ý.
     - **Lớp đã ghim** (28/11/2026, rà luật sau một tháng sửa không tiến bộ): lớp mà AI soát hoặc người dùng đã đặt khung (`layer.box`), hoặc lớp của shot có ảnh cảnh mẫu, thì các luật tự dời/phóng/dàn đều không động vào nữa: cỡ người, dàn người, giữ khung người nói, tách hình, các bước thẻ giấy. Trước đây khoảng 20 luật chạy sau và làm hỏng lại sửa của AI soát. Lệnh lật (`layer.flip`) áp cho mọi lớp, không chỉ người ngồi.
     - **Khung hình chuẩn** (`golden-frames.ts`): shot người dùng duyệt được lưu lại (khung từng lớp, hướng, ảnh khung hình) ở `data/golden-frames/`. Mỗi lần dựng tự so và báo `QA_GOLDEN_SCORE` (khớp x/y shot) cùng `QA_GOLDEN_DRIFT` (lớp nào lệch, bao nhiêu). Điểm này phải không giảm giữa hai bản; giảm thì luật mới vừa thêm đã làm hỏng chỗ khác.
   - Đồ vật có sẵn trong cảnh (đặt trên bàn, cầm tay, không đi vào, lời không nhắc) có mặt ngay từ cú cắt, không hiệu ứng vào.
   - Danh sách có khung số: nhận theo hình học (cùng mép trái, xếp dọc). Icon đi với dòng cùng hàng. Không chia trang, không tắt sau khi đọc.
   - Hai nhịp của một động tác: đổi khung tức thì, cùng đáy, không mờ.
   - Vật mang nghĩa đang quay (vòng loading…): nhãn `spins`, xoay đều.
   - Chữ đã tắt sau khi đọc thì không hiện lại ở shot sau.
3. **Chữ và chuyển động:** heading → hình → phụ đề từ trên xuống; `text.md` (chữ) và `motion.md` §6 (easing, thời lượng theo frame, so le theo lời); chữ vào 96→100% + mờ 5–7 frame; hình minh hoạ vào bằng pop 65→107→100% + mờ trong 200–233 ms (đủ để nhìn thấy trong bản xuất, 27/11/2026); không spin/rung.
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
| `GEO_OFF_FRAME` | lớp hoặc CHỮ tràn ra ngoài khung ở bất kỳ lúc nào của shot (máy đẩy vào, hiệu ứng nảy cũng tính; chữ không được lố mép chút nào) |
| `GEO_LOW_BUST` | người cắt ở đáy khung quá thấp (< 32%), phụ đề đè lên mặt |
| `GEO_HUGE_ITEM` | vật lơ lửng cao trên 80% khung |
| `GEO_SIZE_JUMP` | cùng hình hoặc cùng nhân vật trên cùng nền đổi cỡ ở cú cắt |
| `GEO_COVERS_FRAME` | một lớp che các lớp khác |
| `GEO_TEXT_ON_SUBTITLE` | chữ đè dải phụ đề |
| `GEO_TEXT_ON_TEXT` | hai chữ trên màn hình đè lên nhau cùng lúc |
| `LAY_STUB_FLOATING` | tay/cánh tay cụt, hoặc lớp "chiếu/rọi từ trên xuống", mà mép cắt không chạm mép khung ở một keyframe nào đó |
| `MOT_HELD_STILL` | nhân vật đứng trên một khung hình ≥ 1,2 s mà gần như không nhúc nhích |
| `LAY_TWO_ITEMS_ONE_SIDE` | người dẫn với đúng hai hình minh hoạ mà hai hình cùng một phía, hoặc người dẫn lệch giữa |
| `LAY_BUBBLE_OFF_SPEAKER` | bong bóng thoại/nghĩ nằm ngoài tầm đầu của mọi người trong shot |
| `LAY_CUT_NOT_ON_EDGE` | người ngồi sau bàn của nền mà đáy không ở mép bàn AI đọc được |
| `VIS_NEAR_EMPTY` | shot trên nền giấy/màu trơn, không người, hình phủ dưới 12% khung, giữ ≥ 1,5 s |
| `VIS_VOID` | thẻ trên nền giấy không người: khoảng trống dọc giữa hai nhóm hình/chữ > 22% khung (V4 cảnh 11/2: 30% giữa hàng biểu tượng và tiêu đề) — luật bố cục bắt gom một cụm, khoảng cách ≤ ~15% |
| `PACE_CUT_MID_SPEECH` | cú cắt rơi giữa câu đang đọc (không ở chỗ hết câu hay dấu phẩy) — cảnh có nhiều shot hơn số câu, báo bước lên shot |
| `TXT_LABEL_UNDER_ITEM` | nhãn chữ của một hình: hẹp hơn hình (hoặc tối thiểu 16% nửa khung), cao ≤ 32% hình, căn giữa NGAY DƯỚI hình, mỗi hình một nhãn, không đè hình/nhãn khác (tự sửa) |
| `MOT_SUBJECT_ON_CUT` | shot không có người: vật đặt sẵn trong cảnh (trên bàn, trong tay) và hình chính (≥ 10% khung) có mặt từ cú cắt (tự sửa) |
| `TRANS_SOFT_JOIN` | sang cảnh mới ở nơi khác mà kế hoạch không ghi chuyển cảnh: hoà hình 300 ms (tự làm) |
| `TRANS_CUT_SAME_PLACE` | dissolve/morph giữa hai góc của cùng nơi chốn/cùng cuộc nói chuyện (không đổi thời gian, không hồi tưởng): đổi thành cắt thẳng (tự sửa) |
| `TXT_SUBTITLE_OVER_READABLE` | vật cần đọc (màn hình, giấy, thông báo) chạm dải phụ đề: dời lên, thu nhỏ nếu cần (tự sửa); tay cầm từ mép dưới thì báo |
| `TXT_NO_SUBTITLE_UNDER_BUBBLE` | dòng lời đọc trùng chữ trong bong bóng thoại của cảnh: không hiện phụ đề dòng đó (tự làm) |
| `CAM_STILL_FOR_READING` | shot có chữ/màn hình cần đọc: máy đứng yên, không đẩy, không trôi (tự làm) |
| `PACE_BREATH` (câu chốt) | cú cắt vào shot phản ứng nghỉ ≥ 0,45 s kể cả sau dấu phẩy (`PUNCHLINE_BEAT_MS`) |
| export `audio-peak` | AI xem video đã xuất đo true peak trên chính MP4: chỗ vượt −1,5 dBFS vào hộp lỗi kèm tên âm đang phát |
| `LAY_BUST_ON_EDGE` | người cắt phẳng ngang thân ở đáy ảnh, không ngồi sau bàn/quầy của nền: đường cắt dán vào đáy khung dù khung AI dừng sớm (tự sửa) |
| `GEO_PEOPLE_SCALE` | người đứng toàn thân thấp hơn 1,15 lần người ngồi toàn thân cùng khung: phóng người đứng từ chân (tự sửa) |
| `VIS_CARD_GROW` | thẻ nền giấy không người mà hình phủ < 20% khung: phóng cả nhóm quanh tâm nhóm, tối đa ×2, trong vùng an toàn trên phụ đề (tự sửa) |
| `LAY_FACING_FROM_THUMBNAIL` | shot có ảnh cảnh mẫu: người quay khác hướng ảnh mẫu (hoặc ảnh lớp khớp ảnh mẫu ở dạng lật, đo bằng điểm ảnh) thì lật ngang (tự sửa) |
| `LAY_OFF_THUMBNAIL` | shot có ảnh cảnh mẫu: lớp đã dựng lệch tâm > 8% khung hoặc lệch cỡ > 25% so với chỗ của nó trong ảnh mẫu — chuyển cho AI soát sửa bằng `layer.box` |
| `LAY_DESK_IN_FRONT` | người ngồi sau bàn của nền: phần bàn của nền (từ đường viền mép xa trở xuống, dò bằng điểm ảnh) phủ lên trước người; người lấn 3,5% khung xuống dưới mép xa (tự làm) |
| `AST_DUP_PROP` | một vật chỉ có một (micro, tai nghe, laptop) có cả trong mô tả nền và mô tả lớp của cùng shot |
| `AST_PHOTO_AMONG_DRAWN` | ảnh chụp thật đứng cùng hàng với các hình vẽ |
| `VIS_FLAT_BACKDROP_WITH_ITEMS` | shot có hình mà nền chỉ là màu trơn, video không có nền giấy để thay |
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

### Lỗi bản V25 (26/11/2026, xem bản xuất CapCut) → luật (mọi video)

| Lỗi người dùng báo | Nguyên nhân | Luật / chỗ trong code |
|---|---|---|
| Item minh hoạ không khớp lời đọc (cảnh 14: trái tim, nhẫn, cặp táp bật lên khi lời còn "Hôm nay tôi sẽ tổng hợp…") | Bộ dựng tìm chữ của MÔ TẢ ảnh ("biểu tượng trái tim") trong lời ("tình yêu"), không thấy thì rải đều item theo thời gian | Mỗi hình có **chữ gọi nó** (`cue`) — AI gắn nhãn (`editPlan.tagElements`) chép nguyên văn 1–5 chữ của lời đọc; item hiện ở chữ đó (2–3 frame trước), trước mọi phỏng đoán từ mô tả. Người, nền, đồ vật đặt sẵn mà lời không nhắc: `cue` rỗng, có mặt từ cú cắt |
| Item không có hiệu ứng xuất hiện (27/50 item đứng sẵn từ cú cắt) | Hình lớn nhất của shot được giữ từ cú cắt "cho khung khỏi trống", kể cả khi nó là item minh hoạ | Shot có nền thì item minh hoạ có `cue` không bao giờ đứng sẵn: vào ở chữ gọi nó, có hiệu ứng vào (§9 Chuyển động); chẩn đoán `MOT_ITEM_ON_CUE` |
| Item hiện mà không kịp nhìn ("cần ngắt nghỉ phù hợp") | Chữ gọi item nói liền, item vào giữa lời | Chỗ ngắt THẬT của giọng ngay trước chữ gọi item được kéo ≥ 0,38 s (`ITEM_BREATH_MS`, ≤ 2 chỗ mỗi shot, `PACE_ITEM_BREATH`) — item vào trong khoảng nghỉ, đứng yên rồi chữ mới được nói. Không bao giờ chèn nghỉ giữa một cụm |
| Nền sau item rối, nhìn không ra item | Nền vẽ đủ chi tiết như nền thiết lập | Shot có item minh hoạ: nền TỐI GIẢN — mảng phẳng, ít đồ, vùng item để trống (`ASSET_LAYER_RULE`, skill `image-assets` §2). Kiểm ảnh báo "nền rối sau item" để tạo lại |
| Người dẫn đứng trước bàn, không ngồi sát mép bàn (cảnh 13) | Sprite vẽ kèm mép bàn, đặt đáy ở đáy khung; mép bàn của nền cao hơn | Người ngồi sau bàn của nền: AI dàn khung ghi `restsOn` với `behind`, code đặt đáy người đúng **mép gần** của mặt bàn nền (`seatOnSurfaces`) — mép bàn của sprite trùng mép bàn nền |
| Hai micro (cảnh 13), AI không bắt | Lên shot vẽ micro + bàn ở CẢ nền và sprite; kiểm ảnh chỉ so từng ảnh với mô tả của nó; soát phần tử trùng chỉ chạy khi bấm | Mỗi vật vẽ đúng một lần trong shot (`ASSET_LAYER_RULE`); kiểm ảnh (chạy mỗi lần Dựng) so nền với lớp cùng shot và báo "vẽ trùng <vật> — xoá khỏi ảnh nền". Xoá bằng "AI soát phần tử trùng" hoặc bút xoá |
| Chữ "SỚM" thành "ISỚMI" (cảnh 17, AI xem video đã xuất) | Người dẫn ra giữa, mọi chữ nằm trên người bị dời lên dải tiêu đề vào CÙNG một chỗ (giữa, trên cùng): "SỚM" che giữa chữ "NHIỀU", hai mép N, U và dấu Ề lòi ra | Chữ dời lên dải tiêu đề xếp cạnh nhau thành một hàng giữa khung, không vừa thì mỗi chữ một dòng — hai chữ không bao giờ chung một chỗ (`LAY_PRESENTER_CENTRE`). Tự kiểm `GEO_TEXT_ON_TEXT` báo mọi cặp chữ đè nhau |
| Chữ/hình hiện trễ một câu so với lời (cảnh 11, 14 — 27/11) | Điểm cắt chỉ theo trọng số shot và chỗ ngừng; từ khoá của shot sau bị đọc ở shot trước | Cú cắt không quá lúc đọc từ khoá đầu tiên của shot sau và không sớm hơn từ khoá cuối của shot này + 1 s (`PACE_CUT_ON_CUE`); từ khoá đã đọc ngay trước shot thì chữ hiện ở cú cắt |
| Viền chữ dày như bóng đổ, phông tròn kiểu game (27/11) | Viền 12% + ép đậm trên Coiny; prompt chọn phông dặn "tranh vẽ tay → phông tròn mềm" | Viền 6,5%/4%, không ép đậm phông vốn đậm; tranh giấy → phông in chắc (sans đậm/slab), phông tròn game chỉ khi phong cách là hoạt hình/game |
| Tiêu đề 2 dòng cạnh đầu người dẫn đứng giữa; một item đặt sát mép (cảnh 12, 13) | Luật dải tiêu đề chỉ chạy khi người dẫn bị dời ra giữa | Luôn chạy: tiêu đề ngắn cạnh đầu lên dải trên đầu, MỘT hàng; một hình minh hoạ đặt GIỮA trên đầu (`LAY_LONE_ITEM_CENTRE`) |
| Nền rối sau item (cảnh 13, 14, 15) | Không có gì làm dịu nền | Item minh hoạ hiện trên cảnh có người: nền tối −0,3 trong 233 ms, sáng lại ở cú cắt (`VIS_DIM_BEHIND_ITEMS`, keyframe độ sáng CapCut) |
| Item chỉ mờ dần, trông như không có hiệu ứng | Nhãn "info" = fade | Item "info" vui → nảy (pop) 200 ms; nhẹ → settle |
| Thứ tự icon ngược lời đọc; mất icon thứ hai của cặp (cảnh 15) | Không xếp theo lời; "một ý một icon" bỏ icon thứ hai | Hàng hình xếp trái → phải theo lúc được nhắc (`LAY_ITEM_ORDER`, trừ hình có nhãn chữ); cặp có hai từ khoá riêng giữ cả hai |
| Ba hình gạch chéo trên màu be trơn (cảnh 21) | Lên shot ghi "Nền màu: …" cho shot có hình | Màu trơn chỉ cho thẻ chữ; bộ dựng thay bằng nền giấy của video (`VIS_PAPER_NOT_FLAT`); dấu X vào sau hình nó gạch ≥ 300 ms |
| Thẻ mở chương chỉ còn một trái tim nhỏ (cảnh 22) | Nhãn "HẸN HÒ" nhỏ ở cảnh 14 bị coi là tiêu đề, tiêu đề chương bị bỏ | Chỉ chữ ghi "tiêu đề" hoặc cao ≥ 15% là tiêu đề; thẻ chương (cảnh transition) giữ tiêu đề; không bỏ tiêu đề nếu shot chỉ còn một hình |
| Người dẫn ngồi dưới mép bàn nền (cảnh 15, 17) | Sprite đã xoá dải bàn vẫn đặt đáy ở mép GẦN của bàn | Sprite không còn bàn: đáy ở mép XA của mặt bàn nền (`deskless`, `seatOnSurfaces`) |
| Tay cầm điện thoại lơ lửng (cảnh 22, 23) | Chữ "tóc" trên ảnh chân dung trong màn hình làm hình bị coi là người, không phải tay; co nhỏ quanh tâm | Bỏ nội dung màn hình khi nhận tay; không co nhỏ hình tay; tự kiểm `LAY_STUB_FLOATING` |
| Người ngồi quay lưng về bàn (cảnh 24) | Không có thao tác lật | Hai người ngồi chung bàn: chân hướng ra xa thì lật ngang (`LAY_FACE_THE_TABLE`), kéo sát bàn; AI soát có thêm sửa `layer.flip` |
| "SỨC KHỎE" bị mép khung cắt, AI không bắt (cảnh 14) | Kiểm tràn khung chỉ đo lúc đứng yên, chỉ xét hình | Kiểm mọi keyframe, cả chữ; bộ dựng giữ chữ trong khung qua cả máy đẩy vào; AI soát dời được chữ |
| Shot qua vai mất đầu người đối diện (cảnh 25) | Máy nghiêng/đẩy trên nền có người vẽ sẵn | Shot qua vai không có người tách lớp: máy đứng yên |
| Chữ đè chữ quay lại sau khi AI đã sửa (cảnh 17) | Chữ "đã hiện" giữ chỗ cũ, bỏ qua lần sửa | Lần sửa mới nhất thắng cả với chữ; dải tiêu đề đặt dưới chữ đang giữ; vệt gạch đặt đè lên chữ cùng từ khoá (`LAY_MARK_ON_WORDS`) |
| Chữ to và nặng trong video xuất, "SỨC KHỎE" vẫn bị mép cắt (CapCut V29, 27/11) | CapCut vẽ chữ to 1,19–1,30 lần ước lượng: bản nháp nhân cỡ chữ với 1,35 trong khi bộ dựng và khung xem trước tính 1,07 (hệ số cũ hiệu chuẩn trước khi sửa `textWidth`, bị tính hai lần) | `POPUP_TEXT_GAIN` 1,07; chữ được xếp vừa khung với dư 6% (`TEXT_FIT_MARGIN`); tự kiểm `GEO_OFF_FRAME` đo mọi keyframe |
| Nền không tối khi hình minh hoạ hiện (V29) | CapCut giữ keyframe độ sáng nhưng không áp dụng (đo trên MP4) | Làm tối bằng lớp phủ đen có keyframe độ trong suốt (A2), không dùng độ sáng |
| Hình minh hoạ không thấy hiệu ứng vào (V29) | Pop 94→103% trong ~130 ms: 4–6 khung, mắt không thấy | Pop của hình: 65→107→100% trong 200–233 ms; chữ vẫn vào nhẹ (settle 96→100%) |
| Sprite đứng đơ như tượng | (1) Sprite vòng lặp đã lọc khung ổn định bị coi "không phải người" nên không có nhịp thở (so sánh nhầm `media` với `sheet`); (2) thở chỉ ~1% rồi đứng hình 55–80% shot | Sửa nhận người theo `sheet`; thở ~2,2% + lắc ngang ~0,5% (`withBreath`); tự kiểm `MOT_HELD_STILL` |
| Khoảng trống sau cú cắt rồi mới có hình, hình đứng sẵn một câu rồi biến mất trước khi lời của nó đọc xong (cảnh 11, 21, 30) | Hình có từ khoá chỉ vào lúc từ khoá được đọc; cú cắt đặt trước lời | Shot không có người: hình/chữ được gọi đầu tiên vào trong 0,4 s sau cú cắt (`MOT_FIRST_ON_CUT`); cú cắt không trước lúc đọc hết CÂU chứa từ khoá của shot (`PACE_CUT_ON_CUE`) |
| Nền mờ nhoè cả mặt người đối diện (cảnh 25, góc qua vai) | Chữ "xoá phông" trong mô tả bị bộ dựng làm mờ thêm lên ảnh đã có người vẽ sẵn | Chỉ làm mờ nền khi có người ghép lên (`VIS_BLUR_BACKDROP`) |
| Hai hình minh hoạ cùng nằm nửa phải, người dẫn lệch trái (cảnh 14) | Luật bố cục chỉ nói về MỘT hình | Luật nhà cho AI dàn khung: người dẫn + hai hình → người giữa, mỗi hình một bên, đối xứng; tự kiểm `LAY_TWO_ITEMS_ONE_SIDE` |
| Người ngồi quay lưng về người đối diện, bộ dựng không lật (cảnh 27) | Luật lật chỉ xét mô tả có chữ "ngồi" | Lật theo hướng chân của mọi cặp hai người (`LAY_FACE_THE_TABLE`); thao tác sửa `layer.flip` cho AI và người dùng |
| Người ghép đè lên bàn của nền (cảnh 24, 29/11) | Luật kéo người sát bàn theo mép hộp, không theo mép bàn thật | Bỏ luật kéo; người đặt theo mép bàn AI đọc từ ảnh (`restsOn`, lưu ở `cache/layer-boxes/rests.json`); tự kiểm `LAY_CUT_NOT_ON_EDGE`, `LAY_NO_SURFACE_NOTE` |
| Bong bóng thoại ghép lệch khỏi người nói (cảnh 24) | Bộ dựng không biết ai nói; bong bóng không đi theo khi người bị dời | Tự kiểm `LAY_BUBBLE_OFF_SPEAKER`; người không còn bị dời sau khi đặt bong bóng |
| Chùm sáng cắt phẳng ở đỉnh nhưng lơ lửng không chạm mép trên (cảnh 21/2) | Luật dán mép chỉ chạy cho tay; ngưỡng nhận mép cắt 60% bề ngang, chùm sáng rộng 52% | Lớp mà lời nói "chiếu/rọi từ trên xuống" được dán mép cắt vào mép trên (`LAY_LIMB_ON_EDGE`, `namedEntryEdges`) |
| Thẻ chương chỉ một chữ to và một hình nhỏ trên nền giấy (cảnh 22) | Không có gì điền; chữ che trái tim | Tự kiểm `VIS_NEAR_EMPTY`; AI chọn một hình có sẵn trong thư viện của video điền vào (`editPlan.pickFiller`, `AST_FILLER`) |
| Thẻ chữ + hình tách hai nửa cách nhau dải trống (cảnh 11/2); nhãn tiêu đề lặp quá nhỏ đè cây (cảnh 15/1); hình hiện trước lời của nó (cảnh 14/2) | AI đặt khung chưa gom cụm; nhãn nghiêng 15° cỡ 0,75 (hộp 0,2×0,06); cận dưới của cú cắt vượt cận trên khi nhãn nằm cuối câu nên cận bị bỏ | `VIS_VOID` + luật bố cục "gom một cụm"; nhãn cỡ 1, nghiêng 8°; cận dưới cú cắt bị chặn bởi lời đầu của shot sau (v49) |
| Cú cắt/chuyển cảnh chen giữa câu đang đọc (cảnh 10, 11); đọc xong chữ tắt rồi cắt gắt (cảnh quán cà phê) | Ranh giới dòng phụ đề (ngắt theo độ dài) được coi là chỗ cắt; ràng buộc "hình ở thêm 1 s sau từ khoá" đẩy cú cắt qua chỗ hết câu; chữ đã đọc tắt 0,5 s trước cú cắt | Chỉ cắt ở chỗ hết câu/dấu phẩy, dòng đọc xong là cận cứng, 1 s là cận mềm (v50); nối mềm 300 ms khi đổi nơi; chữ sắp tắt dưới 1,2 s trước cú cắt thì giữ đến cú cắt |
| Người dẫn lơ lửng trên mép bàn, hở khe, hoặc thân đè xuống mặt bàn (cảnh 12, 15, 17, 14/2) | Ảnh "không bàn" chỉ nhận qua ghi chú "bỏ …"; ảnh vẽ kèm mẩu bàn có chân; mép xa AI đọc lệch | Đọc đáy ảnh bằng điểm ảnh (`bottomCutKind`); bàn của nền phủ lên trước người từ đường viền mép bàn thật (`lowerPart`); đặt lại người trên khung đã lưu mỗi lần dựng (không gọi AI) |
| Nhãn chữ to hơn hình, lệch khỏi hình, đè hình (cảnh 14) | Cỡ nhãn theo khung AI, không so với hình | `TXT_LABEL_UNDER_ITEM` (v50) |
| Vật chính của shot (giỏ trái cây, đĩa) hiện chậm sau cú cắt (cảnh 10) | Coi như hình minh hoạ chờ từ khoá | `MOT_SUBJECT_ON_CUT` |
| Có hình minh hoạ mà nền không tối (cảnh người quay lưng dùng máy tính) | Luật tối nền bỏ qua hình đặt "cạnh" vật và hình mang từ shot trước | Chỉ bỏ qua vật đặt trong cảnh; tối 0,4 (chưa đo trong CapCut) |
| Hai người ngồi hai đầu bàn mà một người quay ra ngoài, không đối xứng (cảnh 27) | Đo dáng chân không chắc nên không lật; vị trí do AI dàn khung | Hướng dự phòng từ nhãn `facing` của AI + đo nhạy hơn; luật bố cục "đối xứng qua tâm bàn" |
| Hình biểu tượng che kín chủ thể, nhìn vô nghĩa; thẻ "hẹn hò" chỉ một người (cảnh 18, 22) | Kiểm ảnh không hỏi "người xem hiểu ý không"; hình điền chọn gián tiếp | Kiểm ảnh có mục "hình không nói được ý"; hình điền phải nói trọn ý (cặp đôi), không có thì báo tạo hình mới, cao 36–48% khung |
| AI soát không tự nhận ra các lỗi trên | Prompt không biết kiểu lỗi; lỗi bộ dựng đo được không đến tay AI | Prompt soát có mục "LỖI ĐÃ GẶP" kèm kiểu sửa; các mã đo bằng máy (`MEASURED_RULES` trong `review-loop.ts`) đi vào `mustFix` của shot |
| AI báo dấu "?" chạm mặt người dẫn là lỗi, dời đi rồi báo "sửa rồi vẫn lỗi" (cảnh 19, 27/11) | AI soát coi mọi thứ chồng lên mặt là lỗi; bộ dựng đặt biểu cảm quanh đầu theo luật riêng nên lần dời bị bỏ | Biểu cảm (?, !, mồ hôi, bong bóng) sát/chạm đầu, chồng nhẹ lên mặt là ĐÚNG: AI soát không báo, không dời; lớp biểu cảm được ghi chú cho AI; lần dời cũ lên biểu cảm không còn tính "sửa rồi vẫn lỗi" |
| AI báo lỗi ở khung chụp đúng lúc hiệu ứng đang chạy (chữ đang hiện/gõ dần, hình đang vào, chuyển cảnh) | Khung lấy theo tỉ lệ thời gian của shot, không biết lúc nào có hiệu ứng | Khung cho AI xem (xem lại bản dựng, xem video đã xuất, AI tự sửa) lấy lúc mọi thứ ĐỨNG YÊN gần nhất (`movingWindows`/`settledMs`, `review/sampling.ts`); prompt dặn trạng thái dở dang của hiệu ứng không phải lỗi |
| Cảnh đã duyệt vẫn bị quét lỗi lại | Chỉ vòng AI xem lại bản dựng bỏ qua cảnh đã duyệt | Cảnh đã duyệt (★, chưa đổi từ lúc duyệt) không bị quét lại ở MỌI lượt: kiểm ảnh, soát phần tử trùng, xem video đã xuất (kể cả khoảng lặng); lỗi cũ của chúng không hiện trong danh sách ảnh cần tạo lại |

### Nhật ký quy tắc đã đảo chiều (đừng lặp lại)

| Ngày | Trước | Sau (đang áp dụng) |
|---|---|---|
| 17/11 | Hiệu ứng chữ bay/nảy/rung theo từng từ | Vào nhẹ 96→100%, một từ accent |
| 17/11 | Template A "người dẫn luôn bên trái" | Người dẫn đứng phía mình nhìn/chỉ vào nội dung; không có item thì đứng giữa |
| 18/11 (v30/31) | Cắt dời sang khoảng nghỉ sau, shot mượn thời gian | Đồng bộ bất khả xâm phạm, chỉ kéo dài khoảng nghỉ sẵn có |
| 18/11 (v31) | Nhạc nền phủ cả video | Bỏ nhạc nền |
| 19/11 | Xuất CapCut bỏ cảnh chưa có giọng | Xuất mọi cảnh đã đủ hình (làm lần lượt); cảnh chưa có giọng xuất theo ước tính, có ghi chú |
| 18/11 (v33→v35) | Tôi tự thêm lại nhạc nền phủ cả video | Nhạc chỉ ở đoạn kịch bản ghi cần, vào/ra tự nhiên, không chồng drone |

### Lỗi bản V37 (28/11/2026) → luật (mọi video)

| Lỗi người dùng báo | Nguyên nhân | Luật / chỗ trong code |
|---|---|---|
| Người cận nửa thân cắt phẳng ở đáy mà lơ lửng, hở nền dưới đường cắt (V37 12/2) | Chỉ dán đường cắt vào đáy khung khi khung AI chạm đáy | Người cắt ngang thân không ngồi sau bàn/quầy của nền: đường cắt luôn ở đáy khung (`LAY_BUST_ON_EDGE`) |
| Người cận phóng quá to, mất cằm, không còn chỗ cho hình (V37 14/3) | Cỡ tối thiểu của cận (85% khung) áp cả khi shot có hình minh hoạ | Có hình minh hoạ thì người chỉ được phóng tới 60% (`PERSON_WITH_ITEMS_HEIGHT`) |
| Người đứng thấp hơn người ngồi cạnh; người dẫn quay lưng khỏi bàn (V37 16/2) | Mỗi người lấy cỡ theo khung riêng; hướng đo bằng chân lẫn cả ghế | Người đứng ≥ 1,15 lần người ngồi (`GEO_PEOPLE_SCALE`); đo hướng chân cần chênh ≥ 25% (`LEGS_REACH_RATIO`) |
| Hình trên thẻ giấy quá nhỏ (V37 18/2; người dùng sửa tay to gấp đôi) | Không có luật phóng thẻ thưa | Hình phủ < 20% khung thì phóng cả nhóm, tối đa ×2 (`VIS_CARD_GROW`) |
| Làm tối nền vì dấu "?" (19/2) hay bong bóng thoại ở cảnh diễn (2:32) | Luật tối nền tính cả biểu cảm, bong bóng | Chỉ tối nền cho hình minh hoạ lời đọc; cảnh diễn chỉ cho ảnh thật/chân dung (`motion.md`, `DIM_SKIP_ROLES`) |
| Dấu X bị đẩy lệch khỏi vật, hàng sao đè máy quay (21/1) | Luật tách hình dính nhau coi dấu X là hình độc lập | Dấu đè lên vật (X, khoanh, mũi tên) và vật dưới nó không bị tách (`isMarkDescription`, `relational`) |
| Cô giáo ngồi cạnh bị lật quay lưng với cậu bé (2:41) | Đo hướng chân tính cả lưng ghế và bóng đổ: 122 vs 108 px, vượt ngưỡng 1,12 | Ngưỡng 1,25; không rõ thì dùng nhãn hướng của AI; AI soát kiểm mọi cặp người liên quan |
| Hai khuôn mặt chồng mờ khi đổi góc cùng cảnh (đánh giá V37: 00:05, 01:03, 02:28) | Hoà hình nối mềm v50 và dissolve của kế hoạch dựng | Cùng nơi/cùng cuộc nói chuyện thì cắt thẳng (`TRANS_CUT_SAME_PLACE`, `transitions.md` §5) |
| Gần một phút chào, lưu ý, luật sư, quả địa cầu trước nội dung (đánh giá V37) | Mỗi câu dẫn thành shot riêng | Đoạn dẫn ≤ ~12–16 s lời (`OPENING_RULE`); câu không có ý mới không thành shot (skill `shot-design` §6) |
| Nhẫn bóng loáng, máy quay 3D, icon y tế nét mảnh (đánh giá V37) | Kiểm ảnh không xét phong cách | Kiểm ảnh báo "lệch phong cách", kể cả ảnh chụp cho đồ vật chung chung |
| Phụ đề đè điện thoại cần đọc; bong bóng và phụ đề trùng câu; zoom khi đang đọc (đánh giá V37) | Không có luật | `TXT_SUBTITLE_OVER_READABLE`, `TXT_NO_SUBTITLE_UNDER_BUBBLE`, `CAM_STILL_FOR_READING` |
| True peak −0,04 dBTP, đỉnh ở 02:38.87; MP4 chỉ 854×480 (đánh giá V37) | Bản render của CapCut to hơn bản trộn đo trong plan; xuất không ghi độ phân giải nên CapCut dùng lần trước | Đo đỉnh trên chính MP4 khi AI xem video đã xuất; xuất mặc định 1080p (`DEFAULT_MP4_RESOLUTION`) |
| Người dẫn sau bàn nhỏ, thấp (người dùng sửa tay 12/1) | Không có cỡ chuẩn cho người dẫn sau bàn | Box cao ~55–65%, đầu cách mép trên 8–14%, dải mặt bàn ~10–15% trước người, tay trên bàn (`HOUSE_LAYOUT_RULE`) |

---

## 9. Luật nhà Sunbee — số liệu chung (chỉ ở đây)

Nguồn: hướng dẫn sửa video của người dùng (17/11), các vòng review v20→v35. Video ngoài Sunbee: dùng làm điểm xuất phát, không bắt buộc.

**Vùng an toàn:** trái/phải/trên 6%, dưới 7%; padding nội bộ ≥ 3%. (Phong cách hình, ảnh thật, sprite, item: skill `image-assets`.)

**Bố cục:** mỗi thời điểm một điểm nhìn chính; mỗi shot ≤ 1 hero + 2–3 icon phụ; template A–D và các quy tắc bố cục trong bộ nhớ `layout-rules-from-manual-edit`; heading → hình → phụ đề từ trên xuống; không đặt item đè mặt, tay đang diễn, phụ đề.

**Chuyển động của hình/item** (`motion.md`):
- Vào: CHỮ 96 → 100% + mờ → rõ trong 5–7 frame, không nảy; HÌNH MINH HOẠ (pop) 65 → 107 → 100% + mờ trong 200–233 ms (94→103% chỉ 4–6 khung nên không thấy trong video xuất, CapCut V29 27/11/2026); easing ra (vào nhanh, dừng chậm).
- Ra: mờ 100 → 0 trong 4–6 frame, hoặc biến thành vật kế tiếp.
- Không: nảy mạnh, xoay, bay vào từ nhiều hướng, rung liên tục (trừ đồ vật hỗn loạn khi lời nói "rung lắc liên tục").
- Không dùng CÙNG một kiểu vào cho hồ sơ, cảnh báo, câu đùa và kết luận.
- **Item minh hoạ LUÔN có hiệu ứng vào và vào ĐÚNG chữ gọi nó** (V25 26/11/2026): icon, đồ vật minh hoạ, bong bóng, chữ khoá hiện 2–3 frame trước chữ trong lời gọi tên nó (`cue`), không đứng sẵn từ cú cắt. Chỉ đồ vật ĐẶT SẴN trong cảnh mà lời không nhắc (cốc trên bàn, điện thoại trong tay) mới có mặt từ cú cắt, không hiệu ứng. Chỗ ngắt thật ngay trước chữ gọi item kéo ≥ 0,38 s để item kịp vào và đứng yên.
- **Ngoại lệ người dùng chọn — "Bầy con trỏ" (25/11/2026):** khoảng 14 con trỏ chuột có thẻ tên bay vào từ hai bên, xoay quanh giữa khung rồi toả ra, trong 3,4 s ở đầu các cảnh người dùng gõ trong hộp thoại Dựng của bước 3. Đây là trang trí người dùng bật, nên luật "không bay vào từ nhiều hướng" không áp cho nó. Bộ dựng không tự thêm nó. Nó nằm trên mọi lớp (layer ≥ `DECOR_LAYER`), không thuộc shot nào, không có âm; bộ tự kiểm bố cục và AI duyệt khung hình bỏ qua nó (`edit-plan/swarm-cursors.ts`, chẩn đoán `DECOR_SWARM`).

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

## Giọng đọc cảm xúc (30/11/2026)

Người dùng: "VieNeu hơi ít giọng và chưa có cảm xúc khi đọc" → làm ba việc: thẻ cảm xúc trong câu, giọng riêng theo cảm xúc, thông số đọc theo cảm xúc; "áp dụng cho tất cả các nơi sử dụng voice".
- VieNeu-TTS v3 Turbo (gói `vieneu` 3.8.4) đổi `[cười]`/`[chuckle]` → `<|emotion_1|>`, `[thở dài]`/`[sigh]` → `<|emotion_2|>`, `[hắng giọng]`/`[clear throat]` → `<|emotion_3|>` (`vieneu_utils/phonemize_text.py`). Thử bộ tách câu: `[NHẠC NỀN VÀO]` bị phiên âm và đọc thành chữ, "haizz" đọc "ha-iz" → bộ đặt thẻ bỏ mọi ghi chú khác và đổi tiếng cười/thở gõ tay thành thẻ.
- Tham số `style` của v3 Turbo đã bỏ: cách đọc lấy từ mẫu giọng → cảm xúc thật = giọng clone từ mẫu thu đúng cảm xúc (`VoiceProfile.moodVoices`). `temperature` mặc định 0,8; đặt theo cảm xúc (0,75–0,95).
- Không có nhịp "nhanh" vì §2 giữ giọng 1,0×; nhịp chậm = 0,94× (§2: chậm hơn 5–8%).
- Code: `shared/voice-delivery.ts` (thuật toán + giới hạn), `voiceover.planDelivery` (lời cảnh), `threadsVideo.speechText` (dòng Threads), `voiceover/speaker.ts` (mọi chỗ đọc).
- Người dùng: "cảm xúc phải được chèn theo thuật toán vì văn bản sẽ không chứa sẵn" → `shared/voice-rules.ts` (`autoVoice`) nhận cảm xúc từ chữ, chạy cho mọi lời được đọc, không cần AI; kế hoạch của AI (khi trả lời) chồng lên và được gộp thêm thẻ của bộ luật. "Train lại skill kịch bản chèn thêm cảm xúc" → tài liệu training `docs/training/viet-loi-co-cam-xuc.md` (viết cảm xúc bằng chữ, không viết thẻ) cho các skill kịch bản.
- Người dùng: "đoạn cuối cảnh có cảm xúc nhưng đang hay bị cắt ngang chuyển cảnh" → đo bản dựng 28/11 của V4: mọi cảnh cắt hình đúng 0,5 s sau tiếng cuối, giọng cảnh sau vào sau 0,62 s. Sửa: câu cuối mang cảm xúc (`endsOnFeeling`: tiếng cười/thở dài cuối câu, "!", "?!", "…") giữ hình 1 s [PACE_SCENE_HOLD]; đuôi file giọng cắt nhẹ hơn (−55 dB, giữ 0,15 s) để tiếng cười/thở dài cuối câu không bị xén. BUILD_RULES_VERSION 63. Với V4: 9/100 cảnh được giữ thêm.
