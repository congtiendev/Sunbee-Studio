# Tài nguyên hình — luật

Luật bước tạo ảnh. App đọc: §5 khi lập bảng dùng chung, §7 khi viết prompt ảnh, §3 §7 §8 khi kiểm ảnh, §8 khi viết prompt ảnh cảnh mẫu. §0–§2, §4, §6 do mã ghép prompt và bộ dựng thi hành (`script/schema.ts`): sửa luật ở đó thì sửa cả hai nơi. Lý do, lịch sử: `notes.md`.

## 0. Nhân vật: không có bảng nhân vật

- Không làm bảng nhân vật. Ngoại hình giữ qua: danh sách nhân vật bằng chữ (tự bổ sung cho người có từ 2 cảnh), ảnh tham chiếu `nhan-vat-*`, skill ảnh.
- Ảnh mẫu phong cách chỉ dạy kỹ thuật vẽ: áo, kính, tóc lấy từ "Fixed looks" và `nhan-vat-*`, không từ người trong ảnh mẫu.
- Đóng gói thì ghép lại đầu mọi prompt theo danh sách hiện tại, kèm "(exactly as the attached picture nhan-vat-…)".
- Chưa có ảnh tham chiếu: lần kiểm ảnh đầu chọn một cutout chỉ có người đó, đã qua hai bước kiểm (ảnh đơn trước sprite; sprite lấy ô đầu).
- Danh sách lệch số đông ảnh: chép dáng số đông vào (tóc, kính, áo, phụ kiện), vẽ lại vài ảnh lệch. Nhập zip xong thì kiểm ảnh mới.

## 1. Vị trí trong luồng

- Phân cảnh chỉ chia cảnh (lời đọc, nhân vật, `visualDescription`, nhạc, `[ẢNH THẬT]`); không shot, không ảnh.
- "Tạo prompt cảnh X–Y": lần đầu lập bảng dùng chung (`script.planReuse`); lên shot theo cụm 4 cảnh (`script.planShots`), mỗi cụm thấy "ảnh đã có" của cụm trước; sprite vẽ cả bối cảnh thì gọi lại cảnh đó; rồi kế hoạch dựng; rồi prompt từng ảnh.
- Bước lên shot nhận cả văn bản skill ảnh (≤ 8000 ký tự), không cắt.
- Sửa luật lên shot thì chạy kiểm hồi quy (`how-to.md`); không sửa tay dữ liệu.

## 2. Vẽ sẵn nhân vật vào nền hay tách rời — theo từng shot

Luật ở `DIRECTOR_RULE` + `ASSET_LAYER_RULE` (`script/schema.ts`). Câu đúng đầu tiên thắng:
1. Không ai/vật diễn (thiết lập, nối) → một `scene` tĩnh.
2. Nhân vật cử động (nói, phản ứng, cầm đồ) trên nền trơn/giấy/đồ hoạ hay đứng tự do ở tiền cảnh → nền + sprite (ghế, bàn trên nền trơn thuộc sprite).
3. Cận/trung cận cắt đúng mép dưới → nền xoá phông riêng không người + sprite cắt ở mép.
4. Vật cứng trên mặt phẳng nhìn từ trên → nền không vật + cutout vật.
5. Vẽ sẵn khi: nhân vật không cử động; tách sẽ lộ (trong chăn, xe, bồn tắm, đám đông, qua vai); người ngồi/nằm trên ghế, sofa, giường có sẵn trong nền (toàn/trung, nhất là nhóm) — phản ứng từng người = cắt sang cận. Không chừa chỗ nếu không có lớp ghép đè.

