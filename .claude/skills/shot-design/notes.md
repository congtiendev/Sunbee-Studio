# shot-design — ghi chú (app không đọc file này)

Nội dung cũ của SKILL.md, giữ nguyên văn: bài học, nguồn đã học, số đo, lịch sử lỗi và phần "trong code". Luật app đọc lúc chạy nằm ở `rules.md` (cùng số mục). Đổi luật thì sửa `rules.md`; file này chỉ để tra lý do và nguồn.

---

# Chia cảnh (shot) — cách đạo diễn nghĩ

Phạm vi: **chọn shot nào, theo thứ tự nào, cỡ gì, góc gì, dài bao lâu**, và bước phân tích kịch bản phải ghi gì để chọn được. Cách tách lớp, sprite, tái sử dụng ảnh, ảnh thật: skill `image-assets` (luật trong code: `ASSET_LAYER_RULE`). Dựng, chuyển cảnh, âm, chữ: skill `capcut-editing`. Khi skill này lệch với luật tách lớp thì **luật tách lớp thắng**, vì ảnh phải ghép được mà không lộ. Nó vẫn phải giữ đúng ý của shot.

Học từ 6 video hướng dẫn của kênh daikoanhai (xem "Nguồn đã học" ở cuối). Mỗi mục ghi **cách người dạy quyết định** trước, rồi đến số đo.

## 0. Năm nguyên tắc gốc

1. **Kể trước, chọn hình sau.** Quy trình sai là chọn cỡ cảnh rồi mới nghĩ quay gì. Quy trình đúng là chọn điều muốn kể trước, rồi mới chọn cỡ cảnh và góc máy để kể điều đó.
2. **Một cảnh quay dài, một góc máy thì nhàm chán, và góc quá rộng thì người xem không tập trung được vào chi tiết nào.** Đây là hai lỗi mà video hướng dẫn nào cũng chỉ ra đầu tiên. Cách sửa không phải "thêm hiệu ứng" mà là chia hành động thành nhiều shot ngắn, khác cỡ và khác góc.
3. **Chia cảnh phải có mục đích.** Chia không hợp lý, không có mục đích thì chỉ tốn thời gian quay và dựng (ở đây: tốn lượt tạo ảnh) mà video vẫn chán. Mỗi shot phải trả lời được "người xem thấy gì ở đây mà shot trước chưa cho thấy?".
4. **Cỡ cảnh quyết định người xem thấy BAO NHIÊU. Góc máy quyết định người xem thấy TỪ ĐÂU.** Hai câu hỏi khác nhau, chọn riêng.
5. **Để giữ chân người xem cần "một cái gì đó lạ lạ".** Chia mở đầu – diễn biến – kết thúc mới chỉ là bắt đầu. Một góc nhìn bất ngờ, có lý do, làm người xem thấy đặc biệt.

## 1. Bốn câu hỏi trước mỗi shot (hỏi theo thứ tự)

1. **Ở nhịp này, người xem cần thấy điều gì?** Trả lời bằng MỘT trong bốn: *nơi chốn* (đang ở đâu), *việc đang làm* (đang làm gì), *cảm xúc* (thấy thế nào), *chi tiết hay đồ vật* (cụ thể cái gì, kết quả gì). Không trả lời được thì shot đó không cần có.
2. **Vậy cỡ cảnh nào?** Lấy từ câu 1 theo bảng §2. Không chọn cỡ cảnh trước câu 1.
3. **Đặt người xem đứng ở đâu?** Không hỏi "góc nào đẹp nhất" mà hỏi "muốn người xem ở vị trí nào trong cảnh này": ngang hàng (gần gũi), bên dưới (nhân vật áp đảo), bên trên (nhân vật nhỏ bé), trong mắt nhân vật (POV), bên cạnh nhân vật (qua vai). Bảng §3.
4. **Shot này là nhịp nào của hành động** (mở đầu, diễn biến hay kết thúc, §4) **và nối với shot trước bằng gì?** Thiếu nhịp nào thì thêm; hai shot liền nhau không cùng cỡ và cùng góc.

## 2. Cỡ cảnh — người xem thấy bao nhiêu

| Người xem cần thấy | Cỡ cảnh | `shotSize` | Dùng khi |
|---|---|---|---|
| Nơi chốn, quy mô, ai ở đâu so với ai | viễn / toàn | `extremeWide` / `wide` | mở một nơi mới, mở đầu một hành động, kết bằng nhân vật rời khung |
| Việc đang làm (tay, đồ dùng, tư thế) | trung | `medium` | diễn biến của hành động, hai người tương tác, người dẫn nói |
| Cảm xúc (mặt, mắt, phản ứng) | cận | `closeUp` | phản ứng, câu chốt, quyết định |
| Một hành động cụ thể, một chi tiết, một kết quả | cực cận / đặc tả | `extremeCloseUp` | tay vặn vòi nước, thìa cà phê, giọt rơi xuống cốc, công tắc, màn hình |

