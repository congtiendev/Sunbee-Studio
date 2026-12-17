# Âm thanh, nhạc, mix và giọng đọc (audio-mix)

Bộ luật âm thanh chung cho mọi dạng video Sunbee; app đọc lúc chạy, mỗi bước đọc các mục của mình. Số chung (mức âm, khoảng cách âm, LUFS) ở video-craft §2. Giữ số mục như cũ để các bước đọc đúng mục.

## 7. Chọn âm thanh

- Chọn theo nghĩa, không theo tên file hay thói quen: cảm giác cần có → hình dạng âm tạo ra nó → file có hình dạng đó. Viết cảm giác và độ lớn sự việc trước khi chọn.
- KHÔNG dùng tiếng thở dài / thở ra / hít vào (nghĩa `breath`) cho bất kỳ video nào (người dùng 17/12/2026: "bỏ hết tiếng thở dài đi, lỗi quá"): nghe như tiếng ù, hơi gió, dù nhỏ mấy cũng lộ. Khoảnh khắc chỉ cần tiếng thở thì để `none` và `need` rỗng, không chừa ô CHÈN ÂM; cảm xúc đó do giọng đọc và hình diễn.
- Tên file có thể SAI: một mô hình nghe (CLAP, `scripts/label-sounds.ts`) đã nghe cả thư viện và ghi cột "nghe thật" (17/12/2026: "Page flip 04" là tiếng chuông/sting, "tay quơ sột soạt vải chăn" nghe như xé giấy, hơi thở kéo dài nghe như máy hút bụi). Khi "nghe thật" khác tên/nghĩa → tin "nghe thật". Âm kéo dài (hơi thở, sột soạt, > 0,8 s) luôn nhỏ hơn âm ngắn: app tự hạ thêm 5 dB mỗi lần dài gấp đôi.
- Hình dạng → loại:
  - sắp có chuyện: riser (lên dần, kết đột ngột);
  - hút hơi trước cú dọa: suck-back;
  - sức mạnh, chuyển lớn: boom/impact (trầm, đuôi vang);
  - nhấn một hành động: hit (ngắn, khô);
  - vật/chữ bay, máy lia: whoosh;
  - bất ngờ: stinger;
  - nặng nề, căng kéo dài: drone;
  - máy lỗi, ký ức chập chờn: glitch;
  - quy mô lớn, cảnh toàn mở ra: braam;
  - áp lực thời gian, hạn chót: tích tắc.
- Âm của hành động ghi đủ: chức năng, chất liệu, cỡ và độ nặng, chuyển động và tốc độ, cảm xúc; hành động không phát ra tiếng thì không có âm.
- Không tin tên file: chọn theo mô tả/số đo (độ dài, chỗ kêu, trầm/bổng) khớp chuyển động.
- Đồ vật đang kêu trong lời hay hình (điện thoại rung, gà gáy, chuông) phải nghe đúng tiếng đó lúc được nhắc, không thay bằng ping, pop.
- Điện thoại đã rung mà shot sau vẫn thấy nó nằm đó, chưa ai cầm, thì vẫn nghe nó rung.
- Độ lớn âm theo độ lớn sự việc: việc nhỏ âm nhỏ, ngắn; icon nhỏ không bao giờ có tiếng nổ; impact, braam chỉ cho việc lớn.
- Âm thật trước (tiếng của đúng hành động trong hình: chất liệu, cỡ, chuyển động), âm nhấn sau, im lặng khi không có cảm giác cần nhấn. Âm đi theo hành động trong hình, không theo nhịp cắt.
- Một âm cho một nghĩa: không chồng nhiều âm cho một việc. Chuỗi mà mỗi tiếng một việc thì được: riser → im 1 nhịp → hit; whoosh + hit cho chữ chốt; suck-back → im 0,5–0,7 s → cú dọa. Riser kết thúc 120 ms trước khoảnh khắc (dài 0,6–3 s).
- Cùng âm chỉ lặp khi cùng nghĩa; cùng tình huống cùng họ âm; lặp nhiều thì đổi 2–3 biến thể cùng nghĩa.
- Cùng hành động lặp lại (từng món hiện ra, gõ phím): mỗi nhịp một tiếng, cùng một âm, chỉ đổi biến thể nhỏ (cao độ, mức).
- Ngoại lệ: khoảnh khắc chính (≤ 3/video: cú lật, sản phẩm lộ diện) được ghép lớp trầm + giữa + bổng, mỗi lớp một dải, tính là một âm nhấn, có túi im 4–8 frame ngay trước.
- Tiếng động người, xe (foley) chỉ cho cái đang thấy:
  - Bước chân: chỉ khi nhân vật đang đi trong hình; mỗi bước một tiếng lúc chân chạm đất (~2 bước/s, vội ~3); đúng mặt đất (gạch, gỗ, cỏ, sỏi) và giày (cao gót chỉ khi thấy cao gót, dép lẹt xẹt, giày thể thao êm). Đám đông đi là âm nền.
  - Xe máy: chạy ngang khung → lướt qua, đỉnh lúc xe giữa khung; lên xe → đề máy; không mô tô đua. Xe xa là âm nền.
  - Còi xe máy chỉ khi có lý do (kẹt xe, bị chắn), ≤ 1 lần mỗi cảnh, không đè lời; không còi ô tô cho xe máy.
