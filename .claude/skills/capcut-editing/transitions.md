# Chuyển cảnh

> Phần của skill `capcut-editing`. Luật nhà Sunbee (số liệu chung cho mọi phần) và các mâu thuẫn đã chốt (§10) nằm ở `SKILL.md` — khi file này và luật nhà lệch nhau, luật nhà thắng.

> Ranh giới: file này quyết shot **nối** shot trước bằng gì (kể cả đẩy máy dùng để nối/che jump cut). Chuyển động **bên trong** một shot (zoom nhấn, phần tử vào/ra) ở `motion.md`. Mức và thời điểm âm đi kèm ở `sound.md`.

## Học từ đâu, phần nào từ video, phần nào bổ sung

Đã xem 4 video, đọc **hết lời thoại** (phụ đề gốc tiếng Việt) và xem khung hình ở các đoạn minh hoạ:

| # | Video | Dạy gì | Cách xem |
|---|---|---|---|
| V1 | Yu The Editor — "Học cách tạo chuyển cảnh video mượt mà…" (1:30) | **Cách CHỌN và vì sao mượt**: chuyển cảnh là gì, các họ, nguyên lý ĐỒNG NHẤT | lời + khung hình mỗi 2 s; đo đoạn hoà hình từng frame (4 fps) |
| V2 | Lu Làm Video — "Bài 69: Sử dụng keyframe tạo chuyển cảnh trong CapCut PC" (5:20) | **Cách LÀM** bằng keyframe: mờ dần, mặt nạ chữ nhật/chữ/tim, xoay 90° | lời + khung hình mỗi 8 s |
| V3 | Phú Films — "8 tip làm chủ keyframe CapCut" (5:31) | **Keyframe nền tảng**: zoom dẫn mắt, đường bay vật thể, chữ đổi màu, âm to dần, hoà hai video, mặt nạ, hoà trộn lớp phủ, đen trắng → màu | lời + khung hình mỗi 8 s |
| V4 | LUCKY — "Bài 3: Hiệu ứng chuyển cảnh & âm thanh trong CapCut" (9:12) | **Thư viện chuyển cảnh CapCut**: nhóm, xem trước, thả vào, chỉnh độ dài; ghép âm "chuyển tiếp" | lời + khung hình mỗi 10 s (bản 144p — bản 360p tải lỗi) |

- **Từ video:** định nghĩa và các họ chuyển cảnh, nguyên lý đồng nhất 3 yếu tố + hình dạng (V1); quy tắc "nhanh quá thì giãn keyframe ra cho mượt" (V2); keyframe cần ít nhất 2 điểm, mọi chuyển cảnh tự làm đều là keyframe của độ mờ/vị trí/cỡ/xoay/mặt nạ/màu/âm lượng (V2, V3); chuyển cảnh ăn bớt vài frame của hai clip, độ dài chỉnh được, ghép với âm cùng nhóm "chuyển tiếp" (V4).
- **Bổ sung** (ghi rõ ở từng chỗ): hướng dẫn sửa video của người dùng (§7 "cắt ghép và chuyển cảnh"), ngữ pháp dựng phim chuẩn (cut on action, smash cut, J/L cut, 180°), số frame cụ thể, và cách áp vào Sunbee.
- **Đo được:** quả bóng → mặt trời (V1) hoà trong ~1,25–1,5 s, hai vật cùng hình tròn, cùng cỡ, cùng chỗ trong khung; mặt người → Mona Lisa hoà ~2,5–3 s, hai đôi mắt trùng nhau. Chuyển cảnh có sẵn của CapCut mặc định phần lớn 467 ms (14 frame), một số 600–1000 ms, vài cái 2000 ms (danh mục trong `server/services/capcut/catalog.ts`).
- **Chưa làm được:** đo độ dài chính xác các ví dụ trong V2–V4 (màn hình xem trước quá nhỏ trong bản quay màn hình).

---

## 0. Chuyển cảnh là gì

> "Chuyển cảnh có thể được hiểu là một **mối nối** giúp cảnh quay trước và cảnh quay sau kết nối được với nhau hơn." — V1

