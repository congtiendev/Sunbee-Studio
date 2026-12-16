# Luật chia cảnh (shot-design)

App đọc từng mục `## N.` của file này lúc chạy (phân tích kịch bản, lên shot, prompt ảnh). Chỉ có luật; nguồn, số đo và lịch sử ở `notes.md`.

## 0. Năm nguyên tắc gốc

1. **Kể trước, chọn hình sau:** chọn điều muốn kể, rồi mới chọn cỡ cảnh và góc máy.
2. Một shot dài một góc thì nhàm; góc quá rộng thì không tập trung được vào chi tiết. Sửa bằng nhiều shot ngắn khác cỡ, khác góc, không bằng hiệu ứng.
3. **Chia phải có mục đích:** mỗi shot cho thấy điều shot trước chưa cho thấy; chia vô cớ chỉ tốn lượt tạo ảnh.
4. **Cỡ cảnh = thấy BAO NHIÊU; góc máy = thấy TỪ ĐÂU.** Chọn riêng.
5. Thêm "một cái gì đó lạ" có lý do (§5) để giữ chân người xem.

## 1. Bốn câu hỏi trước mỗi shot (hỏi theo thứ tự)

1. **Người xem cần thấy gì?** Đúng một trong bốn: *nơi chốn*, *việc đang làm*, *cảm xúc*, *chi tiết/đồ vật/kết quả*. Không trả lời được thì bỏ shot.
2. **Cỡ cảnh nào?** Lấy từ câu 1 theo §2, không chọn trước.
3. **Đặt người xem ở đâu?** (không hỏi "góc nào đẹp"): ngang hàng (gần gũi), bên dưới (nhân vật áp đảo), bên trên (nhân vật nhỏ bé), trong mắt nhân vật (POV), bên cạnh (qua vai) — §3.
4. **Nhịp nào** (mở đầu, diễn biến, kết thúc — §4) **và nối shot trước bằng gì?** Thiếu nhịp thì thêm; hai shot liền nhau không cùng cỡ và cùng góc.

## 2. Cỡ cảnh — người xem thấy bao nhiêu

| Cần thấy | `shotSize` | Dùng khi |
|---|---|---|
| nơi chốn, quy mô, ai ở đâu so với ai | `extremeWide` / `wide` | mở nơi mới, mở đầu hành động, kết bằng rời khung |
| việc đang làm (tay, đồ dùng, tư thế) | `medium` | diễn biến, hai người tương tác, người dẫn nói |
| cảm xúc (mặt, mắt) | `closeUp` | phản ứng, câu chốt, quyết định |
| hành động cụ thể, chi tiết, kết quả | `extremeCloseUp` | tay vặn vòi nước, giọt rơi xuống cốc, công tắc, màn hình |

- Trọng tâm câu chuyện quyết định tỉ lệ cỡ: kể nơi chốn → chủ yếu toàn, trung; kể đồ vật → nhiều cận; cả hai → kết hợp.
- Cảnh toàn không mang chi tiết: chữ, đồ nhỏ, tay đang làm gì đặt ở cận/cực cận ngay sau.
- Kể hành động bằng bộ phận khi được (chân bước tới tủ, ngón tay bật công tắc) thay vì cả người: rõ hơn, dễ vẽ hơn.

## 3. Góc máy — đặt người xem đứng ở đâu

| Người xem | `angle` | Cảm giác thường gặp |
|---|---|---|
| đối diện, ngang hàng | `eyeLevel` | gần gũi; mặc định khi người dẫn nói với người xem |
| bên dưới, ngước lên | `lowAngle` | nhân vật to, uy quyền, áp đảo |
| bên trên, nhìn xuống | `highAngle` | nhân vật nhỏ bé, lép vế, bị soi, cô đơn |
| nhìn thẳng xuống mặt phẳng | `topDown` | thao tác trên bàn, đồ bày ra, bản đồ |
| là nhân vật, thấy thứ họ thấy | `pov` | nhập vai: tay mình với tới, màn hình mình đọc |
| đứng cạnh, cùng quan sát | `overShoulder` | thấy một phần nhân vật và thứ họ nhìn; đối thoại, đọc màn hình |
| thế giới chao đảo | `dutch` | choáng, bất ổn; hiếm |

