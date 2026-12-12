# Mẫu CapCut — luật

Luật dựng lại mẫu CapCut thành dự án CapCut PC. Lý do, phép đo, đường đã thử: `notes.md`. Lệnh làm tay: `how-to.md`.

## 1. Nguồn hợp lệ và giới hạn

- Chỉ dùng nguồn công khai hoặc nằm sẵn trên máy: trang capcut.com, CDN công khai của CapCut, video xem trước, bộ đệm của CapCut PC.
- Không bẻ chữ ký API riêng của CapCut. Không giải mã `template.json` đã mã hoá của CapCut PC, không giải mã file bị làm rối trong `Cache/onlineMaterial`.
- Gói mẫu đầy đủ (template.json + mọi media) lấy qua cptboost (§4.2) — người dùng chọn nguồn này. Chỉ dùng trang web của cptboost như một người dùng (dán link, đọc câu trả lời của trang); không gọi thẳng API của họ, không giả header (`Referer`/`Origin`) để vượt chặn.
- Mẫu của người khác chỉ để học và làm lại bằng media của mình. Không đăng lại mẫu của người khác thành mẫu của mình.

## 2. Link → ID → thông tin

- Link rút gọn (`capcut.com/tv2/…`, `capcut.com/t/…`): theo chuyển hướng HTTP tới `template-detail/<slug>/<id>`; ID là dãy số cuối.
- Link `template-detail` đầy đủ: lấy ID trực tiếp. Một dãy số 18–19 chữ số đứng riêng cũng là ID.
- Thông tin mẫu (tên, tác giả, số ô ảnh, tỉ lệ khung, link video xem trước, ảnh bìa) đọc từ dữ liệu SSR của trang `template-detail` (`templateDetail`); không cần đăng nhập.
- Không mở mẫu bằng `capcut://template/detail?template_id=` trên PC: deeplink đó chỉ đưa CapCut lên trước. Tìm theo ID trong tab Mẫu cũng không ra mẫu.

## 3. Khung dựng `template.json`

- Tải `https://lf16-tos-sg.capcutstatic.com/obj/tos-alisg-v-643f9f/template-draft-<id>`: zip chỉ chứa `template.json` (bản thường, không mã hoá).
- `template.json` là bản nháp CapCut đầy đủ: track, đoạn, keyframe, chữ, phông, hiệu ứng, chuyển cảnh, blend, mã nhạc — nhưng đường dẫn media là đường dẫn trên điện thoại (`video/…`, `audio/…`, `IOS_ALBUM@…`).
- Tên mục trong zip mẫu có thể bắt đầu bằng `/`: giải nén bằng trình bỏ `/` đầu và chặn `..`.

## 4. Media: phân loại và nguồn

Mỗi vật liệu trong `materials.videos`/`materials.audios` thuộc một loại:
- **Ô ảnh của người dùng** = vật liệu có id nằm trong `mutable_config.mutable_materials` (số ô bằng "Requires: N clip" của trang): ảnh hoặc video người dùng chọn (thư viện, ảnh nền/video nền miễn phí, tải từ máy); không chọn thì ảnh gốc của mẫu (gói mẫu / bộ đệm), không có thì một ảnh nền miễn phí (§8.1). Ô thay thế không tính là "chưa giống".
- **Ảnh đen `黑`**: dùng bản gốc trong gói mẫu; không có mới tạo bằng ffmpeg, cùng cỡ.
- **Clip cố định** (video không phải ô người dùng): nguồn theo thứ tự — gói mẫu tải qua cptboost (§4.2) → bộ đệm CapCut PC (§4.1) → cắt từ video xem trước khi clip hiện trọn khung → một video nền miễn phí (thư viện "Video nền" của Threads), không có thì ảnh nền miễn phí. Lớp phủ có blend (bụi, chớp sáng) cũng vậy: không dừng việc tạo dự án, không phủ đen, không ô xám/"V n". Video thay vào giữ độ dài của chính nó, đoạn dùng nó được dời vào trong video.
- **Tiếng** (`extract_music`, nhạc, tiếng clip): mọi file tiếng có bản gốc trong bộ đệm → dùng bản gốc. Thiếu dù một file → thay TOÀN BỘ tiếng bằng tiếng của video xem trước (một track phủ cả bản dựng, bỏ keyframe âm lượng cũ) và tắt tiếng mọi clip — không bao giờ để cả hai, tiếng sẽ chồng. Video xem trước lệch ~34 ms do AAC: bỏ qua được.

### 4.1 Bộ đệm CapCut PC

- Mẫu đã mở trong tab Mẫu của CapCut PC nằm ở `User Data/Resources/templateDraft/<md5>/`: media là file thường, `template.json` ở đó bị mã hoá (không đụng).
- Nhận ra thư mục của mẫu bằng tên file: mọi đường dẫn `video/…`, `audio/…` của `template.json` công khai phải có trong `template_path_log.json` hoặc trong thư mục đó.
- Mẫu tạo trên điện thoại giữ đúng tên `video/…`, `audio/…` nên khớp được; mẫu tạo trên PC đổi tên (`videos/cliped_…`, `audios/<md5>.m4a`) nên không khớp — coi như không có bản gốc.
- Chỉ đọc và chép ra; không sửa, không xoá bộ đệm của CapCut.