- **Trọng tâm câu chuyện quyết định tỉ lệ các cỡ.** Cùng một việc "lấy đồ đi ra ngoài": muốn kể *căn phòng bừa bộn* thì chủ yếu toàn và trung; muốn kể *mang theo những gì* thì cận nhiều hơn; muốn kể cả hai thì kết hợp, video kể được nhiều hơn mỗi bản riêng.
- **Cảnh toàn không mang chi tiết.** Thứ người xem phải đọc hay nhận ra (chữ, đồ vật nhỏ, tay đang làm gì) không đặt ở cảnh toàn; đặt ở cận hoặc cực cận ngay sau.
- **Kể hành động bằng bộ phận khi được.** Video mẫu thường cho thấy hành động qua bàn tay hay bàn chân cận (chân bước tới tủ lạnh, tay mở cửa tủ, ngón tay bật công tắc, chân xỏ dép) thay vì cả người. Gọn, rõ, và với video từ ảnh thì dễ vẽ hơn nhiều so với đổi tư thế cả người (§8).

## 3. Góc máy — đặt người xem đứng ở đâu

Đổi góc máy là đổi **vị trí của người xem**, nên cảm giác khi nhìn nhân vật đổi theo. Nâng hay hạ máy vài phân đã đủ đổi cách người xem nhìn một nhân vật.

| Muốn người xem | Góc | `angle` | Cảm giác thường gặp |
|---|---|---|---|
| đứng đối diện, ngang hàng với nhân vật | ngang tầm mắt | `eyeLevel` | gần gũi, trò chuyện; mặc định cho người dẫn nói với người xem |
| ở phía dưới nhân vật, ngước lên | góc thấp | `lowAngle` | nhân vật to hơn, uy quyền, mạnh mẽ, áp đảo |
| ở phía trên nhân vật, nhìn xuống | góc cao | `highAngle` | nhân vật nhỏ bé, lép vế, bị soi, cô đơn |
| nhìn thẳng xuống một mặt phẳng | từ trên xuống | `topDown` | thao tác trên bàn, đồ vật bày ra, bản đồ |
| TRỞ THÀNH nhân vật, thấy đúng thứ nhân vật thấy | POV | `pov` | nhập vai: tay mình với tới, màn hình mình đang đọc |
| đứng ngay bên cạnh, cùng nhân vật quan sát | qua vai | `overShoulder` | thấy một phần nhân vật và cả thứ họ đang nhìn; đối thoại, đọc màn hình |
| thấy thế giới chao đảo | nghiêng khung | `dutch` | choáng, bất ổn; hiếm |

- **Không có nghĩa cố định.** Góc thấp không phải lúc nào cũng là mạnh mẽ, góc cao không phải lúc nào cũng là yếu đuối. Điều quan trọng là góc đổi thì vị trí người xem đổi, và cảm giác đổi. Chọn theo cảm giác cảnh cần, không theo bảng một cách máy móc.
- **Đổi góc khi vị thế đổi.** Trong một đoạn đối thoại hay một cảnh, giữ góc của mỗi nhân vật cho đến khi quan hệ giữa họ đổi (người vừa thắng lý lẽ thì hạ máy xuống thấp hơn ở shot của họ; người bị bắt quả tang thì nâng máy lên cao).
- **POV và qua vai** dùng khi người xem cần thấy cái nhân vật đang nhìn (màn hình, tờ giấy, đồ trong tủ). Không bắt nhân vật lật màn hình về phía máy.

## 4. Chia một hành động: mở đầu – diễn biến – kết thúc

Công thức đúc kết của video mẫu: **từ giờ khi làm bất kỳ hành động nào, chia nó làm ba cảnh: mở đầu, diễn biến, kết thúc.**

| Nhịp | Chức năng | Cỡ và góc thường dùng |
|---|---|---|
| **Mở đầu** | cho biết ai, ở đâu, và VÌ SAO bắt đầu (tác nhân: chuông báo thức, cơn khát, tiếng gõ) | toàn, hoặc cận tác nhân trước rồi toàn; hoặc cận bộ phận bắt đầu đi (chân bước tới) |
| **Diễn biến** | cho thấy việc đang làm, từng bước có ý nghĩa | trung xen cực cận tay/đồ vật; đổi góc giữa các bước (nghiêng → từ trên xuống → POV) |
| **Kết thúc** | cho thấy KẾT QUẢ hoặc sự hoàn tất | cực cận kết quả (cốc cà phê đầy, đèn sáng lên), cảnh tận hưởng (nhấp ngụm cà phê), hoặc toàn cảnh nhân vật rời khung rồi khung trống |

- **Một hành động dài có thể là một chuỗi nhiều bước**, mỗi bước là một shot, nối tiếp nhau theo đúng trình tự làm thật. Ví dụ rửa mặt buổi sáng: thức dậy → soi gương → bật điện → mở vòi nước → rửa mặt → soi gương lần nữa → bước ra ngoài. Lấy đồ trong tủ lạnh: bước tới tủ → mở tủ → nhìn từ trong tủ ra → POV lấy đồ → lấy xong đi ra.
- **Mở bằng nguyên nhân.** Video mẫu thức dậy mở bằng cận điện thoại báo thức đang kêu "để người xem biết lý do mình thức dậy", rồi mới đến toàn cảnh người trên giường. Trùng với luật NGUYÊN NHÂN → DẪN MÁY → PHẢN ỨNG đang có trong code: giữ cả hai.
- **Hành động có hậu quả nhìn thấy được thì cho thấy hậu quả.** Bật công tắc thì cắt sang đèn trần sáng lên; rót nước thì cắt sang giọt cà phê rơi xuống cốc. Shot hậu quả ngắn, cận.
- **Kết bằng vào/ra khung.** Nhân vật bước vào một khung đang trống (gương trống rồi mặt nhân vật nhô lên), hoặc bước ra khỏi khung để lại khung trống (cửa đóng lại, góc bếp trống). Đó là điểm cắt tự nhiên sang cảnh sau.

