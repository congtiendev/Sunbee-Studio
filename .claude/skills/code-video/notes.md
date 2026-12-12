# Ghi chép: lịch sử và lý do của skill code-video

> Mỗi luật của `rules.md` từ đâu ra. App không đọc file này. Plan: `docs/superpowers/plans/2026-12-08-code-video-*.md`.

## Cảnh mẫu B4 (08/12/2026)

Cảnh 7 (dãy nhà nghỉ) vẽ thành tấm nền + 3 lớp, dựng bằng HyperFrames 1080p30. Xem ảnh tĩnh:
- Người đứng trên vỉa hè để `par` khác mặt đất thì trượt trên nền khi máy lia → §3 "thị sai chỉ cho lớp vẽ tách khỏi mặt đất", §6 `groundPar`, §11.
- Zoom 1,45 lúc máy dừng cắt đôi biển "ỐP ĐIỆN THOẠI"; 1,35 giữ trọn → §3 "giữ trọn tấm biển hoặc không thấy", §11. Code chỉ thấy biển khi họa sĩ báo hộp chữ (plan D: `Painted.texts`).
- Phông Bangers dưới viền dày: "7" đọc thành "1" ("GIẢM 70%" → "10%") → §11, phông `vi_sign` cho số (plan D).

## Chương thử B6 (08/12/2026)

Cảnh 1–5 (66 s, ba thế giới: phố, đám cưới, ca sĩ), `data/scratch/code-video-b6/film-final.mp4`:
- "6:40 SÁNG THỨ HAI" đè lên mặt trời đã vẽ → §5 "chữ ngoài hộp của mọi lớp và chữ đã vẽ", §11.
- Hai dòng phụ đề chồng nhau → dòng trước hết đúng lúc dòng sau bắt đầu (§11; bộ viết phụ đề ở G).
- Cắt thẳng giữa hai cảnh với máy ở nhà đọc tự nhiên; câu đùa ném bó hoa (`move` đúng từ chốt) trúng nhịp → §4, §5.
- Kế hoạch một cảnh ~1,1k ký tự (~350 token).

## Số của §2 (plan E1, 09/12/2026)

- Máy đi 0,6–0,9 s rồi giữ, về nhà 0,5 s trước khi hết cảnh: số của B4 (`shared/code-video.ts`), xem trên ảnh tĩnh B4/B6.
- Pop 85 → 100% trong 0,35 s, swap 0,5 s, move 0,6 s, blink 0,1 s: số của `compose-scene.ts` từ B4. Ghi đè số pop của video-craft (65 → 107 → 100%) vì thứ hiện ra trong một thế giới đã vẽ, không bật lên trên ảnh.
- Chữ trên màn hình theo đúng video-craft §2 (96 → 100% + rõ trong 6 frame, sớm 3 frame, ra 5 frame): không ghi đè; `compose-scene.ts` đổi theo (trước đó chữ trượt lên 16 px trong 0,35 s).
- **Zoom tối đa 1,8 (đo).** Ba thế giới B6 (cô dâu, chú rể, ca sĩ), tấm vẽ 1920×1080 phóng lên (song tuyến), máy nhìn vào mặt:

  | Zoom | Laplacian (vùng 400×400 quanh mặt) | Độ dốc nét viền (phân vị 98 của gradient) |
  |---|---|---|
  | 1,1 | 26–40% | 88–90% |
  | 1,2 | 21–30% | 86–89% |
  | 1,35 | 14–22% | 84–86% |
  | 1,5 | 10–19% | 79–82% |
  | 1,8 | 4–12% | 67–75% |

  Plan định đo bằng phương sai Laplacian, ngưỡng 60%: phép đo đó rơi dưới 60% ngay ở 1,1 vì nó đo hạt giấy (vân giấy phóng to mất chi tiết nhỏ), không đo nét vẽ — theo nó thì không được zoom chút nào, trái với B4/B6 xem bằng mắt. Đo lại bằng độ dốc nét viền (thứ làm hình "mềm"): 1,8 còn 67–75% ≥ 60% → `CAMERA_ZOOM_MAX` giữ 1,8. Xem 1:1 điểm ảnh: 1,35 sắc như 1,0; 1,8 hơi mềm viền nhưng đọc tốt. Muốn zoom sâu hơn thì phải vẽ tấm nền lớn hơn khung (họa sĩ chưa hỗ trợ: script viết toạ độ điểm ảnh của 1920×1080).

