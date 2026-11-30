# Luật dựng Sunbee (capcut-editing)

Bộ luật app đọc lúc chạy (mỗi bước đọc các mục của mình). Mã trong ngoặc vuông là luật bộ dựng tự làm trong code. Số liệu chung chỉ ở §2.

## 1. Nguyên tắc và ai quyết gì

- Chỉn chu từ đầu nguồn: kịch bản chi tiết → dựng cảnh lên kế hoạch đủ mọi thứ → edit chỉ thực hiện. Edit thiếu gì là lỗi của bước trên, sửa ở bước trên.
- Mỗi quyết định thuộc đúng một bước:
  - Kịch bản: nội dung, lời, điểm hài, chương, đoạn có nhạc + tâm trạng, chỉ dẫn giọng.
  - Dựng cảnh/lên shot: chia shot, cỡ cảnh, góc, chuyển vào shot, hình nào/hero/từ khoá gọi hình, chữ nhấn 3–6 từ, âm của hành động, nơi chốn, nhạc có/không.
  - Tài nguyên: ảnh đúng mô tả, đúng phong cách, đủ chuyển động.
  - Edit: đặt ở đâu, to bao nhiêu (đo pixel thật), thời điểm, nhịp, chọn file âm, mức âm, mix, xuất.
  - Kiểm tra: đạt/không đạt.
- Mỗi lỗi có chủ (kịch bản / shot / ảnh / edit). Lỗi ảnh hay kịch bản sửa ở bước đó, không vá bằng luật dựng.
- Edit không sáng tác: không thêm nhạc, hình, chuyển cảnh, lớp âm mà kế hoạch không ghi. Lớp mới chưa ai yêu cầu → hỏi trước.
- Khoá hình trước, làm âm sau; đổi thời gian sau khi đã làm âm → làm lại âm và mix đoạn đó.
- Đồng bộ lời là bất khả xâm phạm: không dời cú cắt khỏi lời, không đổi tốc độ giọng.
- Luật thể loại chỉ thêm; chỉ ghi đè dòng nào ghi rõ "Ghi đè luật nhà". Phần bố cục, cutout, sprite chỉ áp cho video dạng ảnh.
- Im lặng tốt hơn âm sai; ít mà đúng hơn nhiều.

## 2. Số chung của nhà

Khung 30 fps (1 frame ≈ 33 ms).
- Vùng an toàn: trái/phải/trên 6%, dưới 7%; đệm trong ≥ 3%; hình cách người ≥ 3% khung.
- Chữ vào: 96 → 100% + mờ → rõ trong 6 frame (5–7), không nảy. Hình minh hoạ vào (pop): 65 → 107 → 100% + mờ trong 200–233 ms. Ra: mờ 4–6 frame.
- Chữ hiện 3 frame (100 ms) trước từ của nó; tiêu đề được đọc tắt 0,55 s sau từ cuối, hiện ít nhất 1 s.
- Đẩy/kéo máy ≤ 8–12% (≤ 112%); hình có chữ cần đọc: máy đứng yên.
- Hình mới giữ ≥ 1,8 s; hình có chữ cần đọc 2,6 s; ≥ 2 người 2,8 s; sơ đồ 2,2 s; phản ứng/POV/cú sốc 2,2 s; shot mang âm 2,6 s (âm lớn 3 s). Thiếu thì kéo dài chỗ nghỉ có sẵn ở cú cắt: ≤ 0,4 s ở dấu phẩy, ≤ 0,7 s cuối câu. [PACE_HOLD]
- Cảnh dài bằng giọng + 0,5 s; câu cuối cảnh mang cảm xúc (kết bằng tiếng cười/thở dài, "!", "?!", "…") thì + 1 s để cảm xúc lắng trước cú cắt; shot cuối có âm thì thêm 0,5 s, không giữ hình im sau lời. [PACE_SCENE_HOLD]
- Shot lặp hình shot trước, hoặc quá số shot giọng chở được (mỗi đoạn giọng giữa hai chỗ nghỉ thật ≥ 1,5 s là một shot) thì bỏ. Số shot ≤ thời lượng lời ÷ 2,2 s. [PACE_DROP_SHOT]
- ≤ 3–4 hình chính / 10 s. Cảnh không lời có chữ: 1,5 s + 0,32 s mỗi chữ (≤ 6 s); không lời không chữ ≤ 1,5 s.
- Cú cắt lệch lời ≤ 0,15 s. Nghỉ ở cú cắt ≥ 0,55 s cuối câu, ≥ 0,3 s dấu phẩy, ≥ 0,45 s trước shot phản ứng, ≥ 0,38 s trước từ gọi hình (≤ 2 chỗ mỗi shot).
- Giọng 1,0×, không kéo giãn; nghỉ 0,25–0,4 s trước câu chốt; lưu ý đọc chậm hơn 5–8% (nhịp slow = 0,94×, §13). Giọng −16 LUFS, true peak ≤ −2 dBTP (chỉnh ±6 dB). Bản trộn −16 LUFS, true peak ≤ −1,5 dBTP.
- SFX: trung bình ~9 dB dưới giọng (trong khoảng nghỉ ~4 dB); đỉnh ≥ 8 dB dưới đỉnh giọng (khoảng nghỉ ≥ 4 dB). Nhạc 10–16 dB dưới giọng. Nền căng (drone) 15 dB dưới. Âm nền nơi chốn 20 dB dưới. Fade 10–30 ms.
- Khoảng cách âm: pop ≤ 1/5 s; cùng nghĩa ≥ 5 s; meme ≥ 3,5 s (video hài), ≥ 8 s (thể loại khác); âm nặng ≥ 30 s; riser ≥ 20 s; braam ≤ 1/video; hai âm nhấn độc lập ≥ 0,6 s.
- Whoosh sớm 2–3 frame (~80 ms); chạm/UI đúng frame ±1; âm hài 2–4 frame sau từ cuối câu chốt.
- Không đoạn nào ≥ 1,5 s vừa không giọng vừa không âm.
- Làm tối nền sau hình minh hoạ: lớp đen 0,4 trong 233 ms.