### 4.2 Gói mẫu qua cptboost

- Mở `https://cptboost.com/` trong Chrome ẩn, chờ trang chạy xong (networkidle), dán link mẫu vào ô đầu tiên, Enter; câu trả lời `/api/capcut/template/<id>` của trang có `templateUrl`.
- `templateUrl` phải nằm trên `*.capcutstatic.com`; tải thẳng (file công khai), zip có `template.json` + `video/…` + `audio/…` đúng đường dẫn của `template.json` công khai.
- Giải nén vào `data/capcut-templates/<id>/package/` (bỏ `/` đầu, chặn `..`): thư mục này đóng vai bộ đệm, đứng trước bộ đệm CapCut PC.
- Tải khi đọc mẫu (bước "package") và khi bấm "Tìm lại bản gốc" mà chưa có gói. Lỗi không chặn việc lưu mẫu: thiếu gói thì về §4.1 rồi ảnh thay thế.

## 5. Nhập thành bản nháp CapCut PC

- Tạo dự án MỚI, không ghi đè dự án đang có; ghi vào thư mục tạm rồi đổi tên vào chỗ.
- Media chép vào `<bản nháp>/Resources/standins/`, trỏ bằng đường dẫn tuyệt đối dấu `/`; `media_path` để rỗng.
- Ảnh/clip gốc: đo lại cỡ thật bằng ffprobe và ghi vào vật liệu (ảnh bìa có thể nhỏ hơn ảnh điện thoại, cùng tỉ lệ).
- Hiệu ứng, chuyển cảnh, animation, phông: blend (`type == "mix_mode"`) trỏ vào `Apps/<phiên bản>/Resources/MixMode/` theo `MixMode.json`; còn lại trỏ vào `Cache/effect/<id>/<thư mục con>` nếu có, không thì để `""` cho CapCut tự tải theo ID.
- Phông trong chữ nằm trong chuỗi `content` (JSON lồng): sửa `styles[].font.path` theo cùng luật.
- Bản nháp đủ file như bản Sunbee xuất (`draft_info.json`, `.bak`, `template*.tmp`, `draft_meta_info.json`, file phụ) — dùng các hàm có sẵn trong `server/services/capcut/template.ts`.
- Đổi ID bản nháp mới (`draft.id`), không giữ ID của mẫu.
- Giữ `render_index_track_mode_on: false` như mẫu (lớp xếp theo `render_index` từng đoạn). Bản nháp tự dựng từ công thức cũng ghi `false`, hiệu ứng `render_index` 11000+, chữ 14000+. Để `true` thì hiệu ứng toàn khung (vignette…) hiện yếu, hình sai hẳn.
- Blend (`mix_mode`) ghi `value: 0` như CapCut.
- Hiệu ứng có hai số: `resource_id` và `effect_id`. Giữ nguyên cả hai như mẫu: CapCut lưu và tải hiệu ứng theo `effect_id` (`Cache/effect/<effect_id>/`). Ghi `effect_id` bằng `resource_id` thì hiệu ứng không bao giờ được tải và bản xuất thiếu nó, không báo lỗi gì.
- Keyframe có đường cong (`keyframe_list[].graphID`) trỏ vào `keyframe_graph_list` ở gốc bản nháp (`graph_points`, `resource_id`, tên như "Ra chậm dần"). Chép cả danh sách, đổi ID và nối lại `graphID`; thiếu thì chuyển động thành tuyến tính.
- Giữ đúng thứ tự `extra_material_refs` của mẫu: CapCut áp các chỉnh màu và blend của một clip theo thứ tự đó (chỉnh sáng rồi mới blend khác với blend rồi mới chỉnh sáng).
- Chỉnh màu của mẫu điện thoại (`…/AdjustResource.bundle/<tên>` trên iOS, `inner_resource/<tên>` trên Android) trỏ vào `Apps/<phiên bản>/Resources/DefaultAdjustBundle/<tên>` (hoặc `<tên>_gles3`; `lightSensation` → `light_sensation`); `color_curves` → `Resources/Curves`, `logWheel` → `LogWheel`, `primaryWheel` → `PrimaryWheel`.
- Mẫu Android: media là đường dẫn tuyệt đối `/storage/emulated/0/…`, gói mẫu có `videos/`, `audios/` và không có ảnh của ô. Đường dẫn hiệu ứng cũng là đường dẫn Android: trỏ lại như mọi hiệu ứng khác.
- Lớp điều chỉnh (`placeholders`, `type: "adjust"`) giữ `material_resource_id` (bộ chỉnh đặt sẵn). Đoạn lọc giữ các công tắc màu của nó (`enable_color_match_adjust`, `enable_smart_color_adjust`…).
- Hiệu ứng gắn lên clip: clip có `extra_material_refs` trỏ vào cùng vật liệu `video_effects` với đoạn trên track hiệu ứng. Tạo vật liệu một lần rồi trỏ cả hai vào đó.
- Hiệu ứng chữ (`text_effect`) giữ `value` của mẫu (có mẫu ghi 0).
- Phông và kiểu chữ của mỗi dòng nằm trong `content` (`styles[].font`, `styles[].effectStyle`) với đường dẫn gói mẫu (`text/<md5>/font.ttf`, `textEffect/<md5>`): trỏ cả hai vào bản trong `Cache/effect/<id>/`. Phông không tìm thấy thì CapCut bỏ hẳn dòng chữ khỏi bản xuất, không báo.
- Hiệu ứng (`video_effects`) và đoạn của nó giữ đủ mọi trường của mẫu (`enable_mask`, `effect_mask`, `item_effect_type`, `sub_type`, `render_timerange`, `state`…), chỉ đổi ID và đường dẫn. Thiếu chúng, có hiệu ứng ("Kéo rung", "Tiêu điểm mở rộng") vẫn nằm trên timeline nhưng không có trong bản xuất.
- Tài nguyên chưa có trong bộ đệm (đường dẫn `""`) được CapCut tải khi mở dự án; bản xuất bắt đầu trước khi tải xong thì thiếu tài nguyên đó. Trước khi xuất để so, mọi hiệu ứng, phông, chuyển cảnh, animation phải có trong `Cache/effect/` (mở dự án một lần cho CapCut tải, rồi dựng/nhập lại với đường dẫn đầy đủ).
- Dự án làm ra từ một mẫu là dự án MỚI hoàn toàn: mọi ID mà mẫu mang theo (ID nhóm chữ, ID tác vụ, tên file media có ID của máy làm mẫu) đổi thành ID mới, một ID cũ ứng với đúng một ID mới; media chép vào `Resources/media/` của dự án dưới tên mới. Kiểm bằng cách tìm mọi UUID của `template.json` trong bản nháp: phải ra 0. Giữ nguyên số tài nguyên của CapCut (hiệu ứng, phông, chuyển cảnh).
- Bản giao không mang vật liệu thay tạm nào: clip gốc không có (vật liệu thư viện CapCut, gói thiếu) thì bỏ hẳn đoạn đó, không để clip xám/đánh số; ô ảnh thiếu dùng ảnh bìa của mẫu cắt theo khung ô, không tô màu, không đánh số. Vật liệu thay tạm có số chỉ dùng cho bản dựng thử để so.