Ba họ (V1):
1. **Cú cắt** — jump cut, cutaway, match cut (và bổ sung: cắt thẳng, cut on action, smash cut).
2. **Chuyển động máy** — whip pan (lia nhanh), crash zoom (zoom giật), đẩy/kéo máy.
3. **Hiệu ứng máy tính** — hoà hình (crossfade/dissolve), morph, mặt nạ, flash, glitch, các mẫu có sẵn của CapCut.

**Nguyên tắc nền:** chuyển cảnh tốt nhất là cái người xem **không nhận ra**, trừ khi mình MUỐN họ nhận ra (đổi chương, gây cười, gây sốc). Mặc định là **cắt thẳng**; mọi thứ khác phải có lý do.

---

## 1. Cách chọn — hỏi theo thứ tự

**① Hai shot cùng một ý / một chương không?**
- Cùng ý → **cắt thẳng** (đổi góc, đổi bằng chứng, sang phản ứng). Không trang trí.
- Đổi chương lớn → được phép một chuyển cảnh **nhìn thấy được** (paper wipe 6–8 frame theo phong cách nhà; bổ sung từ hướng dẫn người dùng).

**② Có điểm ĐỒNG NHẤT nào nối hai shot?** (V1 — cốt lõi)
- **Chuyển động máy:** cùng hướng, cùng tốc độ ("cảnh toàn zoom nhẹ chậm thì cắt cận vào, tốc độ zoom cũng phải chậm như vậy").
- **Cỡ cảnh:** cùng cỡ, hoặc tiến dần (toàn → trung → cận), không nhảy lung tung.
- **Chuyển động chủ thể:** hành động bắt đầu ở shot trước, tiếp diễn đúng hướng ở shot sau (kiểu "biến hình" TikTok).
- **Hình dạng + vị trí** (cho hoà hình/ẩn dụ): hai vật cùng dáng, cùng cỡ, cùng chỗ trong khung (bóng tròn → mặt trời).
- Có → dùng **match cut / cut on action / morph / nối chuyển động máy**.
- Không có → **cắt thẳng** đúng khoảng nghỉ; hoặc quay lại bước dựng cảnh để TẠO điểm nối (vẽ hai ảnh khớp nhau). Không lấy hiệu ứng che một cú cắt xấu.

**③ Chuyển cảnh muốn NÓI gì?**

| Ý nghĩa | Chọn |
|---|---|
| Không gì cả — chỉ tiếp tục | cắt thẳng |
| Cùng thứ, nhìn gần hơn / xa hơn | đẩy/kéo máy 8–12%, hoặc cắt sang cỡ kế tiếp |
| So sánh, ẩn dụ, "cái này giống cái kia" | match cut, morph (hoà hình) |
| Thời gian trôi, hồi tưởng, giấc mơ | hoà hình chậm; đen trắng → màu (V3) |
| Bất ngờ, câu đùa, tương phản | smash cut / cắt thẳng sang mặt phản ứng |
| Gấp, năng lượng, chuyển nơi nhanh | whip pan, crash zoom |
| Mở đầu / kết thúc / khoảng lặng lớn | mờ từ đen / về đen |
| Đổi chương (video giải thích) | paper wipe ngắn, hoặc mặt nạ/slide theo phong cách nhà |
| Montage, trend, mạng xã hội | hiệu ứng CapCut nhóm Social media/Effect — **không dùng cho video kể chuyện/giải thích** |

**④ Nhịp:** chuyển cảnh nằm trong **khoảng nghỉ** của lời, không đè giữa từ; cú cắt không được lệch khỏi lời nó đi cùng (đồng bộ là bất khả xâm phạm). Độ dài chuyển cảnh theo nhịp đoạn đó (§3).

**⑤ Âm đi kèm:** chuyển cảnh có chuyển động nhìn thấy được → một âm cùng tính chất (lia/zoom → whoosh; paper wipe → tiếng giấy; mờ đen → không hoặc âm trầm). Cắt thẳng → không âm. Âm bắt đầu trước chuyển động 2–3 frame (V4 + `sound.md` §3).