**Khi KHÔNG chia ba:**
- Lời giải thích của người dẫn, hay một ý trừu tượng, không phải là hành động: chia theo ý và theo hình minh hoạ (§1 câu 1), không chia ba nhịp.
- Hành động chỉ là phông, người xem không cần biết nó diễn ra thế nào (cầm cây bút, ngồi xuống ghế): một shot, hoặc lướt qua.
- Lời đọc cho hành động quá ngắn (≤ 1,5 giây): một đến hai shot. Đừng nhồi ba ảnh vào hơn một giây.
- Đã chia mà các shot không cho thấy thêm gì mới: gộp lại.

## 5. Một cái gì đó lạ — đặt máy vào chỗ của đồ vật

Sau khi đã chia, video mẫu thêm vài shot có góc nhìn người xem không ngờ tới, "để giữ chân người xem và làm người xem cảm thấy đặc biệt". Cách làm chung là **đặt máy vào chỗ của một đồ vật trong cảnh** và nhìn ra từ đó:
- từ trong tủ lạnh nhìn ra mặt người đang mở tủ;
- từ đáy cốc nhìn lên (vành cốc tròn làm khung, mặt người ở giữa);
- từ trong túi hay hộp nhìn lên tay đang lấy đồ;
- từ trần nhà nhìn thẳng xuống người đang làm việc;
- từ mặt bàn hay sát sàn nhìn ngang qua đồ vật.

Khi dùng và giới hạn:
- **Phải có lý do kể chuyện**: đồ vật đó là tâm điểm của hành động (cái tủ đang được mở, cái cốc đang được rót), hoặc khoảnh khắc là hook hay cao trào. Góc lạ chỉ để lạ thì là trang trí.
- **Mở đầu bằng góc lạ là một hook tốt.** Bản hoàn chỉnh của video pha cà phê mở bằng shot nhìn qua đáy cốc, rồi mới đến toàn cảnh. Góc lạ ở shot đầu vẫn phải có mặt người hoặc chữ (luật HOOK).
- **Tối đa một góc lạ cho một chuỗi hành động**, và thưa trong cả video (khoảng một lần mỗi 30–45 giây ở đoạn có hành động; đoạn giải thích không cần). Lạm dụng thì hết lạ.
- Trong JSON: `angle` là góc gần nhất trong danh sách (thường `lowAngle`, `highAngle` hoặc `topDown`), `technique` ghi rõ "GÓC LẠ: máy đặt ở <chỗ>, nhìn qua <khung tiền cảnh> ra <cái gì>".

## 6. Trình tự, nhịp và độ dài

Đo từ các đoạn demo "sau khi chia" của video mẫu (mốc cắt cảnh dò bằng ffmpeg trên vùng hình):

| Loại shot | Độ dài đo được | Ghi chú |
|---|---|---|
| Hook mở đầu (góc lạ, cận nguyên nhân) | 1–2,5 s | báo thức 2,5 s; nhìn qua đáy cốc ~1 s |
| Toàn cảnh mở đầu hành động | 2–3 s | đủ để biết ở đâu, ai |
| Bước giữa: cận tay/chân, trung thao tác | 0,6–2 s | ngắn nhất trong chuỗi; chân bước 0,7 s, tay mở tủ 0,6 s |
| Hậu quả (đèn sáng, giọt rơi) | 0,9–1,5 s | |
| Kết thúc: tận hưởng, rời khung, khung trống | 2–5,5 s | **giữ lâu nhất** trong chuỗi |
| Bản hoàn chỉnh cả chuỗi | trung bình ~1,4 s/shot | pha cà phê 12 s = 9 shot |