## 6. Mở và xuất

- CapCut chỉ thấy bản nháp mới khi quay về trang chủ từ một dự án hoặc khởi động lại: mở bằng `openDraftInCapcut` (tự làm việc đó), không tự sửa `root_meta_info.json`.
- Trước khi bấm xuất, kiểm dự án đang mở đúng tên; sai thì đóng và mở lại đúng thẻ.
- File xuất nằm trong thư mục con `Videos/<tên>/<tên>.mp4`; tìm cả ở đó.
- Xuất ngầm liên tiếp nhiều dự án: CapCut còn chạy thì không thấy dự án mới và mở thẻ đầu danh sách (`wrongdraft`). Đóng hẳn CapCut (mọi tiến trình, không dự án nào `.locked`) trước mỗi lần xuất.
- Mẫu có ảnh bìa tĩnh (`static_cover_image_path`): CapCut chèn ảnh bìa 3 khung (0,1 s) ở đầu bản xuất. Bỏ 3 khung đó khi so.
- Đã có file cùng tên trong `Videos` thì CapCut đặt tên bản mới `<tên>(1).mp4`, `(2)`… và bước kiểm bản xuất không thấy nó. Xoá `<tên>.mp4`, `<tên>(n).mp4` và thư mục `<tên>/` trước mỗi lần xuất.
- Không xoá hay sửa thư mục bản nháp khi CapCut đang chạy: CapCut giữ file (“Device or resource busy”) và có thể ghi đè lại.

## 7. Kiểm độ giống

- So bản xuất với video xem trước theo từng khung (ffmpeg SSIM, cùng cỡ, cùng fps). Bản giống hệt sau khi CapCut mã hoá lại đạt trung vị ~0,93.
- Báo kết quả theo từng vật liệu: gốc / cắt từ video xem trước / thay thế. Dự án có vật liệu thay thế thì không gọi là "y hệt bản gốc".
- Thiếu hiệu ứng (đường dẫn `""` mà CapCut chưa tải về) thì mở dự án một lần cho CapCut tải, rồi mới so.
- Bản dựng lại so với bản chuẩn (mẫu nhập cùng media, cùng cách xuất), không so với video xem trước. Mức trần là hai lần xuất của cùng một bản nháp: mẫu có hiệu ứng ngẫu nhiên (sao bay, nhiễu, chớp) chỉ đạt ~0,995, mẫu không có đạt ~0,999. Bản dựng đạt ≥ 0,99 (xám, 540×960) là đúng; thấp hơn thì so hai bản nháp từng trường (`diff-drafts.mjs`) trước khi đoán.
- Học mẫu chỉ từ timeline (`template.json`, file beat của CapCut). Khung hình của bản xuất chỉ dùng để kiểm bản dựng lại, không để rút luật.
- CapCut PC tự tròn mọi thời điểm theo khung khi mở rồi lưu một bản nháp, kể cả bản nhập từ mẫu: không cần tránh.