## 3. Bố cục khung hình

- Mỗi lúc một điểm nhìn chính; mỗi shot ≤ 1 hero + 2–3 phụ; trên xuống: tiêu đề → hình → phụ đề. Không đặt hình đè mặt, tay đang diễn, phụ đề.
- Ưu tiên: cái thấy trong ảnh > luật nhà > câu vị trí của kế hoạch.
- Khung AI soát hoặc người đặt thắng mọi luật; lớp đã ghim (có khung, hoặc theo ảnh cảnh mẫu) không bị luật nào dời/phóng nữa; lệnh lật áp mọi lớp. [LAY_REVIEW_BOX]
- Có ảnh cảnh mẫu: mỗi lớp đúng chỗ, cỡ, hướng như ảnh mẫu (lệch tâm > 8% khung hay cỡ > 25% là lỗi); chồng lấn có trong ảnh mẫu là cố ý; người quay ngược ảnh mẫu thì lật. [LAY_FACING_FROM_THUMBNAIL]

### Người
- Một mình trong shot: nửa người ≥ 72%, cận ≥ 85%, toàn thân ≥ 62% khung, phóng quanh đáy [LAY_PERSON_SIZE]; cạnh hình minh hoạ chỉ tới 72%.
- Nhiều người: một tỉ lệ, so bằng đầu, người xa không to hơn người gần; người đứng ≥ 1,15 lần người ngồi. [GEO_PEOPLE_SCALE]
- Người dẫn + ≤ 1 hình: đứng giữa, hình trên đầu; chữ vướng người lên dải tiêu đề, một hàng, hai chữ không chung chỗ. [LAY_PRESENTER_CENTRE]
- 1 hình chính: người một bên (phía quay mặt/chỉ vào khung), hình to bên kia; 2 hình: người giữa, mỗi bên một hình, cao bằng nhau; ≥ 3: đối xứng hoặc lưới phía trống; người cắt dọc ở mép thì sát mép đó. [LAY_PRESENTER]
- Một người không hình nào: giữa khung. Đèn/vật của nền trùng đỉnh đầu: dịch người ngang ≤ 28% nếu shot còn hình khác, không được thì báo vẽ lại nền. [LAY_HEAD_CLEAR]
- Người cắt ngang thân, không ngồi sau bàn/quầy: đường cắt nằm ở đáy khung. [LAY_BUST_ON_EDGE] Tay/vật cầm vào từ mép: cạnh cắt dán mép khung; cắt ở hai cạnh = vào từ góc.
- Người dẫn sau bàn: cao 55–65%, đầu cách mép trên 8–14%, dải bàn 10–15% trước người, tay trên bàn. Bàn vẽ trong sprite bị xoá; người ngồi ở mép xa bàn của nền, bàn nền phủ trước người. [AST_DESK_TAKEN_OUT]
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

