---
name: image-assets
description: 'Skill tài nguyên hình cho video dựng từ ảnh (Sunbee) — bước TẠO PROMPT: lên shot & tách lớp theo cụm cảnh, vẽ sẵn nhân vật vào nền hay tách rời, sprite sheet (lưới, nhịp, kích thước, cách bộ dựng cắt và phát), gom item lẻ vào một ảnh lưới, tái sử dụng nền/sprite để đỡ lượt tạo ảnh (và giới hạn chống lặp), ảnh thật (ảnh in / vật thật tách nền), luật viết prompt ảnh (chữ trong ảnh, phong cách theo skill ảnh). Dùng TRƯỚC khi sửa prompt lên shot/tạo ảnh (`script.planReuse`, `script.planShots`, `asset.imagePrompt`, gói ChatGPT), khi người dùng báo lỗi ảnh/sprite/nền/prompt, hoặc nói "sprite", "tách nền", "tách lớp", "nền", "item", "prompt ảnh", "tạo ảnh", "lưới icon", "tái sử dụng ảnh", "ảnh thật".'
---

# Tài nguyên hình (video dựng từ ảnh)

Phạm vi: từ bản phân cảnh đến các ảnh cần tạo và prompt của chúng — lên shot, tách lớp, sprite, gom item, tái sử dụng, ảnh thật, prompt ảnh, ảnh cảnh mẫu. Chọn shot, cỡ cảnh, góc máy, nhịp thuộc skill `shot-design`; dựng/edit, chữ, âm, xuất CapCut thuộc `capcut-editing`.

**Đọc `rules.md` trước** khi sửa bước lên shot (`script.planReuse`, `script.planShots`), prompt ảnh (`asset.imagePrompt`) hay gói ChatGPT, và khi xử lý lỗi ảnh/sprite/nền/prompt. Luật mới viết vào `rules.md` (ngắn, có số, không ngày tháng hay chuyện cũ); lý do và bài học viết vào `notes.md`.

| File | Nội dung | App đọc? |
|---|---|---|
| `rules.md` | Luật, đánh số §0–§8: nhân vật, vị trí trong luồng, vẽ sẵn hay tách, sprite, item, tái sử dụng, ảnh thật, prompt ảnh, ảnh cảnh mẫu | §8 — khi viết prompt ảnh cảnh mẫu của shot |
| `notes.md` | Bài học, lỗi gốc, nguồn, lịch sử, chi tiết code (bản SKILL.md cũ, nguyên văn) | không |
| `how-to.md` | Việc làm tay: kiểm hồi quy lên shot, nhập hàng loạt ảnh thật | không |

Giữ số mục của `rules.md`: code chọn mục theo tiêu đề `## N.`, nên §8 luôn là ảnh cảnh mẫu.