- Đổi tư thế lớn, chạm đồ mềm (ngủ → ngồi dậy, lún sofa): không dùng sprite; cắt shot, tư thế mới vẽ sẵn.
- Tách chỉ khi đạt 4 điểm: chỗ chạm cứng, rõ; nền không che chủ thể; cùng góc, phối cảnh, ánh sáng, cỡ so với một vật của nền; nền cùng trạng thái mọi khung.
- Mỗi vật vẽ đúng MỘT lần trong shot: ở nền hoặc ở một lớp. Sprite không mang mẩu đồ đạc; món trọn vẹn nhỏ (ghế) đi cùng sprite thì nền không có nó.
- Người sau bàn của nền: bàn + đồ trên bàn ở NỀN, đủ ngang; sprite chỉ vẽ người, tay trên mặt bàn vô hình, "không vẽ bàn, không vẽ micro". Sprite lỡ có mép bàn: bộ dựng phủ bàn nền lên trước; xoá dải đó nếu khác hẳn.
- Tay thuộc về người: người ở nền thì tay và đồ cầm cũng ở nền. Tay cần cử động → POV thật, nền không lưng người. Màn hình cần đọc → shot cận. POV/qua vai: tay phải vào từ mép dưới-phải.
- Ảnh bàn tay cầm đồ (điện thoại, thẻ, giấy): cổ tay/ống tay cắt ĐÚNG mép dưới của ảnh, không chừa trống dưới cổ tay; vật cầm nằm trong ~3/4 phía trên của ảnh, không kéo dài xuống tới cổ tay.
- Nền xoá phông chỉ có thứ sau lưng chủ thể; bàn trước người = cutout. POV nhìn ra phía đối diện.
- Code gọi lại cảnh khi: đồ đạc ở hai lớp, tay rời người, người trong chăn/sofa ghép cutout ở khung không cận.
- Nơi quay lại: mỗi người giữ thứ tự trái → phải như ảnh đầu của nơi đó, trừ khi lời kể đổi; mô tả ghi rõ thứ tự. Chỉ luật prompt, không kiểm, không vẽ lại.
- Shot có icon/item/bong bóng/chữ khoá: nền phẳng, ít đồ, màu dịu, vùng item trống. Nền thiết lập nơi vẫn đủ chi tiết.
- "Nền màu: …" (không tạo ảnh) chỉ cho thẻ toàn chữ; có hình thì dùng nền giấy có vân hay nền của cảnh. Nền xoá phông vẫn có 2–3 mảng nhận ra.
- Một hành động liền = một nền, một góc máy (§3).
- Tư thế khớp động từ; trái/phải theo giải phẫu; đồ dùng cá nhân hợp hoạt động, giữ qua các shot.
- Dựng như phim: trạng thái cũ → tác nhân → phản ứng; gài tác nhân ở shot rộng trước khi chèn cận. Cỡ, góc, nhịp: `shot-design`.

### Vị trí bằng số: `box`
- Cutout, sprite, chữ editor có `box` {left, top, width, height}, 0–1 từ góc trên-trái; ảnh vừa box, sát ĐÁY, căn giữa ngang: đáy = chỗ tựa; người cắt ở đáy khung thì đáy = 1. Nền, âm thanh: box 0. `placement` chỉ cho prompt ảnh.
- Vùng an toàn 6%; chữ, vật nhỏ đáy ≤ 0,8; cùng người/vật trên cùng nền ở shot liền giữ cùng box; vật cầm/đặt ở tay hoặc mặt đỡ; cận mặt cao ≥ 0,6, đáy = 1. Lớp có box được ghim.
- Shot không nền riêng = nối khung trước: lớp cũ giữ chỗ, shot chỉ ghi lớp mới; nhân vật mới thay cũ; sprite nói/idle chạy tiếp, sprite một lần giữ khung cuối.

## 3. Sprite sheet