- Góc không có nghĩa cố định: chọn theo cảm giác cảnh cần, không theo bảng máy móc.
- Giữ góc mỗi nhân vật đến khi vị thế đổi: người vừa thắng → máy thấp hơn; người bị bắt quả tang → máy cao hơn.
- Cần thấy thứ nhân vật nhìn (màn hình, giấy, đồ trong tủ) → POV hoặc qua vai; không bắt nhân vật lật màn hình về phía máy.

## 4. Chia một hành động: mở đầu – diễn biến – kết thúc

Mỗi hành động đáng kể chia ba nhịp:
- **Mở đầu:** ai, ở đâu, VÌ SAO bắt đầu (chuông báo thức, cơn khát). Toàn; hoặc cận tác nhân rồi toàn; hoặc cận bộ phận bắt đầu đi.
- **Diễn biến:** từng bước có ý nghĩa. Trung xen cực cận tay/đồ vật; đổi góc giữa các bước (nghiêng → từ trên xuống → POV).
- **Kết thúc:** KẾT QUẢ hoặc sự hoàn tất. Cực cận kết quả, cảnh tận hưởng, hoặc toàn cảnh nhân vật rời khung để lại khung trống.

- Hành động dài = chuỗi bước theo trình tự làm thật, mỗi bước một shot (bước tới tủ → mở tủ → nhìn từ trong tủ → POV lấy đồ → đi ra).
- Mở bằng nguyên nhân (cận điện thoại báo thức trước toàn cảnh giường), cùng luật NGUYÊN NHÂN → DẪN MÁY → PHẢN ỨNG.
- Hậu quả thấy được thì cắt sang hậu quả, shot ngắn, cận (bật công tắc → đèn trần sáng).
- Kết bằng vào/ra khung (gương trống rồi mặt nhô lên; người ra khỏi cửa, khung trống): điểm cắt tự nhiên.

Không chia ba khi: lời giải thích hay ý trừu tượng (chia theo ý và hình minh hoạ); hành động chỉ là phông (cầm bút, ngồi xuống): một shot; lời cho hành động ≤ 1,5 s: 1–2 shot; các shot không cho thấy gì mới: gộp.

## 5. Một cái gì đó lạ — đặt máy vào chỗ của đồ vật

Đặt máy vào chỗ một đồ vật trong cảnh và nhìn ra: từ trong tủ lạnh ra mặt người mở tủ; từ đáy cốc nhìn lên (vành cốc làm khung); từ trong túi lên tay lấy đồ; từ trần nhìn thẳng xuống; sát mặt bàn/sàn nhìn ngang qua đồ vật.
- Phải có lý do: đồ vật là tâm điểm hành động (tủ đang mở, cốc đang rót), hoặc khoảnh khắc là hook/cao trào. Lạ chỉ để lạ là trang trí.
- Mở đầu bằng góc lạ là hook tốt, nhưng khung đầu vẫn có mặt người hoặc chữ (luật HOOK).
- Tối đa một góc lạ mỗi chuỗi hành động và mỗi cảnh; ~1 lần mỗi 30–45 s ở đoạn có hành động, đoạn giải thích không cần.
- JSON: `angle` = góc gần nhất (thường `lowAngle`, `highAngle`, `topDown`); `technique` = "GÓC LẠ: máy đặt ở <chỗ>, nhìn qua <khung tiền cảnh> ra <cái gì>".

## 6. Trình tự, nhịp và độ dài