## 8. Thay media bằng thư viện CapCut

- Thêm vật liệu thư viện bằng nút "+" của CapCut vào một dự án nháp, rồi lấy lại vật liệu CapCut ghi trong `draft_content.json` (nhóm "Thư viện", `material_id`, đường dẫn bộ đệm, `source_platform` 13). Không tự dựng vật liệu thư viện bằng tay.
- Thay theo hướng ảnh: ô ngang lấy clip ngang, ô dọc lấy clip dọc; clip thay tắt tiếng (`volume` 0) và bắt đầu sao cho đủ độ dài đoạn.
- Nhạc thay: bỏ điểm nhịp cũ (`beat: null`), đặt điểm bắt đầu theo nhịp của bài mới.

### 8.1 Ảnh nền / video nền miễn phí cho ô và chỗ thiếu bản gốc

- Hộp chọn của ô có: Thư viện (ảnh + video, KHÔNG có ảnh của các dự án studio: thư mục dự án và thẻ `batch-import`, `cong-cu-anh`, `tim-tu-dong`, `anh-tam`, `item-anh-that`, `nen-anh-that`), Ảnh nền miễn phí, Video nền miễn phí (kho video nền của Threads), Tải từ máy (ảnh hoặc video).
- Chỗ thiếu bản gốc: clip → video nền (của người dùng trước, rồi kho), ảnh → ảnh nền; mỗi chỗ một file khác nhau.

- Kho "Ảnh nền" chỉ giữ link + chữ + ảnh nhỏ (`data/photo-catalog/`); ảnh chỉ tải về thư viện (mục "Ảnh nền") khi được chọn cho một ô, mỗi người một lần.
- Nguồn: Pixabay (ảnh chụp, không lấy ảnh AI) và Pexels. Chỉ ảnh dọc, cao ≥ 1280 px; không có người (chỉ tay được thấy).
- Link Pixabay hết hạn: lưu mã ảnh, lúc tải hỏi lại Pixabay theo mã bằng khoá của người dùng. Pexels lưu link bền, giới hạn cao 1920.
- Ảnh người dùng bấm bỏ vào `blocked.json`: không hiện lại, lần quét sau cũng bỏ qua.
- "Từ Instagram" (hộp chọn và cột media bên trái): dán link MỘT bài (`/p/`, `/reel/`, `/tv/`) → mở trang bài trong trình duyệt ẩn của app (hồ sơ của Threads → Video), lấy ảnh từ dữ liệu chính trang đó mang theo hoặc tự tải (không gọi API riêng, không giả header, không quét gì khác) → hiện ảnh nhỏ của mọi ảnh trong bài, người dùng TÍCH ảnh muốn lấy → chỉ ảnh đã tích được tải bản gốc về thư viện, mục "Instagram" (thẻ `ig:<mã>:<vị trí>`, tải lại thì trả bản đã có). Link ảnh của Instagram hết hạn sau vài ngày: hỏng thì đọc lại trang một lần.
- Bài Instagram chỉ hiện cho người đã đăng nhập (bài "nhạy cảm"): báo `needsLogin`, nút "Đăng nhập Instagram" mở cửa sổ trình duyệt của app ở trang đăng nhập Instagram, người dùng tự gõ mật khẩu, cửa sổ tự đóng khi thấy cookie `sessionid` của instagram.com rồi bài được đọc lại. Không bao giờ lấy cookie từ Chrome riêng của người dùng. Người dùng chịu trách nhiệm về quyền dùng ảnh.

### 8.2 Voice, nhạc nền, timeline, xem trước, phiên bản

