---
name: threads-video-editing
description: 'Skill DỰNG video "Threads → Video" (thẻ bài/bình luận chụp màn hình đè lên clip nền, đọc thành tiếng, giọng hài hước) — nhịp thẻ, nền, meme chèn, âm thanh, đoạn kết. Đo từ video mẫu của kênh thichreview659 (76 s, 464×848). Dùng TRƯỚC khi viết bước Cài đặt / Dựng của module threads-video (server/modules/threads-video), khi chọn độ dài thẻ, chèn meme, mix âm, hoặc khi người dùng chê video Threads "nhàm", "cứng", "thiếu meme".'
---

# Dựng video Threads → Video (kể hài)

Học từ video mẫu `v1c044g50000d80179nog65sde02dt60.mp4` (kênh thichreview659). Mỗi mục ghi **cách người làm quyết định** trước, số đo sau. Số đo là điểm xuất phát, không phải luật cứng. Chưa có người nghe giọng đọc: các mục về giọng là suy ra từ nhịp, cần nghe lại để chốt.

## 1. Ý chính
Video không dựng cảnh: **một clip nền chạy liên tục, thẻ bài đổi từng cái theo lời đọc**, và thỉnh thoảng một ảnh meme bật lên đúng chỗ buồn cười. Cái hài đến từ **lời đọc + meme + nhịp**, không phải từ hiệu ứng. Hiệu ứng ít và đồng đều, để người xem đọc kịp thẻ.

## 2. Nhịp thẻ
- 12 thẻ trong 73 s: trung bình ~6 s/thẻ, thẻ ngắn 2–5 s, thẻ dài 7–12 s. Thời lượng thẻ = thời gian đọc hết chữ trên nó (khoảng 17 ký tự/giây).
- **Một chuỗi trả lời là một thẻ cao** (bình luận cha + câu trả lời của nó nằm chung một ảnh, 12 s), không tách thành hai thẻ. Câu chuyện giữ nguyên thứ tự cha → con.
- **Thẻ cao không bị cắt, nhưng hiện dần theo lời đọc**: lúc đọc bình luận cha thì chỉ thấy tới hết bình luận cha; giọng đọc tới câu trả lời thì phần dưới mới hiện ra (thẻ lớn dần). Dữ liệu: `card.partTops` là vị trí (pixel trên ảnh) nơi mỗi câu trả lời bắt đầu, `card.replyCodes` là mã các câu trả lời, `card.text` là lời đọc của từng phần cách nhau một dòng trống. Bước Dựng dùng chúng để chia thời gian hiện.
- Giữa hai thẻ: **cắt cứng**, thẻ cũ biến mất, ~0.25–0.5 s chỉ còn nền (một nhịp thở), rồi thẻ mới hiện. Không chuyển cảnh, không mờ.
- Thẻ đầu vào rất nhanh (trượt từ mép trái trong ~0.1 s); các thẻ sau hiện thẳng.
- **Vùng an toàn TikTok** (2/12/2026, người dùng chốt): TikTok phóng video 9:16 cho kín máy màn cao (20:9) nên cắt ~10% mỗi bên; cột nút tim/bình luận/lưu chiếm từ ~82% bề ngang; tên kênh và mô tả chiếm 20% dưới. Thẻ mặc định rộng **84%**; meme nằm trong 10–82% bề ngang và không xuống dưới 80% chiều cao. Không làm bản thu nhỏ riêng cho TikTok (giảm chất lượng) — dựng đúng vùng an toàn ngay từ đầu.
- (Mẫu gốc đo được) Thẻ rộng ~90–92% khung, nằm ở 1/3 trên đến giữa khung (y ≈ 35–60%), chừa phần dưới cho meme và hình hiệu. Thẻ không nhảy, không phóng to, không rung.

## 3. Nền
- Một clip nền duy nhất cho cả video, **nhoè chuyển động mạnh** (zoom/xoay nhoè, màu ấm đổi dần), không có chi tiết để mắt bám vào, không cắt giữa video. Mục đích: có chuyển động mà không tranh với thẻ.
- Nền nhoè đến mức không thấy được nội dung gốc: dùng clip nền dọc bất kỳ, làm nhoè trước.

