# Luật riêng của video dựng từ ảnh (capcut-editing)

Chỉ dùng cho dạng video ảnh (ảnh ChatGPT → bộ dựng → CapCut): số riêng, bố cục theo ảnh, lỗi đã gặp. Luật dựng chung ở video-craft, âm thanh và giọng đọc ở audio-mix. Mã trong ngoặc vuông là luật bộ dựng tự làm trong code.

## 2. Số riêng của video ảnh

- Đẩy/kéo máy ≤ 8–12% (≤ 112%); hình có chữ cần đọc: máy đứng yên.

## 3. Bố cục khung hình của video ảnh

- Ưu tiên: cái thấy trong ảnh > luật nhà > câu vị trí của kế hoạch.
- Khung AI soát hoặc người đặt thắng mọi luật; lớp đã ghim (có khung, hoặc theo ảnh cảnh mẫu) không bị luật nào dời/phóng nữa; lệnh lật áp mọi lớp. [LAY_REVIEW_BOX]
- Ảnh cảnh mẫu là BẢN VẼ: mỗi lớp được ĐO trên nó bằng điểm ảnh (chỗ, cỡ, hướng lật, khung sprite khớp) rồi đặt ĐÚNG số đo — không ước bằng mắt, không luật nào chỉnh tiếp, kể cả khung/lật của lần soát; lệch > 2% khung là lỗi dựng, chặn giao bản. Lớp không đo được (ảnh lớp khác ảnh mẫu) hay lệnh sửa trái số đo: báo kèm số đo, lỗi của ảnh → vẽ lại ở bước 2, không tự xê dịch. [LAY_FROM_DRAWING] Chồng lấn có trong ảnh mẫu là cố ý; người quay ngược ảnh mẫu thì lật. [LAY_FACING_FROM_THUMBNAIL]

### Người
- Một mình trong shot: nửa người ≥ 72%, cận ≥ 85%, toàn thân ≥ 62% khung, phóng quanh đáy [LAY_PERSON_SIZE]; cạnh hình minh hoạ chỉ tới 72%.
- Người dẫn + ≤ 1 hình: đứng giữa, hình trên đầu; chữ vướng người lên dải tiêu đề, một hàng, hai chữ không chung chỗ. [LAY_PRESENTER_CENTRE]
- 1 hình chính: người một bên (phía quay mặt/chỉ vào khung), hình to bên kia; 2 hình: người giữa, mỗi bên một hình, cao bằng nhau; ≥ 3: đối xứng hoặc lưới phía trống; người cắt dọc ở mép thì sát mép đó. [LAY_PRESENTER]
- Một người không hình nào: giữa khung. Đèn/vật của nền trùng đỉnh đầu: dịch người ngang ≤ 28% nếu shot còn hình khác, không được thì báo vẽ lại nền. [LAY_HEAD_CLEAR]
- Người cắt ngang thân, không ngồi sau bàn/quầy: đường cắt nằm ở đáy khung. Shot có ảnh cảnh mẫu: đặt đúng chỗ, cỡ như ảnh mẫu; đường cắt của người hay tay còn hở trên đáy thì phóng quanh đỉnh (tối đa ×1,2) cho chạm đáy. [LAY_BUST_ON_EDGE] Tay/vật cầm vào từ mép: cạnh cắt dán mép khung; cắt ở hai cạnh = vào từ góc.
- Người dẫn sau bàn: cao 55–65%, đầu cách mép trên 8–14%, dải bàn 10–15% trước người, tay trên bàn. Bộ dựng không bao giờ tự cắt, xoá phần nào của ảnh: sprite vẽ kèm bàn giữ bàn của nó và ngồi theo dải bàn đó; bỏ dải bàn là việc của người dùng bằng bút xoá. Shot có ảnh cảnh mẫu đặt ảnh nguyên vẹn đúng chỗ trong ảnh mẫu. [AST_DESK_TAKEN_OUT]
- Nhiều người đứng: cạnh nhau trên sàn, rải đều theo thứ tự, hai bên vật trọng tâm của nền, không đè nhau. [LAY_PEOPLE_SPREAD] Sơ đồ quan hệ: hai người dưới hai bên, người chung ở trên, đường nối giữa. [LAY_DIAGRAM_T06]
- Hai người chung bàn/đối thoại quay vào nhau, đối xứng qua tâm bàn; quay lưng thì lật. [LAY_FACE_THE_TABLE]
- Tiêu đề trên đầu người chưa có khung: người thu nhỏ trên cùng đáy cho đầu khỏi chạm chữ. [LAY_HEADING_CLEARANCE]
- Ảnh mang chữ (băng giấy, biển) trên đầu người: băng lên sát mép trên, người thu nhỏ trên cùng đáy cho đầu nằm dưới băng; phải co quá 30% thì báo lên shot lại. [LAY_BANNER_CLEARANCE]

### Hình
- Đồ vật đúng cỡ so với vật lời nêu ("~0,8 đĩa"), không cao quá 60% khung. [LAY_ITEM_SIZE]
- Một hình minh hoạ: giữa, trên đầu người dẫn. [LAY_LONE_ITEM_CENTRE] Ký hiệu một mình với tiêu đề ngắn (⚠ + "LƯU Ý"): ký hiệu to phía trống. [LAY_SIGN_HERO]
- Hàng hình xếp trái → phải theo lúc được nhắc. [LAY_ITEM_ORDER] Hình nổi bật mới: hình cũ rời khung, hình mới cao ≥ 40%. [LAY_HERO_TAKES_STAGE]
- Danh sách: dòng cùng mép trái, icon cùng hàng, cả khối phóng lấp phía trống; không chia trang. [LAY_LIST_FILLS]
- Hai hình minh hoạ không dính nhau [LAY_ITEMS_APART]; nhóm chồng lấn thì dời, thu nhỏ trong vùng an toàn. [LAY_GROUP_REFIT]
- Dấu trên mặt (má hồng, mồ hôi) dán lên mặt, theo cỡ người. [LAY_FACE_MARK] Dấu X/khoanh/mũi tên, bong bóng, biểu cảm đi theo vật/người chủ, không bị tách ra. [LAY_FOLLOW_HOST] Biểu cảm chạm đầu là đúng.
- Vật đặt trên mặt phẳng: đáy trong dải mặt trên của nó, vật nằm phẳng nằm trọn trong mặt.