- Luôn cutout: chỉ chủ thể trên nền trong suốt, KHÔNG BAO GIỜ vẽ bối cảnh trong khung.
- Một tấm = một nhịp liền; nhiều nhịp ghi `Nhịp k/n`, khung đầu nhịp sau = khung cuối nhịp trước.
- MỘT hành động = MỘT ảnh, tối thiểu 8 khung; hai hành động trong shot = hai ảnh (16 khung), không gộp hai hành động vào một tấm, không vẽ dưới 8 khung (không còn sprite 2×2 hay 4 khung). Ghi lưới trong mô tả ("Sprite sheet 8 khung (4×2)"): 8 = 4×2 trên tấm NGANG ~1536×1024 (ô ~384×512); 12 = 4×3 và 16 = 4×4 chỉ cho vật nhỏ hay động tác dài.
- Điểm ảnh: không lớp nào hiện to hơn 1,2 lần điểm ảnh của nó (`AST_UPSCALED`). Người cỡ trung/cận cao hơn ô: chỉ vẽ phần cử động (đầu, cánh tay) thành sprite riêng trên một thân ảnh đơn, hoặc cho người chiếm trọn chiều cao ô.
- Mỗi 8 khung ≥ ~1,5 s; shot 1–2 s chỉ một cử động nhỏ; dày hơn → gọi lại cảnh.
- Kích thước khớp TUYỆT ĐỐI giữa các khung (ghép không rung): khung 1 = đúng tư thế, cỡ, hướng của nhân vật trong ảnh cảnh mẫu; mọi khung khác là khung 1 chỉ đổi phần cử động — cùng cỡ đầu, cỡ người, đường chân/đường cắt, chỗ thân, nét viền, áo, tóc. Không vẽ lại phần đứng yên khác đi ở từng ô.
- Nhân vật diễn/nói không là ảnh tĩnh, kiểu truyện tranh động: mọi khung giữ Y NGUYÊN vị trí đầu, vai, hông, chỉ đổi mắt, miệng, một cánh tay/bàn tay (đầu nghiêng vài độ được). Đổi hẳn dáng = một ảnh mới, cắt sang ở chỗ ngắt lời.
- Đổi DẦN: hai khung liền lệch rất ít (đầu vài độ, tay nhích ít), khung cuối nối về khung đầu, không mỗi ô một tư thế; tóc, kính, áo, cỡ y hệt. Trung vị đổi viền > 5% → `AST_POSE_JUMPS`.
- Lặp chỉ các khung giữ dáng (đổi viền ≤ 4% so với khung đầu); không đủ thì phát một lượt chậm.
- Phong cách ảnh thật/3D: mỗi tư thế một ảnh tĩnh + chuyển động máy.
- Prompt có bảng khung "Frame 1: …; Frame 2: …": 8 khung ghi từng khung; 12–16 ghi khung mốc + "in between move evenly"; kết "Do not invent poses outside this table."
- Bộ dựng căn khung theo thân rồi căn tinh theo nét (dưới 1 px, phần đứng yên khớp nhau); < 4 hình khác nhau → cảnh báo. Người nhiều khung không "thở giả" (không phóng/lắc cả hình).
- Phát nhịp ĐỀU 125 ms/khung: lặp (nói, thở, chớp) đi tới rồi lùi, không nhảy từ khung cuối về khung đầu; miệng chỉ động khi có giọng, im thì về khung đầu. Một lần (hành động, ≤ 70% shot) rồi người tiếp tục sống trên 2–3 khung cuối cùng dáng, chậm hơn khi im — không đứng hình. Vật lặp (quạt, màn hình) quay tới đều.
- Nền có cảnh vật mà ngoài đời có chuyển động (quạt, màn hình, đồng hồ, cây lá, nước — sông hồ biển có gợn sóng —, rèm, khói, đám đông xa, xe chạy) thì cảnh không được tĩnh: vật đó là một sprite nền lặp riêng (8 khung 4×2, chỉ vật, vẽ y như trong ảnh nền — cùng hình, màu, nét, góc, cỡ —, khung 8 nối về khung 1), đặt đè đúng chỗ đo trên ảnh nền, dưới mọi lớp khác (`VIS_AMBIENT_SPRITE`). App tự thêm chúng sau khi lên shot, tối đa 2 vật mỗi nền, một lần cho mỗi ảnh nền; người lên shot không tự thêm. Tay nhân vật làm việc đang làm (lăn chuột, cuộn màn hình, gõ phím) vẫn do người lên shot. Vật nhỏ tự động là lớp riêng, không vẽ chết vào nền: điện thoại rung (2–4 khung lệch vài px), con trỏ chuột, ô bình luận/thông báo hiện lần lượt (mỗi ô một item), quạt quay, đèn nháy. Shot dài > 2,5 s không có lớp nào chuyển động → bộ dựng báo.

