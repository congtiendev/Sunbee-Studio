> Ghi chép của skill `capcut-templates`: bài học, phép đo, đường đã thử, cơ chế cptboost. App không đọc file này; luật hiện hành ở `rules.md`, lệnh làm tay ở `how-to.md`.

# Mẫu CapCut — ghi chép

## Mẫu đo: "Hồ trên núi" (PHÚC CHIẾN, ID 7603735188954287361) — 3/12/2026

- Media trong gói đầy đủ: 2 ô ảnh `IOS_ALBUM@…` 1290×2293 (ô người dùng), ảnh đen `黑` 300×169 dùng 32 lần, 10 clip 0,4 s 480×856, 1 clip 29 s 720×1280, 1 clip 4,7 s 720×1280, nhạc `extract_music` 37,8 s (`.mov`), điểm nhịp `beats/…_beats_points_5_gear.json`.
- Nhập bằng `import-template.ts --media` (media gốc) → xuất → so với video xem trước 720p: SSIM trung vị 0,934, khung nhìn bằng mắt giống hệt. Đây là mốc "giống bản gốc".
- Lần nhập đầu thiếu tiếng và hiệu ứng: đường dẫn hiệu ứng là đường dẫn điện thoại. Blend "Cháy sáng" (resourceId 6758325619253056013) không có trong `Cache/effect` mà ship sẵn trong `Apps/9.9.0.4252/Resources/MixMode/` → thêm bảng `MixMode.json`.
- Nhạc: tiếng của video xem trước so với `.mov` gốc — tương quan 0,987, lệch 34 ms (độ trễ AAC), dư sau khi trừ −15,9 dB. Đủ để dùng thay file gốc.

## Cơ chế cptboost (để hiểu, không phụ thuộc)

- `GET https://cptboost.com/api/capcut/resolve?url=<link>` → ID; `GET https://cptboost.com/api/capcut/template/<id>` → tên, tác giả, `videoVariants` (720p/540p/hevc), nhạc, `draftPackageUrl` và `templateUrl`.
- `draftPackageUrl` = `template-draft-<id>` trên `lf16-tos-sg.capcutstatic.com` — công khai, theo ID, đã thử trên 2 mẫu. Tự gọi được.
- `templateUrl` = zip có `template.json` + MỌI media, khoá ngẫu nhiên (vd `…/oUadMCFCwEDCg7AFe3AAfREeTFIDbHDDgA685E`). Khoá này đến từ API riêng có ký của CapCut → không tự làm (luật §1).
- Các zip "CapCut_…_Project.zip" ChatGPT đưa cho người dùng đều lấy từ cptboost.

## Đường đã thử để lấy clip cố định mà không có cptboost — đều thất bại

- `capcut://template/detail?template_id=…&enter_from=smart_app_banner` (có trong trang capcut.com): trên PC chỉ đưa CapCut lên trước. Chuỗi trong `VECreator.dll`/`CefCreator.dll` chỉ có route `capcut://com.ies.videocut/uganchor/anchor_point/<tính năng AI>` và `copilot/plugin/…`, không có route mở mẫu theo ID.
- Tab Mẫu của CapCut PC: tìm bằng link hay ID chỉ ra kết quả chung chung (coi như chữ). Tìm theo tên ra rất nhiều mẫu trùng tên.
- Trang capcut.com bản máy tính, chưa đăng nhập: không có nút "Sử dụng mẫu" (nhãn `web_use_template_cc` có trong bản dịch nhưng không hiện); chỉ phát video xem trước.
- Còn lại: bộ đệm `templateDraft` của CapCut PC sau khi người dùng tự mở mẫu trong tab Mẫu (media file thường). Chưa thử: capcut.com khi đã đăng nhập (trình sửa web có thể tải media theo mẫu).

## CapCut PC 9.9 — điều đã biết

