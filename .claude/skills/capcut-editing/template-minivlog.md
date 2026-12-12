# Mẫu đã học: "minivlog" (CapCut, mục Du lịch)

Đọc từ timeline và bảng thông số của bản đã mở khoá ("Chỉnh sửa thêm", project `1203 (3)`), không đoán từ video. Khung 9:16, dài **784 khung = 26:04 (26,133 s)**, 30 fps. Vị trí trong CapCut tính theo pixel khung (Y dương = lên trên). Thời điểm ghi theo khung (f) đọc trên timeline phóng to 13 px/khung và nhãn độ dài của từng clip, nên đúng tới từng khung.

## Cấu trúc

| Phần | Khung (giây) | Nội dung |
| --- | --- | --- |
| Mở | 0 – 59 f (0 – 1,967 s) | 1 ảnh (clip 1:29), hiệu ứng gắn vào clip **Horizontal Open** (hình mở ra từ một dải ngang giữa khung). Hiệu ứng này không có thông số chỉnh, không mặt nạ — dùng nguyên mặc định |
| Ghép 3 tầng | 42 – 138 f (1,400 – 4,600 s) | 3 ảnh ngang chồng dọc kín khung, tỷ lệ 100% (ảnh 16:9 rộng bằng khung → mỗi tầng cao 1/3 khung): tầng giữa Y 0 vào ở **42 f** (lớp phủ, dài 3:06), tầng trên Y +1280 vào ở **50 f** (lớp phủ, dài 2:28), tầng dưới Y −1280 vào ở **59 f** (là clip 2 của track chính, dài 2:19). Cả ba cùng hết ở 138 f. Tiêu đề ở giữa |
| Chuyển sang phần chính | 128 – 154 f (4,267 – 5,133 s) | clip cháy phim `cliped_3`, 26 khung, tốc độ 1,00×, hoà trộn **Màn hình** 100%, tỷ lệ 101%, vị trí 0, **tắt tiếng (−∞ dB)**. Nằm ngang qua vết cắt 138 f: 10 khung trước, 16 khung sau |
| Phần chính | 138 – 784 f (4,6 – 26,133 s) | 11 ảnh cắt thẳng (không chuyển cảnh), tỷ lệ 100%, vị trí 0, không keyframe, không animation (trừ ảnh cuối). Độ dài: 2:00 · 2:00 · 1:29 · 2:00 · 1:29 · 2:00 · 1:29 · 2:00 · 1:29 · **2:01** · **1:19** |
| Kết | 769 – 784 f (25,633 – 26,133 s) | ảnh cuối (1:19) animation Ra **Mờ dần 0,5 s**; nhạc Mờ dần 0,5 s cùng lúc; "MINI VLOG" và "Story" Fade Out 0,467 s |

Mọi clip hình (13 clip track chính, 2 tầng phủ, `cliped_3`): Điều chỉnh đều 0 (Tuỳ chỉnh: nhiệt độ, tông, bão hoà, phơi sáng, tương phản, vùng sáng/tối, độ chói, sắc nét, độ rõ, hạt, làm mờ, viền mờ), không LUT, không tự động điều chỉnh/khớp màu, không animation vào/ra/kết hợp, hoà trộn Mặc định 100% (trừ `cliped_3` = Màn hình). Không hiệu ứng khung ngoài "Horizontal Open".

**Bộ lọc "Berlin", cường độ 0,5**, trên một track bộ lọc riêng phủ cả video (0 – 784 f) — bảng của từng clip không hiện nó; chỉ thấy trên track bộ lọc hoặc trong `mini_draft.json`.

**Ba tầng có cắt khung (crop)**: ảnh 1280×720 bị cắt trái 2,5% và phải 2,58% (giữ 0,025 – 0,974) còn 1215×720, nên rộng bằng khung thì cao đúng 640 = 1/3 khung. Thiếu crop này, mỗi tầng hụt 16 px.

Media là **ảnh giữ chỗ** (watermark "Video mẫu") 720×1280 hoặc 1280×720 trong `Resources/templateDraft/1a19abc…/videos/covers/`; nhạc là `audios/202bd4ea….m4a`.

## Nhịp theo nhạc

- Nhạc `Diekstrak20251030-02`: 0,0 dB, tốc độ 1,00×, rõ dần 0 s, mờ dần 0,5 s, dài 26,1 s.
- Mốc nhịp đặt tay trên track chính cách nhau ~0,5 s (~120 BPM). Mỗi vết cắt phần chính nằm đúng một mốc, **cứ 4 mốc (1 ô nhịp) một lần**: khung 138 · 198 · 258 · 317 · 377 · 436 · 496 · 555 · 615 · 674 · 735 (4,600 · 6,600 · 8,600 · 10,567 · 12,567 · 14,533 · 16,533 · 18,500 · 20,500 · 22,467 · 24,500 s).
- Vì vậy độ dài shot **không cố định 60 khung**: 59/60 xen kẽ (một lần 61) — vết cắt bám mốc nhịp thật của bài (nhịp ≈ 0,497 s), không bám lưới 2,0 s. Shot cuối ngắn hơn (49 khung) vì nhạc hết.
- Phần mở các thứ vào **so le ~nửa nhịp**: tầng giữa + chữ 42 f → tầng trên 50 f → tầng dưới 59 f (cách 8–9 khung ≈ 0,27–0,3 s); tiêu đề đổi kiểu ở 67 f và 95 f.