- Voice: một giọng trong thư viện, một mức âm lượng (0–200%), mỗi lời bắt đầu ở một đoạn của track chính (hoặc giây tự nhập). Khi tạo dự án, lời được đọc rồi đặt ở track âm thanh riêng "Voice" (lời chồng nhau thì sang track khác), cắt ở cuối mẫu. Có tông giọng: Tự nhiên, Truyền cảm, Hào hùng, Ngâm thơ, Sôi nổi, Trầm buồn. Mỗi tông đọc CẢ lời một lần (máy đọc nghe hết câu nên nối các vế bằng ngữ điệu tự nhiên; đọc tách từng vế thì vế nào cũng hạ giọng ở cuối như đọc danh sách, nghe như robot), với cảm xúc và độ biến hoá riêng của máy đọc. Khoảng lặng máy tự để ở cuối dòng, cuối câu, dấu phẩy được kéo dài tới khoảng nghỉ của tông (cắt ở giữa khoảng lặng, không bao giờ cắt qua chữ). Tiếng chỉ xử lý nhẹ: gần như không kéo chậm (chậm bằng khoảng nghỉ, không bằng kéo giãn chữ), KHÔNG hạ cao độ (hạ bằng đổi tần số lấy mẫu làm méo âm sắc, nghe robot), làm ấm, nén nhẹ, thêm vang phòng hoặc hội trường. Vang là đuôi vang mượt (tích chập với một xung nhiễu tắt dần), không dùng tiếng vọng lặp lại (aecho nghe như hang). Thanh "Độ vang" chỉnh lượng vang 0–100% (0 = khô); mặc định theo tông: Truyền cảm 15%, Hào hùng 30%, Ngâm thơ 35%, Trầm buồn 20%. Thanh "Nghỉ cuối dòng" co giãn khoảng nghỉ của tông (0–2 lần; 0 = giữ nguyên khoảng nghỉ máy đọc). Có tốc độ đọc 0,5–2× (giữ cao độ). Mỗi lời được chuẩn hoá độ to về −10 LUFS (nhạc mẫu đo được khoảng −6 LUFS) trước khi vào dự án, nên 100% đã nằm trên nhạc. Lời đã to sát trần (đỉnh −1 dBFS) nên mức trên 100% không tăng giọng (chỉ đè vào bộ chặn đỉnh, to thêm ~1 dB) mà hạ nhạc nền xuống tương ứng: 200% = nhạc nhỏ thêm 6 dB dưới giọng. Xem trước trong Sunbee phát đúng file đó, cùng một luật cân bằng. Có nút "Tự giảm nhạc nền khi có voice" (mặc định bật): nhạc nhỏ đi theo "Mức giảm" (−2 đến −30 dB, mặc định −9 dB) trong lúc đọc lời (xuống trong 0,2 s, lên lại trong 0,4 s, hai lời sát nhau thì giữ nhỏ), giống nhau ở xem trước và trong dự án.
- Nhạc nền: thay bằng một âm thanh trong thư viện hoặc tải lên, có mức âm lượng (0–200%); dự án nhận nhạc này thay cho nhạc của mẫu, clip video tắt tiếng. Nút ↺ trả về nhạc gốc của mẫu.
- Timeline chỉ chứa những gì sửa được ở Sunbee: nhạc nền và lời voice. Bấm một clip để chọn và mở tab "Âm thanh" bên phải (đổi nhạc, âm lượng, lời). Kéo thân clip để dời, kéo mép để cắt đầu hoặc đuôi; clip hít vào mép đoạn và đầu phát. Dự án CapCut nhận đúng vị trí và đoạn đã cắt. Nhạc gốc của mẫu cũng kéo/cắt được (thành nhạc "của mẫu" đặt lại, lấy từ tiếng video xem trước). Chọn rồi bấm Delete để xoá: lời voice bị xoá, nhạc quay về như mẫu, ô ảnh bỏ ảnh đã chọn. Clip của mẫu sửa trong CapCut nên không có dòng hình.
- Xem trước trong Sunbee đổi theo mỗi lần chọn ảnh/video hay sửa voice: ảnh của ô hiện đúng thời gian và đúng khung của ô; lời đã đọc thử phát đúng đoạn khi bật tiếng. Đây là bản gần đúng (hiệu ứng nằm trên ô không thấy); bản đúng hệt là bản xuất của CapCut ("Xuất & so" → "Bản xuất CapCut").
- "Lưu bản nháp" lưu ảnh + voice và thêm một phiên bản (lưu y hệt bản trước thì không thêm). "Dùng lại" đưa phiên bản về khung sửa; lưu lại mới thành bản mới.

### 8.3 Đồng bộ hai chiều với dự án CapCut

- Mỗi dự án Sunbee tạo có file `sunbee-template.json` bên cạnh: clip nào là voice của lời nào, clip nhạc nền, mọi clip âm thanh Sunbee đặt, vật liệu của từng ô ảnh và file đã đặt vào. Dự án tạo trước khi có file này không đồng bộ được: tạo dự án mới một lần.
- CapCut giữ nguyên mã clip và mã vật liệu khi lưu, lưu dạng JSON thường (`draft_content.json`, có bản sao trong `Timelines/<id>/`), và ghi đường dẫn trong dự án dạng `##_draftpath_placeholder_<id>_##/…`.
- "Lấy từ CapCut": đọc dự án CapCut đã lưu, lấy về trang những gì người dùng đã sửa trên phần của Sunbee — lời voice dời, cắt, đổi âm lượng, xoá; nhạc nền tương tự (xoá = để im 0%); ảnh ô thay trong CapCut (lưu vào file của người dùng, trùng nội dung thì dùng lại). Lệch dưới 70 ms là CapCut làm tròn khung hình, không tính. Phần nào CapCut không đổi thì giữ giá trị trên trang, nên sửa ở hai bên vẫn gộp được.
- "Cập nhật CapCut": lấy từ CapCut trước, rồi sửa thẳng vào dự án đang có — chỉ thay phần của Sunbee (mọi clip âm thanh Sunbee đặt, ảnh các ô đã đổi, tắt/bật tiếng clip mẫu khi việc đó đổi); mọi chỉnh tay khác trong CapCut (hiệu ứng, chữ, clip của mẫu, âm lượng clip) giữ nguyên. Không sinh dự án mới. Không bao giờ ghi khi CapCut đang mở dự án đó (`.locked` khi CapCut đang chạy): báo người dùng về màn hình chính của CapCut trước.
- "Dựng bản CapCut" (xuất MP4 để xem trên trang) cũng cập nhật dự án đang có rồi xuất MP4 mới, không sinh dự án mới; chỉ tạo mới khi mẫu chưa có dự án.
- Dự án tạo trước khi có đồng bộ: "Cập nhật" hỏi rồi ghi đè cả dự án (giữ tên và mã dự án của CapCut), từ đó đồng bộ được.
- Nút "+" vẫn tạo thêm một dự án mới khi cần.