**⑥ Kiểm:** xem lại ở tốc độ 1,0× — có bị "giật", "lóa", "bóng ma" không; có ai nhận ra chuyển cảnh mà lẽ ra không nên nhận ra không.

---

## 2. Nguyên lý ĐỒNG NHẤT — chi tiết (V1)

1. **Đồng nhất chuyển động máy.** Shot A đẩy máy chậm vào → shot B cũng đẩy chậm, cùng hướng, cùng tốc độ. Một shot đứng yên nối shot đang trôi = giật.
2. **Đồng nhất cỡ cảnh.** Hai shot cùng cỡ thì cắt mượt; đổi cỡ thì đổi theo một hướng (tiến dần vào chủ thể), "không quay lại cỡ cũ" (hướng dẫn người dùng).
3. **Đồng nhất chuyển động chủ thể.** Tay đưa lên ở A → tay tiếp tục lên ở B; vật bay sang phải ở A → vào từ trái ở B. Giữ hướng nhìn và phía đứng của nhân vật (bổ sung: quy tắc 180°).
4. **Đồng nhất hình dạng (cho hoà hình/morph).** "Hai vật thể cùng cỡ cảnh với nhau và cùng hình với nhau thì chắc chắn chuyển cảnh mượt hơn" — bóng tròn → mặt trời tròn, cùng vị trí; mặt → mặt, mắt trùng mắt.

**Đo từ V1:** bóng → mặt trời: hoà ~1,3 s, hai tâm tròn gần trùng, đường kính gần bằng nhau. Mặt → Mona Lisa: hoà ~2,5–3 s, khoá theo hai mắt.

---

## 3. Bảng từng loại

Frame tính ở 30 fps (1 frame ≈ 33 ms).

