# Mẫu đã học: "Hồ trên núi" (CapCut, PHÚC CHIẾN, id 7603735188954287361)

Trong Sunbee là mẫu "Lang thang Hưng Yên". Đọc từ timeline của mẫu (`template.json` công khai, JSON thường), không đoán từ video. Khung 720×1280 (9:16), 30 fps, dài **33,752 s**. Làm trên CapCut iOS nên mọi thời điểm là µs lẻ, không tròn theo khung. Hai ô ảnh, còn lại cố định. Toàn bộ dựng bằng hiệu ứng, animation, blend và keyframe có sẵn của CapCut, không dùng plugin.

Công thức đầy đủ (mọi con số): `D:/Projects/capcut-mcp/rebuild/recipes/hotrenhy.ts`.

## Cấu trúc

| Phần | Thời gian | Nội dung |
| --- | --- | --- |
| 1 — ảnh 1 | 0 – 14,29 s | Ảnh 1 chạy animation kết hợp **"Kéo dài và biến dạng"** dài 14,84 s (dài hơn clip: chạy tiếp dưới chuyển cảnh). Hiệu ứng thay phiên theo nhịp: **"Tàng hình"** 2,30–4,00 s và 8,74–10,44 s (cường độ 0,5, tốc độ 0,35), **"Nhiễu màu 2"** 5,294–8,294 s và 10,87–13,87 s (tốc độ 0,33, lệch màu ngang/dọc 0,5) |
| Chuyển | 14,29 s | Chuyển cảnh **"Ký ức 1"** 1,1 s (chồng hai clip) |
| 2 — ảnh 2 | 14,29 – 33,752 s | Ảnh 2: animation vào **"Thu phóng 2"** 1,6 s, rồi **lắc theo nhịp** bằng keyframe tới hết (xem dưới) |
| Kết | 32,492 – 33,752 s | Hiệu ứng **"Mờ dần"** (về đen) 1,26 s; lớp ánh sáng thứ hai mờ dần 0,934 s |

Phủ cả video:
- **Lớp ánh sáng** (light leak) ở blend **"Bộ lọc"** (= Screen): clip 1 từ 0 tới 29 s, rõ dần 1,724 s; clip 2 từ 29 tới 33,742 s, mờ dần 0,934 s.
- **"Viền mờ dần"** (vignette) 0,85 trên toàn bộ.

## Nhịp (phần 2)

Nhạc ≈ 140 BPM, nhịp 0,43 s. Mốc nhịp lấy từ chính bài (beats của CapCut, mức 4), nên độ dài mỗi nhịp lệch 0,406–0,452 s, không chia đều.

- **Mỗi nhịp**: một tấm PNG đen 300×169, xoay 90°, tỷ lệ 1,775 (vừa kín khung), độ mờ **13%**, animation vào **"Rõ dần"** dài trọn nhịp. Ảnh tối dần trong nhịp rồi bật sáng lại ở nhịp sau, thành nhịp "thở".
- **Nhịp thứ 2, 6, 10…** (cứ 4 nhịp một lần): thay tấm đen bằng **một clip loé sáng** (flash) 13%, blend **"Cháy sáng"** (= Lighten). 11 clip loé khác nhau.
- **Mỗi nhịp**: **"Làm mờ nghiêng"** 0,1 s (mờ 0,16, xoay 0,16), là cú giật nhẹ đúng phách (44 lần).
- **Lắc ảnh 2**: keyframe mỗi nửa nhịp. Tỷ lệ 1,04 ↔ 1,089, xoay 0 ↔ ±1,95°, mỗi vòng đi và về ≈ 4,7 s. Cứ một keyframe thì một lần nảy y 0,004–0,006 (½ khung). 90 keyframe, đường thẳng (Line).

## Chữ (lời bài)

- 2 track: dòng chính ở y −0,40 và dòng "~ … ~" ngay dưới ở y −0,44 (đơn vị ½ khung). Dòng sau vào khi dòng trước đang hiện.
- Kiểu: **Julius Sans** (7044879462717985281), cỡ 15, đậm, nghiêng (`italic_degree` 10), trắng, tỷ lệ 0,42. Bóng đen 65%, góc −45°, khoảng cách 8.
- Vào bằng animation dài 3–6 s: **"Cụm sao"**, **"Flash tụ tập"** (dòng chính), **"Loại 2"** (dòng "~"). Ra: **"Mờ dần"** ~0,5 s.
- Chữ viết hoa không dấu ("NHIN BONG CHIEU IN NGAN NUOC").

## Rút ra cho Sunbee