- Video hài: meme là lựa chọn đầu cho mọi phản ứng, cảm xúc và câu chốt, đúng sắc thái: ngượng → awkward; toát mồ hôi/sợ → nervous; liếc/nghi → alert; bối rối → confused; thất vọng → fail; câu đùa → gag. Âm thật chỉ cho đồ vật/thao tác không mang cảm xúc.
- Meme và âm hài rơi SAU từ cuối câu chốt, không đè lời.
- Không mang âm của thể loại này sang cảm xúc khác: bộ kinh dị không dùng cho cảnh nghiêm túc hay lưu ý. Tài liệu, doanh nghiệp: tránh meme, âm kịch.
- Mức dày theo loại: giải thích/slide thưa–vừa, không âm kịch; hướng dẫn, phỏng vấn rất thưa; quảng cáo gọn, whoosh + hit ở chữ chốt; vlog bám hành động; hài dày nhưng meme vẫn giữ khoảng cách. Đoạn suy ngẫm: không foley nghĩa đen, chỉ một swell nhẹ ở chỗ chuyển ý.
- Mỗi shot câm có ít nhất một âm thật của việc đang thấy.
- Không bao giờ có âm: cú cắt thẳng; chữ chỉ vì có hiệu ứng (chữ chỉ có âm khi là cú chốt); hình đứng sẵn từ cú cắt; lớp trang trí người dùng bật.
- Chọn cả chỗ im: cú cắt thẳng, chữ nhấn giọng, ngay trước khoảnh khắc chính. Hai sự việc cách < 0,12 s chỉ một âm.
- Âm mạnh càng hiếm (braam, riser, âm nặng, meme: khoảng cách ở §2).
- Âm vi phạm các giới hạn trên thì bỏ, không thay bằng âm khác cho có.
- Thư viện không có âm khớp nghĩa thì để trống và báo, không lấy âm gần giống.

## 8. Mức âm, mật độ, canh thời điểm, mix

- Giọng là chủ thể, to nhất; mọi lớp khác nhường giọng (mức ở §2). Đo SFX theo mức trung bình phần đang kêu, không chỉ theo đỉnh.
- Âm nhỏ (pop, tap) thưa (§2); số âm mỗi phút có giới hạn; video có lời thưa SFX hơn video không lời.
- Cặp ghép (whoosh sớm hơn hit ~80 ms, riser kết đúng lúc hit) và các lớp foley của cùng một hành động tính là một âm nhấn.
- Canh thời điểm: chạm, UI đúng frame ±1; whoosh sớm 2–3 frame; hit đúng khung va chạm; riser kết thúc tại sự kiện; âm không đè phụ âm đầu câu.
- Âm có chữ gọi nó tìm chữ trong cả cảnh (từ 0,4 s trước shot); âm hài/meme rơi sau chữ cuối, không trước đầu shot; âm hành động nằm trong shot của nó; shot bị bỏ thì âm chuyển sang shot giữ lại trước nó.
- Mỗi âm phát hết phần kêu + đuôi (tối đa 8 s, braam 6 s), không bị cú cắt hay cuối video cắt ngang; hình cuối giữ tới khi âm cuối hết + 0,2 s.
- Không lỗ im ≥ 1,5 s: shot câm có âm thật; âm nền nơi chốn chạy liền qua các cảnh cùng nơi để nối cú cắt.
- Nền căng: drone cho cảnh căng (15 dB dưới giọng, fade vào/ra 1 s, lặp có crossfade); tích tắc cho hạn chót (to dần từ 30%, cắt hẳn ở cuối cảnh). Không drone/tích tắc dưới nhạc.
- Cụm dày (≥ 3 SFX trong 1,5 s, hoặc một SFX ≥ 1,5 s): hạ nhạc thêm 3 dB.
- Mix: đo LUFS, true peak trên bản trộn thật (ffmpeg). Đỉnh vượt trần thì hạ SFX đang kêu ở đó (≤ 6 dB) rồi đo lại; không hạ âm người dùng chỉnh tay.
- Chỗ nghỉ kéo độ to tổng dưới mục tiêu thì nâng đều mọi clip một mức tới mục tiêu, đỉnh dưới trần.
- Âm cảnh đã yêu cầu mà chưa chọn file: thành âm dự kiến của shot, chọn theo nghĩa; thư viện thiếu thì báo.
- Đo lại đỉnh trên chính MP4 đã xuất: chỗ vượt −1 dBFS là lỗi, kèm tên âm đang phát. Xuất 1080p.
- Fade 10–30 ms ở mọi mép âm để không click.