## 4. Meme chèn
- Khoảng **5 meme trong 76 s (≈ 1 cái / 15 s)**, mỗi cái hiện **1.5–2.5 s**, đúng lúc câu chữ có punchline hoặc cảm xúc mạnh (mặt sốc cho ý "peak vl", mèo nhăn cho cafe, v.v.).
- Meme là ảnh/clip ngắn vuông nằm **ở nửa dưới thẻ, đè lên thẻ một phần** (che nửa dưới của thẻ hoặc nằm dưới thẻ), cỡ ~60–65% bề rộng, hơi lệch giữa. Hiện bằng **mờ dần ~0.3–0.5 s**, biến mất bằng cắt.
- Meme đầu tiên vào ở thẻ đầu (khoảng giây thứ 2); khoảng 60% số thẻ có meme (2/12/2026, người dùng chốt); hai thẻ liền nhau được, không ba thẻ liền nhau.
- Meme chọn theo cảm xúc của câu (sốc, ngán, mệt, đắc ý), không theo nội dung chữ. Ảnh meme cần thư viện riêng.

## 5. Âm thanh
- Giọng đọc **liên tục, gần như không có khoảng lặng** (chỉ tụt ngắn ~0.2 s ở lúc đổi thẻ), độ to tổng ~**−13 LUFS**, dải động hẹp (LRA 2.9 LU): giọng nén, to và đều. (Luật nhà −14 LUFS là cho video kể chuyện dài; video ngắn dạng này to hơn.)
- Có tiếng meme/SFX bật lên khi meme xuất hiện (tăng đột ngột ≥7 dB ngay lúc meme vào).
- Meme bật lên **trong lúc thẻ đang được đọc** (~0,8 s sau khi thẻ vào, tối đa 30% thời gian đọc), giữ tới khoảng 1,2 s sau câu chốt, dài nhất 4 s (thẻ dài thì vào muộn hơn để vẫn phủ câu chốt); meme sau vào thì meme trước tắt (2/12/2026, người dùng chốt: không chờ đọc xong mới hiện).
- Tiếng đi cùng meme là **tiếng meme** (Vine boom, Bruh, Raaar… — nguồn myinstants); thẻ không có meme chỉ dùng **tiếng thường** (pop, lấp lánh, chuông…) (2/12/2026, người dùng chốt).
- Phần dưới 150 Hz tăng ở các đoạn đổi thẻ và dồn ở đoạn kết: có nhạc nền/bass nhẹ, không lấn giọng.

## 6. Đoạn kết (~3 s)
Màn đen với logo TikTok và ô tìm kiếm tự gõ `@tên kênh`, im tiếng giọng, chỉ còn một tiếng bass. Dùng để kêu gọi theo dõi. Hình hiệu `TikTok @tên kênh` còn nằm góc phải dưới suốt video (gốc của TikTok, app không cần vẽ).

## 7. Đã làm trong code (server/modules/threads-video)
`build-plan.ts` (nhịp: lead 0.3 s, hở giữa thẻ 0.35 s, meme 2 s ở 53% chiều cao, rộng 60%), `compose.ts` (một lệnh ffmpeg: nền lặp + nhoè, thẻ cắt theo `partTops`, meme mờ dần, đoạn kết, giọng đặt đúng chỗ, −13 LUFS), `build-job.ts` (đọc từng phần, nhớ lời đã đọc theo giọng + chữ). Thẻ và meme đặt theo vị trí/độ rộng người dùng chỉnh ở bước Thẻ.