| Loại | Dùng khi | Không dùng khi | Độ dài | Bước dựng cảnh phải chuẩn bị | Làm ở edit | Âm |
|---|---|---|---|---|---|---|
| **Cắt thẳng** | mặc định; đổi bằng chứng; sang phản ứng | — | 0 | không | cắt đúng khoảng nghỉ | không |
| **Jump cut** (cùng khung, nhảy thời gian) | rút gọn lời dài cùng một góc, nhịp hài có chủ ý | người dẫn giật cục không lý do | 0 | không | — | không |
| **Cutaway** (chèn hình rồi quay lại) | đưa bằng chứng/minh hoạ khi lời nhắc tới; ẩn dụ hài | chèn hình lời không giải thích | 0 + giữ ≥1,2 s | ảnh chèn | cắt vào/ra | tuỳ hành động trong hình |
| **Match cut** | so sánh, ẩn dụ, đổi bối cảnh cùng chủ thể | không có điểm khớp thật | 0 | **hai ảnh khớp**: ghi rõ hình/vị trí khớp trong mô tả cả hai | cắt đúng khoảnh khắc khớp | thường không |
| **Cut on action** | nâng điện thoại/tablet, chỉ tay, mở màn hình | — | 0 | hành động bắt đầu ở shot A, kết thúc ở B; mép thiết bị khớp khung UI | cắt GIỮA hành động | âm của hành động (vải, chạm) |
| **Smash cut** | câu đùa, tương phản đột ngột | cảnh cảm xúc nhẹ | 0 | shot tương phản | cắt ngay sau từ chốt | thường im hoặc âm hài sau 2–4 frame |
| **Đẩy/kéo máy** | nối sang "cùng chủ thể gần hơn", che jump cut | cắt cận đặc nửa mặt | cả shot; ≤ 8–12% | không cần ảnh mới (cùng ảnh shot trước) | keyframe scale/vị trí (V3 tip 1); công thức zoom + căn mắt ở `motion.md` §3 | whoosh khí rất nhỏ ≤120 ms nếu nhanh |
| **Crash zoom** | sốc, phát hiện | dùng liên tục | 4–8 frame | ảnh đủ nét để phóng | keyframe scale nhanh; hoặc "Pull in" | hit/whoosh ngắn |
| **Whip pan** | đổi nơi nhanh, năng lượng | phim chậm, buồn | 6–10 frame | khung đầu và khung cuối **cùng hướng lia** | nhoè ngang + trượt; hoặc "Horizontal Blur"/"Woosh" | whoosh đúng hướng |
| **Hoà hình (crossfade/dissolve)** | thời gian trôi, hồi tưởng, nối hai cảnh lắng | hai shot có người cùng vị trí (ra **bóng ma**); giữa mọi shot | 12–24 frame; cảnh chậm 1 s+ | không | keyframe độ mờ: A 100→0 ở cuối, B 0→100 ở đầu, hai clip chồng nhau (V2, V3 tip 5); hoặc "Dissolve" | thường không |
| **Morph (hoà hình ẩn dụ)** | "cái này thành cái kia" | hình không cùng dáng | 1,2–3 s | **hai ảnh cùng dáng, cùng cỡ, cùng chỗ** | hoà + căn tâm/cỡ bằng keyframe | âm biến đổi nhẹ (shimmer) |
| **Mờ từ đen / về đen** | mở, kết, khoảng lặng lớn | giữa câu | 15–30 frame | không | "Black Fade" hoặc keyframe độ mờ | không / âm trầm |
| **Mặt nạ quét (mask wipe)** | đổi chương có phong cách, lộ cảnh mới | giữa hai shot cùng ý | 10–20 frame | biết hướng quét | clip B trên track trên, mặt nạ chữ nhật/xéo/tim/chữ, keyframe vị trí/cỡ mặt nạ từ "không thấy" → "hết khung" (V2, V3 tip 6) | whoosh/giấy theo chất liệu |
| **Paper wipe** (phong cách nhà) | **chỉ đổi chương lớn** | giữa mọi shot | 6–8 frame | không | mẫu "Page Turning"/slide hoặc mặt nạ keyframe | paper whoosh 100–180 ms |
| **Xoay** | chuyển vui, năng động | video nghiêm túc | 10–20 frame | — | keyframe xoay 0→90° + mặt nạ/độ mờ (V2) | whoosh |
| **Đen trắng → màu** | hồi tưởng, "trở lại hiện tại" | — | 1–2 s | — | keyframe độ bão hoà (V3 tip 8) | — |
| **Lớp phủ hoà trộn** (pháo hoa, ánh sáng) | điểm cao trào lễ hội | nội dung nghiêm túc | 0,5–1 s vào | lớp phủ | chế độ hoà trộn "Làm sáng"/screen + keyframe độ mờ 0→100 (V3 tip 7) | âm của lớp phủ |
| **Flash/glitch/social** (CapCut) | montage, trend, đếm ngược (V4) | kể chuyện/giải thích | theo mẫu (467–1000 ms) | — | thả mẫu giữa hai clip, chỉnh "Thời lượng" | âm nhóm "chuyển tiếp" |

---

## 4. Làm trong CapCut

**Keyframe (V2, V3):**
- Một keyframe không làm gì cả — cần **ít nhất hai**: đặt keyframe ở điểm đầu với giá trị A, dời con trỏ, đổi thuộc tính → keyframe thứ hai tự sinh với giá trị B.
- Thuộc tính dùng được cho chuyển cảnh: **độ mờ**, **vị trí/cỡ** (zoom, trượt), **xoay**, **mặt nạ** (vị trí, cỡ, góc, độ mềm), **độ bão hoà/màu**, **âm lượng** (V3 tip 4: 0 → 100 cho âm vào êm).
- **"Nhanh quá thì kéo keyframe ra"** (V2, lặp lại 3 lần): khoảng cách hai keyframe = độ dài chuyển cảnh; mượt hơn thường là dài hơn một chút.
- Hoà hai clip bằng độ mờ: clip A giảm 100→0 ở cuối, clip B tăng 0→100 ở đầu, **hai clip chồng nhau** trên hai track.
- Mặt nạ: đặt clip B lên track trên clip A, thêm mặt nạ (chữ nhật, xéo, tim, chữ…), keyframe từ "không thấy" tới "phủ hết khung".

