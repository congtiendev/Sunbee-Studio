# Video vẽ bằng code (code-video)

Luật riêng của video dạng `code`; app đọc lúc chạy. Luật dựng chung ở video-craft, âm thanh và giọng ở audio-mix.

## 1. Ai quyết gì

- Thế giới (bước Thế giới) quyết nơi chốn trông ra sao, có những lớp nào, biển ghi chữ gì; phim không vẽ thêm và không đổi chữ đã vẽ.
- Kế hoạch phim chọn lớp, khoá máy quay, động tác và chữ trên màn hình; mỗi thứ neo vào chỉ số một từ của lời đọc. Code đổi chỉ số từ ra khung hình và áp số của nhà.
- Code kiểm mọi điều đo được (máy cắt đôi biển, chữ đè thứ đã vẽ, chữ còn khi máy đi, quá giới hạn) và trả kế hoạch lỗi về cho AI viết lại; code không tự sửa thay.
- Lỗi của tranh (thiếu lớp, biển sai chữ, người sai dáng) sửa ở bước Thế giới; lỗi của lời sửa ở kịch bản; phim không che lỗi bằng máy quay.
- Storyboard giữ dàn cảnh của mô tả cảnh: ai có mặt, đứng đâu, cạnh ai; cỡ shot không bao giờ dời người hay vẽ to người, đồ vật. Shot cận hay đặc tả vào một thứ nhỏ (màn hình điện thoại, chiếc nhẫn, chữ trên giấy) là shot chèn: bức chèn vẽ riêng thứ đó lấp khung, phim chiếu nó thay thế giới trong shot đó.

## 2. Số riêng của video code

- Cảnh có storyboard đã duyệt: máy là máy quay của cinecode — mỗi shot khung theo cỡ, chuyển động và góc của nó trên các lớp `on`, cắt ở từ mở shot; giới hạn zoom 1,8 và khung trong tấm vẽ là của Sunbee; không trôi, không số máy đi/giữ dưới đây.
- Cảnh không storyboard: máy đi 0,6–0,9 s (mặc định 0,8 s), `power2.inOut`, rồi giữ tới khoá sau; không lia liên tục. Lúc giữ, bộ dựng tự trôi máy vào rất chậm (zoom +1,5%/s, tối đa +5%, giữ tâm, `sine.inOut`) — không trôi khi có chữ, khi giữ dưới 1 s hay trong 0,5 s cuối cảnh; plan không viết khoá cho việc này.
- Mọi chuyển động máy xong 0,5 s trước khi cảnh hết; shot cuối giữ khung của nó tới hết cảnh, máy không về toàn cảnh.
- Vẽ tay có nét "sôi": 3 bản nét đổi 8 lần/giây, màu đứng yên, nét lệch ≤ 2 px trên màn, cả ở zoom 1,8.
- Ghi đè video-craft §6: "cùng thứ gần hơn → đẩy máy ≤ 8–12%" → máy đẩy vào thế giới tới 180% (zoom 1,0–1,8) — vì máy đi trong tấm vẽ, không phóng ảnh tĩnh.
- Ghi đè video-craft §5: "Máy kể chuyện: chủ thể nhỏ trong toàn cảnh → to dần → đẩy vào mảnh văng ra từ nó (tới 1,6×, giữ ≥ 2,8 s)" → đẩy tới 1,8× và giữ ít nhất 1,5 s — vì cảnh chỉ 3–8 s (cảnh không storyboard; có storyboard thì máy của cinecode).
- Thị sai (`par`): trời, dãy nhà xa 0,8; mặt đất và mọi thứ đứng trên đó 1,0; khung tiền cảnh 1,1–1,25; thứ dính màn hình 0.
- Ghi đè video-craft §2: "Hình minh hoạ vào (pop): 65 → 107 → 100% + mờ trong 200–233 ms" → thứ hiện ra trong thế giới (pop) 85 → 100% + mờ trong 0,35 s, không vượt quá 100% — vì nó ở trong cảnh đã vẽ.
- Đổi lớp (swap): hoà 0,5 s giữa hai lớp vẽ cùng chỗ. Dời (move): 0,6 s. Nháy (blink): mờ xuống 30% trong 0,1 s rồi về. Sáng (light): hiện dần 0,5 s. Rung (buzz): hai đợt 0,2 s cách 0,1 s, lệch 4 px, rồi về chỗ.
- Âm của cú diễn, đúng từ của nó: pop → tiếng giấy nhỏ (bật, lật card) trước, pop nhỏ sau (meme chỉ ở câu chốt); buzz → âm thông báo; light → im; swap, move, blink → âm thật của việc đó hoặc im.