## 4. Gom item lẻ vào một ảnh

- Đồ vật/icon tĩnh, nhỏ (≤ ~1/3 khung) → mô tả mở bằng `Item:`.
- Gói vẽ chung một ảnh lưới ≤ 12 ô, tên `p12-p13-p14.png`; app tự cắt.
- Vật to (hero, cận), sprite, ảnh thật, nhân vật → ảnh riêng.

## 5. Tái sử dụng và giới hạn chống lặp

- Bảng dùng chung: mỗi nơi = nền không người, 2–3 góc, các cảnh dùng; sprite lặp được (nói, chớp mắt) cùng nhân vật, tư thế, góc.
- Mô tả nơi chỉ phần cố định (kiến trúc, đồ đạc, ánh sáng, thời điểm); trạng thái từng shot shot tự ghi. Lên shot lại thì lập lại bảng.
- Mỗi góc một ảnh: "<nơi>, góc máy: <góc>"; cùng nơi cùng góc chép đúng chuỗi.
- Đồ cầm tay đổi theo cảnh → cutout riêng để sprite dùng lại được.
- Micro, tai nghe, laptop sprite người dẫn vẽ kèm thì nền dùng chung không vẽ ("bàn trống, không micro"); trùng → `AST_DUP_PROP`.
- Không cùng ảnh cho hai shot liền; một góc một nơi ≤ 3–4 cảnh liền; một sprite ≤ ~4 lần cả video; mở đầu, cao trào, câu chốt có hình riêng.

## 6. Ảnh thật — khi nào, hai kiểu

Câu đúng đầu tiên thắng:
1. Nhân vật (người, con vật có biểu cảm) → AI.
2. Cần chữ, nhãn, biển, màn hình, logo; ký hiệu (X, mũi tên, bong bóng, emoji); thẻ; thứ không có thật → AI.
3. Cái thật nêu đích danh là bằng chứng (người thật, sự kiện, thương hiệu, sản phẩm, địa danh, trang báo) → ảnh in `Ảnh thật: …`.
4. Vật thật nổi bật (nhân vật dùng, hoặc tâm điểm), hình dạng quyết định, không chữ: xe, máy giặt, piano, nội thất… → luôn PNG thật tách nền, không vẽ vào sprite. Đồ chỉ là phông ở trong nền.
5. Đồ nhỏ không chữ (`Item:` tiền, ly, món ăn) → AI hay PNG thật theo công tắc + % "Item ảnh thật".
6. Nền toàn/trung không người, không chữ → AI hay ảnh thật theo công tắc + % "Nền ảnh thật" (mặc định 50).
7. Còn lại → AI.

- Ảnh in: mọi thể loại, kể cả kịch bản không ghi dấu (tài liệu nhiều, hài ít). Viền, nghiêng −3°…3°, rộng ≥ 40% khung, không phủ kín.
- Tách nền: PNG trong suốt, đặt như item hero; còn nền → `realItemOpaque`.
- Ảnh thật đi tìm, không tạo; ≤ 1 vật thật mỗi shot; vật đã thật thì thật cả video.
- Xe: `Ảnh thật (tách nền): xe máy, nhìn nghiêng trái` (ghi góc), liệt kê TRƯỚC sprite; sprite ngồi yên vô hình, "no vehicle drawn"; bánh lộ ra, người quay về đầu xe.
- Nền thật chỉ cho nơi xuất hiện MỘT lần; nơi dùng chung (trong bảng, ≥ 2 cảnh hoặc ≥ 2 góc toàn/trung) do AI vẽ. Không đổi nền POV, từ trên, màn hình, thẻ.
- Bật nền thật: nền toàn/trung KHÔNG người, mọi người là sprite, mô tả nền không tên nhân vật.
- Nền tìm được: ~16:9, rộng ≥ 1280 px; không người, logo, watermark, chữ, ảnh ghép, tranh vẽ (nghi logo là có); không đạt thì nói lý do.
- Item PNG: bốn góc trong suốt, ≥ 8% trong suốt, vật ≥ 3%, cạnh dài ≥ 400 px.

