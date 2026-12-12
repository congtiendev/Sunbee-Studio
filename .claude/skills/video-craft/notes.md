# Ghi chép: lịch sử và lý do của skill video-craft

> App không đọc file này. Lịch sử của các luật dựng chung trước khi tách bộ luật (08/12/2026) nằm ở `capcut-editing/notes.md` — các lỗi người dùng đã báo, nguồn học, quy trình — vì đó là một câu chuyện liền.

## Tách bộ luật (08/12/2026)

Người dùng: "bộ luật dựng cũ thì dọn riêng sang chỉ dùng cho dạng video từ ảnh chat gpt, còn lại sẽ theo skill của 83 dạng", rồi chốt "tách 3": capcut-editing/rules.md chia thành `video-craft` (tay nghề dựng chung), `audio-mix` (âm thanh, giọng) và `capcut-editing` (chỉ video ảnh). Từng dòng chuyển nguyên văn; test `skill-split.test.ts` giữ cho video ảnh đọc đúng từng dòng như trước, và app vẫn đưa đúng văn bản cũ cho tới khi một dòng đổi (văn bản luật nằm trong khoá cache AI).

Chia từng dòng ở §2, §3, §12:
- §2: chỉ dòng "Đẩy/kéo máy ≤ 8–12% (≤ 112%)" sang capcut-editing (số đúng vì ảnh ChatGPT là ảnh tĩnh phẳng). Dòng chữ vào + pop hình minh hoạ 65 → 107 → 100% ở lại video-craft vì một dòng không cắt được; dạng video khác ghi đè nếu cần.
- §3: video-craft giữ dòng điểm nhìn chính và dòng tỉ lệ nhiều người [GEO_PEOPLE_SCALE]; mọi dòng [LAY_*]/[VIS_*]/[AST_*], dòng "cái thấy trong ảnh > luật nhà" và ba nhóm Người / Hình / Thẻ giấy sang capcut-editing (bộ dựng ảnh làm).
- §12: toàn bộ là phép kiểm chung, ở lại video-craft.