## Chữ

- **"MINI VLOG"** (tiêu đề): màu **#F4C70F** (đọc ô Hex trong bảng màu), cỡ 15, căn giữa, vị trí (0, 0), xoay 0, độ mờ 100%, không viền/nền/rực sáng/bóng/uốn cong. Chia **3 đoạn nối nhau** 42 → 67 → 95 → 784 f (1,400 → 2,233 → 3,167 s → hết), mỗi đoạn đổi phông **và** cỡ:

  | Đoạn | Khung | Phông | Tỷ lệ |
  | --- | --- | --- | --- |
  | 1 | 42 – 67 | Adobe Caslon Pro (serif) | 93% |
  | 2 | 67 – 95 | **Georgia Bold** (id 7098267913022345730; máy này chưa có nên bảng ghi "serif") + animation **lặp "Font Change 2"** (7548370044074462480, chu kỳ 0,8 s) — chính animation này đổi chữ sang kiểu không chân, đậm, bo tròn | 71% |
  | 3 | 95 – 784 | Adobe Caslon Pro Semibold + animation Ra **Fade Out 0,467 s** (6724919382104871427) | 93% |

  Tiêu đề "nháy phông" theo nhịp: serif → animation đổi phông, nhỏ hơn → serif. Không keyframe.
- **"Story"**: phông viết tay Signeton, đậm, trắng, cỡ 15, tỷ lệ 65%, vị trí (0, −90), độ mờ 100% — ngay dưới tiêu đề, chồng lên nó. Vào cùng tiêu đề ở 42 f, Ra **Fade Out 0,467 s** ở cuối.
- Hai dòng chữ kéo tới hết video (784 f).

## Rút ra cho Sunbee

1. Cắt theo ô nhịp: tìm mốc nhịp thật của bài, mỗi shot = 4 nhịp; vết cắt đặt đúng mốc (độ dài shot vì thế lệch ±1 khung so với lý thuyết), không cần chuyển cảnh.
2. Phần mở dồn nhiều hình trong ~4,6 s (ghép tầng), các lớp vào so le 8–9 khung; sau đó mới về nhịp đều 1 ảnh / ô nhịp.
3. Chuyển từ phần mở sang phần chính bằng một clip ánh sáng ở chế độ Màn hình, 26 khung, tắt tiếng, phủ vết cắt (10 khung trước, 16 sau) — không dùng transition có sẵn.
4. Tiêu đề động bằng cách cắt chữ thành đoạn theo nhịp: đoạn giữa nhỏ hơn ~24% và chạy animation lặp đổi phông ("Font Change 2"), hai đoạn kia giữ phông serif.
5. Kết: ảnh cuối và nhạc cùng mờ dần 0,5 s, chữ mờ dần 0,467 s.
6. Màu: không chỉnh từng clip, chỉ một bộ lọc chung ("Berlin" 0,5) phủ cả video.

## Clip ánh sáng `cliped_3` (xem lại bằng điều khiển trực tiếp)

Clip "cháy phim" (film burn / light leak) nền đen, hoà trộn Màn hình nên chỉ phần sáng hiện lên: 4,60 s cả khung loá vàng trắng (che vết cắt), 4,80 s còn một vệt cam quét ra mép dưới, 5,1 s hết hẳn. Không có trong catalog — thay bằng một clip film burn tương tự (tắt tiếng của nó).

## Dựng lại (3/12/2026)

Project `minivlog_rebuild_2` trong CapCut, ghi bởi `D:/Projects/capcut-mcp/rebuild/mini-to-draft.ts` từ `mini_draft.json` của bản gốc (JSON thường CapCut tự ghi trong `<draft>/Timelines/<id>/attachment/patch/` — không giải mã gì). Các segment video, bộ lọc và nhạc trong đó đầy đủ; segment chữ chỉ có nội dung và animation, còn vị trí/tỷ lệ lấy từ bảng ở trên. So bản xuất 1080p của hai project (cùng quy trình xuất `openDraftInCapcut`): SSIM trung bình 0,99933, cả 784 khung ≥ 0,99 (thấp nhất 0,9967), tiếng trừ nhau còn im lặng tuyệt đối.

## Đã kiểm lại

- Chữ "Story" và "MINI VLOG": không keyframe ở bất kỳ thuộc tính nào (độ mờ, vị trí, tỷ lệ, màu — nút nhảy keyframe xám khi bấm trực tiếp), không animation, không hiệu ứng chữ, không bong bóng, không bám chuyển động. Độ mờ "Story" luôn 100% (số 50% đọc lúc chạy nền là sai). Đường trắng có chấm tròn dưới đoạn chữ trên timeline chỉ là dấu hiển thị của CapCut, không phải thông số.
- Thời điểm trước đây ghi theo giây (1,37 / 1,66 / 1,92 s; cắt 4,55 · 6,55 … 24,42 s; mọi shot "đúng 2,0 s") đo ở mức zoom 1 px = 0,6 khung nên lệch 1–2 khung; bảng trên thay chúng bằng số khung đọc ở mức zoom 13 px/khung.
- Cách đọc: bảng màu mở thành cửa sổ riêng, ảnh chụp ngầm không thấy — phải đưa CapCut lên trước và chụp màn hình thật. Timeline: bánh xe cuộn dọc; lật ngang bằng cách bấm vào rãnh thanh cuộn ngang; khi phóng to, nhãn clip hiện độ dài `hh:mm:ss:ff`.
