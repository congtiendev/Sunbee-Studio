# Mẫu CapCut — làm tay

> Bình thường dùng trang Sản xuất → Mẫu CapCut. File này là việc làm tay ngoài app (thử nghiệm, gói zip có sẵn). App không đọc file này. Chạy từ thư mục Sunbee-Studio.

### Lấy khung dựng của một mẫu

1. Link rút gọn → ID: `curl -sI <link>` rồi đọc `location` (dãy số cuối của `template-detail/…/<id>`).
2. Tải khung dựng: `curl -o draft.zip https://lf16-tos-sg.capcutstatic.com/obj/tos-alisg-v-643f9f/template-draft-<id>` rồi giải nén bằng trình bỏ `/` đầu tên mục (vd `python -I unzip_strip.py draft.zip <thư mục mới>`).
3. Video xem trước: link `videoUrl` trong dữ liệu SSR của trang `template-detail`.

### Nhập thành dự án CapCut PC

`npx tsx D:/Projects/capcut-mcp/rebuild/import-template.ts <template.json> <tên dự án> [--media <thư mục media>]`
- Không có `--media`: mọi media là bản thay thế (ảnh xám có số, clip `V<n>`, nhạc câm).
- `--media` trỏ vào thư mục có `video/…`, `audio/…` (gói đầy đủ đã giải nén, hoặc bản chép từ `templateDraft/<md5>` của CapCut PC).
- In ra `{folderPath, originals, standins, repointed, fetchById}`: `standins` > 0 nghĩa là chưa giống gốc.

### Mở và xuất

- Mở: `npx tsx D:/Projects/capcut-mcp/rebuild/open.ts` (sửa tên thư mục trong file), rồi bấm thẻ dự án nếu CapCut chưa tự mở.
- Xuất: `npx tsx D:/Projects/capcut-mcp/rebuild/export.ts …`; file nằm ở `Videos/<tên>/<tên>.mp4`.

### So với bản gốc

`ffmpeg -i ban-xuat.mp4 -i xem-truoc.mp4 -lavfi "[0]scale=720:1280,fps=30[a];[1]scale=720:1280,fps=30[b];[a][b]ssim=stats_file=ssim.log" -f null -` rồi lấy trung vị cột `All`. ~0,93 là giống.

### Học một mẫu và tự dựng lại từ công thức

Công cụ trong `D:/Projects/capcut-mcp/rebuild/` (`learn/slugs.txt` = tên ngắn ↔ thư mục mẫu trong `data/capcut-templates/`):

1. Timeline → công thức: `npx tsx …/learn/to-recipe.ts data/capcut-templates/<id> …/recipes/<tên>.json` (kiểu `Recipe2` trong `draft2.ts`: mọi track, đoạn, keyframe + đường cong, animation, chuyển cảnh, blend, chỉnh màu, hiệu ứng, chữ — chỉ giá trị, không ID).
2. Media: `npx tsx …/learn/prepare-media.ts …` chép media của gói mẫu vào `data/capcut-learn/<tên>/media/` theo đường dẫn điện thoại; ô thiếu ảnh dùng bản thay (ảnh bìa cắt theo khung ô, đánh số).
3. Dựng thử: `npx tsx …/draft2.ts …/recipes/<tên>.json data/capcut-learn/<tên>/media R_<tên>`. Bản chuẩn: `import-template.ts <template.json> C_<tên> --media data/capcut-learn/<tên>/media`.
4. Xuất ngầm và so: `bash …/learn/export-all.sh <tên>…` (từng dự án: đóng hẳn CapCut, xoá bản xuất cũ cùng tên, đưa lên đầu danh sách, xuất, chép ra `rebuild.mp4`/`ref.mp4`, SSIM xám 540×960 bỏ 3 khung ảnh bìa). Một dự án: `npx tsx …/learn/export-one.ts "<tên dự án>" <ra.mp4>`.
5. Lệch: `node …/learn/diff-drafts.mjs R_<tên> C_<tên> [--all]` (chạy trong thư mục bản nháp CapCut) liệt kê từng trường khác nhau; sửa `to-recipe.ts`/`draft2.ts`, tạo lại công thức, xoá `R_<tên>` và `rebuild.mp4` (CapCut đóng), dựng và so lại.
6. Bản giao: `npx tsx …/draft2.ts …/recipes/<tên>.json <media> <tên dự án> --clone` — media chép vào dự án dưới tên mới, mọi ID của mẫu đổi mới. Sau đó xoá các dự án thử `R_*`/`C_*`.
7. Rút luật ra `capcut-editing/template-<họ mẫu>.md`. Nhịp: `node …/learn/beatbench.mjs <python> server/modules/capcut-templates/auto/beats.py` so bộ dò nhịp của Sunbee với file beat của CapCut trong từng gói mẫu.

### Thay ảnh, nhạc bằng thư viện CapCut

`npx tsx D:/Projects/capcut-mcp/rebuild/mini-to-draft.ts … --media <file.json>` với file `{ videos: [vật liệu thư viện…], audio, audioStartUs }` lấy từ `draft_content.json` của một dự án đã thêm vật liệu bằng "+".

### Nguồn phụ cptboost (chỉ khi người dùng muốn)

`node D:/Projects/capcut-mcp/rebuild/cptboost.mjs <link> <thư mục ra> zip,mp3,mp4` — Chrome ẩn mở trang, lưu mọi JSON trả về và các file tải.