**Chuyển cảnh có sẵn (V4):**
- Nhóm: Basic, Camera, Effect, Social media, Slide/Wipe, Mask… — rê chuột để xem trước, tải về, thả vào giữa hai clip (hoặc nút +).
- Chuyển cảnh **ăn bớt vài frame của cả hai clip** → hai clip phải dư phần đầu/cuối (nếu không, chuyển cảnh ngắn lại hoặc lặp frame).
- Độ dài chỉnh ở ô "Thời lượng" hoặc kéo hai mép; nhanh hay chậm tuỳ nhịp đoạn.
- Ghép với hiệu ứng âm nhóm **"chuyển tiếp"** cùng tính chất (slide → âm trượt).
- **Điểm yếu:** chỉnh hàng loạt hạn chế; chỉ nối hai clip trên cùng một track — các lớp phía trên (người dẫn, chữ, icon) vẫn cắt cứng.

---

## 5. Dùng ở bước DỰNG CẢNH

Mỗi shot (từ shot thứ hai của video) ghi **chuyển vào shot này bằng gì**:
- `loại`: cắt thẳng / jump / cutaway / match / cut on action / smash / đẩy máy / crash zoom / whip pan / hoà hình / morph / mờ đen / mask wipe / paper wipe.
- `điểm nối`: cái gì đồng nhất (hình dạng + vị trí, hướng chuyển động, tốc độ máy, cỡ cảnh) — bắt buộc với match/cut on action/whip/morph.
- `lý do`: ý nghĩa (§1 ③).

Quy tắc:
- Mặc định **cắt thẳng**; mỗi chương tối đa một chuyển cảnh nhìn thấy được (đổi chương).
- Loại nào cần ảnh khớp thì **ghi vào mô tả ảnh của CẢ HAI shot** (dáng, cỡ, vị trí trong khung, hướng nhìn/chuyển động). Không có ảnh khớp = không làm được ở edit.
- Đổi cỡ cảnh tiến dần; giữ phía đứng/hướng nhìn của nhân vật qua cú cắt.
- Không hoà hình giữa hai shot có người dẫn ở cùng vị trí; muốn nối thì đẩy máy hoặc cắt.
- **Đổi góc trong cùng nơi chốn hoặc cùng cuộc nói chuyện thì CẮT THẲNG, không hoà hình** (28/11/2026, đánh giá V37: cận mặt ông bố còn trong suốt trên toàn cảnh ở 00:05, hai người dẫn khác cỡ chồng nhau ở 01:03, cận mặt chàng trai đè lên toàn cảnh quán ở 02:28). Hoà hình chỉ khi đổi THỜI GIAN (sau đó, 10 phút sau, tối đó), hồi tưởng, giấc mơ, hoặc sang NƠI KHÁC. Cùng nơi = cùng cảnh, hoặc hai nền có chung tên bộ (`sets`) hay cùng tên nơi chốn. Bộ dựng tự đổi thành cắt thẳng (`TRANS_CUT_SAME_PLACE`), kể cả khi kế hoạch dựng ghi dissolve/morph; nối mềm 300 ms (`TRANS_SOFT_JOIN`) cũng không áp cho cùng nơi.
- **Câu chốt → phản ứng:** cắt thẳng sang mặt người phản ứng sau một nhịp nghỉ ≥ 0,45 s, không hoà hai khuôn mặt.
- Đoạn giải thích giữ MỘT bố cục, chỉ thay nội dung — không chuyển cảnh trong đoạn.

## 6. Dùng ở bước EDIT

- **Thực hiện đúng loại đã ghi**, không tự thêm chuyển cảnh.
- Đặt chuyển cảnh trong khoảng nghỉ; cú cắt giữ đúng lời (lệch ≤ 0,15 s).
- Độ dài theo §3; mẫu CapCut thì **đặt lại thời lượng** theo kế hoạch (mặc định 467 ms thường quá dài cho đổi chương của video giải thích: paper wipe 200–267 ms).
- Đẩy/kéo máy, crash zoom, morph, mờ đen: làm bằng **keyframe** để kiểm soát tốc độ; tốc độ đẩy máy giữa hai shot nối nhau phải bằng nhau.
- Chuyển cảnh nhìn thấy được → đặt âm cùng tính chất, bắt đầu trước 2–3 frame; cắt thẳng → không âm.
- Chuyển cảnh toàn khung (wipe, mờ đen) phải áp lên **mọi lớp** của shot (nền + người + chữ), không chỉ nền.

