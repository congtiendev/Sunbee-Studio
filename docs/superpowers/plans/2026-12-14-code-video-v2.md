# Tạo video bằng code, bản 2 — plan (14/12/2026, chờ duyệt)

## Giả định cần duyệt

Video code bản 2 là **motion graphics chạy theo lời đọc**: chữ, icon, hình khối, sơ đồ, số đếm, khung chat và thông báo điện thoại, ảnh thật khi cần. **Không có nhân vật vẽ bằng code.** Truyện có nhân vật diễn vẫn làm bằng dạng video ảnh.

## Còn gì, mất gì từ bản 1

| Còn | Mất (chưa từng commit, không khôi phục được) |
|---|---|
| HyperFrames 0.10.23 + GSAP, WhisperX + 2 mô hình tiếng Việt, đã cài trong `data/` | Module `world`, `film`, storyboard và giao diện 3 bước |
| Họa sĩ 83 phong cách, `paint.ts`, `shared/code-*.ts`, `act-sounds.ts` | `word-times`, `render-scenes`, `assemble` (nên `scripts/code-video-chapter.ts` đang hỏng) |
| Skill `code-video`, các plan và báo cáo nghiên cứu 08–12/12 | `buildCodePlan` |
| Bảng `code_*` trong database | |

## Lỗi của bản 1 và cách tránh

| Đã xảy ra | Bản 2 |
|---|---|
| Nhân vật là lớp tranh cắt rời, xem "như ảnh tĩnh rồi zoom lên" | Không vẽ nhân vật; chuyển động là của chữ và hình |
| Bố cục AI tự đặt sai (người khổng lồ, chữ đè hình) | AI chỉ chọn mẫu cảnh và điền nội dung; bố cục viết sẵn, thử một lần |
| Video 10 phút chạy hơn 8 giờ | Không chạy họa sĩ, không vẽ ảnh; mỗi cảnh một lượt AI |
| Dựng nhiều giai đoạn rồi mới thấy hình xấu | Giai đoạn 0 là mẫu để xem, chưa đụng vào app |

## Cách chạy

Các bước trong studio: **Kịch bản → Phim**.

1. Chia cảnh như hiện nay, chỉ có lời đọc và ý của cảnh.
2. Đọc giọng bằng `speakerOf`, rồi WhisperX lấy mốc từng từ (cache theo `sceneVoiceHash`).
3. AI (một task, qua hàng đợi, có schema và `check`) chọn mẫu cho từng cảnh và gắn mỗi lần hiện vào **số thứ tự một từ**.
4. Code đổi từ ra khung hình, dựng trang HTML, HyperFrames render mỗi cảnh thành clip câm (cache theo hash: sửa một cảnh chỉ render lại cảnh đó).
5. Builder đặt clip vào timeline rồi giao `finish-plan.ts` lo SFX, nhạc, mix. Xuất MP4 hoặc bản nháp CapCut. Không chèn phụ đề, làm ở CapCut như bản 1.

Bộ mẫu cảnh đầu tiên (10 mẫu): câu lớn có từ khoá, liệt kê, số đếm, so sánh hai bên, chat, thông báo điện thoại, dòng thời gian, sơ đồ nối, ảnh có chú thích, tiêu đề chương. Một bộ màu và phông; thêm bộ khác sau.

## Các giai đoạn

| # | Việc | Xong khi |
|---|---|---|
| 0 | **Mẫu thử.** 6–8 cảnh (~45 giây) từ một kịch bản thật (chỉ đọc), 4 mẫu cảnh viết tay, chạy trong `data/scratch` | Bạn xem và đồng ý; mốc từ lệch ≤ 2 khung; render ≤ 3× độ dài; chữ đủ dấu |
| 1 | Nền: `word-times`, `compose-scene`, `render-scenes` + test; thay script hỏng | Chạy lại không đổi gì thì không render lại |
| 2 | Đủ 10 mẫu và phép kiểm khung (chữ tràn, đè nhau, vùng an toàn, đứng yên quá lâu) | Mỗi mẫu đạt với nội dung ngắn nhất và dài nhất |
| 3 | Task AI lên kế hoạch phim; viết lại `code-video/rules.md` cho bản 2 | Một kịch bản thật ra kế hoạch qua `check`, test luật đạt |
| 4 | Bật dạng `code`: `video-format.ts`, `steps/registry.ts`, `modules/index.ts`, migration mới, sửa nhánh `code` còn sót của bản 1 (`script/schema.ts`, `tasks/analyze.ts`, `edit-skill-rules.ts`, `picture-gate.ts`), bước Phim (xem từng cảnh, làm lại một cảnh) | Tạo video mới và xem được từng cảnh trong app |
| 5 | Lắp ráp: nhánh `code` trong `build-plan.ts`, âm theo cú hiện (`act-sounds.ts`), xuất MP4/CapCut | File MP4 có tiếng, render drift đạt |
| 6 | Chạy một video đầy đủ 10 phút, đo thời gian từng khâu | Từ kịch bản đã duyệt tới MP4 ≤ 1 giờ |

Commit sau mỗi giai đoạn. Trước khi bắt đầu nên commit các thay đổi đang dở trong cây làm việc.

## Nếu giả định sai

- **Muốn lại tranh vẽ tay có nhân vật (hướng bản 1):** phải dựng lại bước Thế giới quanh `paint.ts`, thêm khâu nhân vật cử động được. Lớn hơn nhiều, và rủi ro xấu như bản 1 còn nguyên.
- **Chỉ muốn video ảnh được dựng bằng code, không CapCut:** đã có (bước 3, "Dựng MP4 bằng Sunbee"); việc còn lại là vẽ thêm chuyển cảnh và hiệu ứng mà bản đó chưa có.