## 7. Phong cách và viết prompt ảnh

- Theo skill ảnh của video (riêng video → thể loại → lần chọn trước); không ảnh stock trừ phong cách ảnh thật; item cùng loại cùng nét, viền, độ bão hoà.
- Đầu mọi prompt do code ghép: STYLE CHUNG nguyên văn, ngoại hình cố định, câu lưới sprite. AI chỉ viết tư thế, hành động, biểu cảm, vị trí, bối cảnh, bảng khung.
- Mô tả tài nguyên chỉ nói NỘI DUNG, không phong cách.
- Ngôn ngữ phẳng: không bokeh, depth of field, sheen, reflection, glow, gradient; ánh sáng = tông phẳng, kính/màn hình = một màu, bóng = vệt tối phẳng.
- Mô tả tài nguyên thắng bối cảnh shot: nền để ghép không vẽ người/tay/đồ sẽ ghép; cutout chỉ vẽ chủ thể. Chỉ chừa chỗ khi có lớp "sẽ ghép đè", kèm vùng % từ `box`.
- Chữ thuộc vật (thông báo, màn hình, biển, bong bóng chat, nhãn) → VẼ VÀO ẢNH, nguyên văn, đủ dấu. Chữ editor chỉ cho tiêu đề, từ khoá, nhãn bật lên.
- Đồ nằm trên mặt phẳng: "lying flat… foreshortened".
- Cùng bộ (`sets`): nơi/đồ lặp lại mang một tên ở mọi ảnh. Ảnh gốc = bộ là chủ thể chính, khung đầy đủ, không cận/xoá phông. Ảnh khác mở bằng "Same <bộ> as in the reference image: only the camera position and distance change". Không vẽ ảnh REF riêng.
- Cỡ so với vật chuẩn ("phủ 70–80% miệng bát"), không "to", "khổng lồ".
- Hình nói được ý trong 2–3 s: biểu tượng (tim, khiên) đặt CẠNH chủ thể, nhỏ hơn; ý người với người vẽ đủ người; không vạch lạ.
- PNG chủ thể: trong suốt nếu được; không thì phông #00FF00 (#FF00FF nếu chủ thể có xanh lá), KHÔNG tự tách, KHÔNG chạy code. Gói không có bước "tự kiểm" hay danh sách dài "không…".

## 8. Ảnh cảnh mẫu (thumbnail của shot) — vẽ TRƯỚC các phần tử

Mọi shot có từ 2 ảnh trở lên (nền + người, nền + item, nhiều item) có một ảnh cảnh mẫu; shot một ảnh nền vẽ sẵn thì không. Ảnh mẫu chỉ là tham chiếu, không vào video; các phần tử vẫn vẽ riêng.