## Cỡ theo chiều sâu (người dùng, 10/12/2026)

Bức "rạp cưới ngoại thành" vẽ cô dâu chú rể trên sân khấu phía sau cao gấp 2–3 lần khách ngồi hàng trước, khách dồn hai mép như búp bê, điện thoại "Sổ chuyện ấy" to ngang người. Người dùng: "bố cục cũng nhìn vô lí trông như người khổng lồ". Thành hai dòng ở §6 (cỡ theo chiều sâu; nhân vật chính ≥ 38% chiều cao khung, số suy từ cinematic-shots §2: cỡ trung chấp nhận từ 38% khung, nửa trên = 55% người, zoom tối đa 1,8 → 0,38 ÷ (0,55 × 1,8) ≈ 38%). Bước vẽ thế giới đọc thêm cinematic-shots §2 và §6, tài liệu bối cảnh của video và skill thể loại, nguyên văn.

Dòng "Hai dòng phụ đề chồng lên nhau khi dòng trước chưa hết lúc dòng sau vào: dòng trước hết đúng lúc dòng sau bắt đầu." rời §11 (10/12/2026): video code không còn chèn phụ đề.

## Đồ vật đúng dáng thật (người dùng, 10/12/2026)
Thế giới "màn hình điện thoại" của V4 vẽ điện thoại nằm ngang kín khung như iPad, vì storyboard ghi "màn hình chiếm gần trọn khung". Người dùng: "điện thoại sao lại nằm ngang như ipad?". Luật: đồ vật giữ dáng và chiều thật; khung chặt là việc của máy quay.

## Shot cuối giữ tới hết cảnh, không về nhà (người dùng, 10/12/2026)
Phim cảnh 1 của V4: shot cuối chỉ có ~1,4 s lời, máy phải về toàn cảnh 0,5 s trước cuối (đi 0,8 s) nên khung cận chỉ giữ 0,9 s (CODE_HOLD_TOO_SHORT) và người xem thấy "như ảnh tĩnh rồi zoom lên". Luật về nhà đá nhau với nguồn của các skill thể loại (comedy: giữ khung phản ứng tới hết; drama: kết ở cỡ chủ lực). Người dùng chọn "sửa hết toàn bộ": shot cuối giữ khung tới hết cảnh; chỉ còn luật mọi chuyển động xong 0,5 s trước cuối. Mỗi cảnh vẫn mở bằng khung nhà [CODE_SEAM_NOT_HOME]; hai cảnh nối bằng cú cắt.

## Phông theo phong cách vẽ (người dùng, 10/12/2026)
Người dùng: "font chữ cũng cần dùng font chữ phù hợp với phong cách đồ họa và hỗ trợ tiếng việt". Mọi phong cách từng dùng chung Anton + Readex Pro. Hướng dẫn của họa sĩ hoạt hình (claude-drawing-skill) ghi `letter()` là "中文圆体加漫画西文" (chữ tròn + chữ Latin truyện tranh: Chalkboard SE, Marker Felt, Comic Sans) và `note()` là chữ tay; sách tranh viết bằng Snell Roundhand — các phông hệ thống đó thiếu chữ tiếng Việt. Thay bằng phông CapCut cùng dáng, đủ tiếng Việt (`writesVietnamese`): hoạt hình Coiny (chữ in) + Grandstander (chữ tay); sách tranh Fraunces SemiBold + Carattere. Caveat, Courgette, Damion bị loại vì thiếu chữ tiếng Việt. Số "1"/"7" của Coiny dưới viền đậm đo 0,72 (Bangers hỏng ở 0,84), nhìn rõ.