- **Nhịp giữa ngắn, nhịp kết dài.** Một chuỗi hành động nhanh dần ở diễn biến rồi dừng lại ở kết quả. Không để mọi shot dài như nhau.
- **Thứ tự hay gặp:** nguyên nhân hoặc góc lạ (hook) → toàn mở đầu → các bước diễn biến xen cận → hậu quả → kết (tận hưởng hoặc rời khung).
- **Một shot rộng không giữ quá ~4 s khi có hành động.** Video mẫu "trước khi sửa" dùng một cảnh 8 giây rộng cho thức dậy và một cảnh dài cho pha cà phê: chính là ví dụ nhàm chán.
- **Video dựng từ ảnh tĩnh chậm hơn video quay (22/11/2026, người dùng xem V4: "tốc độ hơi nhanh, người xem chưa kịp nhìn, giảm tốc độ, tăng thời gian, có ngắt nghỉ").** Con số ~1,4 s/shot ở bảng trên là của phim quay, người xem thấy chuyển động liên tục; ảnh tĩnh cần thời gian để nhìn. Mỗi shot ≥ 2 s, trung bình ≥ 2,2 s; hình có chữ cần đọc ≥ 3 s. Số shot của cảnh ≤ thời lượng lời ÷ 2,2 (tối thiểu 1): lời 4 s thì 1–2 shot, không phải 4. Tự kiểm `tooFastShots` hỏi lại AI khi vi phạm. Khi dựng, mỗi shot được giữ tối thiểu 2,2 s (`MIN_HOLD_MS`) và cú cắt chỉ rơi vào chỗ nghỉ của giọng, nghỉ thêm ở dấu câu — xem `capcut-editing` §9 "Nhịp".
- **Số shot ≤ số shot lời đọc chở được:** khoảng (giây lời + 0,6) ÷ 1,5, tính từ độ dài lời ở tốc độ đọc 17,7 ký tự/giây. Lời 2 giây là 1 shot. Bước dựng bỏ shot thừa (`shot-trim.ts`), nên vẽ thừa là phí lượt tạo ảnh (V4 cảnh 6 và 9, 22/11). Tự kiểm `shotsVoiceCarries` hỏi lại AI khi vượt.
- Ở video từ ảnh, độ dài cảnh do lời đọc quyết định: các shot chia trong thời lượng lời của cảnh. Lời ngắn thì ít shot hơn, không kéo dài lời để nhồi shot.
- **Đoạn dẫn, lời chào, lưu ý, câu cầu nối không có ý mới thì không thành shot riêng** (28/11/2026, đánh giá V37: 57 giây chào, nhắc đeo tai nghe, giải thích "chuyện ấy", nhân vật luật sư, quả địa cầu và khiên trước khi vào nội dung). Mỗi shot phải cho người xem thấy **một điều mới**: một thông tin, một hành động, một phản ứng hoặc một câu chốt.
  - Câu chào, giới thiệu kênh, nhắc nhở nằm trên hình của shot trước hoặc shot sau, không có shot người dẫn riêng.
  - Liệt kê chủ đề sẽ nói (hẹn hò, hôn nhân, công sở…) thì không vẽ một hàng icon cho cả danh sách; mỗi chương có thẻ tên của nó khi tới chương đó.
  - Câu tuyên bố "tôn trọng đời tư, không đánh giá ai" gom vào **một** shot, không dựng thêm hình biểu tượng trừu tượng (quả địa cầu, khiên, vạch).
  - Nhân vật phụ chỉ để đùa một câu (luật sư nhỏ) mà không giúp hiểu ý thì bỏ.

## 7. Bước phân tích kịch bản phải ghi gì (`visualDescription`)

Bước phân tích chỉ chia cảnh, không lên shot, nhưng phải ghi đủ để bước lên shot chia đúng:

1. **Câu đầu tiên: "Người xem cần thấy: …"**: điều chính của cảnh là nơi chốn, việc đang làm, cảm xúc hay đồ vật/chi tiết nào (có thể hai điều, nêu điều chính trước). Đây là câu 1 của §1, trả lời ở cấp cảnh.
2. **Hành động viết thành các bước theo đúng trình tự làm thật**, có nhịp mở đầu (kèm nguyên nhân nếu có), các bước diễn biến, và kết thúc (kết quả nhìn thấy được, hoặc nhân vật rời đi). Không viết gộp "Linh pha cà phê rồi uống".
3. **Bộ phận và đồ vật mang hành động**: tay làm gì, chân đi đâu, đồ vật nào được chạm vào và nằm ở đâu từ trước (để gài ở shot rộng).
4. **Vị thế và cảm xúc giữa các nhân vật** (ai đang ở thế trên, ai bị soi, ai cần gần gũi với người xem), để bước lên shot chọn góc.
5. **Chỗ đáng có góc lạ** (nếu có): đồ vật nào là tâm điểm có thể "nhìn ra" được. Chỉ gợi ý, không bắt buộc.
6. Cảnh chỉ là lời giải thích hay câu nói của người dẫn thì không bịa hành động. Ghi hình minh hoạ cho từng ý.

`shotSize` và `cameraMovement` của cảnh là gợi ý cho nhịp chủ đạo: lấy theo điều chính mà người xem cần thấy.

## 8. Bước lên shot — dịch sang video dựng từ ảnh

Mỗi kỹ thuật của video quay thật có cách làm bằng ảnh. Luật tách lớp (vẽ sẵn hay tách rời, kiểm (a)–(g), sprite) vẫn áp dụng cho từng shot.

**MỖI SHOT THEO ĐÚNG MỘT DÒNG của bảng dưới, không trộn hai dòng.** `angle` của shot chọn dòng: `pov` → dòng POV, `overShoulder` → dòng Qua vai. Lỗi gốc (V4 cảnh 25/2, 28/1–2, 25/11/2026): nền làm theo dòng Qua vai (vẽ sẵn lưng chàng trai) còn sprite làm theo dòng POV (hai bàn tay to vào từ mép dưới) → ghép lên thành đôi tay không thuộc về ai, lơ lửng giữa khung, điện thoại "dưới mép bàn" lại nổi lên trên bàn. Cần đọc màn hình mà vẫn muốn thấy người: shot qua vai (vẽ sẵn cả người, tay và máy, màn hình nhỏ) rồi CẮT sang shot POV hoặc cận màn hình riêng.