## 3. Máy quay và thị sai

- Mỗi khoá máy có lý do trong lời: đẩy vào thứ lời đang nói tới, lia sang người vừa được gọi tên; không có lý do thì máy đứng ở nhà.
- Máy dừng thì khung giữ trọn tấm biển, màn hình, dòng chữ vẽ đang đọc được, hoặc không thấy nó chút nào: zoom thấp hơn hay dời tâm, không cắt đôi chữ. [CODE_SIGN_CUT]
- Cảnh không storyboard: máy giữ ở mỗi khoá ít nhất 1,5 s rồi mới đi tiếp hay hết cảnh; không đủ chỗ giữ thì bỏ khoá đó. [CODE_HOLD_TOO_SHORT]
- Thị sai chỉ cho lớp vẽ tách khỏi mặt đất (trời, dãy nhà xa, khung tiền cảnh); người, xe, đồ đứng trên mặt đất giữ `par` của mặt đất, khác đi là trượt trên nền khi máy đi.
- Khung không bao giờ thấy quá mép thế giới: tâm máy giữ trong giới hạn của độ zoom.

## 4. Diễn: pop, swap, move, blink, light, buzz

- pop: thứ hiện ra đúng từ gọi tên nó (một vật xuất hiện, người bước vào); lớp đó ẩn từ đầu cảnh tới từ của nó.
- swap: một thứ đổi trạng thái tại chỗ (mặt buồn → cười, biển đổi số); hai lớp vẽ cùng chỗ, lớp đích có trong thế giới.
- move: thứ rời chỗ (bó hoa bay, người bước sang); câu đùa thì đúng từ chốt.
- blink: nhấn một thứ đã có trên hình (đèn, thông báo) một lần; không nhấp nháy liên tục.
- light: màn hình, đèn bật thì sáng dần từ trạng thái tối đã vẽ; không bật bằng pop.
- buzz: điện thoại rung khi có thông báo, cuộc gọi; máy và mọi lớp trên máy cùng buzz một từ.
- Đồ vật diễn như đời thật: thông báo tới thì máy rung rồi màn hình sáng; không lý do thì không sáng.
- Mỗi động tác neo vào từ gây ra nó; không từ nào gây ra thì không diễn. Chỉ dùng lớp có trong thế giới.

## 5. Nhịp phim dài

- Một cảnh một nơi; đổi nơi thì cắt thẳng ở ranh giới cảnh: khung đầu cảnh là shot đầu của storyboard, không storyboard (hay shot đầu là toàn cảnh đứng yên hoặc đẩy vào) thì là thế giới nhìn toàn cảnh. [CODE_SEAM_NOT_HOME] Riêng thể loại Phim và Tài liệu: cảnh được mờ qua màn đen (`fade` in/out, 15 khung, trong cảnh) ở chỗ skill thể loại nói; thể loại khác đặt `fade` thì bị trả lại.
- Chữ trên màn hình đặt ở chỗ thoáng (thường một phần ba trên), ngoài hộp của mọi lớp và chữ đã vẽ, tương phản với nền dưới nó ít nhất 3:1 (chữ trắng tính cả viền; chữ tối không viền chỉ trên nền sáng). [CODE_TEXT_UNREADABLE]
- Chữ nói về một nơi rời màn hình trước khi máy đi khỏi nơi đó; không chữ nào trên màn hình lúc máy đang đi — có storyboard thì cả shot có chuyển động máy (đẩy, kéo, lia, nghiêng, theo, cầm tay) là máy đang đi. [CODE_TEXT_MOVING]
- Khung không đứng yên quá 6 s: phải có máy đi, động tác hay chữ đổi. [CODE_STILL_TOO_LONG]
- Cảnh liền nhau dùng chung thế giới thì mỗi cảnh một khung khác (độ gần, chỗ nhìn).
- Cảnh không lời: mọi khoá neo vào từ 0, máy đứng yên (chữ cần đọc, cảnh quá ngắn); độ dài theo số của cảnh không lời ở video-craft §2.

## 6. Vẽ thế giới

