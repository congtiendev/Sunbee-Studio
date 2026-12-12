> Ghi chép của skill `image-assets`: bài học, lý do, nguồn và lịch sử, chép nguyên văn từ SKILL.md cũ. App không đọc file này; luật hiện hành nằm ở `rules.md`, việc làm tay ở `how-to.md`.

# Tài nguyên hình (video dựng từ ảnh)

Phạm vi: từ bản phân cảnh đến các ảnh cần tạo và prompt của chúng. Việc dựng/edit (bố cục trên timeline, chuyển động, chữ, âm, chuyển cảnh, xuất CapCut) thuộc skill `capcut-editing`. Chọn shot nào, cỡ cảnh, góc máy, chia hành động, nhịp — và câu prompt cho từng góc — thuộc skill `shot-design` (app đọc lúc chạy); skill này lo cách các shot đó thành ảnh (tách lớp, sprite, tái sử dụng, ảnh thật).

Bài học gốc (18/11/2026): một sprite 12 khung vẽ lại cả phòng ngủ trong từng khung → nền xê dịch, giật, vỡ nét; bản V2 có 43/145 sprite như vậy. Bản v1 làm đúng vì shot do lượt lên shot riêng làm, 4 cảnh mỗi lần.

## 0. Nhân vật: không có bảng nhân vật (bỏ 19/11/2026)

Đã làm rồi bỏ: bảng nhân vật (ảnh gom nhiều nhân vật, tên dưới từng người, đính vào mọi gói cảnh, chặn viết prompt cho tới khi nhập đủ). Lý do: 11 người cần 4 bảng mà 8 người chỉ xuất hiện 2–6 cảnh; bảng nhiều người trôi khỏi nét vẽ skill (ảnh 11 người cao ~330px, viền mảnh, bóng, chi tiết) và bảng sai bị nhân lên mọi gói; mỗi lần phân tích lại thì danh sách nhân vật đổi nên bảng cũ vô dụng. Cột dữ liệu `character_sheet(s)` của migration 43/44 còn đó nhưng không dùng.

Ngoại hình nhân vật giữ qua: (1) danh sách nhân vật của phiên bản (ngoại hình viết bằng chữ, tự bổ sung cho nhân vật xuất hiện từ 2 cảnh qua `script.describeCharacters`); (2) ảnh tham chiếu riêng của nhân vật (`appearanceImageFileId`, vào gói thành `nhan-vat-*`); (3) skill ảnh. Nhân vật chính nên có ảnh tham chiếu tự làm cho giống ảnh mẫu đã duyệt.

**Ảnh mẫu phong cách KHÔNG mặc quần áo cho nhân vật (24/11/2026, V4).** Bảng nhân vật ghi bố mặc sơ mi kẻ ô xanh, kính đen vuông; prompt nào cũng ghi đúng như vậy. Nhưng ảnh mẫu của skill PaperMotion là một ông áo be có túi, kính tròn nâu, và đầu prompt lại viết "exactly as the attached style reference images… proportions as in the attached style references". Kết quả: 9/10 ảnh bố mặc áo be, kính nâu, Linh và mẹ cũng lệch bảng. Luật:
- Phần đầu prompt do code ghép (`shared/prompt-lock.ts`) nói ảnh mẫu CHỈ dạy kỹ thuật vẽ, người trong ảnh mẫu không phải nhân vật, không lấy áo, kính, tóc của họ. Áo, kính, tóc lấy TỪ "Fixed looks" và ảnh `nhan-vat-*`. `huong-dan.md` nói điều tương tự.
- **Gói ChatGPT ghép lại phần đầu của mọi prompt lúc đóng gói** (`relockPrompt`): ngoại hình theo bảng nhân vật HIỆN TẠI, kèm "(exactly as the attached picture nhan-vat-…)". Sửa bảng hay thêm ảnh mẫu thì có hiệu lực ngay, không phải viết lại prompt.
- **Ảnh mẫu tự khoá**: lần kiểm ảnh đầu tiên (`assets/picture-check.ts`) chọn cho nhân vật chưa có ảnh mẫu một ảnh cutout chỉ có người đó, đã qua cả hai bước kiểm (ảnh đơn trước sprite; sprite thì lấy ô đầu). Ảnh đó lưu vào `appearanceImageFileId`.
- **Bảng nhân vật lệch với số đông ảnh** thì nút "Sửa bảng theo ảnh" chép dáng vẻ của số đông vào bảng (chỉ tóc, kính, áo, phụ kiện), rồi chỉ vẽ lại vài ảnh lệch. Mô tả cũ còn ghi áo khác thì người viết prompt theo NGOẠI HÌNH CỐ ĐỊNH.
- Nhập zip xong, bước 2 tự cho AI kiểm ảnh mới: so với mô tả, câu chuyện, và mọi ảnh của cùng nhân vật. Ảnh sai hiện ngay, nút viết lại prompt có kèm lỗi.

## 1. Vị trí trong luồng

1. **Phân cảnh** chỉ chia cảnh: lời đọc, nhân vật, `visualDescription`, nhạc nền, ghi chú `[ẢNH THẬT]`. Không shot, không ảnh.
2. **Tạo prompt cảnh X–Y** (một nút):
   - lần đầu đọc lướt cả bản phân cảnh để lập **bảng dùng chung** (`script.planReuse`, lưu trên phiên bản);
   - lên shot + ảnh theo cụm 4 cảnh (`script.planShots`), mỗi cụm thấy "ảnh đã có" của cụm trước;
   - code kiểm sprite vẽ cả bối cảnh → gọi lại riêng cảnh đó;
   - kế hoạch dựng cho cụm → viết prompt từng ảnh.

## 2. Vẽ sẵn nhân vật vào nền hay tách rời — theo TỪNG SHOT

Luật nằm ở MỘT chỗ: `DIRECTOR_RULE` + `ASSET_LAYER_RULE` trong `server/modules/script/schema.ts` (đã gộp 19/11/2026 từ ~34k xuống ~15k ký tự: bản vá chồng vá làm model chọn nhầm luật và còn mâu thuẫn). Bảng quyết định — hỏi lần lượt cho mỗi shot, câu nào đúng trước dùng câu đó:

| # | Shot | Làm |
|---|---|---|
| 1 | không ai/vật diễn (thiết lập, nối, chuyển, đẩy máy) | MỘT `scene` tĩnh |
| 2 | nhân vật **có chuyển động** (nói, phản ứng, cử chỉ, cầm đồ) — kể cả ngồi ghế/sofa/sau bàn (ghế, sofa, bàn thuộc sprite) — trên nền trơn/giấy/màu phẳng/đồ hoạ, hoặc đứng tự do ở tiền cảnh | **tách**: nền (hay `Nền màu`) + **sprite** theo quy tắc sprite của skill ảnh (cách mặc định của video mẫu) |
| 3 | cận/trung cận (ngực/vai trở lên) cắt ĐÚNG mép dưới khung, nền bối cảnh xoá phông không người | **tách**: nền xoá phông riêng + sprite cắt ở mép khung |
| 4 | đồ vật cứng trên mặt phẳng nhìn từ trên xuống (điện thoại trên chăn) | **tách**: nền không có vật + sprite/cutout vật |
| 5 | **vẽ sẵn chỉ khi nhân vật không cử động** (ngủ say, đứng im) **hoặc tách lớp sẽ lộ** (trong chăn, xe, bồn tắm, giữa đám đông, qua vai) — **và người ngồi/nằm trên ghế, sofa, giường có sẵn trong nền phòng (toàn/trung cảnh, nhất là cả nhóm)**: vẽ sẵn cả nhóm, không ghép sprite lên đệm của nền (V4 cảnh 6/10: mẹ ngồi sai chỗ, chân lơ lửng, nhìn "dán"); phản ứng từng người = cắt sang shot cận | scene trọn khung; không chừa chỗ trống nếu không có mục ghép đè; nhân vật diễn mà không tách an toàn → các tư thế chính vẽ sẵn nối bằng cắt |

