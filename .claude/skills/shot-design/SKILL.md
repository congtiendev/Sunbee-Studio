---
name: shot-design
description: 'Skill CHIA CẢNH cho video Sunbee — cách đạo diễn nghĩ khi biến một cảnh thành các shot: hỏi "muốn người xem thấy gì" TRƯỚC rồi mới chọn cỡ cảnh (toàn = ở đâu, trung = làm gì, cận = cảm xúc/chi tiết), chọn góc máy như chọn CHỖ ĐỨNG cho người xem (thấp, cao, ngang tầm mắt, POV, qua vai), chia mỗi hành động thành mở đầu – diễn biến – kết thúc, thêm "một cái gì đó lạ" (đặt máy vào chỗ đồ vật) đúng lúc, nhịp và độ dài shot đo từ video mẫu, và cách dịch tất cả sang video dựng từ ảnh (nền, sprite, khung tiền cảnh) cùng câu chữ trong prompt ảnh cho từng góc. App ĐỌC skill này lúc chạy ở bước phân tích kịch bản (`script.analyze`), lên shot (`script.planShots`) và viết prompt ảnh (`asset.imagePrompt`). Dùng TRƯỚC khi sửa các prompt đó, khi người dùng chê video "nhàm chán", "dài", "không điện ảnh", "như slideshow", "không thấy chi tiết", hoặc nói "chia cảnh", "cỡ cảnh", "toàn trung cận", "góc máy", "góc thấp", "góc cao", "POV", "qua vai", "shot list", "phân cảnh".'
---

# Chia cảnh (shot) — mục lục

Phạm vi: chọn shot nào, theo thứ tự nào, cỡ gì, góc gì, dài bao lâu, và bước phân tích kịch bản phải ghi gì để chọn được. Tách lớp, sprite, tái sử dụng ảnh, ảnh thật: skill `image-assets`. Dựng, chuyển cảnh, âm, chữ: skill `capcut-editing`.

**Đọc `rules.md` trước** khi sửa bước phân tích kịch bản, lên shot hay prompt ảnh.

## App đọc gì

`server/modules/script/edit-skill-rules.ts` đọc các mục `## N.` của `rules.md` lúc chạy (sửa file thì lần chạy sau đổi theo, không cần sửa code):

| Kind | Task | Mục |
|---|---|---|
| `breakdown` | `script.analyze` | §0–7, §11 |
| `shots` | `script.planShots` | §0–6, §8, §10, §11 |
| `prompt` | `asset.imagePrompt` | §9 |
| `thumbnail` | `asset.imagePrompt` (ảnh cảnh mẫu) | §9 (+ `image-assets` §8) |
| `reuse` | `script.planReuse` | §3, §5, §8 |

Đổi luật thì sửa `rules.md`: mỗi luật 1–3 dòng, có số; giữ nguyên số mục và ý nghĩa của từng số; không thêm `##` không đánh số; không ghi ngày, tên bản video hay lời trích. Lý do, nguồn, số đo ghi vào `notes.md`.

## Các file

| File | Nội dung | App đọc? |
|---|---|---|
| `rules.md` | luật ngắn, §0–11 | có |
| `notes.md` | bài học, nguồn đã học (6 video hướng dẫn), số đo, lịch sử lỗi, phần "trong code" — bản SKILL.md cũ nguyên văn | không |
| `how-to.md` | cách làm tay (hiện không có) | không |