## 4. Chữ trên hình

- Phông AI chọn cho cả video (tiêu đề, thân, nhấn): phông CapCut miễn phí, đủ dấu tiếng Việt. Tranh giấy → sans đậm/slab; phông tròn kiểu game chỉ cho phong cách hoạt hình/game.
- Màu lấy từ tranh; viền tương phản ≥ 2,2 với chữ; viền ≤ 6,5% cỡ chữ (dày), 4% (mảnh, mặc định); không ép đậm phông vốn đậm. Màu nhấn khác hẳn màu chữ; chữ sáng trên nền tối nhấn vàng.
- Phụ đề: trắng đậm viền đen, 1–2 dòng, cỡ ~5% chiều cao, dải đáy cố định, căn giữa khung, vào 3–5 frame, không gõ máy; tô tối đa 1 từ mỗi dòng, không tô dòng nhắc lại tiêu đề.
- Chữ nhấn 3–6 từ, chỉ khi bổ sung ý; mỗi lúc một khối chữ chính, chữ cũ sót lại bị bỏ. [TXT_ONE_BLOCK]
- Một từ khoá mỗi chữ (chép nguyên văn, to hơn 10%), sáng màu nhấn đúng lúc được nói; không đổi màu cả câu.
- Không hai lớp cùng nội dung: tiêu đề đang hiện thì ẩn dòng phụ đề nói đúng chữ đó; chữ trên hình chép lại câu phụ đề thì bỏ (trừ danh sách). [TXT_REPEATS_SUBTITLE]
- Lời trùng chữ trong bong bóng thoại: không hiện phụ đề dòng đó. [TXT_NO_SUBTITLE_UNDER_BUBBLE]
- Tiêu đề đã hiện ở cảnh trước không hiện lại (trừ khi shot chỉ còn một hình nhỏ). [TXT_HEADING_ONCE] Tiêu đề mang sang shot sau thành nhãn nghiêng 8° cạnh đầu, đủ cỡ. [TXT_HEADING_BADGE]
- Tiêu đề trên, giữa; tiêu đề thẻ chương ≤ 60% bề ngang và luôn giữ. Shot phản ứng/câu chốt không có tiêu đề lớn. Chữ trong thẻ nằm trong thẻ.
- Chữ nằm trong khung ở mọi keyframe, kể cả khi máy đẩy vào và lúc nảy, dư 6%. [TXT_INSIDE_FRAME]
- Thẻ giấy không người: chữ không nằm đè hình; đặt ngay dưới (không chỗ thì trên) cụm hình. [TXT_OFF_PICTURE]
- Nhãn của hình: hẹp hơn hình, cao ≤ 32% hình, căn giữa ngay dưới, mỗi hình một nhãn cùng kiểu, không đè gì. [TXT_LABEL_UNDER_ITEM]
- Vật cần đọc (màn hình, giấy, thông báo) không chạm dải phụ đề: dời lên, thu nhỏ nếu cần. [TXT_SUBTITLE_OVER_READABLE]
- Vệt gạch/khoanh/X của một chữ nằm đè lên chính chữ đó, rộng bằng nó. [LAY_MARK_ON_WORDS] Ký hiệu đi với một dòng (⚠ cạnh "LƯU Ý") đứng ngay sau chữ. [LAY_SYMBOL_INLINE]
- Kiểu hiện: settle (mặc định); fade (nghiêm túc, lưu ý); gõ máy chỉ cho chữ đang được gõ trên màn hình (≤ 48 ký tự, 45 ms/ký tự), không cho tiêu đề hay chữ được đọc. Không nảy, xoay, bay, rung.
- Bộ đếm cho con số ≥ 10 là kết quả: 0 → số thật, 3 frame một bước, ~2 s, chậm dần, giữ số cuối.
- Nhãn và dòng danh sách ở lại cùng hình. Rời giữa shot: mờ 5 frame; chữ sắp tắt < 1,2 s trước cú cắt thì giữ tới cú cắt. Chữ đã tắt không hiện lại ở shot sau; chữ nằm qua hai shot liền thì đứng yên.