- Đổi tư thế LỚN hoặc đổi chỗ chạm với đồ mềm (ngủ → ngồi dậy khỏi chăn, lún sofa, bước xuống nước) **không diễn bằng sprite**: cắt sang shot khác (cận đồ vật, cắt nhảy) rồi cho nhân vật đã ở tư thế mới, vẽ sẵn. Ví dụ cảnh 1 video gốc: toàn cảnh người ngủ (vẽ sẵn) → điện thoại trên chăn (nền chăn + sprite điện thoại) → cận màn hình → vừa ngồi dậy khoanh chân giữa giường (vẽ sẵn) → cận mặt (nền phòng xoá phông + sprite cận mặt). Nền giấy trơn dùng lại nguyên mô tả cho hàng chục shot.
- Trước khi tách bất kỳ chủ thể nào, bốn điểm kiểm: (a) chỗ chạm cứng, thấy rõ; (b) không gì của nền phải che chủ thể (cutout luôn đè lên nền); (c) cùng góc, phối cảnh, ánh sáng, nêu cỡ so với một vật trong nền; (d) nền cùng trạng thái với chủ thể ở mọi khung sprite. Không đạt → vẽ chủ thể vào nền.
- **Mỗi vật vẽ đúng MỘT lần trong shot** (V25 26/11/2026: micro ở nền VÀ trong sprite người dẫn → hai micro): ở nền hoặc ở một lớp, không cả hai. Sprite người ngồi sau bàn vẽ kèm mép bàn/micro thì nền của shot đó để trống chỗ người ngồi, không bàn, không micro; muốn bàn ở nền thì sprite không vẽ bàn và được đặt sát mép bàn nền.
- **Giữ chỗ ngồi/đứng** (V25 26/11/2026: bà mẹ và Linh đổi chỗ trên sofa giữa hai ảnh rồi đổi lại): một nơi xuất hiện lại thì mỗi người giữ đúng chỗ, cùng thứ tự trái → phải như ảnh đầu tiên của nơi đó, trừ khi lời kể nói họ đổi chỗ. Mô tả ảnh nhiều người ghi rõ thứ tự ("trên sofa từ trái sang phải: Linh, ông bố, bà mẹ"). Chỉ là luật viết prompt để phòng: người dùng coi ngồi sai chỗ là lỗi nhẹ, không kiểm ảnh, không bắt vẽ lại.
- **Nền sau item minh hoạ tối giản** (V25 26/11/2026): shot có icon/đồ vật minh hoạ/bong bóng/chữ khoá hiện lên thì nền là mảng phẳng, ít đồ, chi tiết thấp, màu dịu, vùng item để trống. Nền thiết lập nơi chốn (không item) vẫn đủ chi tiết kể chuyện.
- Một hành động liền = một nền, một góc máy; các nhịp là sprite nối nhau (`Nhịp k/n`), khung đầu nhịp sau = khung cuối nhịp trước.
- Khung hình điện ảnh (góc có chủ đích, tiền cảnh lớn, ánh sáng có hướng, chi tiết kể chuyện, nền xoá phông vẫn có 2–3 mảng nhận ra) và nền màu trơn ("Nền màu: …", không tạo ảnh) nằm trong cùng bộ luật. Nền màu trơn chỉ cho thẻ toàn chữ; shot có hình đứng trên nền giấy có vân của video hoặc nền của cảnh (27/11/2026: ba hình gạch chéo trên màu be trơn "thiếu bg"; bộ dựng tự thay bằng nền giấy, không có thì báo `VIS_FLAT_BACKDROP_WITH_ITEMS`). Tay nhìn từ góc người cầm (POV, qua vai): tay phải vào từ mép dưới-phải.
- Mẫu đã duyệt: video gốc "Nếu lịch sử tình dục…" v1, cảnh 1–8.

### Ngôn ngữ dựng phim khi lên shot (19/11/2026)

Lỗi gốc (cảnh 1 video V2): bản phân cảnh viết "nằm dưới chăn rồi chống tay ngồi dậy, với điện thoại" — nhảy thẳng từ ngủ sang ngồi dậy, không thấy tác nhân và không có cú nối, nên lên shot ra hai ảnh tĩnh nối nhau như slideshow (người dùng: "chưa điện ảnh tí nào"). Trình tự đúng: **người ngủ (điện thoại đã nằm trên tủ ở shot rộng) → lia/đẩy máy tới điện thoại rung, sáng thông báo, tiếng ting → người vừa thức dậy cầm điện thoại xem**. Luật nằm ở hai chỗ nơi lỗi sinh ra: `analyze.ts` (visualDescription viết thành nhịp phim: trạng thái cũ → tác nhân được cho thấy → phản ứng) và `DIRECTOR_RULE` ("DỰNG LIÊN TỤC NHƯ PHIM" + "NGÔN NGỮ DỰNG PHIM").

