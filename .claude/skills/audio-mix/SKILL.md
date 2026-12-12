---
name: audio-mix
description: 'Luật ÂM THANH chung cho mọi dạng video Sunbee: chọn âm theo nghĩa (SFX, meme, riser, whoosh, drone, braam), mức âm, mật độ, canh thời điểm, mix và LUFS, nhạc nền chỉ ở đoạn cần, âm nền nơi chốn, giọng đọc và cảm xúc (mood, nhịp, thẻ [cười]/[thở dài]/[hắng giọng]). App ĐỌC rules.md lúc chạy cho các bước chọn âm, nhạc, âm nền và cách đọc. Dùng TRƯỚC khi sửa luật âm thanh/giọng, hoặc khi người dùng nói "sound effect", "SFX", "âm thanh", "nhạc nền", "âm nền", "mix", "LUFS", "giọng đọc", "cảm xúc giọng".'
---

# Âm thanh, nhạc, mix và giọng đọc (mọi dạng video)

**Đọc `rules.md` trước mọi thay đổi về âm thanh hay giọng đọc.** App đọc nó lúc chạy (`server/modules/script/edit-skill-rules.ts`): chọn âm (§7, §8), nhạc nền (§8, §9), âm nền (§8, §10), cách đọc của giọng (§13), kế hoạch dựng (§7, §9, §10), AI soát bản dựng (§8). Mỗi bước còn đọc số chung ở `video-craft` §2 và số riêng của dạng video.

- Giữ đúng 5 mục `## 7.`, `## 8.`, `## 9.`, `## 10.`, `## 13.` (số cũ, để các bước đọc đúng mục; test kiểm).
- Số liệu (mức dB, LUFS, khoảng cách âm) ở `video-craft` §2, không chép lại ở đây.
- Chi tiết tham khảo (app không đọc): `capcut-editing/sound.md` (cách chọn ①–⑦, ba tầng, 10 loại SFX đo được, hồ sơ 11 loại video, tìm âm).
- Lịch sử và lý do: `notes.md` (giọng đọc), `capcut-editing/notes.md` (âm thanh).