## 5. Chuyển động

- Một trọng tâm chuyển động mỗi lúc; hero vào thì thứ khác đứng yên. Nhiều phần tử so le theo từ được nói (~4–6 frame).
- Vào nhanh rồi chậm dần (cubic out), không bao giờ tuyến tính; ra bằng mờ hoặc biến thành vật kế tiếp; không để vật treo khi lời đã sang ý khác.
- Cùng loại vào cùng kiểu; khác nghĩa (hồ sơ, cảnh báo, câu đùa, kết luận) khác kiểu. Hình minh hoạ vào bằng pop rõ của §2 (đó là đúng, không phải lỗi); chữ không nảy. Không xoay, không bay vào từ nhiều hướng.
- Hình minh hoạ luôn có hiệu ứng vào, đúng từ gọi nó (2–3 frame trước), không đứng sẵn từ cú cắt. [MOT_ITEM_ON_CUE]
- Người, nền, đồ đặt sẵn trong cảnh (trên bàn, trong tay) mà lời không nhắc: có mặt từ cú cắt, không hiệu ứng.
- Shot không người: vật chính (≥ 10% khung, đặt sẵn) có từ cú cắt [MOT_SUBJECT_ON_CUT]; hình/chữ được gọi đầu tiên vào trong 0,15 s sau cú cắt. [MOT_FIRST_ON_CUT]
- Dấu X vào ≥ 300 ms sau hình nó gạch. Thay đổi từng khung ("14 → 13 → 12") giữ khung đầu tới khi lời nói giá trị mới. [TIM_REVEAL_ANCHORED]
- Hai nhịp của một động tác: đổi khung tức thì, cùng đáy, không mờ. Sprite đổi trạng thái (liếc, giơ tay) phát một lần, không lặp; mỗi khung ≤ 250 ms.
- Vòng lặp nói/thở chỉ dùng khung giữ nguyên dáng; không đủ thì phát một lần, chậm. [MOT_LOOP_STEADY] Người không bao giờ đứng đơ: thở ~2,2%, lắc ngang ~0,5%.
- Người được ghi "bước vào" ở shot toàn/trung đi từ ngoài mép vào ~0,9 s, chậm dần [MOT_WALK_IN]; "rời khung" đi ra mép ~0,9 s cuối shot, nhanh dần. [MOT_WALK_OUT]
- Vật mang nghĩa đang quay (vòng loading, quạt) xoay đều suốt lúc hiện. [MOT_SPIN] Rung lắc nhỏ, nhanh chỉ khi lời nói hỗn loạn ("reo liên tục"). [MOT_JITTER]
- Máy: đẩy vào trôi chậm cả shot hoặc nhấn 20 frame, không hai shot kề nhau cùng đẩy; không cận đặc cắt nửa mặt. Shot có chữ/màn hình cần đọc: máy đứng yên. [CAM_STILL_FOR_READING] Shot qua vai không tách lớp người: máy đứng yên.
- Máy kể chuyện: chủ thể nhỏ trong toàn cảnh → to dần → đẩy vào mảnh văng ra từ nó (tới 1,6×, giữ ≥ 2,8 s). [CAM_STORY]
- Hình minh hoạ của lời hiện trên cảnh có người: nền tối dần, sáng lại ở cú cắt. Không tối nền cho biểu cảm, bong bóng, dấu X/khoanh, ký hiệu nhỏ; cảnh diễn chỉ tối khi hiện ảnh thật/chân dung làm bằng chứng. [VIS_DIM_BEHIND_ITEMS]
- Bầy con trỏ trang trí chỉ có khi người dùng bật: không tự thêm, không có âm, không xét bố cục.
- Làm mờ nền chỉ khi có người ghép lên trên. [VIS_BLUR_BACKDROP] Vật đặt lên nền tối nhận ánh sáng tối của nền (trừ người, màn hình, giấy cần đọc). [VIS_TAKES_LIGHT]

## 6. Chuyển cảnh