## 8. Mẫu 2: kênh "Bún Đá Rau Má" (58 s, 576×1024, chủ đề "quy tắc ngầm trong xã hội")
Đo bằng khung hình mỗi 0,5 s, Whisper (lời + mốc giờ), ebur128 và phổ âm. Kiểu dựng khác mẫu 1 ở nhiều chỗ, và hợp với video nhịp nhanh, nhiều ý ngắn:
- **Thẻ mở đầu "Topic: …"**: bài gốc đọc thành câu đề "Topic, quy tắc ngầm…" (2,8 s), kèm một meme lớn (mèo đeo kính giơ ngón tay) dưới thẻ suốt câu đề. Mở bằng một tiếng nhấn to (0,3 s đầu ~−6 dB).
- **Thẻ nằm sát phía trên** (mép trên ≈ 18–20% chiều cao), rộng ~90%. Riêng thẻ có ảnh lớn ở cuối nằm giữa khung (≈ 45%).
- **Chuỗi trả lời = nhiều thẻ RỜI xếp chồng**, mỗi bình luận một khung bo góc riêng, cách nhau một khe nhỏ; thẻ con hiện thêm bên dưới đúng lúc giọng đọc tới nó (cắt ghép: bỏ các câu trả lời ở giữa, chỉ giữ câu đáng đọc). Tối đa 3 thẻ trên màn. Câu trả lời được chọn vì **buồn cười hoặc nối ý**, không vì số tim: thẻ cha 1,5K tim có con 49 tim và 19 tim.
- **Không có khoảng thở giữa thẻ**: giọng đọc liền mạch (~18 ký tự/giây, ~0,1–0,3 s giữa hai câu), thẻ mới thay thẻ cũ bằng **cắt cứng** đúng lúc câu mới bắt đầu. Không trượt, không mờ dần. Mỗi thẻ đứng đúng thời gian đọc (2,5–10 s).
- **Nền là clip chơi game quay góc nhìn thứ nhất** (parkour khối vuông) chạy liên tục suốt video, **không nhoè, không làm tối**, màu tươi. Thẻ trắng vẫn nổi vì nền nhiều màu và chuyển động.
- **Meme dày và ngắn**: 6 cái trong 58 s (≈ 1 cái / 10 s), mỗi cái **0,5–1,5 s**, bật lên **ngay khi câu chốt vừa đọc xong** (13,0 s sau "rủ bạn ăn thật nha" 12,7 s; 23,5 s sau "phải vo viên"; 36,5 s sau "không thể chấp nhận được"; 44,5 s; 53,5 s; cuối video). Meme to (~55–70% bề rộng), nằm ở nửa dưới, có khi đè lên mép dưới thẻ; hiện bằng cắt, không mờ dần. Mỗi meme hợp đúng cảm xúc câu vừa đọc (mặt Mr. Bean ngơ ngác, mặt cười tức giận, mèo đắc ý…).
- **Âm thanh**: −14,2 LUFS, LRA 5,6 LU. Có **nhạc nền nhịp đều chạy suốt** và khá to: chỗ không có lời chỉ nhỏ hơn chỗ có lời ~3 dB. Giọng đọc máy, nhanh, liền mạch.
- **Không có đoạn kết**: video dừng ở thẻ cuối (thẻ ảnh) với một meme.
- Hình hiệu tên kênh mờ (chữ trắng nửa trong suốt) trên nền, đổi chỗ thỉnh thoảng.

So với mẫu 1: mẫu 2 nhanh hơn (≈ 3–4 s/ý), meme dày gấp đôi, không nhoè nền, thẻ ở trên cao, chuỗi trả lời là thẻ rời. Hai kiểu đều đúng: kiểu 1 cho chuyện kể dài một mạch, kiểu 2 cho bài tổng hợp nhiều câu ngắn ("quy tắc", "mẹo", "điều ai cũng biết").

## 9. Áp vào module
- Bước "Thẻ": đã gom chuỗi cha–con thành một thẻ cao (tối đa bình luận + 3 câu trả lời), kèm `partTops` để bước Dựng hiện dần.
- Bước "Cài đặt": chọn clip nền (làm nhoè), giọng, và bật/tắt meme + đoạn kết.
- Bước "Dựng": thẻ = thời gian đọc, hở 0.3 s giữa thẻ, meme ~1/15 s ở thẻ có cảm xúc, mix −13 LUFS.
