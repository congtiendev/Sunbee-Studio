# Tay nghề dựng chung (video-craft)

Bộ luật dựng chung cho mọi dạng video Sunbee (ảnh, code, clip, Threads); app đọc lúc chạy, mỗi bước đọc các mục của mình. Mã trong ngoặc vuông là luật bộ dựng tự làm trong code. Số mặc định ở §2; skill riêng của dạng video có số khác thì ghi rõ dòng nào ghi đè. Âm thanh, nhạc, âm nền, mix và giọng đọc ở skill audio-mix.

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
- Hình mới giữ ≥ 1,8 s; hình có chữ cần đọc 2,6 s; ≥ 2 người 2,8 s; sơ đồ 2,2 s; phản ứng/POV/cú sốc 2,2 s; shot mang âm 2,6 s (âm lớn 3 s). Thiếu thì kéo dài chỗ nghỉ có sẵn ở cú cắt: ≤ 0,4 s ở dấu phẩy, ≤ 0,7 s cuối câu. [PACE_HOLD]
- Cảnh dài bằng giọng + 0,5 s; câu cuối cảnh mang cảm xúc (kết bằng tiếng cười/thở dài, "!", "?!", "…") thì + 1 s để cảm xúc lắng trước cú cắt; shot cuối có âm thì thêm 0,5 s, không giữ hình im sau lời. [PACE_SCENE_HOLD]
- Shot lặp hình shot trước, hoặc quá số shot giọng chở được (mỗi đoạn giọng giữa hai chỗ nghỉ thật ≥ 1,5 s là một shot) thì bỏ. Số shot ≤ thời lượng lời ÷ 2,2 s. [PACE_DROP_SHOT]
- Nhịp giữ phản ứng (shot cuối cảnh, sau câu chốt/cú sốc, kế hoạch ghi "phản ứng — giữ" hoặc holdReaction): không tính vào số shot giọng chở, không bỏ; giữ 2 s sau lời, cảnh dài thêm chừng đó; luôn có âm phản ứng (meme đúng sắc thái với video hài, âm nhỏ của việc đang thấy với thể loại khác), thư viện thiếu thì báo. [PACE_HOLD_REACTION]
- ≤ 3–4 hình chính / 10 s. Cảnh không lời có chữ: 1,5 s + 0,32 s mỗi chữ (≤ 6 s); không lời không chữ ≤ 1,5 s.
- Cú cắt lệch lời ≤ 0,15 s. Nghỉ ở cú cắt ≥ 0,55 s cuối câu, ≥ 0,3 s dấu phẩy, ≥ 0,45 s trước shot phản ứng, ≥ 0,38 s trước từ gọi hình (≤ 2 chỗ mỗi shot).
- Giọng 1,0×, không kéo giãn; nghỉ 0,25–0,4 s trước câu chốt; lưu ý đọc chậm hơn 5–8% (nhịp slow = 0,94×, §13). Giọng −14 LUFS (mức YouTube phát), true peak ≤ −2 dBTP (chỉnh ±6 dB). Bản trộn −14 LUFS, true peak ≤ −1 dBTP.
- SFX: trung bình ~9 dB dưới giọng (trong khoảng nghỉ ~4 dB); đỉnh ≥ 8 dB dưới đỉnh giọng (khoảng nghỉ ≥ 4 dB). Nhạc 10–16 dB dưới giọng. Nền căng (drone) 15 dB dưới. Âm nền nơi chốn 14 dB dưới (nơi nguồn âm ở gần, đông, chiếm khung hình: 8 dB). Fade 10–30 ms.
- Khoảng cách âm: pop ≤ 1/5 s; cùng nghĩa ≥ 5 s; meme ≥ 3,5 s (video hài), ≥ 8 s (thể loại khác); âm nặng ≥ 30 s; riser ≥ 20 s; braam ≤ 1/video; hai âm nhấn độc lập ≥ 0,6 s.
- Whoosh sớm 2–3 frame (~80 ms); chạm/UI đúng frame ±1; âm hài 2–4 frame sau từ cuối câu chốt.
- Không đoạn nào ≥ 1,5 s vừa không giọng vừa không âm.
- Làm tối nền sau hình minh hoạ: lớp đen 0,4 trong 233 ms.