### Thẻ giấy
- Màu trơn chỉ cho thẻ chữ; shot có hình dùng nền giấy của video. [VIS_PAPER_NOT_FLAT]
- Thẻ không người: gom một cụm, khoảng trống dọc ≤ ~15% [VIS_VOID]; hình phủ < 20% khung thì phóng cả nhóm, tối đa ×2 [VIS_CARD_GROW]; gần trống thì thêm một hình có sẵn của video nói trọn ý, cao 36–48%. [AST_FILLER]

## 11. Lỗi đã gặp — kiểm khi xem bản dựng

- Thẻ mở đầu câm, chữ lóe qua → lời mở được đọc; thẻ chữ giữ đủ để đọc.
- Người/đồ lơ lửng trên hay đè lên mặt bàn → đáy đúng mép bàn đọc từ ảnh nền.
- Tay cầm điện thoại lơ lửng, lộ vết cắt tay áo → mép cắt dán mép khung.
- Ảnh "đơn" ra lưới nhiều ô → cắt từng khung, không hiện cả lưới.
- Đèn của nền thành cái mũ trên đầu → dời người hoặc vẽ lại nền.
- Hình bật lên khi lời chưa nói tới, hay rải đều theo thời gian → vào đúng từ gọi nó.
- Hình minh hoạ đứng sẵn, hay pop quá nhẹ trông như không hiệu ứng → kiểu vào ở §2.
- Nền rối sau hình → nền tối giản (ảnh) + tối nền (edit).
- Hai micro/hai bàn: vật vẽ cả ở nền và ở lớp → mỗi vật một lần (lỗi ảnh).
- Hai chữ cùng một chỗ ("ISỚMI") → không bao giờ chồng chữ.
- Viền dày như bóng đổ, phông tròn kiểu game → viền mảnh, phông in chắc.
- Thứ tự icon ngược lời; mất icon thứ hai của cặp → theo lời, giữ cả hai.
- Tiêu đề chương bị bỏ, thẻ chỉ còn một hình nhỏ → giữ tiêu đề, thêm hình điền.
- Người ngồi quay lưng về bàn/người đối diện → lật. Lật nhầm vì đo cả lưng ghế → khi không chắc theo hướng AI ghi.
- Chữ bị mép khung cắt khi máy đẩy vào → kiểm mọi keyframe.
- Shot qua vai mất đầu người đối diện → máy đứng yên.
- Sửa của AI soát bị luật sau làm hỏng lại → lần sửa mới nhất thắng, lớp đã ghim không bị dời.
- Sprite đứng đơ như tượng, hoặc giật vì khung lệch dáng → thở nhẹ, lặp khung cùng dáng.
- Nền trơn vài giây sau cú cắt rồi mới có hình → hình đầu vào ngay.
- Mờ nhoè cả mặt người vẽ sẵn trong nền → không làm mờ nền đó.
- Hai hình cùng một nửa, người dẫn lệch → mỗi bên một hình.
- Bong bóng lệch khỏi người nói → ở tầm đầu người nói, đi theo người.
- Chùm sáng "rọi từ trên" lơ lửng → mép cắt dán mép trên.
- Thẻ trống, cụm hình tách hai nửa → gom cụm, phóng to, thêm hình điền.
- Cắt giữa câu; chữ tắt rồi mới cắt gắt → cắt ở hết câu, chữ giữ tới cú cắt.
- Nhãn to hơn hình, lệch hình → nhãn nhỏ ngay dưới hình.
- Người cận phóng quá to mất cằm cạnh hình → ≤ 72%.
- Người đứng thấp hơn người ngồi cạnh → đứng ≥ 1,15×.
- Tối nền vì dấu "?" hay bong bóng → chỉ hình minh hoạ của lời.
- Dấu X bị đẩy lệch khỏi vật → dấu và vật dưới nó không bị tách.
- Hai khuôn mặt chồng mờ khi đổi góc cùng nơi → cắt thẳng.
- Phụ đề đè điện thoại cần đọc; bong bóng và phụ đề cùng câu; zoom khi đang đọc → dời lên, bỏ phụ đề, máy đứng.
- Ảnh bóng loáng 3D giữa tranh phẳng; hình không nói được ý → lỗi ảnh, tạo lại.
- Âm cuối bị cắt ngang; meme rơi đầu shot thay vì sau câu chốt; lỗ im lặng → phát hết, đặt sau chữ, thêm âm thật.
- Chuyển cảnh giật (lệch tốc độ máy/cỡ), lóa (quá ngắn), morph như chồng ảnh, chuyển cảnh ở mọi cú cắt, hiệu ứng che cú cắt xấu, whoosh cho cắt thẳng → theo §6.
- Keyframe tuyến tính, mọi thứ vào cùng lúc, cùng một pop cho mọi thứ, mặt nhảy chỗ sau jump cut → easing, so le, kiểu theo vai, mắt trùng chỗ.
- Không coi là lỗi: biểu cảm chạm/chồng nhẹ lên mặt; khung chụp lúc hiệu ứng đang chạy (chỉ xét khung đã đứng yên); cảnh đã duyệt chưa đổi.