- Thứ tự hay gặp: nguyên nhân hoặc góc lạ (hook) → toàn mở đầu → bước diễn biến xen cận → hậu quả → kết (tận hưởng hoặc rời khung).
- Nhịp giữa ngắn, nhịp kết giữ lâu nhất; không để mọi shot dài như nhau.
- Ảnh tĩnh cần thời gian để nhìn: mỗi shot ≥ 2 s, trung bình ≥ 2,2 s; hình có chữ cần đọc ≥ 3 s.
- Số shot của cảnh ≤ thời lượng lời ÷ 2,2 (tối thiểu 1; lời tính ở 17,7 ký tự/s): lời 4 s → 1–2 shot. Shot thừa bị bộ dựng bỏ, vẽ thừa là phí lượt ảnh.
- Nhịp giữ phản ứng: sau câu chốt/câu đùa/cú sốc, shot CUỐI cảnh có thể là phản ứng giữ 2–2,5 s không lời (ngơ ngác, sững) — đánh dấu `holdReaction: true`, `purpose` "Phản ứng — giữ …", kèm một âm phản ứng. Shot này phát sau lời nên không tính vào số shot trên; mỗi cảnh được thêm đúng một. [PACE_HOLD_REACTION]
- Chữ cảm thán phản ứng (WTF!?, Hả?!) đặt ở shot phản ứng (cận mặt), không ở shot còn đang giơ vật hay đang kể.
- Lời đọc quyết định độ dài cảnh: không kéo dài lời để nhồi shot. Bộ dựng chỉ cắt ở chỗ nghỉ của giọng.
- Shot toàn/viễn có hành động ≤ 4 s; cảnh ≥ 6 s không để một shot.
- Mỗi shot cho thấy **một điều mới** (thông tin, hành động, phản ứng, câu chốt). Lời chào, giới thiệu kênh, lưu ý, câu cầu nối không có ý mới không thành shot riêng:
  - chào, nhắc nhở nằm trên hình shot trước/sau, không shot người dẫn riêng;
  - liệt kê chủ đề sắp nói: không vẽ hàng icon cả danh sách; mỗi chương có thẻ tên khi tới;
  - tuyên bố kiểu "tôn trọng đời tư, không đánh giá ai": một shot, không thêm biểu tượng trừu tượng (quả địa cầu, khiên);
  - nhân vật phụ chỉ để đùa một câu, không giúp hiểu ý: bỏ.

## 7. Bước phân tích kịch bản phải ghi gì (`visualDescription`)

Phân tích chỉ chia cảnh, không lên shot, nhưng phải ghi đủ để lên shot:
1. Câu đầu **"Người xem cần thấy: …"**: nơi chốn, việc đang làm, cảm xúc hay chi tiết (có thể hai, điều chính trước).
2. Hành động thành các bước theo trình tự thật: mở đầu (kèm nguyên nhân), diễn biến, kết thúc (kết quả thấy được hoặc rời đi). Không gộp "Linh pha cà phê rồi uống".
3. Bộ phận và đồ vật mang hành động: tay làm gì, chân đi đâu, đồ vật nào được chạm và nằm ở đâu từ trước (để gài ở shot rộng).
4. Vị thế và cảm xúc giữa các nhân vật (ai thế trên, ai bị soi, ai cần gần người xem) để chọn góc.
5. Chỗ đáng có góc lạ (nếu có): đồ vật tâm điểm có thể "nhìn ra". Chỉ gợi ý.
6. Cảnh chỉ là lời giải thích của người dẫn: không bịa hành động; ghi hình minh hoạ cho từng ý.

`shotSize` và `cameraMovement` của cảnh gợi ý nhịp chủ đạo, theo điều chính người xem cần thấy.

## 8. Bước lên shot — dịch sang video dựng từ ảnh

Luật tách lớp (skill `image-assets`) áp cho từng shot và thắng khi lệch với mục này; shot vẫn giữ đúng ý.

**Mỗi shot theo ĐÚNG MỘT dòng bảng, không trộn;** `angle` chọn dòng (`pov` → POV, `overShoulder` → Qua vai). Trộn thì ra đôi tay không thuộc về ai. Cần đọc màn hình mà vẫn thấy người: shot qua vai rồi CẮT sang POV hoặc cận màn hình.

| Kỹ thuật | Làm bằng ảnh |
|---|---|
| Toàn mở đầu, bước vào | nền không người + cutout/sprite người toàn thân, trượt vào lúc dựng |
| Cận tay/chân | nền cận (mặt bàn, sàn, cửa tủ) + sprite CHỈ bàn tay/chân, 8 khung một nhịp liền; tay từ góc người làm vào từ mép dưới-phải |
| Cực cận đồ vật biến đổi | nền cận + sprite đồ vật 8 khung (đèn sáng, cốc đầy dần); hoặc ảnh tĩnh + đẩy máy nếu chỉ cần kết quả |
| Hậu quả | hai shot: cận tay bật công tắc (sprite), rồi cận đèn đã sáng (ảnh tĩnh hoặc sprite tối → sáng) |
| Góc thấp / cao | nền đúng góc (thấp: thấy trần; cao: sàn làm nền) + sprite CÙNG góc (dưới cằm / đỉnh đầu); sprite ngang tầm trên nền góc thấp là lộ |
| POV | nền = thứ nhân vật thấy + sprite tay vào từ mép dưới; nền KHÔNG có lưng, vai, đầu người đó |
| Qua vai | VẼ SẴN vai, đầu ở tiền cảnh VÀ tay cùng đồ họ cầm ở đúng chỗ thân người, khuất một phần; KHÔNG sprite tay riêng; vai là khối đơn giản ở mép |
| Góc lạ qua một khung | ba lớp: nền xa đơn giản → sprite nhân vật cùng góc → cutout KHUNG TIỀN CẢNH trên cùng (kệ tủ viền mép, vành cốc rỗng giữa) |
| Rời khung | cutout trượt ra, nền giữ thêm một nhịp trống; hoặc shot kế là nền cửa/góc phòng không người (dùng lại) |
| Gương trống rồi người nhô lên | nền gương không người + sprite đầu–vai nhô từ mép dưới |