### 8.4 Ảnh bìa của dự án

- Ảnh bìa CapCut không phải một file ảnh: là một bản nháp nhỏ trong dự án (`cover.cover_draft_id` → `materials.drafts[]`, loại `composition`) gồm 1 ảnh trên track video + các lớp chữ trên track sticker (phông, cỡ, bóng, vị trí). `cover.type`: `frame` = khung của video, `image` = ảnh nhập. "Đăng làm mẫu" luôn tự làm bìa mẫu từ khung ở giây 0 của video + các lớp chữ của bản nháp bìa: bìa `image` ra chữ trên nền đen, bìa do trình "Thiết kế ảnh bìa" của CapCut lưu ra đen hẳn; ảnh trong bản nháp bìa và thời điểm của nó không được dùng.
- Sunbee chỉ thay ảnh và chữ trong bản nháp đó (tab "Ảnh bìa"): ảnh = ảnh đã chọn, không thì ảnh ô 1, không thì ảnh bìa gốc trong gói mẫu (`video/cover/<tên>.jpg`); cắt vừa khung dọc, ≥ 1080 px; đặt `cover.type = frame`, KHÔNG đặt gì đè lên giây 0; ảnh trong bản nháp bìa (tên `<id material ô>_cover`, như mẫu gốc) trỏ đúng tệp ảnh ô 1 (`linkCoverToSlot`) để người dùng mẫu có bìa là ảnh đầu của họ; ảnh bìa chọn trên Sunbee chỉ làm ảnh của dự án trong danh sách CapCut (`draft_cover.jpg`). "Đăng làm mẫu" trên PC chỉ lấy khung giây 0 của video + chữ của bản nháp bìa (bìa `image` ra chữ trên nền đen, `cover_extra_info.position` bị bỏ qua, mở trình "Thiết kế ảnh bìa" là bìa thành `web_cover` kể cả bấm Hủy — đừng mở nó trên dự án Sunbee), nên Sunbee cho hiệu ứng (animation) của đoạn ở giây 0 bắt đầu trễ 1 khung hình (`plainFirstFrame`): khung giây 0 là ảnh ô 1 rõ + chữ bìa, người dùng mẫu cũng có ảnh của họ rõ ở đó. Khung đè lên giây 0 hỏng cả hai cách: chép ảnh thì người dùng mẫu dính ảnh của Sunbee; dùng chung material với ô 1 thì điện thoại đòi ảnh đó hai lần (mỗi đoạn có material thay được là một ô) — mỗi ảnh thay được chỉ ở đúng một đoạn, `static_cover_image_path = ""` (đường dẫn của điện thoại, CapCut tự vẽ bìa). Chữ mới mang kiểu đầu tiên của lớp đó cho cả dòng. Vị trí, phông, cỡ giữ như mẫu — chỉnh thêm trong CapCut.
- Ghi kèm ảnh bìa đã làm, do trang vẽ ra (ảnh, lớp tối, chữ bằng phông CapCut), vào `draft_cover.jpg` (ảnh của dự án trong danh sách CapCut) và bản của từng dòng thời gian `Timelines/<id>/draft_cover.jpg` (CapCut chép bản này ra ngoài khi mở dự án), đè cả bản CapCut giữ riêng `Resources/cover/<id>.jpg` (khi đóng dự án CapCut chép bản này đè lên `draft_cover.jpg`) và vào ảnh CapCut tự vẽ của bìa (`cover.web_cover_info` → `Resources/cover/Asset/<id>.jpg`). CapCut chỉ vẽ lại hai ảnh này khi bìa được sửa ngay trong CapCut: không ghi đè thì danh sách vẫn hiện bìa cũ của mẫu.
- Đường dẫn phông trong chữ của bìa cũng phải trỏ về bản phông của CapCut PC như chữ trên timeline. Phông tác giả tự nhập (`import_font`) không có trên máy: CapCut dùng phông mặc định.
- Xem trước trên trang: tâm lớp chữ = ((1 + x)/2, (1 − y)/2) của khung; cỡ chữ ≈ size × scale / 250 chiều rộng khung (đo trên ảnh bìa CapCut vẽ).
- Đồng bộ: chữ/ảnh bìa sửa trong CapCut được "Lấy từ CapCut" kéo về; "Cập nhật CapCut" chỉ thay trường ảnh và chữ của bìa, vị trí/kiểu người dùng chỉnh trong CapCut giữ nguyên.
- Kiểu chữ có sẵn (`shared/cover-styles.ts`, 39 kiểu tự làm + các bìa học từ CapCut): mỗi kiểu là chữ CapCut thật (sửa được trong CapCut), 2 dòng, phông thư viện CapCut đã kiểm đủ dấu tiếng Việt (`vietnameseFonts()`, cùng các họ phông Google giấy phép mở có trong bộ đệm CapCut PC theo id tài nguyên — chỉ thêm phông đã chạy `writesVietnamese`, không dùng phông Pro hay phông chưa rõ giấy phép), màu, viền/bóng/phát sáng, vị trí. Chữ hoa theo `vi-VN`; chữ dài hơn khung thì tự xuống dòng (ngắt ở dấu cách, `layCoverWords`), không thu nhỏ — chỉ một từ đơn dài hơn cả khung mới thu cỡ. Khung mặc định rộng 90% khung hình (dòng căn trái/phải: tới sát mép bên kia); chọn dòng trên màn xem rồi kéo hai tay nắm ở cạnh để đổi chiều rộng khung (`width`). Bản CapCut nhận đúng các dòng đó (dấu xuống dòng trong chữ), cả lớp chữ có sẵn của mẫu. Cỡ chữ chỉnh bằng px theo khung dự án (thanh kéo + ô gõ số), không theo %. Lớp chữ dựng từ lớp đầu của bìa (bìa không có lớp nào thì từ khung chữ mẫu), id cố định để cập nhật tìm lại; phông máy chưa có ghi `C:/<tên>.ttf` + id tài nguyên để CapCut tự tải. Đổi kiểu thì "Cập nhật CapCut" thay hết các lớp chữ của bìa. Kiểu bìa remix (theo mẫu CapCut): chữ trắng nhỏ giữa khung + phát sáng trắng nhẹ, dòng ký tên viết tay lệch phải bên dưới, có khi thêm dòng lời bài hát nhỏ giãn chữ (`spacing` → `letter_spacing` của chữ). Người dùng xoá kiểu khỏi danh sách được (lưu trong cài đặt), không xoá khỏi code. Dòng creator (và chữ "Creator …" có sẵn của mẫu) luôn ký "Công Tiến" trừ khi người dùng gõ khác. Chữ bìa sửa ngay trên màn xem giữa (mở tab "Ảnh bìa" thì màn này hiện ảnh bìa, thanh bên là công cụ): kéo để di chuyển (hút vào giữa), chọn một dòng để đổi cỡ/đổi phông (chỉ phông có đủ dấu tiếng Việt)/đổi màu chữ, màu viền, độ dày viền, màu phát sáng (tắt được)/đưa vào giữa/xoá, "Thêm chữ" chép kiểu của dòng đang chọn; bố cục tay lưu trong `layout` và ghi đúng như thế vào bìa CapCut (đổi bố cục thì cập nhật thay hết các lớp chữ của bìa). Ảnh bìa có lớp tối ghép thẳng vào ảnh (mặc định 35%, chỉnh 5–80%, tắt được) để chữ dễ đọc.
- Danh sách "Lớp chữ" hiện mỗi dòng bằng chính phông của nó; mục định dạng có nội dung, phông, cỡ, màu, giãn chữ (`letter_spacing`), độ dày viền, vị trí; nhấp đúp vào chữ trên màn xem để sửa chữ tại chỗ.
- Bìa mẫu học từ CapCut (`shared/cover-capcut-styles.ts`, SINH TỰ ĐỘNG bằng `npx tsx scripts/import-capcut-cover-styles.ts`, không sửa tay): trình "Thiết kế ảnh bìa" của CapCut giữ mọi mẫu nó đã hiện trong IndexedDB của trang web bên trong CapCut trên máy này. Script chỉ đọc bản đó (không gọi API CapCut); muốn học thêm thì cuộn danh sách mẫu trong CapCut rồi chạy lại. Mỗi lớp chữ thành một dòng kiểu: vị trí (ghép biến đổi của cây lớp), cỡ, màu, viền, bóng, phát sáng, giãn chữ, chữ hoa, nghiêng, xoay, chữ mẫu gốc.
- Chữ căn trái/phải trong khung rộng: CapCut neo chữ ở mép đó, nên dòng kiểu có `align` và `x` là mép; tâm ghi vào CapCut tính từ độ rộng đo bằng phông (`anchorShift`).
- Phông của mẫu: giữ nếu viết đủ dấu tiếng Việt (file trong bộ đệm CapCut, không thì file phông công khai của mẫu, giữ ở `data/cache/cover-fonts/<id>/`); không đủ dấu thì thay bằng phông tiếng Việt cùng dáng (`STAND_IN`: chữ ký → Pinyon Script/Carattere/Pacifico, có chân → Playfair/Fraunces/Newsreader, hẹp → Anton/Roboto BlkCn, đậm → Montserrat Black/ExtraBold, kỹ thuật số → Space Grotesk). Riêng phông viết tay/chữ ký nét mảnh của CapCut (Thesignature, Letter, Constane, Parisienne, Northwell…) được GIỮ vì dáng chữ: chữ không dấu viết bằng chính phông đó, chữ có dấu tự đổi sang phông thay cùng dáng (`CoverFont.standIn`, `coverFontFor`) — cả khung xem trước lẫn bản CapCut.
- Bỏ mẫu có chữ nằm trên hình khối hoặc khung nền chữ (chỉ còn chữ thì không còn là thiết kế đó), bỏ mẫu trùng dáng.
- Nhóm theo thiết kế, không theo chữ: Sunbee (kiểu tự làm), Tối giản, Đậm nổi bật, Thanh lịch, Viết tay, Năng động, Neon · công nghệ — theo phông của dòng chính và hiệu ứng. Tab chỉ hiện một nhóm, chỉ tải phông của nhóm đó.
- Mọi kiểu vẽ cho khung dọc 9:16. Dự án tỷ lệ khác (16:9, 1:1, 4:5…): giữ cả cụm chữ — cỡ theo cạnh ngắn của khung, vị trí từng dòng trong cụm giữ nguyên, tâm cụm ở cùng tỷ lệ của khung (tiêu đề ở trên vẫn ở trên), cụm quá lớn thì thu cho vừa 90% rồi đẩy vào trong khung (`coverStyleLines`).