## Nét sôi của phong cách hoạt hình (người dùng, 10/12/2026)
Họa sĩ hoạt hình (claude-drawing-skill, `cartoon.py`) đã có "boil": mỗi lần `composite(boil=k)` tô lại nét mực qua một trường dịch chuyển mượt 1–2 px, màu và chì đứng yên — "a hand-drawn animation is traced again for every frame, so its lines never sit still". Sunbee chưa dùng, nên phim trông như ảnh tĩnh phóng to (người dùng: "trông vẫn như ảnh tĩnh rồi zoom lên vậy"). Số lần đổi không có chuẩn: nguồn cho thấy vòng 3–5 bản vẽ (Squigglevision 5 bản; một hướng dẫn 3–4 bản) đổi 4–12 lần một giây (PremiumBeat: 4/s, 12/s nhanh hơn; "boil on 2s"): https://www.premiumbeat.com/blog/how-to-create-line-boil-animations · https://www.foxrenderfarm.com/share/what-is-squigglevision/ · https://lostmarble.com/forum/viewtopic.php?p=217586 . Chọn 3 bản, 8 lần/giây (giữa khoảng; ở 30 khung/giây là mỗi bản 4 khung) — ít bản vẽ nhất để giữ thời gian vẽ.

## Màn hình sáng dần, điện thoại rung (người dùng, 11/12/2026)
Thế giới cảnh 1 của V4 cho màn hình điện thoại "pop" ra; người dùng: "điện thoại sáng lên thì phải từ lúc màn hình đen chưa bật rồi mới sáng dần lên… như một cảnh phim chứ không phải ảnh tĩnh, và nếu có thông báo thì điện thoại theo logic phải rung nhẹ". Thêm hai kiểu diễn: light (sáng dần) và buzz (rung). Không có số đo công bố cho thời gian màn hình bật hay nhịp rung của điện thoại trong phim hoạt hình (tìm 11/12/2026: https://support.apple.com/en-us/ht208081 không ghi thời gian; các hướng dẫn rung trong After Effects chỉ nói dùng wiggle biên độ nhỏ, tần số cao, có bắt đầu và kết thúc: https://www.schoolofmotion.com/blog/wiggle-expression · https://aejuice.com/blog/how-to-add-a-vibration-shake-in-after-effects). Số nhà chọn: sáng dần 0,5 s (bằng thời gian đổi trạng thái swap của nhà); rung hai đợt 0,2 s cách 0,1 s (kiểu rung báo tin hai nhịp), lệch ngang 4 px, lên xuống 1 px, không xoay (lớp xoay quanh tâm khung, không phải tâm máy). Dòng pop "(điện thoại rung, …)" sửa lại: rung không phải hiện ra.

Nét sôi ở cận cảnh (11/12/2026): người dùng thấy cú đặc tả cảnh 1 "cứ bị run run". Đo trên clip: máy không xê dịch, khung đổi đúng nhịp 8 lần/giây và chỉ ở nét mực — nét sôi họa sĩ tô lệch tới 2 px trên bức vẽ, máy đẩy 1,8× thành 3,6 px trên màn hình (95% nét), nhìn như hình rung. Nguồn của nét sôi nói nét lệch 1–2 px (dòng trên); hoạt hình vẽ tay thật vẽ lại cận cảnh ở cỡ của nó nên độ sôi trên màn hình không đổi. Sunbee không vẽ lại theo từng cỡ khung, nên họa sĩ tô lại mọi bản vẽ với độ lệch 2 / 1,8 ≈ 1,1 px trên bức vẽ (`BOIL_SCREEN_PX`, `boilShiftPx`): ≤ 2 px ở zoom 1,8, khoảng 1 px ở toàn cảnh. 2 px là cận trên của nguồn (số nhà chọn).

Lý do của hai dòng ghi đè ở §2, chuyển từ rules.md sang đây nguyên văn (11/12/2026, để bước Phim còn chỗ cho dòng âm của cú diễn):
- Giữ 1,5 s thay 2,8 s: "vì cảnh video code theo từng câu lời đọc, thường 3–8 s: giữ 2,8 s thì không còn chỗ cho khoá sau."
- Pop 85 → 100%: "vì nó hiện ra trong cảnh đã vẽ; nảy quá làm nó tách khỏi nền."
- Đẩy máy tới 180%: "vì máy đi bên trong tấm vẽ, không phóng ảnh tĩnh; nét viền ở 180% còn 67–75% độ sắc" (số đo ở bảng trên).

Âm của cú diễn (11/12/2026): người dùng hỏi "sao có dấu hỏi pop ra mà sound effect lại không có? skill có ghi không". Chưa dòng nào nối cú diễn của phim với âm: bước lắp ráp gửi cho bước chọn âm danh sách khoảnh khắc rỗng (`sfxEvents: []`), và bản xem ở bước Phim chỉ có giọng. Mỗi loại cú diễn lấy âm từ luật nhà đã có, không thêm luật mới:
- pop: thứ nhỏ hiện ra → nghĩa `pop` của thư viện ("icon nhỏ, emoji, bong bóng chat xuất hiện (pop nhỏ mềm)"). Meme chỉ ở câu chốt: hướng dẫn bước chọn âm ghi "Âm meme chỉ cho khoảnh khắc punchline/hero", và bộ dựng gạt meme khỏi một thứ chỉ hiện ra (`finish-plan.ts`). Lần đầu dòng luật ghi "hài: meme đúng sắc thái", trái với luật đó: dấu hỏi của cảnh 1 được chọn meme "Dấu hỏi hài", bộ dựng gạt đi và lấy âm pop đầu tiên của thư viện ("Mario nhảy"). Đã sửa dòng luật cùng ngày.
- buzz: điện thoại rung khi có thông báo (§4) → nghĩa `notify` ("điện thoại nhận thông báo (ping mềm, ngắn)"). Thư viện chưa có âm rung máy (đếm 11/12/2026: 4 âm notify, 0 âm rung), nên dùng âm thông báo; "Thư viện không có âm khớp nghĩa thì để trống và báo" (audio-mix §7).
- light: "hành động không phát ra tiếng thì không có âm" (audio-mix §7): màn hình sáng không kêu, tiếng thông báo đã đi cùng cú rung.
- swap, move, blink: "Âm thật trước (tiếng của đúng hành động trong hình…), âm nhấn sau, im lặng khi không có cảm giác cần nhấn" (audio-mix §7): bước chọn âm chọn âm của đúng việc đó, hoặc im.
Một từ có nhiều lớp cùng buzz (máy và các lớp trên máy) là một âm: "Một âm cho một nghĩa" (audio-mix §7). Mật độ và mức âm vẫn theo video-craft §2 (pop ≤ 1/5 s…). Bản xem ở bước Phim trộn âm như bản xuất MP4 (`mixPreview`) — người dùng: "cho bản xem ở bước Phim phát cả SFX đã chọn".


## Chỗ khác skill (kế hoạch 2026-12-11, người dùng 11/12/2026)

Video code dùng trọn hai skill người dùng chọn: phong cách đã chọn của skill vẽ (gói phong cách, vòng vẽ → xem → sửa) và cinecode cho phân cảnh, máy quay, dàn cảnh, vòng xem tranh. Những chỗ khác skill, có chủ ý:

- Diễn viên là lớp tranh đã vẽ (đổi dáng = swap sang lớp dáng khác, vào/ra = pop, đi/trượt = move, nhìn/giật mình = blink), không có rig đi lại của cinecode; đồ họa của cinecode (rig, kit, `paint/`) không dùng.
- Giọng đọc là VieNeu của Sunbee (`speakerOf`), không Gemini TTS; phim do người kể đọc lời, không nhân vật nào nói trên hình.
- Âm thanh theo audio-mix, không theo phần nhạc/sfx của cinecode.
- Máy quay là `camera.mjs` của cinecode, chép nguyên; Sunbee thêm một giới hạn: zoom không quá 1,8 (độ nét của tấm vẽ ở cỡ khung) và khung không ra ngoài tấm vẽ. Người vẽ nhỏ quá cho cỡ storyboard xin thì lint báo về bước Thế giới.
- Lint của cinecode chạy trên phim đã dựng (cảnh báo, như cinecode; kế hoạch giữ cố ý bằng khối `lint`). Áp: subject-size, edge-cut, tangent, caption-face, cut-jump, timing — đo trên hộp lớp đã vẽ và đầu người hàm figures vẽ, không trên nét vẽ của rig. Không áp: floating, inside-solid, in-water, collision, teleport, scale (cần rig và bối cảnh có mặt đất, vật cản, nước, phối cảnh); offscreen-speaker (không ai nói trên hình); halo (bầu trời là pixel của tấm nền, không có đĩa mặt trời/trăng); continuity, axis (lớp giữ dáng và chỗ đã vẽ qua cú cắt; đổi dáng là swap thấy được); flip (cinecode tự tắt). caption-face xét mọi khuôn mặt vì phụ đề CapCut chạy suốt phim.
- Vòng xem tranh (cinecode SKILL §5, references/review.md): tờ ảnh mỗi cảnh = khung giữa mọi shot + dải 5 khung (5%, 25%, 45%, 65%, 85%) cho shot có máy chuyển động hay cú diễn; AI xem theo 9 mục nguyên văn; lặp tới khi một lượt sạch, chặn ở 4 lượt. Sunbee lập lại và dựng lại cả cảnh (đơn vị dựng là cảnh), cinecode chỉ dựng lại shot đã sửa và hàng xóm.
- Khung đầu cảnh là shot đầu của storyboard (cinecode không bắt mở bằng toàn cảnh); `CODE_SEAM_NOT_HOME` chỉ còn đo khi shot đầu là toàn cảnh hay cảnh không có storyboard.
- Bỏ khỏi luật nhà cho dạng code: "một phần ba trên để thoáng", "người chính ≥ 38% khung", ô bố cục của storyboard cũ, và skill `cinematic-shots` (bản Sunbee học lại từ cinecode) — nay mọi bước đọc nguyên văn cinecode.

## Nguồn cinecode

cinecode, MIT © 2026 Zakaria Fatahi, https://github.com/zakariaf/cinecode (bản chép ở commit ccf34912f89242e3a77dcd7129217d9a048f0d49). Chép vào Sunbee: `server/modules/film/cinecode/` (SKILL.md, docs/storyboard.md, docs/lint.md, references/storyboard-quick.md, references/review.md, templates/screenplay.md — đọc nguyên văn lúc chạy), `server/modules/film/cine-camera/engine/film/camera.mjs` (nguyên tệp), các đoạn `util.mjs`, `core/lib.mjs`, `set/set.mjs` mà camera.mjs cần, và `engine/lint/rules.mjs` (bảng luật lint, nguyên tệp); `film/cine-lint.ts` chuyển các luật đo được từ `engine/lint/lint.mjs` với đúng giới hạn `LIMITS`.

## Shot chèn, dàn cảnh cố định (người dùng, 11/12/2026)

Cảnh 2 của V4 (đám cưới): storyboard đưa cô dâu ra tiền cảnh cho điện thoại đủ to ở shot đặc tả — luật cũ "người, vật quay gần phải đủ to để máy (zoom 1,8) với tới" và lời nhắc "vẽ chủ thể to hơn trong bố cục" đã dời người, mất dàn cảnh và câu chốt. Người dùng: storyboard vẽ sai cảnh, "sửa đi". Nguồn cách sửa: cinecode `storyboard.md` — "props are redrawn for the close framing instead". Từ nay dàn cảnh là của mô tả cảnh; shot cận vào thứ nhỏ là shot chèn có bức vẽ riêng (plan `docs/superpowers/plans/2026-12-11-code-video-insert-shots.md`).