- Mặc định cắt thẳng; mọi thứ khác phải có lý do (ý nghĩa) và điểm nối.
- Tối đa một chuyển cảnh nhìn thấy được mỗi chương (thêm một mỗi 8 cảnh với chương dài); không lặp một kiểu nhìn thấy được hai lần liền; đoạn giải thích giữ một bố cục, không chuyển cảnh.
- Match cut, cut on action, morph, whip pan phải có điểm nối (cùng dáng + chỗ, cùng hướng, cùng tốc độ máy) ghi ở ảnh cả hai shot; không có thì cắt thẳng.
- Đổi cỡ cảnh tiến dần một hướng; giữ phía đứng và hướng nhìn qua cú cắt.
- Chọn theo ý:
  - tiếp tục, đổi bằng chứng, sang phản ứng → cắt thẳng (0 frame);
  - cùng thứ gần hơn → đẩy máy ≤ 8–12% hoặc cắt sang cỡ kế;
  - câu đùa, tương phản → smash cut ngay sau từ chốt;
  - sốc, phát hiện → crash zoom 4–8 frame, không liên tục;
  - đổi nơi nhanh, năng lượng → whip pan 6–10 frame, cùng hướng lia;
  - thời gian trôi, hồi tưởng, giấc mơ, nơi khác → hoà hình 12–24 frame (cảnh chậm ≥ 1 s);
  - "cái này thành cái kia" → morph 1,2–3 s, hai hình cùng dáng, cỡ, chỗ;
  - mở, kết, khoảng lặng lớn → mờ từ/về đen 15–30 frame;
  - đổi chương lớn → paper wipe 6–8 frame hoặc mask wipe 10–20 frame;
  - xoay 10–20 frame chỉ cho video vui; glitch, flash, mẫu mạng xã hội không cho video kể chuyện/giải thích.
- Cùng nơi hoặc cùng cuộc nói chuyện (không đổi thời gian, không hồi tưởng): cắt thẳng, không hoà hình. [TRANS_CUT_SAME_PLACE]
- Sang cảnh ở nơi khác mà kế hoạch không ghi gì: hoà 300 ms, không tính vào giới hạn chương. [TRANS_SOFT_JOIN]
- Không hoà hình hai shot có người ở cùng vị trí (bóng ma). Câu chốt → phản ứng: cắt thẳng sau nhịp nghỉ, không hoà hai khuôn mặt.
- Chuyển cảnh toàn khung (wipe, mờ đen, hoà) áp lên mọi lớp: nền, người, chữ.
- Âm: chuyển cảnh có chuyển động nhìn thấy → một âm cùng tính chất, sớm 2–3 frame (lia/zoom → whoosh, giấy → tiếng giấy, mờ đen → không hoặc trầm). Cắt thẳng không có âm.
- Chỗ cắt: chỉ ở chỗ hết câu hoặc dấu phẩy của lời; ngắt dòng phụ đề không phải chỗ cắt. Ưu tiên chỗ nghỉ thật của giọng, kể cả xa hơn chút; không bao giờ chèn nghỉ giữa một cụm từ hay cắt ngang từ; nghỉ ở cú cắt theo §2. [PACE_BREATH]
- Chỗ nghỉ ngay trước từ gọi hình minh hoạ được kéo dài để hình vào và đứng yên rồi mới tới từ. [PACE_ITEM_BREATH]
- Cú cắt không muộn hơn từ khoá đầu của shot sau; từ khoá đó nằm giữa câu thì cắt ở đầu câu, hoặc chờ hết câu và cho hình vào ngay cú cắt. Không có chỗ cắt hợp lệ → báo bước lên shot gộp shot.

## 7. Chọn âm thanh