**`placement` người ngồi/đứng** (bộ dựng đọc câu này):
- Ngồi: "ngồi trên MẶT ĐỆM ghế/sofa (mông trên đệm, lưng tựa lưng ghế, chân chạm sàn)", rồi "ở cuối sofa bên trái/phải, phía xa/gần máy".
- Không viết "đầu sofa", "đầu ghế", "trên lưng ghế", "trên tay vịn" (bị đọc thành ngồi trên lưng tựa); viết "ở cuối sofa phía …".
- Đứng: "đứng trên sàn, hai chân chạm sàn ở …".

**Tay, cánh tay, bàn chân: ghi TÊN chủ** ("bàn tay trái của Bố Linh cầm Điện thoại"), không "bàn tay đàn ông trung niên", để app ghép dáng vẻ, ảnh mẫu và kiểm ảnh được. Không tả lại áo/cổ tay áo bằng chữ.

**Chi phí ảnh:**
- Ba nhịp thường cần: nền toàn (hoặc dùng lại), nền cận cho chi tiết, sprite tay/đồ vật. Nhịp trung có thể là đẩy máy trên ảnh toàn nếu chi tiết đã rõ.
- Cùng nơi, cùng góc → dùng lại nền (mô tả y hệt), theo bảng dùng chung. Góc lạ và khung tiền cảnh là ảnh riêng: chỉ dùng khi đáng.
- Sprite động tác (phát một lượt: với tay, đứng dậy, cầm lên) cần shot ≥ 2,4 s mang trọn một câu: động tác chiếm ≤ 70% shot rồi dừng một nhịp; lời ngắn hơn thì gộp với câu kề bên. Ngắn hơn 1,5 s dùng ảnh tĩnh, cutout trượt hoặc chuyển động máy.
- Cảnh không được đứng như ảnh chụp: shot > 2,5 s mà nền có thứ ngoài đời đang chuyển động (quạt, màn hình, đồng hồ, cây lá, nước, rèm, khói, xe, người xa) hoặc người đang làm việc tay (lăn chuột, cuộn màn hình, gõ phím) thì thứ đó là một sprite lặp riêng 8 khung (4×2) — chỉ vật/bàn tay, đúng chỗ của nó trên nền, nền vẽ chỗ đó giống khung 1 — vẽ đúng chỗ trong ảnh cảnh mẫu. Ghi rõ trong `requiredAssets` từng vật tự động có trong shot: điện thoại rung, con trỏ chuột, ô bình luận/thông báo hiện lần lượt, quạt quay — mỗi thứ một lớp, không vẽ chết vào nền.
- Người cỡ trung/cận: sprite 4 khung (2×2), giữ nguyên đầu–vai–hông, chỉ đổi mắt, miệng, một tay; đổi dáng lớn = shot/ảnh mới, cắt ở chỗ ngắt lời.
- Đoạn người dẫn giải thích: không ba nhịp, không góc lạ; hình minh hoạ theo ý, bố cục A–D.

## 9. Viết prompt ảnh theo cỡ cảnh và góc máy

Mỗi ảnh vẽ đúng cỡ và góc của shot, ghi thành câu cụ thể về **độ cao máy, hướng nhìn, tiền cảnh và hậu cảnh**. Ngôn ngữ phẳng: không từ ảnh chụp/3D (bokeh, depth of field, glow, reflection…); tiền cảnh gần máy là khối đơn giản màu phẳng, không "mờ".