## 3. Bố cục khung hình

- Mỗi lúc một điểm nhìn chính; mỗi shot ≤ 1 hero + 2–3 phụ; trên xuống: tiêu đề → hình → phụ đề. Không đặt hình đè mặt, tay đang diễn, phụ đề.
- Nhiều người: một tỉ lệ, so bằng đầu, người xa không to hơn người gần; người đứng ≥ 1,15 lần người ngồi. [GEO_PEOPLE_SCALE]

## 4. Chữ trên hình

- Phông AI chọn cho cả video: phông CapCut miễn phí, đủ dấu tiếng Việt. Hình vẽ tay: tiêu đề, từ nhấn viết tay; ảnh thật/3D, tài liệu: sans/serif sạch; chữ thân, phụ đề không viết tay; phông tròn chỉ cho hoạt hình/game.
- Màu lấy từ tranh; viền tương phản ≥ 2,2 với chữ; viền ≤ 6,5% cỡ chữ (dày), 4% (mảnh, mặc định); không ép đậm phông vốn đậm. Màu nhấn khác hẳn màu chữ; chữ sáng trên nền tối nhấn vàng.
- Phụ đề: trắng đậm viền đen, 1–2 dòng, cỡ ~5% chiều cao, dải đáy cố định, căn giữa khung, vào 3–5 frame, không gõ máy; tô tối đa 1 từ mỗi dòng, không tô dòng nhắc lại tiêu đề.
- Chữ nhấn 3–6 từ, chỉ khi bổ sung ý; mỗi lúc một khối chữ chính, chữ cũ sót lại bị bỏ. [TXT_ONE_BLOCK]
- Một từ khoá mỗi chữ (chép nguyên văn, to hơn 10%), sáng màu nhấn đúng lúc được nói; không đổi màu cả câu.
- Không hai lớp cùng nội dung: tiêu đề đang hiện thì ẩn dòng phụ đề nói đúng chữ đó; chữ trên hình chép lại câu phụ đề thì bỏ (trừ danh sách). [TXT_REPEATS_SUBTITLE]
- Lời trùng chữ trong bong bóng thoại: không hiện phụ đề dòng đó. [TXT_NO_SUBTITLE_UNDER_BUBBLE]
- Tiêu đề đã hiện ở cảnh trước không hiện lại (trừ khi shot chỉ còn một hình nhỏ). [TXT_HEADING_ONCE] Tiêu đề mang sang shot sau thành nhãn nghiêng 8° cạnh đầu, đủ cỡ. [TXT_HEADING_BADGE]
- Tiêu đề trên, giữa; tiêu đề thẻ chương ≤ 60% bề ngang và luôn giữ. Shot phản ứng/câu chốt không có tiêu đề lớn; cảm thán ngắn (WTF!?) thì được. Chữ trong thẻ nằm trong thẻ.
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
- Cùng loại vào cùng kiểu; khác nghĩa (hồ sơ, cảnh báo, câu đùa, kết luận) khác kiểu. Hình minh hoạ vào bằng pop rõ của §2 (đúng, không phải lỗi); chữ không nảy. Không xoay, không bay vào từ nhiều hướng.
- Hình minh hoạ luôn có hiệu ứng vào, đúng từ gọi nó (2–3 frame trước), không đứng sẵn từ cú cắt. [MOT_ITEM_ON_CUE]
- Người, nền, đồ đặt sẵn trong cảnh (trên bàn, trong tay) mà lời không nhắc: có mặt từ cú cắt, không hiệu ứng. Vật tay đang với/cầm vào cùng tay. [MOT_REACHED_ON_CUT]
- Shot không người: vật chính (≥ 10% khung, đặt sẵn) có từ cú cắt [MOT_SUBJECT_ON_CUT]; hình/chữ được gọi đầu tiên vào trong 0,15 s sau cú cắt. [MOT_FIRST_ON_CUT]
- Dấu X vào ≥ 300 ms sau hình nó gạch. Thay đổi từng khung ("14 → 13 → 12") giữ khung đầu tới khi lời nói giá trị mới. [TIM_REVEAL_ANCHORED]
- Hai nhịp của một động tác: đổi khung tức thì, cùng đáy, không mờ. Sprite đổi trạng thái (liếc, giơ tay) phát một lần, không lặp; mỗi khung ≤ 250 ms.
- Vòng lặp nói/thở chỉ dùng khung giữ nguyên dáng; không đủ thì phát một lần, chậm. [MOT_LOOP_STEADY] Vừa nói vừa làm: đổi dáng ở chỗ ngắt lời. [MOT_POSE_ON_BREAK] Người không bao giờ đứng đơ: người vẽ nhiều khung sống bằng khung của nó (không phóng/lắc cả hình, nó trôi so với nền); ảnh một khung thì thở ~2,2%, lắc ngang ~0,5%.
- Người được ghi "bước vào" ở shot toàn/trung đi từ ngoài mép vào ~0,9 s, chậm dần [MOT_WALK_IN]; "rời khung" đi ra mép ~0,9 s cuối shot, nhanh dần. [MOT_WALK_OUT]
- Vật mang nghĩa đang quay (vòng loading, quạt) xoay đều suốt lúc hiện. [MOT_SPIN] Rung lắc nhỏ, nhanh chỉ khi lời nói hỗn loạn ("reo liên tục"). [MOT_JITTER]
- Máy: đẩy vào trôi chậm cả shot hoặc nhấn 20 frame, không hai shot kề nhau cùng đẩy; không cận đặc cắt nửa mặt. Shot có chữ/màn hình cần đọc: máy đứng yên. [CAM_STILL_FOR_READING] Shot qua vai không tách lớp người: máy đứng yên. Shot ≥ 2 s máy đứng: trôi vào ≥ 2,5%. [CAM_MIN_DRIFT]
- Máy kể chuyện: chủ thể nhỏ trong toàn cảnh → to dần → đẩy vào mảnh văng ra từ nó (tới 1,6×, giữ ≥ 2,8 s); không dùng cho shot có ảnh cảnh mẫu. [CAM_STORY]
- Nền phủ kín khung mọi lúc: máy lia/đẩy tới đâu cũng không lộ mép nền; lệch thì kéo cả shot lại. [CAM_BACKDROP_COVERS]
- Hình minh hoạ của lời hiện trên cảnh có người: nền tối dần, sáng lại ở cú cắt. Không tối nền cho biểu cảm, bong bóng, dấu X/khoanh, ký hiệu nhỏ; cảnh diễn chỉ tối khi hiện ảnh thật làm bằng chứng. [VIS_DIM_BEHIND_ITEMS]
- Bầy con trỏ trang trí chỉ có khi người dùng bật: không tự thêm, không có âm, không xét bố cục.
- Làm mờ nền chỉ khi có người ghép lên trên. [VIS_BLUR_BACKDROP] Vật đặt lên nền tối nhận ánh sáng tối của nền (trừ người, màn hình, giấy cần đọc). [VIS_TAKES_LIGHT] Người đứng thấy cả chân có bóng mềm dưới chân, đi cùng máy. [VIS_CONTACT_SHADOW]