| Kỹ thuật | Làm bằng ảnh thế nào |
|---|---|
| Toàn mở đầu, nhân vật bước vào | nền nơi chốn không người + cutout/sprite người đứng toàn thân; vào khung bằng chuyển động lúc dựng (cutout trượt vào) |
| Cận tay/chân làm việc | nền cận (mặt bàn, sàn, cánh cửa tủ) + sprite CHỈ bàn tay/bàn chân 8 khung một nhịp liền (với tới → cầm, đặt chân → xỏ dép); tay nhìn từ góc người làm thì tay phải vào từ mép dưới-phải |
| Cực cận đồ vật biến đổi (đèn sáng, giọt rơi, cốc đầy dần) | nền cận + sprite đồ vật biến đổi (8 khung), hoặc ảnh tĩnh + cú đẩy máy nếu chỉ cần thấy kết quả |
| Hậu quả (bật công tắc → đèn sáng) | hai shot: cận tay bật công tắc (sprite tay), rồi cận đèn trần đã sáng (ảnh tĩnh, hay sprite tối → sáng) |
| Góc thấp / góc cao | nền vẽ theo đúng góc đó (thấp: thấy trần và đèn; cao: thấy sàn làm nền) + sprite vẽ CÙNG góc (thấp: thấy dưới cằm; cao: thấy đỉnh đầu). Sprite ngang tầm mắt đặt lên nền góc thấp là lộ ngay |
| POV | nền là thứ nhân vật nhìn thấy (bên trong tủ lạnh, mặt bàn, màn hình) + sprite tay đi vào từ mép dưới; nền KHÔNG có lưng, vai hay đầu của chính người đó |
| Qua vai | VẼ SẴN vai và đầu người ở tiền cảnh, VÀ cả tay cùng đồ người đó đang cầm (điện thoại, giấy, cốc) ở đúng chỗ thân người, khuất một phần sau vai/mép bàn; KHÔNG sprite tay riêng của người đó. Vai là một khối hình đơn giản ở mép khung |
| Góc lạ nhìn qua một khung (tủ lạnh, đáy cốc, miệng túi) | ba lớp: nền xa (phòng, trần, đơn giản hoá) → sprite nhân vật (cùng góc nhìn) → **cutout KHUNG TIỀN CẢNH** đặt TRÊN cùng (kệ tủ và đồ trong tủ viền quanh mép, vành cốc tròn có lỗ trống ở giữa). Theo luật "đồ vật che nhân vật đứng yên → cutout riêng đặt trên nhân vật" |
| Rời khung, khung trống | cutout nhân vật trượt ra khỏi khung lúc dựng; nền giữ thêm một nhịp trống; hoặc shot kế là nền cửa/góc phòng không người (ảnh nền dùng lại) |
| Gương trống rồi người nhô lên | nền gương/bồn rửa không người + sprite đầu–vai nhô lên từ mép dưới (một nhịp liền) |

**Viết `placement` của người ngồi/đứng cho không thể hiểu sai.** Bộ dựng và AI xếp lớp đọc câu này để đặt sprite lên nền.
- Người NGỒI: ghi rõ "ngồi trên MẶT ĐỆM ghế/sofa (mông trên đệm, lưng tựa vào lưng ghế, chân chạm sàn)", rồi mới tới vị trí "ở cuối sofa bên trái/phải khung, phía xa/gần máy".
- KHÔNG viết "trên đầu sofa", "đầu ghế", "trên lưng ghế", "trên tay vịn". "Đầu sofa" (ý là một đầu của sofa) bị đọc thành "trên nóc sofa": V4 cảnh 6, Linh bị đặt ngồi trên lưng tựa. Muốn nói một đầu thì viết "ở cuối sofa phía …".
- Người ĐỨNG: "đứng trên sàn, hai chân chạm sàn ở …".

**Bàn tay, cánh tay, bàn chân của một nhân vật: GHI TÊN người đó trong mô tả** ("bàn tay trái của Bố Linh cầm Điện thoại", "bàn chân của Tùng xỏ dép"), không viết "bàn tay đàn ông trung niên". Có tên thì app ghép dáng vẻ cố định và ảnh mẫu của người đó vào prompt (cổ tay áo vẽ đúng áo của họ), và bước kiểm ảnh so bàn tay với các ảnh khác của họ. V4 24/11/2026: năm ảnh tay không ghi tên nên mang cổ tay áo kẻ ô, trong khi bố mặc áo be ở mọi shot liền kề; không bước nào biết đó là tay của bố. Không tả lại áo hay màu cổ tay áo bằng chữ trong mô tả, vì nó lấy từ bảng nhân vật.

**Giữ chi phí ảnh hợp lý:**
- Ba nhịp của một hành động thường cần: một nền toàn (hay dùng lại nền nơi đó đã có), một nền cận cho chi tiết, và các sprite tay/đồ vật. Nhịp trung có thể là cú đẩy máy trên ảnh toàn (shot nối khung, không tạo ảnh mới) khi chi tiết đã đủ rõ trong ảnh toàn; không rõ thì làm nền cận riêng.
- Cùng nơi, cùng góc thì dùng lại nền (mô tả y hệt), theo bảng dùng chung. Góc lạ và khung tiền cảnh là ảnh riêng, nên chỉ dùng khi đáng (§5).
- Shot dưới ~1,5 s không dùng sprite nhiều khung (ảnh tĩnh, hoặc cutout trượt hay chuyển động máy); sprite 8 khung cần ≥ ~1,5 s.
- Một đoạn người dẫn giải thích không cần ba nhịp và góc lạ: hình minh hoạ theo ý, bố cục A–D như luật đang có.

