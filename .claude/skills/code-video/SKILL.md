---
name: code-video
description: 'Luật RIÊNG của video vẽ bằng code (dạng `code`): mỗi nơi chốn vẽ một lần thành "thế giới" bằng bộ họa sĩ 83 phong cách, các lớp tách rời cho máy quay, rồi dựng phim theo từng chữ của lời đọc. App ĐỌC rules.md lúc chạy (`rulesFor(kind, "code")`). Dùng TRƯỚC khi sửa luật vẽ thế giới, nhân vật, phim của video code, hoặc khi người dùng nói "video code", "thế giới", "vẽ bằng code", "phong cách vẽ", "họa sĩ", "máy quay", "thị sai", "kế hoạch phim".'
---

# Video vẽ bằng code

**Đọc `rules.md` trước mọi thay đổi luật của video code.** Đây là skill riêng của dạng `code` (`FORMAT_SKILL.code`); luật dựng chung ở `video-craft`, âm thanh và giọng ở `audio-mix`. Số nào khác `video-craft` §2 thì ghi thành dòng ghi đè ở §2 (`Ghi đè video-craft §N: "<dòng cũ>" → <số mới> — vì …`).

| Mục | Nội dung |
|---|---|
| §1 Ai quyết gì | thế giới, kế hoạch phim, code kiểm; lỗi sửa ở bước nào |
| §2 Số riêng | máy đi/giữ/về nhà, zoom tối đa, thị sai, pop/swap/move/blink |
| §3 Máy quay và thị sai | khi nào máy đi, giữ trọn biển, thị sai chỉ cho lớp tách khỏi đất |
| §4 Diễn | pop, swap, move, blink: dùng khi nào |
| §5 Nhịp phim dài | một cảnh một nơi, chỗ đặt chữ, cảnh không lời |
| §6 Vẽ thế giới | cách viết script vẽ một nơi và các lớp của nó |
| §11 Lỗi đã gặp | lỗi thấy trên bản dựng thử |

Bước nào đọc mục nào (`WANTED` trong `server/modules/script/edit-skill-rules.ts`):

| Bước | Đọc |
|---|---|
| `world` (`codeVideo.paintFigures`, `codeVideo.paintWorld`) | §6 |
| `film` (`codeVideo.planFilm`) | video-craft §2, §4, §6 + §1–5, §11 |
| `filmReview` (kiểm phim đã render) | video-craft §1–6, §12 + §1–5, §11 |
| bước dùng chung (âm, nhạc, âm nền, giọng, chữ) | video-craft §2 + audio-mix + §2 |

## File

- `rules.md` — luật ngắn, đánh số, app đọc. Không ngày tháng, không tên bản.
- `notes.md` — mỗi luật từ đâu ra (bản dựng thử, số đo). App không đọc.
- `how-to.md` — chạy tay: dựng thử một chương, đo zoom.

## Quy tắc sửa

- Đổi luật thì sửa `rules.md`, không sửa code; lịch sử ghi ở `notes.md`.
- Một dòng chỉ ở một bộ luật; mỗi bước đọc ≤ 12,5k ký tự (`filmReview` 22k) — `edit-skill-rules.test.ts` kiểm cả hai và kiểm dòng ghi đè.
- Hướng dẫn từng phong cách (API + lỗi hay gặp, nguyên văn skill vẽ gốc) không ở đây: `data/code-video/style-guides/`, cắt bởi `scripts/setup-code-video.ts`; ghi chú riêng của Sunbee ở `SUNBEE_GUIDE_NOTES` (`server/modules/world/style-guide.ts`).