- Mỗi phần tử (bầu trời, mặt đất, từng nhân vật, từng đồ vật) bắt đầu bằng `c.rng = np.random.default_rng(<số riêng>)`: thêm hay bỏ một phần tử không làm các phần tử sau đổi nét.
- Đa giác bốn điểm (khung cửa, bàn, biển) đi qua `densify` trước khi vẽ: cạnh dài mới rung tay như nét vẽ, không thẳng tắp như thước.
- Không đặt cột, đèn, cây, mép cửa ngay sau đầu người: nhìn như mọc ra từ đầu.
- Thứ đứng trên mặt đất vẽ luôn vào tấm nền, hoặc là một lớp giữ đúng `par` của mặt đất (`groundPar`): khác par thì nó trượt trên nền khi máy lia.
- Mỗi thay đổi của storyboard có lớp: thứ hiện ra, màn hình sáng là lớp vẽ đè đúng chỗ (pop, light); đổi dáng là hai lớp cùng chỗ (swap); chớp, trượt, rung dùng lớp của chính nó (blink, move, buzz) — thứ sẽ rung là lớp riêng, không nằm trong tấm nền.
- Chữ trên biển, màn hình, nhãn viết bằng phương thức chữ của phong cách với phông `vi_sign` (chữ in) hoặc `vi_note` (chữ tay): đủ dấu tiếng Việt, số đọc rõ.
- `vi_sign`/`vi_note` là phông hợp nét của phong cách, đủ dấu tiếng Việt; chữ trên phim dùng `vi_sign` của phong cách. Sunbee đặt phông, script không chọn tệp phông.
- Mọi thứ phim có thể làm động (người, đồ được cầm, thứ hiện ra, biến mất, đổi) là một lớp; thứ đứng yên suốt mọi cảnh ở đây thuộc tấm nền.
- Tối đa 12 lớp một nơi (đủ một lớp cho mỗi thay đổi của storyboard): mỗi lớp là một lần vẽ lại cả bức.
- Thế giới vẽ kín khung: không khung nào của phim gần như một màu (từ 95% trở lên). [CODE_BLANK_FRAME]
- Cỡ theo chiều sâu: người và đồ ở xa (sân khấu phía sau, gần đường chân trời) nhỏ hơn ở gần; cùng một hàng thì cùng cỡ; người vừa với ghế, bàn cạnh mình. Đồ vật (điện thoại, thẻ, biển) không to hơn người đứng cạnh nó, trừ lớp dính màn hình (`par` 0).
- Người, vật đứng đúng chỗ mô tả cảnh và Starting places nói, cỡ thật theo chiều sâu; không dời hay vẽ to ai cho shot gần. Máy (zoom tối đa 1,8) không với tới cỡ của một shot thì lint `subject-size` trả về storyboard (thứ nhỏ → shot chèn, người → cỡ rộng hơn); bức chèn vẽ thứ của nó quá nhỏ thì về bước này. Người phụ không bị dồn ra mép khung.
- Bức chèn (thế giới `chèn <shot>`) vẽ đúng thứ của shot đó thật gần, lấp khung, cùng chất liệu, màu, chữ và tay người như ở nơi chốn; mỗi thay đổi trong shot (màn hình đổi, tin nhắn hiện) là một lớp.
- Đồ vật giữ hình dáng và chiều thật của nó: điện thoại dựng dọc (trừ khi lời nói xoay ngang xem video), thẻ, sách, biển đúng tỉ lệ. Một thứ cần "chiếm trọn khung" thì máy quay đẩy vào nó; không xoay hay kéo giãn đồ vật cho vừa khung.

## 11. Lỗi đã gặp

- Zoom 1,45 cắt đôi biển "ỐP ĐIỆN THOẠI" lúc máy dừng; 1,35 giữ trọn: chọn độ zoom theo hộp chữ của biển.
- Chữ "6:40 SÁNG THỨ HAI" đè lên mặt trời đã vẽ: hộp chữ phải ngoài hộp các lớp.
- Người đứng trên vỉa hè mang `par` khác mặt đất trượt trên nền khi máy lia.
- Video code không chèn phụ đề (bản xem, MP4, CapCut): phụ đề làm ở CapCut sau. Chữ trên hình vẫn tránh dải phụ đề để chỗ cho phụ đề CapCut.
- Số "7" của phông nét dày dưới viền đậm đọc thành "1" ("GIẢM 70%" thành "10%"): số trên biển dùng phông `vi_sign`.