| Shot | Câu trong prompt |
|---|---|
| Toàn | "wide shot of the whole <place> seen from <corner>, the character small and full body with feet on the floor" |
| Trung | "medium shot from the waist up, both hands and the <object> they use clearly visible" |
| Cận mặt | "close-up, head and shoulders fill most of the frame, cut at the bottom edge" |
| Cực cận | "extreme close-up of <the hand turning the tap>; the <tap> fills about a third of the frame and keeps its real size, the surroundings are only its nearby surface" |
| Ngang tầm mắt | "camera at the character's eye height, the horizon line across the middle of the frame" |
| Góc thấp | "low camera near the floor looking up at <name>; we see under the chin and the ceiling edge behind the head (no lamp or hanging object above the middle), the horizon low, the figure looming larger" |
| Góc cao | "high camera above looking down at about 45 degrees; the top of the head and shoulders visible, the floor fills the background, the figure small" |
| Từ trên xuống | "straight top-down view, the <surface> fills the frame, objects lying flat" |
| POV | "first-person view through <name>'s eyes: their right hand enters from the lower-right edge reaching toward <object>; <name>'s face is not visible" |
| Qua vai | "over-the-shoulder view: the back of <name>'s head and one shoulder as a large simple flat shape at the <left/right> edge in the foreground, <what they look at> in the middle" |
| Góc lạ (khung tiền cảnh) | nền: "view from inside the <fridge> looking out toward the open doorway, a simplified <kitchen> beyond"; khung: "only the inside edges of the <fridge>: shelves with <items> around the borders, the middle left open"; sprite: "<name> leaning in and looking straight toward the camera, seen from slightly below" |
| Nghiêng khung | "the whole frame tilted about 12 degrees" |

- Nền cận có người đứng trước (shot cận mặt/đầu-vai): để TRỐNG tường phẳng ở dải giữa-trên (30–70% bề ngang, từ mép trên xuống ~45%) — chỗ đầu người. Đèn treo, khung ảnh, cây, cửa sổ lệch hẳn sang bên hoặc ra ngoài khung; không vật nào buông từ mép trên xuống giữa (sẽ thành mũ/sừng trên đầu). Ghi kiểu: "the middle-top of the wall is plain and empty; the lamp hangs near the left edge".
- Nền và sprite của cùng một shot ghi CÙNG góc (cùng độ cao máy, hướng nhìn): nền góc thấp thì sprite cũng "seen from below".
- Cảnh toàn không gánh chữ hay đồ nhỏ cần đọc: chúng ở ảnh cận.
- Sprite tay/chân chỉ vẽ đúng bộ phận đó (cắt ở cổ tay/cổ chân tại mép khung), cùng tay áo, ống quần, màu da với nhân vật.
- Shot có ảnh cảnh mẫu: khung 1 của sprite vẽ ĐÚNG tư thế, hướng quay, cỡ cảnh của người/vật đó trong ảnh mẫu; động tác đi tiếp từ tư thế ấy. Ghi kiểu: "frame 1 matches the pose in the scene thumbnail exactly".
- Người ngồi không cắt ở mép (toàn/trung): vẽ cả ghế/ghế đẩu và chân xuống tới bàn chân chạm sàn, không cắt ở giữa đùi. Cắt ngang thì cắt ĐÚNG mép dưới khung, ghi rõ "cut at the bottom edge at the waist".
- Dải mặt bàn ở nền: một băng thẳng chạy ngang hết mép dưới, mép trước song song mép khung — không bàn tròn, bàn oval hay góc bàn chéo.
- Vật có chữ/số mà lời nhắc (lịch "11", biển, màn hình) vẽ ĐÚNG chữ/số đó, to rõ; không để trống.

## 10. Tự kiểm trước khi trả lời

1. Mỗi shot nói được người xem thấy gì mới (không thì gộp); cỡ khớp điều đó; góc chỉ đổi khi vị thế/cảm giác đổi.
2. Hành động đáng kể đủ ba nhịp; kết cho thấy kết quả, hoàn tất hoặc rời khung.
3. Shot toàn/viễn có hành động ≤ 4 s; không cảnh ≥ 6 s chỉ một shot; mỗi shot ≥ 2 s, số shot ≤ lời ÷ 2,2.
4. ≤ 1 góc lạ mỗi chuỗi và mỗi cảnh, có lý do; mở bằng góc lạ thì khung đầu có mặt người hoặc chữ.
5. Bước giữa ngắn hơn nhịp kết; không ba shot liền cùng cỡ, cùng góc, độ dài lệch ≤ 0,5 s.
6. Mỗi shot đúng một dòng bảng §8; nền và sprite cùng góc; cùng nơi cùng góc thì dùng lại ảnh.

## 11. Ví dụ trọn vẹn

Ví dụ liệt kê đủ nhịp. Số shot thật theo §6: lời ngắn hơn thì gộp/bỏ bước giữa trước, giữ hook hoặc nguyên nhân, mở đầu và kết.