Ý lấy từ repo MIT [DirectorSKILL](https://github.com/wuwangzhang1216/DirectorSKILL) (`references/cinematic-language.md`, `editing-and-assembly.md`), viết lại cho ảnh tĩnh: mỗi shot một chức năng gọi tên được; mỗi cú cắt một động cơ (hành động, ánh nhìn, tiếng động, ý, hết nội dung, va chạm, đối lập); tác nhân gài ở shot rộng trước rồi mới chèn cận; cỡ cảnh nhảy ≥ 2 bậc là chủ ý, còn lại nhích 1 bậc hoặc đổi góc ≥ 30°; chèn 0,8–1,5s, giữ phản ứng 2–2,5s, một shot thở sau cú sốc, nhịp dồn dập co ~0,7 lần; chuyển động qua cú cắt giữ hướng màn hình; mỗi shot một cú máy chính. Không chép nguyên văn; tránh dùng thẳng các "director style" của repo (chúng mô tả phương pháp, không phải shot cụ thể để sao chép).

Lỗi gốc 19/11/2026: văn bản skill ảnh bị cắt ở 1500 ký tự (`VISUAL_STYLE_CHARS`) trước khi vào bước lên shot, mà quy tắc sprite của skill nằm từ ký tự ~1900 — bước lên shot không bao giờ thấy nó nên vẽ sẵn tĩnh cả bố mẹ trên sofa. Giờ truyền cả văn bản skill (≤ 8000 ký tự).

### Vị trí bằng số: `box` (19/11/2026)

Bộ dựng KHÔNG đọc vị trí và cỡ từ câu chữ nữa: câu kiểu "mép trên nắp…" từng bị hiểu là "mép trên khung", còn "~68% bề ngang" (một vị trí) bị hiểu thành cỡ. Kết quả là laptop lơ lửng, người dẫn nhảy cỡ ×1,7, điện thoại cao 97% khung.
- Mỗi cutout, sprite và chữ editor có `box` = {left, top, width, height}: phần của khung, từ 0 đến 1, tính từ góc trên-trái.
- Ảnh được đặt vừa trong box, sát ĐÁY box, căn giữa theo bề ngang. Vì thế đáy box là chỗ chủ thể tựa: mặt bàn, sàn. Người cắt ở đáy khung thì đáy box = 1.
- Nền và âm thanh có box toàn số 0. `placement` vẫn là câu văn, dùng cho prompt ảnh (góc, phối cảnh, hướng).
- Ràng buộc:
  - giữ trong vùng an toàn 6%;
  - chữ và vật nhỏ có đáy ≤ 0,8 (trên dải phụ đề);
  - CÙNG nhân vật hay vật trên CÙNG nền ở các shot liền nhau giữ cùng box;
  - vật cầm hay đặt nằm đúng ở tay hoặc mặt đỡ;
  - cận mặt cao ≥ 0,6 khung, đáy = 1.
- Code:
  - luật nằm ở `KHUNG TRÊN MÀN HÌNH` (`ASSET_LAYER_RULE`, `server/modules/script/schema.ts`);
  - đặt ảnh bằng `placementFromBox` / `restOn` (`edit-plan/layout.ts`);
  - lớp có box được ghim, không bị `avoidOverlap` đẩy đi, vì vật cầm tay đè lên người là có chủ ý.
- Kế hoạch lên shot trước ngày này không có box. Bước 3 báo `PLAN_NO_BOX` cho những cảnh đó: lên shot lại cảnh đó.

### Shot nối khung (19/11/2026)

Shot KHÔNG có nền riêng là shot tiếp tục khung trước, vì máy chỉ đẩy hoặc lia trong cùng ảnh.
- Mọi lớp đang có trên màn hình được giữ nguyên chỗ. Shot chỉ ghi các lớp MỚI hiện ra.
- Nhân vật mới của shot thay nhân vật cũ (tư thế kế tiếp).
- Sprite nói hoặc idle tiếp tục chạy; sprite hành động một lần thì giữ khung cuối.


### Lỗi hay gặp khi ChatGPT vẽ → luật đã chặn

| Lỗi (nguồn) | Chặn ở đâu |
|---|---|
| Đồ vật nằm trên tủ/bàn vẽ dựng đứng, không thu ngắn theo phối cảnh (v5, p5) | gói ChatGPT (mục 7 + bước tự kiểm 10) và prompt ảnh ("lying flat… foreshortened") |
| Tay nhìn từ góc người cầm vào sai bên (v5, p7) | gói ChatGPT + prompt ảnh: tay phải vào từ mép dưới-phải |
| Đốm màu, viền sáng ở vùng trong suốt (v4 p8, v5) | gói ChatGPT: PNG trong suốt phải sạch + tự kiểm |
| Nền để ghép bị vẽ luôn người/tay/điện thoại (v3 p7) | prompt ảnh "mô tả tài nguyên thắng bối cảnh shot" + danh sách lớp ghép đè gửi kèm |
| Nhân vật nằm/ngồi trong chăn ghép bằng sprite ở khung không phải cận (v4 p8) | luật "Ghép không lộ" + code kiểm và gọi lại cảnh |
| Khung cận đặt lên nền trung cảnh nét căng (v5 shot 6) | luật khung cận có nền xoá phông riêng + code kiểm |
| Sprite quá dày so với thời lượng shot (v4: 12 khung/1 giây) | code kiểm (> ~8 khung mỗi 1,5 giây) |
| Đồ dùng cá nhân sai hoạt động hoặc mất giữa các shot (v4/v5: kính ngủ, kính trên tủ biến mất) | luật "đồ dùng cá nhân theo hoạt động và nhất quán qua các shot" (chưa có code kiểm) |
| Ảnh vẽ sẵn cả cảnh nhưng prompt "chừa chỗ ghép lớp sau" → điện thoại và hành động với biến mất (v6 p3) | prompt ảnh: chỉ chừa chỗ khi có mục "sẽ ghép đè"; không thì vẽ đủ |
| Kế hoạch ghi tay phải với tủ nằm bên trái người (v6 shot 3) | luật "trái/phải theo giải phẫu" ở bước lên shot |
| "Bật ngồi dậy" vẽ thành tựa nằm vào gối (v6 p3) | luật "tư thế khớp động từ" ở bước lên shot và prompt ảnh |
| Nền màu trơn bị tạo ảnh (v5 p1) | `solidBackdropColor` nhận "Nền màu: …" mọi dạng |
| Nền xoá phông cho cận cảnh có mặt bàn ở nửa dưới → sprite đè lên thành người đứng TRƯỚC bàn (19/11 p7) | luật (e): nền chỉ có thứ sau lưng chủ thể; bàn trước người = cutout riêng |
| POV từ chỗ ngồi vẫn thấy chiếc ghế trống và bức tường của góc chính (19/11 p17) | luật (e): POV/góc ngược nhìn ra phía đối diện, không chép mô tả cả căn phòng |
| Chibi ra "bóng nhựa" 3D, không giống skill dù skill kèm đủ ảnh mẫu (21/11, V3 cảnh 1–5) | Prompt tự viết bằng ngôn ngữ ảnh chụp: "soft bokeh halo", "shallow depth of field", "golden highlights/sheen", "reflection on the glass", "glow", "gradient" — 17/24 prompt; gốc là lời dặn "nguồn sáng và vệt sáng", "bóng mềm bán trong suốt" và mô tả shot ("phản chiếu kính", "ánh màn hình hắt lên mặt") | Mục NGÔN NGỮ PHẲNG trong `asset.imagePrompt`: ánh sáng = tông màu phẳng, xoá phông = nền đơn giản hoá, kính/màn hình = mặt phẳng một màu, bóng = vệt tối phẳng. Tự kiểm: prompt còn từ ảnh chụp/3D (`PHOTO_WORDS`) thì viết lại một lần. Gói ChatGPT dặn không thêm bóng bẩy/3D và nhìn lại ảnh mẫu trước mỗi ảnh |
| Prompt của bố/mẹ lẫn ngoại hình của con; lưới ghi 12 ô mà sprite có 8 khung; thiếu câu phong cách (22/11, V3) | (1) Khớp tên nhân vật bằng `includes`: "Bố của Linh" chứa "Linh" nên khoá luôn ngoại hình Linh vào prompt của bố. (2) Câu lưới sprite mặc định 4×3 khi mô tả chỉ ghi "8 khung" (không ghi "(4×2)"). (3) Script/đường tạo prompt ngoài giao diện bỏ qua skill mà giao diện tự chọn (video → thể loại → lựa chọn gần nhất của người dùng) nên không có đoạn STYLE CHUNG; câu "Characters drawn with the same simplified proportions…" do AI tự viết nên có prompt thiếu | `namedIn` (`shared/prompt-lock.ts`): tên dài khớp trước và bị loại khỏi chữ khi xét tên ngắn; dùng ở hộp tạo prompt và mọi script. `spriteHeaderOf` lấy lưới từ số khung (`gridForFrames`: 8→4×2, 12→4×3, 16→4×4). Skill của video lấy bằng `graphicsSkillOf` (server), không tự chọn. `FIGURE_LINE` do code ghép sau ngoại hình cố định (bản AI viết bị bỏ) |
| Cùng một nhân vật mỗi lần tạo ra một kiểu: lúc bóng nhựa, lúc đúng skill (21/11, V3) | Mỗi prompt do AI viết lại từ đầu: câu phong cách chỉ có ở 5/10 prompt sprite, ngoại hình Tùng được tả lại khác nhau mỗi lần ("short neat black hair combed to one side, white long-sleeved dress shirt tucked…" / "plain white long-sleeve dress shirt"), 5 kiểu mở đầu khác nhau, thêm chi tiết tự bịa | Phần giữ nguyên do **code ghép sẵn** ở đầu mọi prompt (`shared/prompt-lock.ts`): đoạn "STYLE CHUNG" của skill nguyên văn (`styleAnchorOf`), ngoại hình cố định của từng nhân vật/vật lấy nguyên văn từ danh sách nhân vật (`lockedCharacters`, qua `plainLook`), câu lưới sprite dựng từ số khung (`spriteHeaderOf`). AI chỉ viết phần thay đổi: tư thế, hành động, biểu cảm, vị trí, bối cảnh, bảng khung |
| Sprite vẽ kèm MẨU bàn (mép bàn gỗ + micro) trong từng ô, nền cũng có bàn và micro → ghép vào thành tấm ván ngắn cụt hai đầu, phẳng, lơ lửng, chồng lên bàn của nền; tay đặt trên tấm ván (V4 cảnh 12–17, 26/2, 25/11/2026) | Luật (f) "mỗi đồ vật chỉ ở một lớp, sprite không mang mẩu đồ đạc" (`ASSET_LAYER_RULE`): người ngồi sau bàn thì bàn + đồ đứng yên trên bàn ở NỀN, đủ bề ngang; sprite chỉ vẽ người, thân cắt ở mép xa mặt bàn, tay trên mặt bàn VÔ HÌNH, "không vẽ bàn, không vẽ micro". Món trọn vẹn nhỏ (ghế toàn thân) được đi cùng sprite nhưng khi đó nền không có nó. Code kiểm `furnitureFaults` (`script/furniture-check.ts`: `part`, `carried`, `seatedOn`) gọi lại cảnh lỗi khi lên shot và hiện lý do rõ ở bước 3; prompt nền vẽ đủ bàn, không vẽ món trọn vẹn mà sprite mang theo |
| Qua vai: nền vẽ sẵn lưng người cầm điện thoại, còn tay + điện thoại của chính người đó là sprite riêng vào từ mép dưới → đôi tay to lơ lửng giữa khung, không nối với vai; điện thoại "dưới mép bàn" lại nổi lên trên bàn (V4 cảnh 25/2, 28/1–2, 25/11/2026) | Luật (g) "tay thuộc về người" (`ASSET_LAYER_RULE`): người vẽ sẵn trong nền thì tay và đồ đang cầm vẽ vào nền; muốn tay cử động thì POV thật (nền không có lưng người); màn hình cần đọc → shot cận riêng. Code kiểm `detachedHandsFaults` (`script/hands-check.ts`) gọi lại cảnh khi lên shot và hiện "Tay rời người" ở bước 3. Kiểm ảnh từng tấm không bắt được lỗi ghép kiểu này |
| Cùng một mâm cơm/căn phòng vẽ lại mỗi góc một kiểu; "miếng thịt khổng lồ" làm to luôn cả bát (góp ý 20/11) | `sets` + ảnh gốc trong gói + kích thước tương quan (§7 "Cùng bộ…") |

### Ảnh thật hay ảnh AI — bảng quyết định (21/11/2026)

Nguyên tắc người dùng đặt: **nhân vật luôn do AI tạo, xen kẽ đời thực**. Bước lên shot hỏi lần lượt cho từng tài nguyên (`ASSET_LAYER_RULE`, mục "ẢNH THẬT HAY ẢNH AI"); câu nào đúng trước dùng câu đó:

| # | Thứ gì | Dùng | Ghi chú |
|---|---|---|---|
| 1 | Nhân vật (người dẫn, mọi người, con vật có biểu cảm/chuyển động) | **AI** (sprite theo skill) | luôn luôn |
| 2 | Cần chữ, nhãn, biển hiệu, màn hình/giao diện, logo, thông báo, hay thứ phải vẽ thêm vào ảnh; ký hiệu và hiệu ứng (dấu X, mũi tên, bong bóng, emoji, mây mưa); thẻ, tiêu đề; thứ không có ngoài đời | **AI** | ảnh chụp không vẽ thêm vào được (`needsDrawnContent`) |
| 3 | Cái có thật được nêu đích danh, chính nó là bằng chứng (người thật, sự kiện, thương hiệu, sản phẩm, địa danh, trang báo) | **Ảnh thật** `Ảnh thật: …` | luật ẢNH THẬT (ảnh in) |
| 4 | **Vật thật bất kỳ** mà hình dạng thật quyết định, không cần chữ, không phải nhân vật, **và NỔI BẬT: nhân vật dùng hoặc tác động tới nó, hoặc nó là tâm điểm của shot** (đồ chỉ là phông của nơi chốn thì nằm trong ảnh nền, không tách riêng) — không giới hạn loại; phương tiện (xe máy, ô tô, xe đạp, thuyền, máy bay…) chỉ là một nhóm, cùng nhóm: máy giặt, tủ lạnh, piano, nội thất, máy móc, công trình | **PNG ảnh thật tách nền, ghép vào sprite** | luôn luôn; không tạo ảnh AI của vật, không vẽ vật vào sprite |
| 5 | Đồ vật nhỏ thật không cần chữ (tiền, ly, điện thoại, sổ, món ăn) — "Item: …" | AI hoặc **ảnh thật PNG** | theo công tắc + % "Item ảnh thật" |
| 6 | Nền nơi chốn toàn/trung cảnh, không người, không chữ | AI hoặc **ảnh thật** | theo công tắc + % "Nền ảnh thật"; cận cảnh xoá phông, nền vẽ sẵn người, nền có chữ: AI |
| 7 | Còn lại (minh hoạ chung, hình khối, biểu tượng không chữ) | **AI** | |

**Xe và người trên xe (mục 4):** xe là tài nguyên riêng `Ảnh thật (tách nền): xe máy, nhìn nghiêng trái` (ghi đúng góc, vì app tìm PNG đúng góc đó), layer cutout, **liệt kê TRƯỚC sprite** (lớp dưới). Sprite người chỉ vẽ dáng ngồi trên yên VÔ HÌNH ("ngồi dạng chân, hai tay nắm tay lái vô hình, không vẽ xe") và prompt ghi "no vehicle drawn". Dàn khung (`place-layers`): box người đè lên box xe, hông người ở yên, chân che phần trên xe, bánh lộ ra, người quay về phía đầu xe. Tự kiểm khi lên shot: ảnh AI vẽ phương tiện/đồ vật lớn (`drawsLargeObject`) thì cảnh đó bị yêu cầu lên shot lại. Xe máy là **vật lớn**, không phải "Item:" nên công tắc item không đụng tới; nó luôn là ảnh thật.

### Nền ảnh thật (tuỳ chọn, 21/11/2026)

Công tắc theo từng video ("Nền ảnh thật (~50%)", Bước 2, cột `videos.real_backgrounds`): khoảng nửa số nền là ảnh chụp thật, tìm tự động hoặc nhập hàng loạt, nhân vật vẫn là sprite chibi ghép lên. Lý do: GPT vẽ nền hay bóng nhựa và mỗi góc một kiểu; ảnh thật cũng tiết kiệm lượt tạo ảnh.

- **Quy tắc gốc (người dùng 22/11/2026): nơi nào cần giống nhau thì AI vẽ, nơi nào chỉ xuất hiện một lần thì mới dùng ảnh thật.** Hai ảnh thật của cùng một phòng không bao giờ khớp nhau (V3: phòng khách dùng hai ảnh thật khác nhau, một cái dính logo của bên khác). Vì vậy một nơi là **nơi dùng chung** — luôn do AI vẽ một lần rồi dùng lại — khi nó nằm trong bảng dùng chung (`VisualPlan.locations`: nơi quay lại ở ≥ 2 cảnh), hoặc xuất hiện ở ≥ 2 cảnh, hoặc có ≥ 2 nền khác nhau (hai góc) ở dạng toàn/trung cảnh (`sharedPlaces`, `shared/real-backgrounds.ts`). Nền cận xoá phông của cùng nơi không tính là "nơi lặp lại". Nơi nào hết là nơi dùng chung (vì sau đó nó quay lại ở cảnh khác) thì tự trở về vẽ và ảnh thật đã chọn bị xoá khi áp lại công tắc.
- **Chỉ nền hợp được đổi** (`eligibleBackground`): nền `scene` của MỘT NƠI chỉ xuất hiện một lần (có tên trong `sets`, không phải nơi dùng chung), shot cỡ toàn/trung cảnh, không phải POV/từ trên xuống, không phải màn hình/thẻ/icon, và **không có người vẽ sẵn** (có sprite đè lên, hoặc mô tả ghi "không người"). Cận cảnh xoá phông, nền vẽ sẵn người, màn hình app, thẻ giấy vẫn vẽ. Tên nơi chứa tên nhân vật ("nhà Linh") không phải người vẽ vào. Tỉ lệ ảnh thật vì thế thường thấp hơn mục tiêu; đó là chủ ý.
- **Cách đổi:** mô tả thành `Ảnh thật (nền): <nơi>, góc máy: <góc>` (`isRealBackground`); mô tả vẽ cũ giữ ở `drawnDescription`; id, shot, sets, layer giữ nguyên. Vì mô tả bắt đầu "Ảnh thật" nên tự bị loại khỏi prompt ChatGPT. `keepAssetIds` so khoá theo `drawnDescription` để lên shot lại vẫn giữ ảnh đã chọn. Tắt công tắc thì mô tả vẽ trở lại và ảnh thật đã chọn bị xoá.
- **Lên shot phải biết công tắc:** khi bật, `script.planShots` nhận `REAL_BACKGROUND_PLAN_RULE`: nền toàn/trung cảnh là nơi chốn KHÔNG NGƯỜI, mọi người là sprite ghép lên, không nhắc tên nhân vật trong mô tả nền. Lỗi gốc: bộ lên shot vẽ sẵn Tùng, bố, mẹ vào nền toàn cảnh nên 0 nền đổi được. Cảnh đã lên shot trước khi bật phải lên shot lại.
- **Tìm tự động** (`assets/real-background-finder.ts`, `POST /api/assets/real-background/find`): hỏi nguồn Claude tìm web "ảnh ngang ~16:9, không người, không watermark", tải tối đa ~8 ứng viên mỗi từ khoá, chuẩn hoá bằng ffmpeg (tự xoay theo EXIF, tối đa 2560 px, ghi JPEG), **nhận ứng viên ĐẦU TIÊN rộng từ 1280 px, đúng tỉ lệ khung** (`acceptsBackgroundPhoto`, `badCoverFit`) **và sạch**: AI nhìn ảnh (`asset.checkBackgroundPhoto`) và loại ảnh có logo/tên hãng, watermark, chữ chồng lên, người nhìn rõ, ảnh ghép, tranh vẽ, hoặc không phải nơi cần; không chắc về logo thì coi là có. Không có ảnh nào đạt thì nói lý do, không chọn đại. Không kiểm bản quyền. Ảnh nhập tay không qua bước kiểm này.
- **Bộ dựng:** nền ảnh thật phủ kín khung như mọi nền (không phải ảnh in): `isPrintPhoto` luôn false cho nền, hết `AST_STYLE_MISMATCH` giả; bỏ các đoán "sàn/giấy trơn" (`floorLine`) dành cho bản vẽ phẳng; chân người đặt theo `box` do Claude nhìn ảnh nền; chẩn đoán `BG_REAL_SHARE`, `BG_REAL_FEW`, `BG_PHOTO_SHAPE`; ảnh chụp ra CapCut là JPEG.
- **Tỉ lệ chỉnh được** (`videos.real_background_percent`, mặc định 50): ô "Tỉ lệ ảnh thật" cạnh công tắc; đổi thì áp lại ngay, hạ tỉ lệ thì bớt nơi (nơi chưa tìm được ảnh bớt trước). Đổi theo nơi nên kết quả gần mục tiêu, không khớp từng %.
- **Chữ hay thứ cần vẽ vào ảnh thì dùng ảnh AI** (người dùng 21/11): mô tả có chữ trong ngoặc ('…'), nhãn, biển hiệu, thông báo, màn hình, giao diện, logo… (`needsDrawnContent`) thì KHÔNG đổi thành ảnh thật, vì ảnh chụp không vẽ thêm chữ vào được.
- **So tên nơi theo phần không ngoặc:** bảng nơi được lập lại khi lên shot lại với phần ngoặc khác ("(đèn vàng ấm)" thay "(chiều tối, đèn vàng)") còn `sets` của nền cũ giữ tên cũ; so nguyên chuỗi thì 0 nơi khớp (lỗi thật ở V3).
- **Chưa có:** bóng chạm đất và khớp màu giữa sprite và ảnh thật (người có thể trông lơ lửng); ảnh nhập tay chưa được chuẩn hoá EXIF.

### Item ảnh thật (PNG xoá nền, 21/11/2026)

Công tắc và tỉ lệ riêng (`videos.real_items`, `real_item_percent`) cho các item nhỏ ("Item: …"). Chỉ đồ vật thật có hình dạng rõ (xấp tiền, ly, điện thoại, món ăn, sách…); ký hiệu/hiệu ứng (dấu X, mũi tên, bong bóng, emoji, đám mây) và item có chữ/nhãn vẽ vào vẫn là ảnh AI (`eligibleItem`, `shared/real-items.ts`).
- **Đổi:** mô tả thành `Ảnh thật (tách nền): <vật>` (`isRealPhotoItem`, bộ dựng đã đặt như một item), mô tả vẽ giữ ở `drawnDescription`. Chọn theo từng item, trải đều theo băm khoá mô tả, giữ qua các lần lên shot (`VisualPlan.realItems`); item đã có ảnh vẽ được chọn thì không đổi; hạ % thì bớt.
- **Tìm tự động** (`assets/real-item-finder.ts`, `POST /api/assets/real-item/find`): tìm "PNG nền trong suốt", ưu tiên link .png/.webp, **chỉ nhận ảnh có nền trong suốt THẬT** (bốn góc trong suốt, ≥ 8% trong suốt, vật thể ≥ 3%, cạnh dài ≥ 400px) rồi cắt sát vật thể; một "PNG" thật ra là hộp trắng bị từ chối (`acceptsItemPng`).

## 3. Sprite sheet

- Luôn là **cutout**: chỉ chủ thể chuyển động trên nền trong suốt, KHÔNG BAO GIỜ vẽ bối cảnh trong từng khung.
- Một tấm = **một nhịp chuyển động liền** (các khung đổi dần, không nhảy cóc). Đổi tư thế lớn = nhiều nhịp; ghi đúng "Nhịp k/n".
- Lưới ghi trong mô tả ("Sprite sheet 12 khung (4×3)"): mặc định 12 khung 4×3; 8 khung 4×2 cho cử động nhỏ; 16 khung 4×4 cho động tác phức tạp. Bộ dựng đọc lưới từ mô tả, thiếu thì dò khe trong suốt.
- Mỗi 8 khung cần ≥ ~1,5 giây; shot 1–2 giây chỉ đủ một cử động nhỏ.
- Nhân vật diễn/nói không bao giờ chỉ là ảnh tĩnh (ở phong cách vẽ/hoạt hình); sprite "nói" đổi cả đầu–vai–tay, không chỉ mắt/miệng.
  - Nhưng phải đổi **DẦN TỪNG KHUNG** (chốt 20/11/2026, sau bản v2 "giật lag"): hai khung liền nhau chỉ lệch rất ít (đầu nghiêng hay gật vài độ, tay nhích ít); khung cuối nối được về khung đầu.
  - Tóc, kính, áo và cỡ người giữ y hệt ở mọi ô.
  - Không vẽ mỗi ô một tư thế. Ô nghiêng trái, ô nghiêng phải, ô nhắm mắt xen kẽ thì phát lên như lật sổ nháp.
  - Bộ dựng đo độ đổi viền giữa hai khung liền nhau (`frameStep`) và báo `AST_POSE_JUMPS` khi trung vị vượt 5%.
  - Sprite lặp chỉ lặp các khung giữ dáng (đổi viền ≤ 4% so với khung đầu). Không đủ khung như vậy thì phát một lượt chậm, không lặp qua lại. Ảnh thật/3D: mỗi tư thế một ảnh tĩnh + chuyển động máy, không sprite khẩu hình.
- **Kích thước**: code chưa ấn định pixel — ChatGPT thường trả 1536×1024, chia 4×3 thì mỗi khung ~384×341 px; nhân vật trung cảnh (~75% khung 1080p) bị phóng ~2,4× → dễ mờ. (Đề xuất đang chờ duyệt: nhân vật to → tối đa 8 khung 4×2, ô dọc ~384×512.)
- Bộ dựng: chia đều theo lưới → cắt sát phần đã vẽ mỗi khung → căn theo thân để không trôi (nhân vật cắt ngang thì mép cắt dính đáy khung) → cảnh báo khi < 4 hình khác nhau.
- Phát (mặc định 125 ms/khung): **lặp** (nói, thở, chớp mắt; miệng chỉ động khi có giọng, nghỉ thì về khung 1); **một lần** (hành động, chạy trong ~70% shot, khung đầu/cuối giữ lâu hơn, đứng ở khung cuối); **vừa nói vừa làm** (trải một lượt suốt shot, ≤ 250 ms/khung).

## 4. Gom item lẻ vào một ảnh

- Đồ vật/icon **tĩnh, hiện nhỏ** (≤ ~1/3 khung: icon, biểu tượng, đạo cụ trên bàn, vật cầm tay ở toàn cảnh) → mô tả bắt đầu bằng **`Item:`**.
- Gói ChatGPT vẽ các item chung một **ảnh lưới** (≤ 12 ô, tên file `p12-p13-p14.png`); nhập về app tự cắt ra từng item.
- Vật hiện to (hero, cận cần nét), sprite, ảnh thật, nhân vật → ảnh riêng.

## 5. Tái sử dụng (đỡ lượt tạo ảnh) và giới hạn chống lặp

- Bảng dùng chung: mỗi nơi chốn = nền không người, 2–3 góc máy, các cảnh dùng; sprite lặp được (nói, chớp mắt, nhìn điện thoại) của cùng nhân vật, cùng tư thế, cùng góc.
- **Mô tả nơi chốn trong bảng dùng chung chỉ là phần cố định** (kiến trúc, đồ đạc, ánh sáng, thời điểm). Trạng thái thay đổi theo shot (chăn phẳng/nhàu, người nằm/ngồi, đồ đang cầm) mỗi shot tự ghi thêm. Lỗi v4 18/11: bảng ghi "chăn trải phẳng… để trống" nên nền qua vai mất phần đùi dưới chăn. Lên shot lại thì lập lại bảng.
- **Code tự kiểm và gọi lại cảnh lỗi** khi: sprite vẽ cả bối cảnh; nhân vật trong chăn/sofa/bồn tắm được ghép bằng cutout ở khung không phải cận; sprite dày quá thời lượng shot (> ~8 khung mỗi 1,5 giây).
- **Mỗi góc máy là một ảnh riêng**: mô tả = mô tả nơi + ", góc máy: <góc>"; cùng nơi cùng góc thì chép đúng chuỗi đó; hai góc khác không trùng mô tả.
- Đồ cầm tay đổi theo cảnh → cutout riêng, để sprite dùng lại được.
- **Vật đi theo người chỉ vẽ ở một chỗ** (27/11/2026: phòng podcast dùng chung vẽ micro trên bàn, sprite người dẫn lại vẽ micro trước ngực → mỗi shot hai micro): micro, tai nghe, laptop mà sprite người dẫn vẽ kèm thì nền dùng chung của người dẫn KHÔNG vẽ (ghi "bàn trống, không micro"). Bộ dựng báo `AST_DUP_PROP` khi mô tả nền và mô tả lớp cùng có một vật như vậy.
- Giới hạn: không cùng ảnh cho hai shot liền nhau; một góc của một nơi ≤ 3–4 cảnh liền; một sprite ≤ ~4 lần cả video; cảnh mở đầu, cao trào, câu chốt có hình riêng.

## 6. Ảnh thật — hai kiểu, có điều kiện

- Kịch bản ghi `[ẢNH THẬT: cái cần tìm — vì sao]` (bằng chứng: người thật nêu tên, tin tức có thật, ảnh chụp bài báo, địa danh cụ thể) hoặc `[ẢNH THẬT (tách nền): đồ vật — vì sao]` (đồ vật cần thấy cái thật: tờ tiền đúng mệnh giá, sản phẩm/bao bì, món ăn, thuốc, giấy tờ, dụng cụ cụ thể). Minh hoạ chung chung không ghi.
- *Ảnh in* (`Ảnh thật: …`): **mọi thể loại**, khi chính cái thật là bằng chứng (người thật nêu tên, sự kiện/tin tức thật, trang báo/web, thương hiệu/sản phẩm/địa danh thật) — kể cả khi kịch bản KHÔNG ghi dấu (sửa 19/11/2026: luật cũ "thể loại khác chỉ khi kịch bản ghi" làm video hài không bao giờ có ảnh thật dù nhắc tới thứ có thật). Thể loại chỉ đổi mức độ (tài liệu/tin tức nhiều; hài, kể chuyện ít); nhân vật và tình huống tưởng tượng vẫn vẽ. Bước phân cảnh tự thêm dòng `[ẢNH THẬT: …]` vào visualDescription, bước lên shot biến nó thành tài nguyên. Đặt như tấm ảnh in: viền, nghiêng nhẹ (−3°…3°), rộng ≥ 40% khung, không phủ kín khung.
- *Vật thật tách nền* (`Ảnh thật (tách nền): …`): mọi thể loại; tìm PNG nền trong suốt; đặt như một item, là hero của shot. Còn nền → bộ dựng tạm hiện như ảnh in và cảnh báo `realItemOpaque`.
- Cả hai: tìm, không tạo bằng AI; ≤ 1 vật thật mỗi shot; một vật đã thật thì cả video thật; không watermark; đồ vật chung chung, icon, thứ có mặt/biểu cảm vẫn tạo theo phong cách video.

## 7. Phong cách và viết prompt ảnh

- Một ngôn ngữ hình theo **phong cách hình của video** (skill ảnh: riêng của video → của thể loại → lần chọn trước); không ảnh stock trừ khi phong cách là ảnh thật/tả thực; item cùng loại cùng nét, viền, bóng, độ bão hoà.
- Mô tả tài nguyên chỉ nói NỘI DUNG, không ghi phong cách. Prompt cho gói ChatGPT không ghi từ phong cách (skill đính kèm quyết định).
- **Mô tả tài nguyên thắng bối cảnh shot:** mô tả shot/cảnh chỉ để hiểu góc máy, ánh sáng, không khí. Nền để ghép ("không người", "nền sạch", "chừa chỗ cho …") thì tuyệt đối không vẽ nhân vật/tay/đồ sẽ ghép, kể cả khi shot đang kể nhân vật làm gì (lỗi 18/11: nền giường dùng chung shot 2 và 4 bị vẽ luôn người dẫn đang sốc). Cutout/sprite chỉ vẽ đúng chủ thể của nó.
- **Chữ là nội dung của một vật (thẻ thông báo, màn hình, biển, trang giấy, bong bóng chat, nhãn) thì VẼ VÀO ẢNH** của vật đó, nguyên văn, đúng ngôn ngữ gốc, đủ dấu — chữ đi cùng vật khi vật trượt/phóng/xoay (sửa 19/11/2026: luật cũ bảo vẽ thẻ thông báo trống rồi để editor chèn chữ; CapCut chỉ chèn chữ nổi lên trên hình, không bám theo vật; video cũ vẽ chữ vào ảnh và ra đúng). Chữ editor chỉ cho chữ không thuộc vật nào: tiêu đề, từ khoá nhấn, nhãn bật lên. Chữ của lời thoại do bộ dựng viết. Mô tả nói "nền trơn, không có gì khác" → prompt chỉ có đúng nền đó.
- Cutout/sprite: chủ thể vừa khung với lề mỏng, không bị cắt, nền trong suốt thật (gói ChatGPT) / nền trơn (model không có alpha).

### Cùng bộ, ảnh gốc, kích thước, bảng khung (20/11/2026)

Lỗi gốc (góp ý về gói intro 20/11): mỗi prompt tự tả lại căn phòng, mâm cơm, đồ vật nên ChatGPT vẽ lại mỗi ảnh một kiểu. Mâm cơm có ở ~6 ảnh khác góc; gói chỉ có câu chung "lấy ảnh đã vẽ làm mẫu", không chỉ rõ ảnh nào.

- **Cùng bộ (`RequiredAsset.sets`)**: bước lên shot ghi tên các bộ lặp lại mà ảnh cho thấy (nơi chốn, bộ đồ vật nhìn ở nhiều góc, đạo cụ lặp lại). Cùng bộ thì đúng một tên ở mọi ảnh, mọi góc; không ghi nhân vật, icon, chữ. Danh sách "ẢNH ĐÃ CÓ" kèm các tên bộ đã dùng, để cụm sau gọi đúng tên.
- **Ảnh gốc = ảnh cho thấy rõ bộ, không phải ảnh đầu tiên** (sửa 20/11/2026: ảnh đầu của phòng khách là nền xoá phông sau điện thoại, nên các toàn cảnh sau bị bảo "giữ y hệt" một ảnh mờ; ảnh gốc của app suýt là toàn cảnh phòng có điện thoại nhỏ). Chọn (`pickSetReference`): ảnh mà bộ là chủ thể CHÍNH (đứng đầu `sets`) và là khung đầy đủ không cận không xoá phông; rồi khung đầy đủ chính; rồi khung đầy đủ bất kỳ; rồi ảnh đầu. Ảnh làm TRƯỚC ảnh gốc thì không tham chiếu gì. Không tạo ảnh REF riêng: tốn lượt, và bài học bảng nhân vật (§0) cho thấy ảnh chung trôi nét, chặn luồng.
  - Gói ChatGPT ghi "Tham chiếu bắt buộc: pX — cùng «bộ»: giữ y hệt…; chỉ đổi góc và khoảng cách máy" (`setReferencesOf`, `chatgpt-pack.ts`).
  - Ảnh gốc nằm ngoài gói (cảnh trước, đã nhập) thì đính vào gói thành `bo-*.png`.
  - Prompt của ảnh không phải ảnh gốc mở bằng "Same <bộ> as in the reference image: only the camera position and distance change" và một câu bất biến ngắn (`asset.imagePrompt`, mục "Cùng bộ").
- **Kích thước tương quan**: cỡ ghi so với vật chuẩn trong cùng ảnh ("miếng thịt phủ 70–80% miệng bát, không vượt vành"), không "to", "khổng lồ". Phóng đại cố ý thì ghi rõ cái gì to ra, cái gì giữ cỡ thật.
- **Bảng khung cho sprite**: prompt có "Frame 1: …; Frame 2: …". 8 khung ghi từng khung; 12–16 khung ghi khung mốc rồi "in between move evenly". Kết bằng "Do not invent poses outside this table."
- **Nền biết chỗ các lớp ghép**: danh sách lớp ghép đè gửi cho prompt nền có kèm vùng trên khung (ngang/dọc theo %), lấy từ `box`.
- **Đã cân nhắc, không làm**:
  - Khung prompt cố định cho mọi ảnh: dài gấp đôi, ChatGPT bỏ sót ở danh sách 30 ảnh.
  - Danh sách "kiểm tra trước khi xuất" trong gói: ChatGPT chạy code kiểm file (bài học 14/11); mục "PNG alpha thật" ngược với cách phông xanh. Việc kiểm để app làm khi nhập.
  - Danh sách dài "không…": làm ảnh trống trơn, model hay vẽ đúng thứ bị cấm.
- **Nền của PNG chủ thể** (19/11/2026): ChatGPT không ghi được kênh alpha nên tự vẽ trên phông xanh lá rồi chạy code tách — kéo dài chat, hay giao ảnh còn phông xanh (khung xanh vào video). Gói bảo: xuất được PNG trong suốt thì xuất; không thì vẽ trên phông phẳng một màu #00FF00 (magenta #FF00FF khi chủ thể có xanh lá), giao nguyên, KHÔNG tự tách và KHÔNG chạy code; app tách phông khi nhập (`key-out-background.ts`, nhận phông ở bốn góc, tách theo độ lệch màu, gỡ màu phông ở viền). Không thêm vào hướng dẫn gói các bước "tự kiểm tra từng ảnh": ChatGPT hiểu là chạy code kiểm file (bản 14/11 chỉ ~4.5k ký tự, bản vá chồng 9k).

**Hình phải nói được ý trong 2–3 giây** (27/11/2026, người dùng: "hình trái tim kia nhìn vô nghĩa quá"): không đè biểu tượng trừu tượng (khiên, trái tim, ổ khoá, dấu) lên che kín người/vật chính, không gộp hai ý thành một khối khó đọc — biểu tượng đặt CẠNH chủ thể, nhỏ hơn; hoặc vẽ một cảnh cụ thể. Ý về người với người (hẹn hò, yêu, cưới, gia đình) cần đủ người (một cặp nam nữ, trái tim ở giữa), một người ngồi một mình không nói được ý đó. Không vẽ thanh/vạch dày lạ không thuộc vật nào. Bước kiểm ảnh báo "hình không nói được ý".

**Người ngồi sau bàn của nền**: ảnh người có thể vẽ kèm mép bàn hay không — bộ dựng đọc đáy ảnh bằng điểm ảnh và phủ bàn của nền lên trước người, nên không cần xoá dải bàn chỉ để đặt cho đúng; vẫn nên xoá khi dải bàn khác hẳn bàn của nền (hai cái bàn chồng lệch nhau).

## 8. Ảnh cảnh mẫu (thumbnail của shot) — vẽ TRƯỚC các phần tử

Từ 28/11/2026. Người dùng: "trước khi dựng cảnh ảnh là tạo ảnh của cảnh đó trước, sau đó mới bóc tách các phần tử lẻ … chatgpt sẽ dựa theo thumbnail đó để tránh tạo sai ảnh và ở phần dựng video AI cũng dựa vào đó mà sắp xếp phần tử".

**Lỗi gốc:** mỗi phần tử được vẽ riêng theo lời tả riêng của nó, rồi bộ dựng tự ghép. Không có hình chung nào nói shot trông thế nào, nên đã gặp:
- người quay lưng nhau, sai hướng;
- người to nhỏ không đều;
- dấu X lệch khỏi vật;
- nhãn lệch khỏi hình;
- người ngồi lơ lửng khỏi mép bàn.

**Khi nào có:** mọi shot có từ **2 ảnh** trở lên (nền + người, nền + item, nhiều item). Shot chỉ một ảnh nền vẽ sẵn thì không cần.

Ảnh mẫu chỉ là **tham chiếu**. Nó không bao giờ vào video, vì phần tử vẫn vẽ riêng để có hiệu ứng vào, làm tối nền và chữ động.

**Vẽ gì.** Một khung 16:9 hoàn chỉnh của shot, đúng như người xem sẽ thấy:
- **Nền** đúng góc máy, cỡ cảnh của shot.
- **Mọi người và vật** của shot ở đúng chỗ, theo vùng ghi trong mô tả (ngang/dọc theo %).
  - Cỡ tương quan thật: người đứng cao hơn người ngồi; các người cùng hàng cùng cỡ đầu.
  - **Hướng nhìn** đúng câu chuyện: hai người nói chuyện, người canh chừng, người ngồi cạnh nhau thì quay về phía nhau; người dẫn nói với người xem thì nhìn ra máy.
- **Sprite sheet** chỉ vẽ **một tư thế**: tư thế rõ nhất của động tác, không vẽ lưới.
- **Người ngồi sau bàn:** hai tay đặt trên mặt bàn, mép bàn chạy ngang trước bụng; người dẫn to cỡ ~45–60% chiều cao khung, đầu ở 1/3 trên.
- **Người ngồi ghế cạnh bàn:** ghế và chân chạm sàn, không lơ lửng.
- **Dấu X, khoanh tròn, mũi tên** nằm **đè lên đúng vật** của nó. Các vật trong một hàng cách đều, không đè nhau.
- **Chữ của shot** (tiêu đề, nhãn) vẽ đúng chỗ và cỡ: tiêu đề ở trên, nhãn ngay dưới hình của nó, chữ nhỏ hơn hình. Chữ này chỉ để biết chỗ đặt; chữ thật do bộ dựng viết.
- **Chừa trống dải phụ đề**: khoảng 1/3 dưới của khung không có chữ và không có vật quan trọng.

**Cách viết prompt:**
- Prompt viết như tả **một khung phim**, theo cùng phong cách và ngoại hình cố định của nhân vật như mọi prompt (phần khoá ở đầu prompt do code ghép).
- Không có câu lưới sprite, không nhắc "ghép lớp", không bảo để trống chỗ cho lớp ghép (vì đây là ảnh đầy đủ).

**Trong gói ChatGPT:**
- Ảnh mẫu đứng **đầu mỗi shot** và được vẽ trước.
- Mọi ảnh khác của shot ghi "Vẽ theo ảnh cảnh mẫu pK": cùng nhân vật, hướng, tư thế, kiểu dáng, cỡ so với nhau.
  - **Nền** = vẽ lại đúng cảnh của ảnh mẫu, bỏ người và vật tách rời.
  - **Sprite** = nhân vật trong ảnh mẫu, động tác bắt đầu hoặc đi qua tư thế ấy.
  - **Item** = đúng vật trong ảnh mẫu.

**Ở bước kiểm ảnh và dựng:**
- Bước kiểm ảnh so từng ảnh với ảnh mẫu: sai hướng, sai tư thế, thiếu hay thừa chi tiết.
- Bước dàn khung đặt mỗi lớp **đúng chỗ, cỡ, hướng** của nó trong ảnh mẫu (skill `capcut-editing` §6).

## Ảnh lớp khác ảnh cảnh mẫu — đo ngay ở bước 2 (2/12/2026)

Bản dựng gần nhất của video deeb771c…: bộ dựng đo từng lớp trên ảnh cảnh mẫu (`eraser.py locate`) và báo `LAY_NOT_MEASURED` (khớp điểm ảnh 0,21–0,39 < 0,55) — không ai thấy trước bước 3:
- sprite vẽ khác cách cắt/tư thế/nét mặt: ba cô gái (ảnh mẫu ngang hông, hai tay giơ; sprite ngang ngực), "Bạn" (ảnh mẫu mắt mở lo lắng; sprite nhắm mắt cười), chú rể (ảnh mẫu tay nắm cổ áo, đầu ngang cô dâu; sprite tay buông, đầu thấp hơn), fan (sprite cận chặt hơn nhiều);
- ảnh tay cầm điện thoại có cổ tay không chạm đáy ảnh (lơ lửng ở 74–98% khung), điện thoại vẽ kéo xuống tới cổ tay nên màn hình rơi vào dải phụ đề;
- chính ảnh mẫu đặt vật cần đọc (màn hình, thẻ) xuống dải phụ đề (đáy ở 109%, 94% khung).

Nguyên nhân: prompt ảnh lớp viết TRƯỚC khi có ảnh mẫu nên chỉ tả cách cắt/tư thế bằng lời; không gì kiểm hình học của ảnh mẫu; kiểm ảnh bằng AI bỏ sót lệch cắt khung 20–30%; phép đo điểm ảnh chỉ chạy lúc dựng.

Sửa (người dùng duyệt "làm cả 4"):
1. Kiểm ảnh (`assets/picture-check.ts` → `assets/thumbnail-check.ts`) đo mọi ảnh lớp đã chọn trên ảnh mẫu bằng chính phép đo của bộ dựng (`edit-plan/thumbnail-locate.ts`, dùng chung ngưỡng, cách hỏi `locate` và bộ nhớ `located.json` với `layer-boxes.ts`); lỗi ghi lên ảnh lớp (dòng `thumb` trong `picture_checks`).
2. Kiểm chính ảnh mẫu khi được chọn/kiểm: vật cần đọc lấn dải phụ đề (đọc "readable" như luật `TXT_SUBTITLE_OVER_READABLE`), tay có đầu cắt cách mép > 3% (dòng `thumbnail`).
3. Task `asset.readThumbnail` đọc ảnh mẫu như bản vẽ: mỗi lớp khung, cách cắt, cỡ đầu, tư thế, nét mặt, hướng, mép đi vào; thành dòng "Đo từ ảnh cảnh mẫu: …" cho gói ChatGPT (dòng BẮT BUỘC) và cho `asset.imagePrompt` (`orderSheet`).
4. Luật §2 (tay cầm đồ cắt đúng mép dưới, vật ở 3/4 trên) và §8 (vật cần đọc trên dải phụ đề, tay cắt đúng mép khung, ảnh lớp giữ cách cắt/tư thế/nét mặt/cỡ đầu của ảnh mẫu).
