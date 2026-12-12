---
name: video-craft
description: 'Tay nghề DỰNG CHUNG cho mọi dạng video Sunbee (video ảnh ChatGPT, video dựng bằng code, clip, Threads): ai quyết gì, số mặc định của nhà (khung hình, vùng an toàn, chữ vào/ra, thời lượng giữ hình, nhịp cắt, mức âm), bố cục chung, chữ trên hình, chuyển động, chuyển cảnh, tự kiểm trước khi giao. App ĐỌC rules.md lúc chạy (`editSkillRules` / `rulesFor`). Dùng TRƯỚC khi sửa luật dựng dùng chung cho mọi dạng video, hoặc khi người dùng nói "luật dựng", "nhịp", "chữ", "chuyển cảnh", "chuyển động" mà không riêng một dạng video.'
---

# Tay nghề dựng chung (mọi dạng video)

**Đọc `rules.md` trước mọi thay đổi luật dựng dùng chung.** Các bước AI của app đọc nó lúc chạy, mỗi bước một nhóm mục (`server/modules/script/edit-skill-rules.ts`): kế hoạch dựng, chữ, AI soát bản dựng, bố cục, và §2 cho mọi bước.

## Ba bộ luật dựng

| Skill | Dùng cho | Mục |
|---|---|---|
| `video-craft` (skill này) | mọi dạng video | §1 nguyên tắc, §2 số mặc định, §3 bố cục chung, §4 chữ, §5 chuyển động, §6 chuyển cảnh, §12 tự kiểm |
| `audio-mix` | mọi dạng video | §7 chọn âm, §8 mức âm và mix, §9 nhạc nền, §10 âm nền, §13 giọng đọc |
| skill riêng của dạng video | một dạng | video ảnh: `capcut-editing` (§2 số riêng, §3 bố cục theo ảnh, §11 lỗi đã gặp); video code: `code-video` |

Một bước đọc §2 ở đây **và** §2 của skill riêng của dạng video đang dựng (`FORMAT_SKILL`). Số khác với ở đây thì ghi ở skill riêng, nói rõ dòng nào ghi đè và vì sao; không sửa số mặc định cho riêng một dạng.

## Quy tắc sửa

- Đổi luật thì sửa `rules.md`, không sửa code; không ghi ngày, tên bản, lời trích vào `rules.md` (lịch sử ở `capcut-editing/notes.md`).
- Một dòng chỉ ở một bộ luật (`edit-skill-rules.test.ts` kiểm). Luật chỉ đúng với một dạng video thì đưa vào skill riêng của dạng đó.
- Chi tiết tham khảo (app không đọc): `capcut-editing/text.md`, `motion.md`, `transitions.md`.
- Báo lỗi: theo các bước ở `capcut-editing/SKILL.md` ("Khi người dùng báo lỗi").