**A. "Sáng nào Linh cũng tự pha một ly cà phê phin."** Cần thấy: việc làm, kết quả.
1. cận · `lowAngle` · GÓC LẠ từ đáy ly nhìn lên, mặt Linh cúi nhìn (hook có mặt người) — nền trần bếp + sprite Linh thấy từ dưới + cutout vành ly.
2. toàn · Linh bước tới bàn, phin và ly đã trên bàn (gài đồ) — nền bếp không người + cutout trượt vào.
3. cực cận · `topDown` · tay xúc cà phê vào phin — nền mặt bàn + sprite tay.
4. trung · rót nước vào phin — đẩy máy trên ảnh 2 + sprite rót.
5. cực cận · giọt rơi, ly đầy dần (hậu quả) — sprite 8 khung.
6. trung · nhấp một ngụm, thở ra (kết, giữ lâu nhất).

**B. "Chuông báo thức reo, Tùng lồm cồm dậy rồi lê ra khỏi phòng."** cực cận điện thoại báo "06:00" (nguyên nhân) → toàn · `highAngle` · Tùng trong chăn mở mắt (vẽ sẵn; nhỏ bé, mệt) → cận mặt ngái ngủ đã ngồi dậy (vẽ sẵn tư thế mới, cắt nhảy thay sprite) → cực cận · `topDown` · chân xỏ dép → toàn · Tùng ra cửa, rời khung, khung trống (kết).

**C. "Khát quá, Minh mở tủ lạnh lấy hộp sữa."** chân bước tới (cực cận) → tay kéo cửa tủ (cực cận) → trung · `lowAngle` · GÓC LẠ từ trong tủ nhìn ra (nền bếp + sprite Minh + cutout kệ) → cận · `pov` · tay phải vào từ mép dưới-phải cầm hộp sữa → toàn · Minh đi ra, cửa tủ khép (kết).

**D. Người dẫn: "Một ly cà phê có khoảng 95 mg caffeine."** Không phải hành động: không ba nhịp, không góc lạ. Một shot trung người dẫn (bố cục A) + item ly cà phê, chữ "95 mg" hiện đúng lúc nhắc; có thể thêm shot cận item nhấn con số.

## 12. Biểu cảm khuôn mặt

1. Mỗi người trong một shot mang MỘT tâm trạng, chọn theo Ý của câu đang nói (không theo từng chữ), giữ suốt shot. Đổi khi ý đổi: hết câu hoặc sang shot mới, không đổi giữa câu.
2. Tâm trạng vẽ trên CẢ mặt cùng lúc — lông mày, mắt, khóe miệng cùng một ý:

| Tâm trạng | Lông mày | Mắt | Miệng |
|---|---|---|---|
| Bình thường | ngang | mở vừa | khép phẳng |
| Vui | nhướng nhẹ | mở sáng hoặc cong cười | cong lên |
| Buồn | đầu trong nhướng lên | mí sụp, nhìn xuống | khóe trễ, nhỏ |
| Lo, ngại | nhíu, đầu trong nhướng | liếc bên | nhỏ, méo một bên |
| Bực, nghi | hạ thấp, chụm giữa | nheo, liếc | mím lệch |
| Ngạc nhiên | nhướng cao | mở to | tròn nhỏ |
| Tự đắc, mỉa | một bên nhướng | nửa mí | nhếch một bên |

3. Miệng lúc nói nhỏ và giữ đúng tâm trạng (buồn nói miệng trễ, vui nói miệng cong); không hở răng.
4. NHE RĂNG chỉ đi cùng TRỐ MẮT (sốc, đau, sợ, cạn lời): một mặt giữ nguyên ở nhịp phản ứng, không chen vào lúc đang nói.
5. Người nghe phản ứng bằng MẮT (liếc, nheo, mở to), miệng khép.
6. Chớp mắt ngắn (~0,2 s) mỗi 2–3 s; nhắm mắt lâu (~1 s) là thở dài, nhớ lại, hài lòng — có chủ ý, không rải ngẫu nhiên.
7. Đổi mặt là một nhịp diễn: giữ mặt cũ cho người xem đọc rồi đổi hẳn, giữ mặt mới ≥ 1 s; đầu và thân đứng yên khi mặt đổi.
8. Biểu cảm là điều cần xem thì đi cận; khung toàn không trông vào nét mặt.