## 9. Nhạc nền

- Video dài (kể chuyện, tài liệu, hài...): không có nhạc phủ cả video. Nhạc chỉ ở đoạn kịch bản ghi `[NHẠC NỀN VÀO: tâm trạng]` … `[NHẠC NỀN RA]`: cảm xúc kéo dài, chuỗi hình ít lời, lời kết lắng đọng; không dưới đoạn giải thích hay đoạn hài.
- Video NGẮN (khoảng 90 giây trở xuống), nhất là video bán hàng/quảng cáo: nhạc nền ĐƯỢC phủ cả video (người dùng, 17/12/2026) — một bản êm, ít trống, 10–16 dB dưới giọng, vào từ khung đầu hoặc sau câu móc, ra lùi dần ở khung cuối. Kịch bản ghi `[NHẠC NỀN VÀO/RA]` thì theo ghi chú; kịch bản không ghi thì AI được chọn phủ cả video. Đoạn hài/giải thích ngắn không phải lý do để bỏ nhạc ở video ngắn.
- Đoạn kịch bản đã ghi thì giữ nguyên, chỉ chọn bản nhạc hợp tâm trạng.
- AI tự chọn đoạn (video chưa có ghi chú): mỗi đoạn ≥ 8 s, không chồng nhau, tối đa 2 đoạn, tổng nhạc < 40% video.
- Vào ở chỗ cắt, từ phần mở của bản nhạc; ra sau câu cuối của đoạn, lùi dần ~3 s; đoạn tới cuối video thì canh để bản nhạc kết đúng khung cuối.
- 10–16 dB dưới giọng, nổi lên trong khoảng nghỉ; hạ thêm 3 dB ở cụm SFX dày.
- Ở đoạn có nhạc thì bỏ drone và tích tắc.
- Không tự thêm nhạc người dùng chưa yêu cầu.

## 10. Âm nền nơi chốn

- Dựng cảnh ghi nơi chốn và nơi đó nghe ra sao ("trừu tượng" hoặc rỗng = không có âm nền).
- Chọn bản theo TÌNH HUỐNG: nơi nào, giờ nào; bản thu chỉ được phát ở đúng tình huống của nó.
  - Gà gáy, chim hót: làng quê, sân vườn, ngõ yên buổi sáng; trong nhà chỉ lúc rạng sáng (tiếng ngoài cửa sổ). Thành phố (phố, nhà ống, chung cư, đầu ngõ ra phố, giờ cao điểm) không có chim trừ khi nơi chốn ghi có chim; đầu ngõ là phố. Không phát ở quán, văn phòng, buổi chiều, tối, đêm.
  - Trong nhà: room tone đúng giờ (ban ngày, buổi tối, ban đêm).
  - Phố, quán, văn phòng, mưa: chỉ bản thu đúng nơi đó.
  - Bản thu có thứ không thuộc nơi đó thì không phát dù tên đúng nơi: app nghe đo từng bản (chim, quạt, chó, nhạc, trẻ em); chim trong bản phố, quạt khi cảnh không có quạt là sai.