---

## 7. Lỗi thường gặp → cách sửa

| Lỗi | Vì sao | Sửa |
|---|---|---|
| Chuyển cảnh giật | lệch tốc độ/hướng máy, cỡ nhảy lung tung (V1) | đồng nhất tốc độ zoom, cỡ cảnh tiến dần |
| Hoà hình "bóng ma" | hai shot người cùng vị trí | cắt thẳng hoặc đẩy máy |
| Morph trông như chồng ảnh | hai vật khác dáng/khác chỗ | vẽ lại ảnh cùng dáng, cùng cỡ, cùng chỗ; hoặc bỏ morph |
| Chuyển cảnh quá nhanh, lóa | keyframe quá sát (V2) | giãn keyframe/kéo dài thời lượng |
| Chuyển cảnh ở mọi cú cắt | "cho có" | chỉ đổi chương; còn lại cắt thẳng |
| Dùng hiệu ứng che cú cắt xấu | không có điểm nối | quay về dựng cảnh tạo điểm nối, hoặc cắt sạch đúng khoảng nghỉ |
| Hiệu ứng lệch phong cách (tim, glitch trong video nghiêm túc) | chọn theo "đẹp" thay vì theo ý | chọn theo ý nghĩa (§1 ③) và phong cách nhà |
| Lớp trên cắt cứng giữa wipe | mẫu CapCut chỉ trên một track | áp keyframe cho mọi lớp |
| Âm whoosh cho cú cắt thẳng | sonify vô nghĩa | bỏ âm |

---

- **Cú cắt hay chuyển cảnh không bao giờ chen giữa câu đang đọc** (27/11/2026, người dùng: "lời thoại không được cắt ngang, kể cả chuyển cảnh mà chưa đọc hết thì vẫn phải đọc tiếp hoặc kéo dài cảnh đó ra"): chỉ cắt ở chỗ hết câu hoặc dấu phẩy của lời đọc — ranh giới một dòng phụ đề ngắt vì dài không phải chỗ cắt. Từ khoá của shot sau nằm giữa câu thì cắt ở đầu câu đó, hoặc chờ hết câu và để hình của shot sau vào ngay cú cắt. Không có chỗ nào thì báo `PACE_CUT_MID_SPEECH` cho bước lên shot (gộp shot).
- **Sang cảnh ở nơi khác thì nối mềm** (27/11/2026: "đọc xong chữ biến mất thì chuyển cảnh cắt ngang như bị ngắt"): kế hoạch không ghi chuyển cảnh mà nền đổi → hoà hình 300 ms (`TRANS_SOFT_JOIN`), quá ngắn để thành một "chuyển cảnh" tính vào giới hạn mỗi chương. Chữ đã đọc mà sắp tắt chưa tới 1,2 s trước cú cắt thì giữ đến cú cắt.

## 8. Tự kiểm

- [ ] Mỗi chuyển cảnh không phải cắt thẳng đều có lý do (§1 ③).
- [ ] Match/cut on action/whip/morph đều có điểm nối, và ảnh hai shot đã vẽ khớp.
- [ ] Không hoà hình giữa hai shot có người cùng vị trí.
- [ ] Tối đa một chuyển cảnh nhìn thấy được mỗi chương; không chuyển cảnh trong đoạn giải thích.
- [ ] Độ dài đúng bảng §3; không có cái nào "lóa" khi xem 1,0×.
- [ ] Cú cắt không lệch lời > 0,15 s; chuyển cảnh nằm trong khoảng nghỉ.
- [ ] Âm đi kèm đúng tính chất, không có âm cho cú cắt thẳng.
- [ ] Wipe/mờ đen áp lên mọi lớp.

---

## Phụ lục — áp vào Sunbee (hiện trạng 22/11/2026)