- Bản nháp ở `%LOCALAPPDATA%\CapCut\User Data\Projects\com.lveditor.draft\`; CapCut sửa xong thì ghi `draft_content.json` bản thường.
- Bản nháp mới chỉ hiện khi về trang chủ từ một dự án hoặc khởi động lại.
- Thư mục xuất: `E:\AppData-moved\CapCut\Videos\<tên>\<tên>.mp4` (thư mục con, nên `export.ts` báo hết giờ dù file đã có).
- Vật liệu thư viện (bản Pro/thương mại) trong `Cache/onlineMaterial` bị XOR làm rối — không giải mã; thêm bằng "+" rồi đọc lại vật liệu từ bản nháp. Nhạc thư viện ở `Cache/music/*.mp3` (file thường).
- Đăng mẫu có trên PC 9.9 ("Đăng" → "Đăng làm mẫu"); đã đăng thử minivlog (`minivlog_rebuild_3`, clip thư viện + nhạc "Chill Vlog" ~76 BPM).
- Menu/popup cần click chuột thật trong MỘT lần gọi (VS Code giành focus giữa các lần gọi); gõ chữ bằng dán clipboard.

## cptboost làm nguồn chính (3/12/2026)

- Người dùng chọn cptboost để có clip cố định mà không mở CapCut (sau khi biết gói đầy đủ chỉ có qua API có ký của CapCut).
- Gọi thẳng `GET /api/capcut/template/<id>` từ máy chủ: `403 {"error":"invalid request"}` — cptboost chặn gọi từ ngoài trang của họ. Giả `Referer`/`Origin` bị coi là lách chặn → không làm.
- Trang chủ cptboost trong Chrome ẩn (playwright-core): chờ networkidle, dán link, Enter → trang gọi `resolve` rồi `template/<id>`, có `templateUrl`. Chỉ đợi `domcontentloaded` thì Enter không làm gì (script trang chưa chạy).
- Trang `template-studio/<id>` không tự gọi API: bỏ.
- Mẫu 7603735188954287361 ("Mẫu tết…", link tv2/ZSsqRHXx1): gói 2,4 MB, 27 file; 48/48 tham chiếu media cố định có trong gói; sau giải nén: ô 2/2, clip 13/13, tiếng 1/1 có bản gốc. Tổng ~22 s (16 s trang, 6 s tải).
- `templateUrl` của mẫu này trùng khoá đã ghi ở trên (`oUadMCFCw…`): khoá cố định theo mẫu, không theo phiên.
- capcut.com đã đăng nhập: mở thử rồi bỏ, chưa có kết quả.

## Học 12 mẫu "2 ảnh remix" từ timeline, dựng lại và so (7/12/2026)

- Người dùng: học từ timeline, không xem video. Mỗi mẫu dựng 2 bản: `C_` (mẫu nhập nguyên) và `R_` (dựng từ công thức `Recipe2`), xuất ngầm, so SSIM xám 540×960. Hai lần xuất cùng một bản nháp: 0,9952 (mức sàn nhiễu).
- Lượt 1: 7/12 mẫu ≥ 0,99 ngay (beat2anh 0,991, 2anhcuon 0,990, tinhka 0,992, langquen 0,991, maiyeuem 0,993, ntntd 0,991, ne 0,995; muathuytinh 0,992 trung bình nhưng có cặp khung lệch mỗi 4 s).
- Thiếu đường cong keyframe (`keyframe_graph_list`): beat2anh phần 1 tụt 0,991 → 0,958. 10/13 mẫu dùng đường cong: "Bốn góc phóng ra" (0,4,0,8)(0,74,1) ở 07a5/1443/bb94/cc88, "Ra chậm dần" (0,0)(0,58,1) ở 06fc, "Tăng tốc dần" (0,42,0)(1,1) ở 03a3/5fb5, "Chậm bốn góc" (0,48,0,04)(0,52,0,96) ở 5fb5.
- xindungroixa 0,964 (lệch suốt 0,4–7,3 s): 3 hiệu ứng phần dạo ("Đèn flash rung", "Gợn sóng dao động", "Đèn nháy rung") có `effect_id` ngắn (11326501…) khác `resource_id` (7186868…); bộ dựng ghi `effect_id = resource_id` → CapCut tìm `Cache/effect/7186868…` không có, không tải, xuất thiếu. Bản nhập giữ `effect_id` gốc → CapCut tải vào `Cache/effect/11326501/`. Cùng mẫu: 3 clip phủ có chỉnh sáng đứng TRƯỚC blend "Bộ lọc" trong `extra_material_refs`, bộ dựng đặt sau.
- dungvinguoi 0,976 (3,5–5,3 s): hiệu ứng chữ `白字双层投影` mẫu ghi `value: 0`, bộ dựng ghi 1 (71 chỗ).
- dungbuon 0,988 (2,8–4,6 s): lớp điều chỉnh mang `material_resource_id` (bộ chỉnh đặt sẵn), bộ dựng bỏ.
- Hiệu ứng chưa có trong bộ đệm khi ghi bản nháp (đường dẫn `""`) vẫn ra đúng ở hầu hết mẫu: CapCut tải theo ID lúc mở dự án trước khi xuất — miễn ID đúng.
- Bản xuất cũ cùng tên làm CapCut ghi `R_beat2anh(1).mp4`, `(2)`: vòng xuất chờ mãi. Dự án `C_` mang nguyên ID của mẫu (tên file IOS_ALBUM@<uuid>, `group_id` chữ, `recognize_task_id`); người dùng muốn bản giao là dự án mới hoàn toàn → `draft2.ts --clone`.
- Bản gốc nhập lúc phông chưa có trong bộ đệm: 5/12 mẫu (dungvinguoi, maiyeuem, muathuytinh, ne, tinhka) xuất ra KHÔNG có chữ; maiyeuem, ne cũng mất chữ ở bản dựng → điểm 0,99 cũ so hai bản cùng mất chữ. Bộ nhập không trỏ `effectStyle` và để `font.path` rỗng khi chưa có bộ đệm.
- Mức nhiễu từng mẫu (hai lần xuất cùng một bản gốc): beat2anh 0,9955, dungvinguoi 0,9951, dungbuon 0,9961, gioem 0,9951 — không khung nào dưới 0,97. Vậy các đoạn lệch dưới 0,99 không phải ngẫu nhiên của CapCut.
- beat2anh 6,1–7,4 s và dungvinguoi/dungbuon 2,3–5,3 s: "Kéo rung" / "Tiêu điểm mở rộng" có trên timeline của bản dựng nhưng không có trong bản xuất. Khác biệt duy nhất: vật liệu hiệu ứng thiếu `enable_mask: true`, `effect_mask`, `item_effect_type`, `sub_type`, `formula_id`… và đoạn thiếu `render_timerange`, `state`… (bộ dựng chỉ ghi vài trường). Chép đủ mọi trường của mẫu: beat2anh 0,973 → 0,991 ("Kéo rung" hiện lại). "Tiêu điểm mở rộng" (dungvinguoi 0,981, dungbuon 0,986) vẫn lệch sau khi vật liệu, đoạn và track giống hệt bản nhập (khác duy nhất: thứ tự khoá trong `adjust_params`) — chưa giải thích được; bản dựng sáng hơn ở mép trái trong lúc hiệu ứng chạy.
- Kết quả cuối (cùng một phiên bản bộ dựng, mọi tài nguyên có sẵn, bản gốc nhập lại): ne 0,994 · maiyeuem 0,993 · tinhka 0,992 · muathuytinh 0,992 · langquen 0,991 · ntntd 0,991 · beat2anh 0,991 · 2anhcuon 0,990 · xindungroixa 0,987 · gioem 0,986 (1–2 khung rải rác ở 10–20 s, nhiễu của mẫu 0,995 không khung nào dưới 0,97 → khác thật, chưa rõ) · dungbuon 0,986 · dungvinguoi 0,981.
- 12 bản giao `<tên mẫu> (Sunbee)` dựng bằng `draft2.ts --clone`: `check-ids.mjs` báo 0 UUID của `template.json` ở cả 12; media riêng trong `Resources/media/`. Ô ảnh của mẫu Android (không có trong gói) là ảnh thay từ ảnh bìa.
- Người dùng mở bản giao (8/12/2026): "có 1 lớp phủ gì đó và chữ V1 V2" — clip xám "V<n>" thay lớp ánh sáng (vật liệu thư viện CapCut `7497493203621317941.mp4`, "Làm sáng", cả video) của Mãi yêu em và mẫu 40c4e487, ảnh bìa tô màu + số ở ô ảnh của Mưa Thủy Tinh, TÌNH KA (Android) và 40c4e487 (không gói). Sửa: `prepare-media.ts` ghi `standins.json`, `draft2.ts --clone` bỏ các đoạn đó; ô ảnh = ảnh bìa trơn.