- Chọn theo nghĩa, không theo tên file hay thói quen: cảm giác cần có → hình dạng âm tạo ra nó → file có hình dạng đó. Viết cảm giác và độ lớn sự việc trước khi chọn.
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
- Âm của hành động ghi đủ: chức năng, chất liệu, cỡ, chuyển động, cảm xúc; hành động không phát ra tiếng thì không có âm.
- Độ lớn âm theo độ lớn sự việc: việc nhỏ âm nhỏ, ngắn; icon nhỏ không bao giờ có tiếng nổ; impact, braam chỉ cho việc lớn.
- Âm thật trước (tiếng của đúng hành động trong hình: chất liệu, cỡ, chuyển động), âm nhấn sau, im lặng khi không có cảm giác cần nhấn. Âm đi theo hành động trong hình, không theo nhịp cắt.
- Một âm cho một nghĩa: không chồng nhiều âm cho một việc. Chuỗi mà mỗi tiếng một việc thì được: riser → im 1 nhịp → hit; whoosh + hit cho chữ chốt; suck-back → im 0,5–0,7 s → cú dọa. Riser kết thúc 120 ms trước khoảnh khắc (dài 0,6–3 s).
- Cùng âm chỉ lặp khi cùng nghĩa; cùng tình huống cùng họ âm; lặp nhiều thì đổi 2–3 biến thể cùng nghĩa.
- Video hài: meme là lựa chọn đầu cho mọi phản ứng, cảm xúc và câu chốt, đúng sắc thái: ngượng → awkward; toát mồ hôi/sợ → nervous; liếc/nghi → alert; bối rối → confused; thất vọng → fail; câu đùa → gag. Âm thật chỉ cho đồ vật/thao tác không mang cảm xúc.
- Meme và âm hài rơi SAU từ cuối câu chốt, không đè lời.
- Không mang âm của thể loại này sang cảm xúc khác: bộ kinh dị không dùng cho cảnh nghiêm túc hay lưu ý. Tài liệu, doanh nghiệp: tránh meme, âm kịch.
- Mức dày theo loại: giải thích/slide thưa–vừa, không âm kịch; hướng dẫn, phỏng vấn rất thưa; quảng cáo gọn, whoosh + hit ở chữ chốt; vlog bám hành động; hài dày nhưng meme vẫn giữ khoảng cách.
- Mỗi shot câm có ít nhất một âm thật của việc đang thấy.
- Không bao giờ có âm: cú cắt thẳng; chữ chỉ vì có hiệu ứng (chữ chỉ có âm khi là cú chốt); hình đứng sẵn từ cú cắt; lớp trang trí người dùng bật.
- Âm mạnh càng hiếm: braam ≤ 1 lần/video; riser dẫn vào cách ≥ 20 s; âm nặng cách ≥ 30 s; meme theo §2.
- Âm vi phạm các giới hạn trên thì bỏ, không thay bằng âm khác cho có.
- Thư viện không có âm khớp nghĩa thì để trống và báo, không lấy âm gần giống.

## 8. Mức âm, mật độ, canh thời điểm, mix

- Giọng là chủ thể, to nhất; mọi lớp khác nhường giọng (mức ở §2). Đo SFX theo mức trung bình phần đang kêu, không chỉ theo đỉnh.
- Âm nhỏ (pop, tap) ≤ 1 lần/5 s; số âm mỗi phút có giới hạn; video có lời thưa SFX hơn video không lời.
- Cặp ghép (whoosh sớm hơn hit ~80 ms, riser kết đúng lúc hit) và các lớp foley của cùng một hành động tính là một âm nhấn.
- Canh thời điểm: chạm, UI đúng frame ±1; whoosh sớm 2–3 frame; hit đúng khung va chạm; riser kết thúc tại sự kiện; âm không đè phụ âm đầu câu.
- Âm có chữ gọi nó tìm chữ trong cả cảnh (từ 0,4 s trước shot); âm hài/meme rơi sau chữ cuối, không trước đầu shot; âm hành động nằm trong shot của nó; shot bị bỏ thì âm chuyển sang shot giữ lại trước nó.
- Mỗi âm phát hết phần kêu + đuôi (tối đa 8 s, braam 6 s), không bị cú cắt hay cuối video cắt ngang; hình cuối giữ tới khi âm cuối hết + 0,2 s.
- Không lỗ im ≥ 1,5 s: shot câm có âm thật; âm nền nơi chốn chạy liền qua các cảnh cùng nơi để nối cú cắt.
- Nền căng: drone cho cảnh căng (15 dB dưới giọng, fade vào/ra 1 s, lặp có crossfade); tích tắc cho hạn chót (to dần từ 30%, cắt hẳn ở cuối cảnh). Không drone/tích tắc dưới nhạc.
- Cụm dày (≥ 3 SFX trong 1,5 s, hoặc một SFX ≥ 1,5 s): hạ nhạc thêm 3 dB.
- Mix: đo LUFS và true peak trên bản trộn thật (ffmpeg), không đoán. Đỉnh vượt trần thì hạ các SFX đang kêu ở đó (tối đa 6 dB) rồi đo lại; không tự hạ âm người dùng đã chỉnh tay.
- Đo lại đỉnh trên chính MP4 đã xuất: chỗ vượt −1,5 dBFS là lỗi, kèm tên âm đang phát. Xuất 1080p.
- Fade 10–30 ms ở mọi mép âm để không click.

