---
name: capcut-templates
description: 'Skill MẪU CAPCUT (template) cho Sunbee — dựng lại một mẫu CapCut thành dự án CapCut PC từ link mẫu: link → ID → thông tin mẫu → khung dựng `template.json` (CDN công khai theo ID) → media (gói mẫu đầy đủ qua trang cptboost, hoặc nhạc từ video xem trước + clip cố định từ bộ đệm CapCut PC; ô ảnh bằng ảnh của người dùng) → nhập thành bản nháp thường (đường dẫn hiệu ứng, blend, phông) → mở, xuất, so SSIM với video xem trước; thay ảnh/nhạc bằng thư viện CapCut; đăng mẫu từ CapCut PC. Dùng TRƯỚC khi viết/sửa module mẫu CapCut (`server/modules/capcut-templates/`), khi nhập một `template.json`/zip mẫu, hoặc khi người dùng nói "template", "mẫu capcut", "link mẫu", "tải mẫu", "dựng lại mẫu", "đăng mẫu", "cptboost".'
---

# Mẫu CapCut (template)

Phạm vi: biến một mẫu CapCut (link, zip, `template.json`) thành dự án CapCut PC giống bản gốc, thay media, kiểm độ giống, và đăng mẫu. Cách dựng/edit video của Sunbee (bố cục, âm, chữ, chuyển cảnh) thuộc `capcut-editing`; học luật dựng từ một mẫu thì đọc timeline của nó rồi ghi luật vào `capcut-editing`, không vào đây.

**Đọc `rules.md` trước** khi viết hay sửa module mẫu CapCut, và khi nhập/xuất một mẫu bằng tay. Luật mới viết vào `rules.md` (ngắn, có số, không ngày tháng hay chuyện cũ); lý do, bài học, phép đo viết vào `notes.md`.

| File | Nội dung | App đọc? |
|---|---|---|
| `rules.md` | Luật §1–§9: nguồn hợp lệ, link → ID, khung dựng, media, nhập bản nháp, mở/xuất, kiểm độ giống, thay media thư viện, đăng mẫu | không (module chạy theo luật này bằng code, không AI) |
| `notes.md` | Bài học, phép đo, đường đã thử và thất bại, cơ chế cptboost | không |
| `how-to.md` | Việc làm tay bằng các script trong `D:/Projects/capcut-mcp/rebuild/` | không |

Module: `server/modules/capcut-templates/` (`resolve.ts` §2–§3, `media.ts` §4, `draft-writer.ts` §5, `service.ts` §6, `compare.ts` §7), trang Sản xuất → Mẫu CapCut. Sửa luật thì sửa cả code tương ứng. Giữ số mục của `rules.md` (`## N.`).