## 9. Viết prompt ảnh theo cỡ cảnh và góc máy

Mục này dành cho bước viết prompt (`asset.imagePrompt`). Mỗi ảnh vẽ đúng cỡ cảnh và góc của shot của nó, ghi thành câu cụ thể về **độ cao máy, hướng nhìn, cái gì ở tiền cảnh và hậu cảnh**. Viết bằng ngôn ngữ phẳng: không dùng từ ảnh chụp/3D (bokeh, depth of field, glow, reflection…). Tiền cảnh gần máy là một khối hình đơn giản, màu phẳng, không "mờ".

| Shot | Câu gợi ý trong prompt (tiếng Anh) |
|---|---|
| Toàn | "wide shot of the whole <place> seen from <corner>, the character small and full body with feet on the floor" |
| Trung | "medium shot from the waist up, both hands and the <object> they use clearly visible" |
| Cận mặt | "close-up, head and shoulders fill most of the frame, cut at the bottom edge" |
| Cực cận chi tiết | "extreme close-up of <the hand turning the tap>; the <tap> fills about a third of the frame and keeps its real size, the surroundings are only its nearby surface" |
| Ngang tầm mắt | "camera at the character's eye height, the horizon line across the middle of the frame" |
| Góc thấp | "low camera near the floor looking up at <name>; we see under the chin and the ceiling edge behind the head (no lamp or hanging object above the middle), the horizon low in the frame, the figure looming larger" |
| Góc cao | "high camera above looking down at about 45 degrees; the top of the head and shoulders visible, the floor fills the background, the figure small in the frame" |
| Từ trên xuống | "straight top-down view, the <surface> fills the frame, objects lying flat" |
| POV | "first-person view through <name>'s eyes: their right hand enters from the lower-right edge reaching toward <object>; <name>'s face is not visible" |
| Qua vai | "over-the-shoulder view: the back of <name>'s head and one shoulder as a large simple flat shape at the <left/right> edge in the foreground, <what they look at> in the middle" |
| Góc lạ (khung tiền cảnh) | nền: "view from inside the <fridge> looking out toward the open doorway, a simplified <kitchen> beyond"; khung: "only the inside edges of the <fridge>: shelves with <items> around the borders, the middle left open"; sprite: "<name> leaning in and looking straight toward the camera, seen from slightly below" |
| Nghiêng khung | "the whole frame tilted about 12 degrees" |

- **Nền cận có người đứng trước (nền xoá phông của shot cận mặt/đầu-vai): dải giữa-trên khung — nơi đầu người sẽ đứng (khoảng 30–70% bề ngang, từ mép trên xuống ~45%) — để TRỐNG tường phẳng.** Đèn treo, khung ảnh, cây, cửa sổ lệch hẳn sang một bên hoặc ra ngoài khung; không vẽ vật nào buông từ mép trên xuống giữa khung. Người một mình không có item đứng GIỮA khung (luật của người dùng), nên vật nằm sau đầu sẽ thành cái mũ/sừng (V4 22/11: đèn treo dính trên đầu ông bố và bà mẹ). Prompt nền ghi câu kiểu: "the middle-top of the wall is plain and empty; the lamp hangs near the left edge, the picture frame near the right edge". Bộ dựng kiểm bằng `head-clearance.ts` và báo `LAY_HEAD_CLEAR` nếu vẫn vi phạm.
- **Nền và sprite của cùng một shot phải ghi CÙNG góc** (cùng độ cao máy, cùng hướng nhìn). Sprite ghép lên nền góc thấp thì prompt sprite cũng ghi "seen from below".
- Cảnh toàn không gánh chữ hay đồ vật nhỏ cần đọc: chúng ở ảnh cận.
- Sprite tay hay chân chỉ vẽ đúng bộ phận đó (cổ tay hay cổ chân cắt ở mép khung), cùng tay áo, ống quần, màu da với nhân vật.

## 10. Tự kiểm trước khi trả lời

1. Mỗi shot: nói được "người xem thấy gì ở đây" (nơi chốn, việc làm, cảm xúc hay chi tiết), và cỡ cảnh khớp với điều đó.
2. Mỗi góc: nói được "người xem đang đứng ở đâu" và vì sao; góc chỉ đổi khi vị thế hay cảm giác đổi.
3. Mỗi hành động đáng kể có đủ mở đầu – diễn biến – kết thúc; kết thúc cho thấy kết quả hoặc sự hoàn tất (hay rời khung).
4. Không có shot toàn/viễn có hành động dài quá ~4 s; không có cảnh dài ≥ 6 s chỉ có một shot (code tự kiểm và hỏi lại).
5. Tối đa một góc lạ mỗi chuỗi hành động, có lý do; nếu mở đầu bằng góc lạ thì khung đầu vẫn có mặt người hoặc chữ.
6. Các bước giữa ngắn hơn nhịp kết; không ba shot liền nhau cùng cỡ, cùng góc, cùng độ dài.
7. Mỗi lần chia đều có mục đích; shot không cho thấy gì mới thì gộp lại.
8. Nền và sprite cùng góc; ảnh mới nào cũng đáng lượt tạo ảnh (cùng nơi cùng góc thì dùng lại).