- **Dựng cảnh (đã làm):** `script.planEdit` (`server/modules/script/plan-edit-service.ts`) ghi vào mỗi shot `transitionIn {type, link, reason}` với `type` thuộc `SHOT_TRANSITION_TYPES` (cut, jumpCut, cutaway, matchCut, cutOnAction, smashCut, pushIn, crashZoom, whipPan, dissolve, morph, fadeBlack, maskWipe, paperWipe) + âm đi kèm. Chọn theo tình huống, không theo công thức.
- **Edit — video đã có kế hoạch dựng (`planned`):** chỉ làm đúng điều kế hoạch ghi. `PLANNED_TRANSITIONS` (`build-timeline.ts`) đổi bảy kiểu có hiệu ứng sang mẫu CapCut (crashZoom→Pull_in 200 ms, whipPan→Horizontal_Blur 267 ms, dissolve→Dissolve 600 ms, morph→Dissolve 1300 ms, fadeBlack→Black_Fade 700 ms, maskWipe→Wipe_Left 500 ms, paperWipe→Page_Turning 233 ms), chỉ trên **track nền** và chỉ khi hai shot **khác nền**. Hai shot **cùng nền** (người/chữ đổi trên cùng một nền — hay gặp: cả cảnh trong một phòng) làm chuyển cảnh **toàn khung** (`wholeFrameLook`, `layout.ts`): crashZoom = máy phóng 116% rồi về 100% trong 7 frame; whipPan = khung trượt từ một bên ở 120% rồi về trong 8 frame (đổi bên mỗi shot); dissolve/morph = **hoà chéo thật** (`crossfadeEndingAt`): hình và chữ của shot cũ ở lại thêm 500/900 ms trên một lớp riêng (lớp + 100) và mờ đi **trong lúc** shot mới hiện dần (khi shot dài ≥ 3 lần đoạn hoà; shot ngắn hơn thì mờ ra rồi hiện dần như fadeBlack); fadeBlack = shot cũ mờ trong nửa đầu, shot mới hiện dần trong nửa sau (600 ms); maskWipe/paperWipe = shot cũ mờ nhanh, hình và chữ shot mới **trượt vào từ một bên** (400 ms/0,4 và 267 ms/0,3 bề ngang, cubic out, đổi bên mỗi shot). Chẩn đoán `TRANS_WHOLE_FRAME`. Cộng với đẩy máy của shot (nhân tỉ lệ).
- **Edit — video chưa có kế hoạch:** một loại chuyển cảnh đổi chương lấy từ công thức (`recipe.capcut.sceneTransition`), 233 ms, cách nhau ≥ `transitionMinGapSec`. Công thức mặc định theo thể loại nằm ở `GENRE_EDIT_RECIPES` (`shared/edit-recipe.ts`): hài = Pull_in; kể chuyện và tài liệu = Dissolve (cách nhau 20 và 25 s); vlog = Horizontal_Blur; quảng cáo = Pull_in. Skill dựng có `editRecipe` riêng thì dùng công thức đó.
- **Đa dạng:** `script.planEdit` có luật "ĐA DẠNG THEO TÌNH HUỐNG" (mỗi tình huống một kiểu, không lặp kiểu nhìn thấy được hai lần liền, không đẩy máy ở hai shot kề nhau, cả video chỉ cut + pushIn là chưa đạt).
- **Còn phải làm** (hỏi người dùng trước):
  1. Mask wipe **thật** (mặt nạ chữ nhật quét qua) và xoay: timeline đã có mặt nạ tĩnh (`ClipMask`, ghi qua `maskMaterial`) nhưng chưa có **keyframe cho mặt nạ**, và chưa biết CapCut ghi keyframe mặt nạ bằng khoá nào. Cần một bản nháp CapCut mẫu có mặt nạ chữ nhật đã đặt keyframe vị trí (đọc bằng `scripts/capcut-inspect.mjs`) rồi mới ghi được. Tạm dùng trượt vào.
  2. Kiểm tự động: hoà hình giữa hai shot có người cùng vị trí (bóng ma), chuyển cảnh ngoài khoảng nghỉ.