## 6. Chuyển cảnh

- Mặc định cắt thẳng; mọi thứ khác phải có lý do (ý nghĩa) và điểm nối.
- Tối đa một chuyển cảnh nhìn thấy được mỗi chương (thêm một mỗi 8 cảnh với chương dài); không lặp một kiểu nhìn thấy được hai lần liền; đoạn giải thích giữ một bố cục, không chuyển cảnh.
- Match cut, cut on action, morph, whip pan phải có điểm nối (cùng dáng + chỗ, cùng hướng, cùng tốc độ máy) ghi ở ảnh cả hai shot; không có thì cắt thẳng.
- Đổi cỡ cảnh tiến dần một hướng; giữ phía đứng và hướng nhìn qua cú cắt.
- Chọn theo ý:
  - tiếp tục, đổi bằng chứng, sang phản ứng → cắt thẳng (0 frame);
  - cùng thứ gần hơn → đẩy máy ≤ 8–12% hoặc cắt sang cỡ kế (nền to theo) [CAM_CUT_IN_BACKDROP];
  - câu đùa, tương phản → smash cut ngay sau từ chốt;
  - sốc, phát hiện → crash zoom 4–8 frame, không liên tục;
  - đổi nơi nhanh, năng lượng → whip pan 6–10 frame, cùng hướng lia;
  - thời gian trôi, hồi tưởng, giấc mơ, nơi khác → hoà hình 12–24 frame (cảnh chậm ≥ 1 s);
  - "cái này thành cái kia" → morph 1,2–3 s, hai hình cùng dáng, cỡ, chỗ;
  - mở, kết, khoảng lặng lớn → mờ từ/về đen 15–30 frame;
  - đổi chương lớn → paper wipe 6–8 frame hoặc mask wipe 10–20 frame;
  - xoay 10–20 frame chỉ cho video vui; glitch, flash, mẫu mạng xã hội không cho video kể chuyện/giải thích.
