# Khung mẫu skill thể loại

Mỗi thể loại là một thư mục `.claude/skills/genre-<thể loại>/`. Claude Code đọc nó như một skill. `npx tsx scripts/sync-genre-skills.ts --email <tài khoản>` đồng bộ nó vào Thư viện skill của app (hoặc nén zip rồi nhập trong Thư viện) — AI trong app tự dùng cho video cùng thể loại. Một nguồn, dùng cả hai: sửa file → đồng bộ lại (skill trong app được cập nhật tại chỗ, bản cũ giữ trong lịch sử phiên bản).

Thể loại: `comedy` (Hài hước), `storytelling` (Kể chuyện), `documentary` (Phim tài liệu), `ad` (Quảng cáo), `sales` (Bán hàng), `vlog` (Vlog).

```
.claude/skills/genre-comedy/
├── SKILL.md      ← cho Claude: thể loại này là gì, khi nào dùng, trỏ tới script.md / edit.md
├── script.md     ← cách VIẾT kịch bản thể loại này  → skill "Hài hước · Kịch bản" (loại script)
├── edit.md       ← cách DỰNG CẢNH và EDIT thể loại này → skill "Hài hước · Dựng" (loại editing)
└── references/   ← (tuỳ chọn) ví dụ, mẫu câu… → tài liệu gắn vào skill kịch bản
```

## SKILL.md

```markdown
---
name: genre-comedy
description: Skill thể loại HÀI HƯỚC — viết kịch bản và dựng/edit video hài (…từ khoá kích hoạt: "video hài", "câu đùa", "punchline"…). Đọc kèm skill capcut-editing (luật chung).
sunbee-genre: comedy
sunbee-format: any
---

# Hài hước

Phần chung (quy trình, luật nhà, âm thanh, chữ, chuyển cảnh, chuyển động) ở skill `capcut-editing`.
Viết kịch bản: đọc `script.md`. Dựng cảnh / edit: đọc `edit.md`.
```

- `sunbee-genre`: một trong 7 thể loại (comedy, drama, storytelling, documentary, ad, sales, vlog) (bắt buộc).
- `sunbee-format`: `any` (mọi dạng), `image` (chỉ video từ ảnh) hoặc `clip` (chỉ video từ clip). Có thể có hai thư mục cho cùng thể loại khác dạng: `genre-comedy` (`any`) và `genre-comedy-clip` (`clip`) — skill đúng dạng được ưu tiên.

## script.md (AI đọc tối đa ~8.000 ký tự đầu — phần dài hơn đưa vào `references/`)

- Cấu trúc kịch bản của thể loại (hook, thân, kết), nhịp, độ dài câu.
- Giọng văn, cách tạo điểm nhấn của thể loại.
- Ghi chú bắt buộc theo quy trình chung: `[CHƯƠNG: …]`, `[NHẠC NỀN VÀO: …]` / `[NHẠC NỀN RA]`, `[GIỌNG: …]`.
- Điều KHÔNG làm.

## edit.md

- Cách chia cảnh/shot, layout, chuyển cảnh của thể loại (bổ sung cho `transitions.md`).
- Âm thanh, nhạc, chữ, chuyển động riêng của thể loại (bổ sung cho `sound.md`, `text.md`, `motion.md`).
- **Ghi đè luật nhà:** chỉ những dòng ghi rõ "Ghi đè luật nhà §9: …" (ví dụ "Ghi đè luật nhà §9: chữ được nảy tới 5%"). Không ghi rõ thì luật nhà thắng.