## 11. Ví dụ trọn vẹn

**A. "Sáng nào Linh cũng tự pha một ly cà phê phin." (cảnh ~9 s, kể chuyện, khung ngang)**
Người xem cần thấy: việc đang làm (pha cà phê) và kết quả (ly cà phê, sự tận hưởng).
1. 1,2 s · cận · `lowAngle` · GÓC LẠ: máy ở đáy ly nhìn lên; vành ly tròn làm khung, mặt Linh cúi nhìn vào ly (hook, có mặt người). Lớp: nền trần bếp đơn giản + sprite mặt Linh nhìn xuống (thấy từ dưới) + cutout vành ly.
2. 2 s · toàn · `eyeLevel` · bếp buổi sáng, Linh bước tới bàn, phin và ly đã nằm trên bàn (gài đồ vật). Lớp: nền bếp không người + cutout Linh trượt vào.
3. 1,2 s · cực cận · `topDown` · tay xúc cà phê vào phin. Lớp: nền mặt bàn từ trên xuống + sprite tay cầm thìa 8 khung.
4. 1,5 s · trung · `eyeLevel` (góc nghiêng ~45°) · Linh rót nước nóng vào phin. Lớp: dùng lại nền bếp góc khác hoặc đẩy máy trên ảnh 2 + sprite rót.
5. 1,2 s · cực cận · `eyeLevel` · giọt cà phê rơi xuống ly, ly đầy dần (hậu quả). Lớp: nền cận + sprite giọt và mặt nước dâng 8 khung.
6. 2,5 s · trung · `eyeLevel` · Linh nhấp một ngụm, nhắm mắt thở ra (kết, giữ lâu nhất). Lớp: nền bếp + sprite nhấp và thở.

**B. "Chuông báo thức reo, Tùng lồm cồm dậy rồi lê ra khỏi phòng." (~8 s)**
Người xem cần thấy: lý do thức dậy (nguyên nhân), cảm xúc ngái ngủ, việc rời phòng.
1. 1,5 s · cực cận · điện thoại trên tủ đầu giường sáng và rung, hiện "06:00" (nguyên nhân; điện thoại phải đã thấy ở shot rộng nếu có shot rộng trước).
2. 1,5 s · toàn · `highAngle` · Tùng nằm trong chăn, vừa mở mắt (vẽ sẵn; góc cao cho vẻ nhỏ bé, mệt).
3. 2 s · cận · `eyeLevel` · mặt Tùng ngái ngủ, đã ngồi dậy (vẽ sẵn ở tư thế mới; cắt nhảy thay cho sprite ngồi dậy).
4. 1 s · cực cận · `topDown` · chân xỏ vào đôi dép trên sàn (nền sàn + sprite bàn chân).
5. 2 s · toàn · `eyeLevel` · Tùng lê ra cửa, rời khung; khung cửa còn trống (cutout trượt ra; kết).

**C. "Khát quá, Minh mở tủ lạnh lấy hộp sữa." (~6 s)**
1. 0,8 s · cực cận · chân Minh bước tới trên sàn bếp (mở đầu bằng bộ phận).
2. 0,7 s · cực cận · tay kéo cửa tủ lạnh.
3. 1,3 s · trung · `lowAngle` · GÓC LẠ: từ trong tủ nhìn ra, kệ tủ viền quanh, mặt Minh nhìn vào (ba lớp: nền bếp, sprite Minh, cutout khung kệ tủ).
4. 1,5 s · cận · `pov` · bên trong tủ, tay phải vào từ mép dưới-phải cầm hộp sữa (nền trong tủ + sprite tay).
5. 2 s · toàn · `lowAngle` · Minh cầm hộp sữa đi ra khỏi khung, cửa tủ khép lại (kết, giữ lâu).

**D. Người dẫn giải thích "Một ly cà phê có khoảng 95 mg caffeine." (~4 s)**
Không phải hành động, nên không chia ba nhịp và không có góc lạ. Người xem cần thấy: con số. Một shot trung người dẫn (layout A) + item ly cà phê và chữ "95 mg" hiện đúng lúc nhắc. Hoặc shot 2: cận item để nhấn con số.

---

## Nguồn đã học (app không đọc phần này)

Sáu video dọc của kênh TikTok daikoanhai, tải vào `D:\Downloads` ngày 22/11/2026:

| File | Độ dài | Chủ đề | Bài học chính |
|---|---|---|---|
| `Download.mp4` | 2:12 | Công thức đúc kết sau 6 năm làm hơn 1000 video | pha cà phê một cảnh → quá dài, quá rộng; công thức MỞ ĐẦU – DIỄN BIẾN – KẾT THÚC; "một cái gì đó lạ lạ" (nhìn qua đáy cốc, từ trong túi, từ trần); bản hoàn chỉnh mở bằng góc lạ, kết bằng uống cà phê |
| `Download (1).mp4` | 1:49 | Cách chia cảnh để video thú vị hơn (thức dậy) | cảnh 8 s một góc → nhàm chán, không tập trung; chia: báo thức (lý do) → thức dậy → xỏ dép → ra khỏi phòng; chia không có mục đích chỉ tốn công |
| `Download (2).mp4` | 1:58 | 11/30 ngày Cinematic: Toàn – Trung – Cận | chọn điều muốn kể trước, cỡ cảnh sau; ở đâu → toàn, làm gì → trung, cảm xúc/hành động cụ thể → cận; trọng tâm bối cảnh vs đồ vật đổi tỉ lệ cỡ cảnh; kết hợp kể được cả hai |
| `Download (3).mp4` | 1:07 | Cách quay vlog thú vị hơn (rửa mặt) | rửa mặt một cảnh → lướt đi; chuỗi: thức dậy → soi gương → bật điện → mở nước → rửa mặt → soi gương → bước ra |
| `Download (4).mp4` | 0:36 | Cảnh lấy đồ trong tủ lạnh | quá dài + quá rộng; chia 5: bước tới, mở tủ, nhìn từ trong tủ, POV lấy đồ, lấy xong |
| `Download (5).mp4` | 2:16 | 6/30 ngày Cinematic: Góc máy | thấp = to, uy quyền; cao = nhỏ, lép vế; ngang tầm = gần gũi; POV = trở thành nhân vật; qua vai = đứng cạnh quan sát; "đừng hỏi góc nào đẹp, hãy hỏi đặt người xem ở đâu"; cỡ cảnh = thấy bao nhiêu, góc máy = thấy từ đâu |

Cách học, nói rõ cái đã và chưa làm:
- **Lời giảng:** đọc từ **phụ đề in sẵn trong video** (của chính tác giả). Cắt dải phụ đề 2 khung/giây, đọc hết cả 6 video. Không bóc lời từ âm thanh: chạy Whisper bằng key của app bị chặn vì cần quyền. Vì vậy giọng, nhạc và âm thanh của video mẫu **chưa được nghe**.
- **Demo:** dò mốc cắt cảnh bằng ffmpeg (`select=gt(scene,0.22)` trên vùng hình đã cắt viền đen), xem ảnh ghép có mốc thời gian 2 khung/giây của từng đoạn demo, ghi cỡ cảnh, góc và độ dài từng shot (bảng §6). Phần thủ pháp ở §2–§5 (bộ phận cận, hậu quả, vào/ra khung, mở bằng góc lạ, giữ kết lâu nhất) rút từ demo, không phải lời giảng.
- **Phần tự suy ra:** cách dịch sang video từ ảnh (§8), câu prompt (§9), giới hạn tần suất góc lạ (§5), các ngưỡng tự kiểm (§10) là của Sunbee, không có trong video mẫu.

## Trong code (app không đọc phần này)

- `server/modules/script/edit-skill-rules.ts` đọc các mục luật của skill này lúc chạy (đổi file .md thì lần chạy sau đổi theo, không cần sửa code):
  - `breakdown` → `script.analyze`: §0–7, §11;
  - `shots` → `script.planShots`: §0–6, §8, §10, §11;
  - `prompt` → `asset.imagePrompt`: §9;
  - `reuse` → `script.planReuse` (bảng ảnh dùng chung): §3, §5, §8.
- Tự kiểm sau khi lên shot (`shot-plan-service.ts` → `shot-design-review.ts`, hỏi lại AI một lần cho cảnh lỗi, chỉ nhận bản mới nếu ít lỗi hơn): shot `wide`/`extremeWide` dài hơn 4 s (§6, §10.4); ba shot liền cùng cỡ, cùng góc, độ dài lệch ≤ 0,5 s (§10.6); hơn một GÓC LẠ trong một cảnh (§5); cảnh 1 mở bằng góc lạ mà khung không có người hay chữ (§5, luật HOOK). Cộng với `singleShotScene` (cảnh ≥ 6 s chỉ một shot) và `denseSprites` (sprite quá dày cho shot ngắn, §8). **Chưa kiểm tự động:** nhịp giữa ngắn hơn nhịp kết (§6) vì code không phân biệt được chuỗi hành động với đoạn giải thích; nền và sprite cùng góc (§9).
- Lúc dựng (`build-timeline.ts`): người bước vào khung ở shot toàn/trung (`walking.ts`, kiểu vào `walk` trong `layout.ts`: từ ngoài mép, hiện rõ, chậm dần, ~0,9 s) và rời khung khi shot kết thúc (`walkOutEnding`, đọc từ lời của shot: "rời khung", "đi ra khỏi phòng"…) — §8; chuyển động máy nhỏ lại theo cỡ cảnh (`cameraGainFor`: cực cận ×0,4, cận ×0,7) để chi tiết giữ cỡ thật — §2, §9.
- Luật dựng phim đang có trong code mà skill này dựa vào: `DIRECTOR_RULE` (coverage, NGUYÊN NHÂN → DẪN MÁY → PHẢN ỨNG, HOOK, chức năng của shot), `ASSET_LAYER_RULE` (vẽ sẵn hay tách rời, đồ vật che nhân vật), `server/modules/script/schema.ts`.