- Một nơi giữ một bản. Các cảnh liền nhau cùng nơi nối liền một bản; cảnh ngắn (< 8 s) kẹp giữa hai cảnh cùng bản thì lấy bản đó, không đổi qua lại hay để hở.
- Rất nhỏ (20 dB dưới giọng): người xem không nhận ra, tắt đi mới thấy thiếu.
- Nguồn âm gần, đông, đầy khung (dòng xe chờ đèn, chợ đông): 12 dB dưới giọng.
- Không dùng bản một con kêu nhịp đều, cao (ve thu gần): nghe như còi.
- Video mở đầu bằng toàn cảnh buổi sáng: nghe tiếng nơi đó (gà gáy, chim) khoảng 2 s rồi giọng mới đọc.
- Có thể đặt MỘT tiếng nhận ra ngay nơi chốn (tiếng rao, còi tàu) dưới tiêu đề mở cảnh, nếu kế hoạch ghi.
- Video quay thật có sẵn tiếng hiện trường thì giữ và làm sạch, không chồng âm nền mới lên.
- Thư viện không có bản khớp nơi chốn thì báo, không lấy bản gần giống; cảnh trong nhà tạm dùng room tone (bản đêm khi là đêm) cho khỏi hở, ngoài trời để trống.

## 13. Giọng đọc và cảm xúc

Mỗi lời đọc (lời cảnh, dòng bình luận Threads) có một cách đọc: cảm xúc, nhịp, và vài thẻ âm đặt trong câu. Giọng máy đọc `[cười]`, `[thở dài]`, `[hắng giọng]` thành tiếng thật; ghi chú khác trong ngoặc vuông bị bỏ (máy sẽ đọc thành chữ). Kịch bản không chứa thẻ: bộ luật trong code tự nhận cảm xúc và chỗ đặt thẻ từ chữ của lời (từ cảm thán, câu đùa, "?!", câu than, câu chuyển ý), AI đề xuất thêm khi trả lời; bộ đặt thẻ giữ các giới hạn dưới đây.
- Cảm xúc (`mood`) theo điều câu nói ra, không theo một từ: neutral (phần lớn câu), excited (khoe, phát hiện, câu chốt vui), calm (kể, giải thích chậm), sad (mất mát, tiếc), tense (nguy, hạn chót, bí mật), angry (bực, gắt). Cả video chỉ một cảm xúc là sai; đổi cảm xúc khi chuyện đổi, không đổi từng câu.
- Cảm xúc chọn giọng: giọng có giọng riêng cho cảm xúc đó (mẫu thu đúng cảm xúc) thì đọc bằng giọng ấy; cảm xúc sôi nổi đọc biến hoá hơn, buồn/nhẹ đọc đều hơn.
- Nhịp (`pace`): slow cho cảnh cần nghe kỹ (lưu ý, con số quan trọng, cảnh buồn), còn lại normal. Không đọc nhanh hơn 1,0× (§2).
- `[cười]`: sau câu chốt hài, câu tự giễu, chuyện ngớ ngẩn được kể ra; không sau tin buồn, lời khuyên nghiêm túc hay câu chưa nói xong ý. `[thở dài]`: chán, bất lực, mệt, "biết làm sao". `[hắng giọng]`: trước câu chuyển ý, câu "nói nghiêm túc nè", câu đính chính; chỉ đứng đầu câu.
- `after` là 2–5 chữ chép nguyên văn trong câu mà thẻ đứng sau; thẻ cười/thở dài dời tới dấu phẩy hoặc cuối câu gần nhất. `after` rỗng = đầu lời.
- Ít là hay: ≤ 2 thẻ mỗi lời, hai thẻ cách nhau ≥ 40 ký tự, không cùng một thẻ ở hai lời liền nhau. Số thẻ mỗi 1.000 ký tự đọc: hài 6, vlog 4, kể chuyện 3, quảng cáo 1,5 (chỉ cười), tài liệu 1 (không cười). Thừa thì bỏ thẻ sau, không bỏ cảm xúc.
- Người viết đã gõ tiếng cười, tiếng thở ("haha", "haizz", "e hèm") thì đọc thành tiếng đó, không đọc chữ; không thêm thẻ cùng loại ngay cạnh.
- Thẻ và cách đọc không đổi chữ của lời: phụ đề và chữ trên hình không có thẻ.