## 9. Đăng mẫu

- Đăng từ CapCut PC: trong trình dựng bấm "Đăng" → kiểm bản quyền nhạc → "Đăng làm mẫu" → khoá/mở từng đoạn cho người dùng thay → tên, mô tả, Nâng cao.
- Cửa sổ "Đăng làm mẫu" mở ra với MỌI đoạn ảnh/video đều mở khoá (mỗi đoạn là một ảnh người dùng mẫu phải thay: mẫu 2 ảnh thành 50 vì clip cố định, chớp sáng) và không đọc `mutable_config`; khoá/mở chỉ nằm trong bộ nhớ CapCut, không ghi ra tệp. Sunbee mặc định: người dùng mẫu chỉ được thay ảnh (cắt cho vừa), sửa chữ và đổi nhạc — không sửa hiệu ứng. Cách làm: bấm vào thân một ô ảnh (để timeline nhận phím), Ctrl+A rồi bấm một ổ khoá = khoá hết; bấm chỗ trống bỏ chọn; bấm lại ổ khoá của từng ô ảnh và từng đoạn chữ để mở. Cửa sổ mở ra đang cuộn lên trên cùng: cuộn xuống để thấy track chính, cuộn lên để tới hàng chữ trên cùng. Nâng cao: "cắt xén cho vừa với mẫu", bật "Cho phép thay đổi âm thanh", tắt "Giữ âm thanh trong video của người dùng" và "Cho phép số clip linh hoạt".
- Đăng trên điện thoại: dải "Clip" liệt kê mọi đoạn ảnh/video (cả lớp phủ) để tích/bỏ tích, và các đoạn cùng một tệp được nối thành một nhóm (chấm cùng màu: còn một đoạn trong nhóm được tích là người dùng mẫu phải chọn cho cả nhóm). Nên khi dựng dự án (mẫu từ link và "Tạo template"), mỗi track lớp phủ cố định được gộp thành MỘT đoạn trông y như cũ (`auto/merge-layers.ts`): một ảnh lặp theo nhịp → một đoạn với độ mờ theo keyframe (rõ dần/mờ dần vẽ lại, 0 giữa các nhịp); nhiều clip cùng chế độ hoà trộn có màu trung tính (Làm tối → trắng, Bộ lọc/Cháy sáng → đen) → một video ghép, màu trung tính ở khoảng trống; rõ dần/mờ dần chỉ vẽ vào video với Bộ lọc (chính xác); clip lạ nằm giữa dãy ảnh lặp sang track riêng ngay sau. Track khác thứ gì khác (kích thước, chỗ, keyframe, hiệu ứng động khác, tiếng) để nguyên. Không gộp khi Cập nhật. Đo: bản gộp xuất ra so với bản gốc SSIM 0,994.
- Mỗi mẫu đã đăng giữ một dự án CapCut riêng. Đăng bản đã Lưu thành mẫu mới: "Đăng thành mẫu mới" nhân bản mẫu trong Sunbee (tệp, bản đã Lưu làm phiên bản 1, không kéo theo build của mẫu tự tạo), tạo dự án CapCut riêng cho bản sao và mở bản sao; mẫu đã đăng giữ nguyên.
- Ảnh thay vào ô được cắt giữa theo đúng tỉ lệ ảnh gốc của mẫu ở ô đó (thường 9:16) — để nguyên tỉ lệ khác thì CapCut thu ảnh vừa khung, hở hai đầu.
- Ô đồng ý (dùng nhạc, thoả thuận Creator) và nút "Đăng" cuối cùng do người dùng tự bấm.
- Mẫu thử hoặc mẫu dựng lại từ mẫu người khác: nhắc người dùng tắt kiếm tiền.
- Đăng làm mẫu: ô Tên tối đa 10, ô Mô tả tối đa 60 ký tự, CapCut đếm mỗi dấu tiếng Việt là một ký tự riêng ("Hưng Yên" = 10, độ dài dạng NFD). Hai ô luôn mở ra trống (không đọc từ tệp dự án): Sunbee gõ vào bằng thông điệp `WM_CHAR` Unicode (bản ANSI làm hỏng chữ "ư"), rồi dừng trước nút Đăng của CapCut. Trước khi đăng, CapCut đang chạy thì đóng hẳn rồi mở lại đúng dự án: cửa sổ "Đăng làm mẫu"/form còn sót hoặc hộp "Liên kết tệp phương tiện" (mục phương tiện trỏ tới tệp đã xoá) chặn nút Đăng.