- Cùng nơi hoặc cùng cuộc nói chuyện (không đổi thời gian, không hồi tưởng): cắt thẳng, không hoà hình. [TRANS_CUT_SAME_PLACE]
- Sang nơi khác, kế hoạch không ghi gì: hoà 5 frame nếu shot trước chỉ có nền, còn lại cắt gọn; không tính vào giới hạn chương. [TRANS_SOFT_JOIN]
- Không hoà hình hai shot có người ở cùng vị trí (bóng ma). Câu chốt → phản ứng: cắt thẳng sau nhịp nghỉ, không hoà hai khuôn mặt.
- Chuyển cảnh toàn khung (wipe, mờ đen, hoà) áp lên mọi lớp: nền, người, chữ.
- Âm: chuyển cảnh có chuyển động nhìn thấy → một âm cùng tính chất, sớm 2–3 frame (lia/zoom → whoosh, giấy → tiếng giấy, mờ đen → không hoặc trầm). Cắt thẳng không có âm.
- Chỗ cắt: chỉ ở hết câu, dấu phẩy (không ở chỗ ngắt dòng phụ đề), ưu tiên chỗ nghỉ thật; không nghỉ giữa cụm, không cắt ngang từ; nghỉ theo §2. Shot vào ở câu mốc của nó, giọng chờ ≤ 1,4 s. [PACE_BREATH] [PACE_SHOT_WORDS]
- Chỗ nghỉ ngay trước từ gọi hình minh hoạ được kéo dài để hình vào và đứng yên rồi mới tới từ. [PACE_ITEM_BREATH]
- Cú cắt không muộn hơn từ khoá đầu của shot sau; từ khoá giữa câu thì cắt ở đầu câu, hoặc chờ hết câu, hình vào ngay cú cắt. Không có chỗ cắt hợp lệ → báo bước lên shot gộp shot.

## 12. Tự kiểm trước khi giao

- Mọi chẩn đoán của bộ dựng sạch hoặc có lý do; mỗi lỗi ghi chủ (kịch bản / shot / ảnh / edit), lỗi không phải edit thành ghi chú cho bước đó, không thành khung hay lệnh lật.
- Lỗi mới mà bộ tự kiểm không báo → thêm phép kiểm trước, rồi mới sửa.
- Cú cắt đúng §2, §6.
- Mỗi shot giữ đủ lâu; không hình tĩnh im lặng sau lời.
- Chuyển cảnh đúng §6.
- Chữ: không tràn khung, không đè phụ đề, mặt hay chữ khác; chữ đè mặt người thì cả cụm sang phía trống, thu nhỏ nếu cần (chữ đã ghim: báo vẽ lại) [TXT_OFF_FACE]; không hai lớp cùng nội dung; một từ khoá sáng đúng lúc.
- Hình: mỗi hình vào đúng từ, có hiệu ứng; một trọng tâm chuyển động; không vật treo sau khi lời sang ý.
- Âm: mỗi âm trả lời được "cảm giác gì" và "thật hay nhấn"; giới hạn khoảng cách đạt; không lỗ im ≥ 1,5 s; âm phát hết.
- Mix đo trên bản trộn thật và trên MP4: −14 LUFS, true peak ≤ −1 dBTP.
- Nói thật: số đo không phải là đã nghe/đã xem. Bản giao ghi tên bản, cảnh, cái đã đổi, số đo, phần chưa ai nghe/xem (track SFX riêng, nghe cả bản 1,0×, xem cỡ điện thoại) và việc cần người dùng quyết.