## 9. Nhạc nền

- Không có nhạc phủ cả video. Nhạc chỉ ở đoạn kịch bản ghi `[NHẠC NỀN VÀO: tâm trạng]` … `[NHẠC NỀN RA]`: cảm xúc kéo dài, chuỗi hình ít lời, lời kết lắng đọng; không dưới đoạn giải thích hay đoạn hài.
- Đoạn kịch bản đã ghi thì giữ nguyên, chỉ chọn bản nhạc hợp tâm trạng.
- AI tự chọn đoạn (video chưa có ghi chú): mỗi đoạn ≥ 8 s, không chồng nhau, tối đa 2 đoạn, tổng nhạc < 40% video.
- Vào ở chỗ cắt, từ phần mở của bản nhạc; ra sau câu cuối của đoạn, lùi dần ~3 s; đoạn tới cuối video thì canh để bản nhạc kết đúng khung cuối.
- 10–16 dB dưới giọng, nổi lên trong khoảng nghỉ; hạ thêm 3 dB ở cụm SFX dày.
- Ở đoạn có nhạc thì bỏ drone và tích tắc.
- Không tự thêm nhạc người dùng chưa yêu cầu.

## 10. Âm nền nơi chốn

- Dựng cảnh ghi nơi chốn và nơi đó nghe ra sao ("trừu tượng" hoặc rỗng = không có âm nền).
- Chọn bản theo nơi; một nơi giữ một bản. Các cảnh liền nhau cùng nơi nối liền một bản; cảnh ngắn (< 8 s) kẹp giữa hai cảnh cùng bản thì lấy bản đó, không đổi qua lại hay để hở.
- Rất nhỏ (20 dB dưới giọng): người xem không nhận ra, tắt đi mới thấy thiếu.
- Có thể đặt MỘT tiếng nhận ra ngay nơi chốn (tiếng rao, còi tàu) dưới tiêu đề mở cảnh, nếu kế hoạch ghi.
- Video quay thật có sẵn tiếng hiện trường thì giữ và làm sạch, không chồng âm nền mới lên.
- Thư viện không có bản khớp nơi chốn thì để trống và báo, không lấy bản gần giống; room tone chỉ là nền tạm.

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

## 12. Tự kiểm trước khi giao

- Mọi chẩn đoán của bộ dựng sạch hoặc có lý do; mỗi lỗi ghi chủ (kịch bản / shot / ảnh / edit), lỗi không phải edit thành ghi chú cho bước đó, không thành khung hay lệnh lật.
- Lỗi mới mà bộ tự kiểm không báo → thêm phép kiểm trước, rồi mới sửa.
- Mọi cú cắt nằm ở chỗ nghỉ thật, lệch lời ≤ 0,15 s; không cắt giữa câu.
- Mỗi shot giữ đủ lâu; không hình tĩnh im lặng sau lời.
- Chuyển cảnh: mỗi cái có lý do, ≤ 1 nhìn thấy được mỗi chương, cùng nơi thì cắt thẳng, áp mọi lớp.
- Chữ: không tràn khung, không đè phụ đề, mặt hay chữ khác; không hai lớp cùng nội dung; một từ khoá sáng đúng lúc.
- Hình: mỗi hình vào đúng từ, có hiệu ứng; một trọng tâm chuyển động; không vật treo sau khi lời sang ý.
- Âm: mỗi âm trả lời được "cảm giác gì" và "thật hay nhấn"; giới hạn khoảng cách đạt; không lỗ im ≥ 1,5 s; âm phát hết.
- Mix đo trên bản trộn thật và trên MP4: −16 LUFS, true peak ≤ −1,5 dBTP.
- Nói thật: số đo không phải là đã nghe/đã xem. Bản giao ghi tên bản, cảnh, cái đã đổi, số đo, phần chưa ai nghe/xem (track SFX riêng, nghe cả bản 1,0×, xem cỡ điện thoại) và việc cần người dùng quyết.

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