1. Một ảnh tĩnh vẫn "sống" suốt 14 s nhờ một animation kết hợp dài bằng cả đoạn, cộng hai hiệu ứng thay phiên đặt đúng phách. Không cần nhiều ảnh.
2. Nhịp nhạc làm bằng lớp phủ chứ không cắt: tấm đen 13% rõ dần mỗi nhịp, loé sáng ở blend Lighten mỗi 4 nhịp, mờ nghiêng 0,1 s đúng phách. Mốc lấy từ beat thật của bài, không từ lưới đều.
3. Ảnh cuối lắc bằng keyframe mỗi nửa nhịp (tỷ lệ ±2,4%, xoay ±2°, nảy dọc nhỏ), thay cho Ken Burns.
4. Màu và ánh sáng chung bằng một clip light leak ở Screen phủ cả video và vignette 0,85, không chỉnh màu từng clip.
5. Kết: hiệu ứng về đen 1,26 s, lớp sáng mờ ra cùng lúc.

## Dựng lại từ công thức (7/12/2026)

Dự án `HY_tudung3`, ghi bởi `recipe-to-draft.ts` từ công thức (mọi đối tượng CapCut tự tạo, không chép từ `template.json`). Bản chuẩn để so: `HY_chuan` = mẫu nhập bằng `import-template.ts` với **cùng 17 file media** (so bằng md5). Xuất 1080p cả hai bằng `export.ts`, so SSIM từng khung (1.013 khung, bỏ 3 khung ảnh bìa đầu bản chuẩn).

| Lần | Thay đổi | SSIM trung bình | Thấp nhất |
| --- | --- | --- | --- |
| 1 | công thức đầu | 0,924 | 0,095 (đoạn về đen) |
| 2 | blend `value` 0, các trường chữ | 0,924 | 0,095 |
| 3 | **`render_index_track_mode_on: false`** | **0,992** | **0,984** |

Mức trần: hai lần xuất của hai bản nháp chỉ khác một con số phiên bản cũng chỉ đạt 0,9946 (thấp nhất 0,990). Lý do: sao bay "Cụm sao", "Nhiễu màu" và clip loé mỗi lần vẽ ra hơi khác. Vậy bản dựng lại giống mẫu gần bằng mức CapCut giống chính nó. Mẫu minivlog đạt 0,9993 vì không có hiệu ứng ngẫu nhiên.

## Đã học khi dựng lại (áp cho mọi bản nháp tự ghi)

- **Thứ tự lớp**: mẫu ghi `render_index_track_mode_on: false`, tức lớp xếp theo `render_index` của từng segment. Bản nháp trống của Sunbee ghi `true` (xếp theo track). Với `true`, vignette "Viền mờ dần" và các hiệu ứng hiện yếu hẳn: hình sáng hơn ~20 mức xám, mép không tối. Chỉ riêng thứ này kéo SSIM từ 0,924 lên 0,992. Tự ghi bản nháp có hiệu ứng thì ghi `false`, và cho hiệu ứng `render_index` 11000+, chữ 14000+.
- **CapCut PC tự tròn mọi thời điểm theo khung** khi mở rồi lưu lại một bản nháp, kể cả bản nhập từ mẫu (14,285888 → 14,300 s). Không tránh được, không cần tránh: hai bên tròn như nhau. Đã thử ghi `platform` iOS và `new_version` của mẫu, cả hai không đổi gì.
- **Blend mode** (`materials.effects`, `type: "mix_mode"`): CapCut ghi `value: 0`, kể cả trong dự án của chính nó. Ghi 0 cho đúng, dù hình không đổi.
- Chữ: `italic_degree` 10 khi nghiêng, `font_id` = id phông, `font_path` = thư mục phông trong cache (không phải file .ttf), `shadow_point` = 0,18 × khoảng cách bóng theo góc bóng.
- Keyframe của CapCut iOS lưu thêm ~45 thuộc tính màu/mặt nạ ở giá trị mặc định cho mỗi keyframe. Bỏ đi không đổi hình.
- Bản xuất của mẫu có **ảnh bìa tĩnh** (`static_cover_image_path`: ảnh + "HỒ TRÊN NÚI / Creator Phúc Chiến") được CapCut chèn 3 khung (0,1 s) ở đầu video. Khi so phải bỏ 3 khung đó.
- Xuất ngầm: CapCut đang chạy thì không thấy dự án mới, và `openDraftInCapcut` báo `wrongdraft`. Phải đóng hẳn CapCut (mọi tiến trình) rồi mới xuất.