Vẽ một khung 16:9 hoàn chỉnh của shot, đúng như người xem sẽ thấy:
- Nền đúng góc máy, cỡ cảnh của shot.
- Mọi người và vật đúng vùng ghi trong mô tả (ngang/dọc theo %).
- Cỡ tương quan thật: người đứng cao hơn người ngồi; người cùng hàng cùng cỡ đầu.
- Hướng nhìn theo câu chuyện: người nói chuyện, canh chừng, ngồi cạnh nhau thì quay về phía nhau; người dẫn nói với người xem nhìn ra máy.
- Sprite sheet chỉ vẽ MỘT tư thế, rõ nhất của động tác; không vẽ lưới.
- Người ngồi sau bàn: hai tay trên mặt bàn, mép bàn ngang trước bụng; người dẫn cao ~45–60% khung, đầu ở 1/3 trên.
- Người ngồi ghế cạnh bàn: ghế và chân chạm sàn, không lơ lửng.
- Dấu X, khoanh tròn, mũi tên đè đúng lên vật của nó. Vật cùng hàng cách đều, không đè nhau.
- Chữ của shot đúng chỗ và cỡ: tiêu đề ở trên, nhãn ngay dưới hình của nó, chữ nhỏ hơn hình. Chữ chỉ để biết chỗ; chữ thật do bộ dựng viết.
- Chừa trống dải phụ đề: ~1/3 dưới khung không chữ, không vật quan trọng. Màn hình, thẻ, giấy, biển, chữ cần đọc nằm TRỌN phía trên dải phụ đề: đáy ≤ 75% chiều cao ảnh (chỉ bàn tay, cổ tay cầm nó được thấp hơn).
- Mỗi người cắt khung ĐÚNG như ảnh của chính họ ("từ đùi lên" = đường cắt ở giữa đùi nằm đúng mép dưới ảnh, không thấy gối, chân hay sàn bên dưới; "đầu–vai", "từ ngực lên" tương tự). Hai điều này code ghi thành câu "Framing (must keep)" ở cuối prompt ảnh mẫu.
- Mọi bàn tay/cánh tay đi vào từ mép khung: đầu cắt cổ tay/ống tay nằm ĐÚNG mép khung, không lơ lửng giữa khung.

Prompt:
- Tả như một khung phim, cùng phong cách và ngoại hình cố định như mọi prompt (phần khoá đầu prompt do code ghép); vẫn theo ngôn ngữ phẳng.
- Không câu lưới sprite, không nhắc "ghép lớp", không chừa chỗ cho lớp ghép.

Trong gói ChatGPT:
- Ảnh mẫu đứng đầu mỗi shot, vẽ trước.
- Mọi ảnh khác của shot ghi "Vẽ theo ảnh cảnh mẫu pK": cùng nhân vật, hướng, tư thế, kiểu dáng, cỡ so với nhau.
  - Nền = vẽ lại đúng cảnh của ảnh mẫu, bỏ người và vật tách rời.
  - Sprite = nhân vật trong ảnh mẫu, động tác bắt đầu hoặc đi qua tư thế ấy.
  - Item = đúng vật trong ảnh mẫu.
- Ảnh lớp vẽ theo ảnh mẫu giữ ĐÚNG cách cắt khung (toàn thân/ngang hông/ngang ngực/đầu–vai), cỡ đầu, tư thế từng tay, nét mặt (mắt mở/nhắm, miệng) và hướng quay như trong ảnh mẫu; không cắt chặt hơn, không đổi biểu cảm.
- Ảnh mẫu đã chọn được đọc như bản vẽ (`asset.readThumbnail`): mỗi lớp có một dòng "Đo từ ảnh cảnh mẫu: …" (cách cắt, cỡ đầu, tư thế, nét mặt, hướng, vùng, mép tay đi vào) — gói ChatGPT ghi nó thành dòng BẮT BUỘC của ảnh lớp, prompt viết lại cũng nhận nó.

Kiểm ảnh so từng ảnh với ảnh mẫu (sai hướng, sai tư thế, thiếu/thừa chi tiết). Dàn khung đặt mỗi lớp đúng chỗ, cỡ, hướng của nó trong ảnh mẫu.
- Kiểm ảnh (bước 2 và mỗi lần dựng) đo từng ảnh lớp trên ảnh mẫu bằng điểm ảnh, cùng phép đo của bộ dựng: khớp < 0,55 (và chỗ/cỡ không trùng chỗ đọc được trên ảnh mẫu) → lỗi trên ảnh lớp đó, kèm số đo của ảnh mẫu; vẽ lại ảnh lớp.
- Kiểm chính ảnh mẫu: vật cần đọc có đáy lấn vào dải phụ đề, hay tay có đầu cắt cách mép khung > 3% → lỗi trên ảnh mẫu; vẽ lại ảnh mẫu trước khi vẽ các lớp.
