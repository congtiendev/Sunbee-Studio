# Chuyển động (animation)

> Phần của skill `capcut-editing`. Luật nhà Sunbee (số liệu chung cho mọi phần) và các mâu thuẫn đã chốt (§10) nằm ở `SKILL.md` — khi file này và luật nhà lệch nhau, luật nhà thắng.

Phạm vi: chuyển động **bên trong một shot** — hình, chữ, icon, đồ hoạ giao diện, máy quay đẩy/zoom trong shot. Cách shot này **nối với shot trước** thuộc `transitions.md`. Phông, bố cục và kiểu hiện riêng của chữ (settle/fade/typewriter, từ khoá sáng lên) thuộc `text.md`.

## Học từ đâu, phần nào từ video, phần nào bổ sung

Đã xem 4 video, đọc **hết lời thoại** và xem khung hình kết quả ở mỗi mẹo:

| # | Video | Dạy gì | Cách xem |
|---|---|---|---|
| V1 | Hưng Edit — "10 mẹo edit CapCut NÂNG CAO" (16:36) | zoom nhấn có công thức, jump cut căn mắt, làm tối nền cho chữ, bóng đổ, chữ phụ đề động, làm mờ chuyển động, bắt nhịp beat | lời + khung hình ở từng mẹo (2–4 khung/giây) |
| V2 | Hưng Edit — "12 mẹo edit CapCut SIÊU NHANH" (16:57) | khoanh vùng, lấp lánh vòng lặp, đường đi tự do bằng phím cách, khung hoài niệm (+ mẹo không phải animation: chuẩn âm, khớp màu, tách nền xanh…) | lời + khung hình đoạn khoanh vùng |
| V3 | Patrik Key — "4 CapCut Animations That Look Like After Effects" (5:47) | dựng đồ hoạ giao diện từ lớp + mặt nạ: thanh tải, thẻ bật, vòng viền xoay, đếm ngược; đường cong "nhanh rồi chậm" | lời + phần mở đầu (chính là ví dụ áp dụng) + thanh tải 6 khung/giây |
| V4 | Zeven 7 — "5 Effects In CapCut That Instantly Upgrade Your Edits" (8:04) | chữ từng từ kiểu Apple, viền phát sáng chạy, bộ đếm số, biến hình, chữ lỏng | lời + đo kết quả chữ Apple **từng frame ở 30 fps** |

- **Từ video:** mọi công thức và con số ghi (V1…V4) bên cạnh.
- **Đo được:** chữ kiểu Apple (V4) — mỗi từ mờ → rõ trong ~4–5 frame, trồi lên vượt nhẹ quá vạch chữ rồi ~3 frame sau đứng yên; từ sau bắt đầu khi từ trước chưa xong, cách ~4–6 frame; nền trắng ngà, chữ đen, MỘT từ nhấn màu. Thanh tải (V3) — đường cong vào dốc rồi phẳng (nhanh → chậm dần).
- **Bổ sung** (ghi rõ): hướng dẫn sửa video của người dùng (§6 "item", §10 "chữ") — là luật nhà, thắng video khi mâu thuẫn; các nguyên lý hoạt hình chuẩn (ease, overshoot, so le, cung đường) ở mức cần dùng; cách áp vào Sunbee.
- **Chưa làm được:** đo frame chính xác của zoom (V1) và vòng xoay (V3) — màn hình xem trước trong bản quay quá nhỏ; con số dùng theo lời giảng.

---

## 0. Animation để làm gì

1. **Dẫn mắt** — cái gì chuyển động, người xem nhìn vào đó. Một lúc chỉ MỘT thứ chuyển động chính.
2. **Nhấn ý** — zoom nhẹ "khi muốn nhấn mạnh một ý" (V1); một từ khoá đổi màu/to hơn.
3. **Giữ chân** — "số liên tục thay đổi, người xem tự nhiên xem tiếp để biết nó dừng ở đâu" (V4).
4. **Cảm giác chỉn chu** — "nhìn mọi thứ chuyển động ngoài đời đều có chút mờ" (V1); chuyển động có gia tốc, không máy móc.

> "Không phải dùng bao nhiêu hiệu ứng, mà dùng chúng thế nào. Giữ đơn giản — đó là thứ làm bản edit nổi bật." — V4

---

## 1. Cách chọn — hỏi theo thứ tự

**① Vật này cần người xem làm gì?** Nhìn vào (hero) · đọc (chữ) · so sánh (hai vật) · theo dõi một con số/tiến độ · cảm thấy (nhấn cảm xúc) · không cần chú ý (nền, phụ). → quyết định độ "mạnh" của chuyển động.

**② Vai trò** → kiểu vào (bảng §3): hero, icon phụ, chữ nhấn, phụ đề, đồ hoạ giao diện, nền, máy quay.

**③ Tính chất video/đoạn:** êm–cao cấp (vào trượt + mờ, chậm dần, không nảy — kiểu Apple, V4) · vui–tinh nghịch (nảy nhẹ) · gấp (nhanh, có làm mờ chuyển động) · nghiêm túc (chỉ mờ dần). **Luật nhà Sunbee thắng:** chữ vào 96→100% + mờ 5–7 frame, không nảy; hình minh hoạ pop 65→107→100% trong 200–233 ms (27/11/2026: 94→103% không thấy trong bản xuất), không xoay/bay/rung liên tục; không dùng CÙNG một kiểu pop cho hồ sơ, cảnh báo, câu đùa và kết luận.

**④ Khi nào:** theo LỜI — hiện khi lời chạm đúng danh từ/ý (không sớm hơn); chữ nhấn hiện 2–4 frame TRƯỚC từ khoá để đọc kịp; so le theo từng từ được nói (V4).

**⑤ Dài bao nhiêu:** bảng §4.

**⑥ Easing:** không bao giờ tuyến tính cho vật vào/ra (§2).

**⑦ Có cần làm mờ chuyển động?** Vật đi xa/nhanh, số chạy nhanh → có (V1, V4). Vật nhỏ nhích nhẹ → không.

**⑧ Ra thế nào:** mờ 4–6 frame, hoặc biến thành vật kế tiếp; không để vật treo khi lời đã sang ý khác.

---

## 2. Nguyên lý

1. **Ít nhất hai keyframe.** Một keyframe không làm gì; đặt điểm đầu, dời con trỏ, đổi thuộc tính → keyframe thứ hai (V1–V4).
2. **Không tuyến tính.** Tuyến tính = máy móc, "khựng". Vào: **nhanh rồi chậm dần** (ease out / cubic out) — "starts fast and then slows" (V3), "cubic out cho mượt" (V1, V4). Di chuyển qua khung: ease vào–ra ("slow preset → ease", V1).
3. **Nảy nhẹ bằng keyframe thứ ba** ~5 frame sau keyframe đích, vượt nhẹ rồi về (V4, đo: ~3 frame để đứng yên). Sunbee: vượt ≤ 3%.
4. **So le (stagger):** nhiều phần tử không vào cùng lúc — mỗi cái theo đúng từ được nói, chồng nhau một chút (V4: cách ~4–6 frame).
5. **Làm mờ chuyển động** cho chuyển động nhanh/xa (V1: quả bóng 2 s qua khung; V4: bộ đếm, mờ 50). CapCut: tạo clip ghép (compound) → Cơ bản → Làm mờ chuyển động.
6. **Một trọng tâm chuyển động.** Khi hero vào, các thứ khác đứng yên.
7. **Giữ vị trí qua cú cắt:** zoom 150% sau jump cut thì căn để **hai mắt trùng vị trí cũ** bằng đường gióng (V1) — mặt không nhảy chỗ.
8. **Đơn giản, đúng phong cách:** 2–3 màu (trắng/đen + MỘT màu nhấn), một họ phông (V4); hiệu ứng phải cùng ngôn ngữ hình với video.
9. **Nhanh quá thì giãn keyframe** (`transitions.md`, V2): mượt thường là dài hơn một chút; nhưng chữ phải đọc được trước khi lời qua.

---

## 3. Công thức (có số)

Frame ở 30 fps (1 frame ≈ 33 ms). (*) = thường chỉ dùng ngoài phong cách Sunbee hoặc khi skill đồ hoạ của video cho phép.

| Công thức | Dùng khi | Cách làm | Số |
|---|---|---|---|
| **Zoom nhấn** (V1) | nhấn một ý, tránh nhàm | keyframe scale đầu → +20 frame (Shift→ ×2) → scale 110–120%; keyframe 2 chọn **cubic out**; zoom về: cách ra, thêm cặp keyframe về 100%, cubic out | 20 frame; 110–120% (Sunbee: **≤ 108–112%**, luật nhà 8–12%) |
| **Jump cut căn mắt** (V1) | cắt bỏ khoảng lặng rồi phóng to | bật thước → kéo đường gióng ngang mắt → cảnh sau phóng to (vd. 150%) và dời cho mắt trùng đường gióng | mắt lệch ≈ 0 |
| **Chữ từng từ kiểu Apple** (V4) | câu ngắn quan trọng, hook | công thức đầy đủ ở `text.md` §5 | 8 f vào (+5 f nảy, ngoài Sunbee); mờ→rõ ~4–5 f; so le 4–6 f; 1 từ nhấn màu |
| **Bộ đếm số** (V4) | con số lớn, kết quả, tăng/giảm | chữ số, mỗi **3 frame** một clip với số mới (bước không quá xa nhau) suốt ~**2 s**; ghép clip → làm mờ chuyển động **50** | 3 f/số; ~2 s; dừng ở số thật |
| **Thanh tiến trình** (V3) | %, tiến độ, so sánh mức | nền thanh (lớp chữ có nền màu → clip ghép → mặt nạ chữ nhật bo góc); lớp tô màu: mặt nạ tách (split) keyframe đầu→cuối, mờ viền ~10; đường cong "nhanh rồi chậm"; số % chạy cùng tốc độ thanh | mờ viền 10; easing ra |
| **Vòng viền xoay / viền phát sáng** (V3, V4)(*) | khung nổi bật quanh thẻ/ảnh | lớp viền (bản sao to hơn 1 điểm, đổi màu) → clip ghép → mặt nạ tách mờ 25–50, keyframe xoay đầu→cuối (vd. 700°/clip; giảm số = chậm hơn); glow | mờ 25–50 |
| **Đếm ngược** (V3) | hạn chót, "còn N giây" | vòng chữ "O" hai lớp (nhạt/đậm), lớp trên hiệu ứng ra "clock wipe" dài đúng N s; số cắt mỗi **1 s** từ N→1; gradient bằng mặt nạ tách; glow | 1 s/số |
| **Khoanh vùng** (V2) | chỉ ra một khu vực trên ảnh/bản đồ | **dừng hình** → nhãn dán Hình dạng → tuỳ chỉnh, click từng đỉnh và **click lại điểm đầu** để khép kín → tô màu độ mờ **40%**, viền trắng dày **2** → hiệu ứng vào ~**0,8 s** | 40% · viền 2 · 0,8 s |
| **Lấp lánh vòng lặp** (V2) | vật quý/điểm sáng | hiệu ứng động → vòng lặp → "lấp lánh"; kéo dài để chậm hơn | — |
| **Đường đi tự do** (V2) | vật đi theo đường cong phức tạp | đặt keyframe đầu → **giữ phím cách + kéo** vật theo đường → CapCut ghi rất nhiều keyframe | — |
| **Đường bay vật thể** (`transitions.md` V3) | bóng bay lên, lá rơi, chim bay qua | keyframe: dưới → lên → góc, thu nhỏ, biến mất | cung đường, không đường thẳng |
| **Biến hình** (V4) | hình này thành hình kia (vuông→tròn) | keyframe biến đổi + **bo góc**; vài giây sau: bo góc tối đa; chỉnh đồ thị cho mượt | ~1–2 s, easing vào–ra |
| **Làm tối nền cho chữ nổi** (V1) — ĐÃ LÀM 27/11/2026 cho hình minh hoạ trên cảnh có người: keyframe độ sáng nền 0 → −0,3 trong 233 ms khi hình đầu tiên vào, về 0 ở cú cắt (người là lớp riêng nên vẫn sáng; `VIS_DIM_BEHIND_ITEMS`). CHỈ cho hình minh hoạ mà lời đọc đang nói tới (hình chính, ảnh thật, chân dung); KHÔNG cho biểu cảm (?, !, mồ hôi), bong bóng thoại/nghĩ, dấu đè lên vật (X, khoanh, mũi tên), dấu nhỏ cạnh chữ. Cảnh diễn (nhân vật đang sống trong nơi chốn, không người dẫn) chỉ tối nền khi hiện ảnh thật/chân dung làm bằng chứng (28/11/2026: "?" trên đầu người dẫn và bong bóng thoại ở quán cà phê làm tối cả cảnh — "vô lí quá") | thêm chữ/icon lên cảnh rối | nhân đôi lớp chính; lớp trên **tách nền tự động** (giữ người sáng); lớp giữa hình chữ nhật đen phủ khung, clip ghép, độ mờ ~**50%**, mặt nạ ngang mờ viền (tối dần); hiệu ứng vào **fade in** | đen 50% |
| **Bóng đổ** (V1) | logo/vật lẫn vào nền | mặt nạ ôm vật → nhân đôi → lớp dưới scale **105%**, đường cong (curves) kéo xuống đen, mờ viền, lệch nhẹ | 105% |
| **Thẻ giao diện bật** (V3)(*) | số dư, hồ sơ, thông báo quanh người nói | lớp nền (chữ rỗng + nền màu → clip ghép → mặt nạ chữ nhật bo tròn), lớp chiều sâu (mặt nạ tách mờ viền), điểm sáng (mặt nạ tròn mờ), viền, ảnh đại diện, mũi tên; glow | gom thành 1 clip ghép trước khi animate |
| **Khung hoài niệm** (V2) | hồi tưởng | mặt nạ tròn mờ viền + hiệu ứng phim cũ; (`transitions.md`: đen trắng → màu) | — |
| **Phụ đề động** (V1) | phụ đề tự động | Animation → Chú thích (chỉ có với phụ đề tự động) → vd. "single line"; chọn hết các đoạn rồi áp | Sunbee: phụ đề không typewriter |

---

## 4. Thời lượng và easing theo vai trò

| Vai trò | Vào | Giữ | Ra | Easing |
|---|---|---|---|---|
| Hero (vật chính) | 5–7 f, 94/96→100% + mờ→rõ | theo lời | 4–6 f mờ, hoặc biến thành vật kế | ease out (cubic out) |
| Icon phụ | 5–6 f, so le theo từ | theo lời | 4–6 f | ease out |
| Chữ nhấn (3–6 từ) | 5–7 f, sẵn sàng 2–4 f trước từ khoá; kiểu Apple 8 f/từ | 0,4–0,7 s sau từ khoá | 4–6 f | ease out |
| Phụ đề | 3–5 f | theo câu | cắt/mờ ngắn | — |
| Zoom/đẩy máy trong shot | 20 f (nhấn) hoặc cả shot (trôi chậm) | — | 20 f về | cubic out / ease vào–ra |
| Vật bay qua khung | ~2 s/khung (V1: 60 f) | — | — | ease vào–ra + làm mờ chuyển động |
| Bộ đếm | ~2 s, 3 f/số | số cuối giữ ≥ 1 s | — | — + làm mờ chuyển động |
| Thanh tiến trình | theo lời, ~0,7–1,5 s | giữ đọc được | — | ease out |
| Khoanh vùng | ~0,8 s | đến hết ý | 4–6 f | ease out |

**Easing trong CapCut:** chuột phải keyframe → "Show variable speed animation" (đồ thị) → preset (cubic out, ease, auto curve) hoặc kéo tay nhánh bezier (V1, V3, V4).

---

## 5. Dùng ở bước DỰNG CẢNH

Mỗi phần tử trên hình (trong `requiredAssets`/shot) ghi:
- **vai trò** (hero / phụ / chữ nhấn / đồ hoạ / nền) và **từ khoá** làm nó hiện;
- **vào – ở – ra**: kiểu vào (bảng §4), có chuyển động khi đứng không (trôi chậm, lấp lánh, rung khi hỗn loạn), ra lúc nào;
- **đường đi** nếu di chuyển: từ đâu đến đâu, cung đường, có biến mất không;
- **đồ hoạ đặc biệt** cần dữ liệu: bộ đếm (số đầu, số cuối), thanh tiến trình (%), đếm ngược (N giây), khoanh vùng (vùng nào trên ảnh), biến hình (hình đầu, hình cuối);
- **tách lớp** để animate được: người tách khỏi nền (để làm tối nền/chữ nổi), mỗi từ một lớp (chữ kiểu Apple), các phần của thẻ giao diện.

Quy tắc: một trọng tâm chuyển động mỗi lúc; không mô tả hiệu ứng mà phong cách nhà cấm (xoay, bay vào, nảy mạnh, rung liên tục — trừ đồ vật hỗn loạn khi lời nói "rung lắc liên tục").

## 6. Dùng ở bước EDIT

- Làm đúng kế hoạch; keyframe có easing (không tuyến tính); thời lượng theo §4, tính bằng frame.
- Mốc thời gian lấy từ **thời điểm từ được nói** trong giọng đọc; so le theo từng từ.
- Làm mờ chuyển động cho vật nhanh/xa và bộ đếm.
- Kiểm: một trọng tâm chuyển động; không vật nào treo sau khi lời đã sang ý; chữ đọc kịp; hero và icon cùng loại vào cùng kiểu, khác loại vào khác kiểu (hồ sơ ≠ cảnh báo ≠ câu đùa ≠ kết luận).

---

## 7. Lỗi thường gặp → cách sửa

| Lỗi | Vì sao | Sửa |
|---|---|---|
| Chuyển động "khựng", máy móc | keyframe tuyến tính (V1) | cubic out / ease |
| Zoom sau jump cut làm mặt nhảy | không căn vị trí (V1) | đường gióng, mắt trùng chỗ |
| Chuyển động nhanh trông giả | thiếu làm mờ chuyển động (V1) | clip ghép → làm mờ chuyển động |
| Mọi thứ vào cùng lúc | không so le | so le theo từ được nói |
| Chữ khó đọc trên nền rối | thiếu tương phản | làm tối nền + người tách nền ở trên (V1); bóng đổ |
| Số nhảy cục | bước số quá lớn, đổi quá chậm (V4) | 3 f/số, bước gần nhau, làm mờ chuyển động |
| Hiệu ứng lố, rối | dùng nhiều thay vì đúng (V4) | giữ đơn giản, một trọng tâm |
| Cùng một pop cho mọi thứ | không phân vai | kiểu vào theo vai trò và ý nghĩa |
| Vùng khoanh bị hở, không hiện | không click lại điểm đầu (V2) | khép kín hình |
| Nảy/xoay/bay trong video giải thích Sunbee | trái luật nhà | 96→100% + mờ, ≤ 3% vượt |

---

- **Chủ thể của shot có mặt từ cú cắt** (27/11/2026, người dùng: "item cần xuất hiện luôn vì đó là item chính chứ không phải item minh họa cho câu nói"): shot không có người — vật đặt sẵn trong cảnh (trên bàn, trong tay) và hình chính chiếm ≥ 10% khung đứng sẵn từ khung đầu, không chờ từ khoá; chỉ hình minh hoạ cho lời (dấu X gạch, icon ý) mới vào theo lời (`MOT_SUBJECT_ON_CUT`).
- **Có hình minh hoạ thì nền tối đi** ("cảnh này có item sao không làm nền tối focus"): mọi hình minh hoạ hiện trên cảnh có người — kể cả hình đặt cạnh một vật ("nổi cạnh màn hình") và hình mang sang từ shot trước — kéo theo lớp phủ đen 0,4 trên nền; chỉ vật đặt trong cảnh không kéo theo.

## 8. Tự kiểm

- [ ] Mọi keyframe vào/ra/di chuyển có easing.
- [ ] Mỗi phần tử hiện đúng từ khoá; chữ nhấn sẵn sàng trước từ khoá 2–4 f.
- [ ] Mỗi lúc một trọng tâm chuyển động; các phần tử phụ so le.
- [ ] Thời lượng đúng §4; không cái nào lóa hay lề mề khi xem 1,0×.
- [ ] Vật nhanh/xa và bộ đếm có làm mờ chuyển động.
- [ ] Zoom ≤ 8–12% (Sunbee); mặt không nhảy chỗ qua jump cut.
- [ ] Không vi phạm luật nhà (xoay, bay vào, nảy > 3%, rung liên tục).
- [ ] Phần tử ra khi lời đã sang ý khác.

---

## Phụ lục A — áp vào Sunbee (hiện trạng 18/11/2026)

- **Easing** (`shared/timeline.ts`, 22/11): `linear | easeIn | easeOut | easeInOut` (bậc hai) + **`cubicOut`** (các video dùng nhiều nhất) và **`backOut`** (qua đích 3% rồi về, hằng `BACK_OUT` 0,9). Bộ dựng lấy mẫu kiểu vào theo đường cubic-out, dày ở đoạn đầu (6–7 điểm), vì bản nháp CapCut chỉ giữ đoạn thẳng. Chưa dùng `backOut` cho kiểu vào nào (pop vẫn là cubic-out lên 103% rồi về 100%). Bản xuất CapCut chia đường cong thành 6 đoạn thẳng (`EASE_STEPS`, `draft-content.ts`) — cần kiểm xem bản nháp CapCut ghi được đường cong có sẵn của keyframe không.
- **Kiểu vào** (`server/modules/edit-plan/entrances.ts`, đã làm 22/11): theo **vai trò** của phần tử (AI gắn nhãn: người, hero, vật nhỏ, ảnh in, chữ) và **tính chất video** suy từ thể loại (hài vui, kể chuyện êm, tài liệu nghiêm túc, quảng cáo cao cấp, vlog gấp), 4–9 frame — bảng §4. Skill dựng có công thức riêng (học từ video mẫu) thì công thức đó thắng. Chữ có thêm `editPlan.textMotion` (settle/fade/typewriter + 1 từ nhấn). Chưa phân kiểu theo ý nghĩa nội dung (hồ sơ ≠ cảnh báo ≠ câu đùa).
- **Nội suy chữ** (`text-motion.ts:valueAt`) tuyến tính, bỏ qua easing — lệch với bản xuất.
- **Bộ đếm số** (đã làm 22/11, `countUp` trong `text-motion.ts`): AI (`editPlan.textMotion`, trường `counter`) chọn chữ có con số lớn là kết quả; số chạy 0 → giá trị thật, **3 frame một bước**, ~2 s, đường cubic-out (nhanh rồi chậm), giữ số thật đến hết chữ. Bước xem lại (`text-direction-review.ts`) bỏ bộ đếm nếu chữ không có số ≥ 10, là dòng danh sách hoặc đang gõ. Làm bằng nhiều clip chữ nối nhau (không cần làm mờ chuyển động).
- **Người bước vào / rời khung** (đã làm 22/11, theo `shot-design` §8; `walking.ts`, `layout.ts`): ở shot toàn hoặc trung, người có tag `enters` (hoặc lời mô tả "bước vào", "đi vào"…) đi từ ngoài mép vào ~0,9 s, hiện rõ suốt đường, chậm dần khi tới chỗ; người "rời khung", "đi ra khỏi phòng" đi ra khỏi mép ở ~0,9 s cuối shot, nhanh dần. Đây là chuyển động đi lại, không phải kiểu vào của phần tử (5–7 frame) nên không theo bảng §4. Clip được đánh dấu `walking` để kiểm tra khung (`GEO_OFF_FRAME`) không báo tràn.
- **Chưa có:** làm mờ chuyển động (CapCut chỉ làm được trên clip ghép — bản nháp không tạo được), thanh tiến trình (timeline chưa có scale ngang riêng: cần thêm ScaleX/ScaleY vào mô hình và bản xuất), khoanh vùng (cần AI chỉ vùng trên ảnh), biến hình, chữ từng từ so le theo lời ở mức từng lớp.
- **Ranh giới với `transitions.md`:** đẩy/zoom máy **trong** một shot thuộc skill này; cách shot **nối** shot trước (kể cả đẩy máy để che jump cut) thuộc `chuyen-canh`. Hiệu ứng vào/ra của phần tử thuộc skill này.
- **Cần làm** (theo `SKILL.md`, hỏi người dùng trước): thêm easing cubic out/back out (timeline + xuất CapCut + nội suy chữ); trường "vào–ở–ra + từ khoá + đường đi + dữ liệu đồ hoạ" cho phần tử ở bước dựng cảnh; kiểu vào theo vai trò; công thức bộ đếm/tiến trình/khoanh vùng trong builder; kiểm tra tự động (tuyến tính, nhiều trọng tâm, thiếu so le).

## Phụ lục B — mẹo CapCut khác trong các video (không phải animation)

- Chuẩn âm theo nền tảng: Cài đặt → Chỉnh sửa → Âm lượng mục tiêu (TikTok/YouTube) → chọn clip → Âm thanh → Chuẩn âm (V2).
- Lấp đầy mọi khoảng trống: chuột phải vào khoảng trống trên timeline (V2).
- Khớp màu giữa hai clip: Điều chỉnh → Khớp màu, trỏ vào clip mẫu (V2).
- Tách nền xanh sạch: tăng cường độ vừa phải + làm mờ viền + xoá viền, dùng song song, đừng quá tay (V2).
- Lấy màu bằng bút hút, lưu vào bảng màu (V2).
- Tách giọng/nhạc nền: Âm thanh → Tách giọng nói (giữ lời / bỏ lời) (V2).
- Lời bài hát tự động (không hỗ trợ tiếng Việt) (V2); quay màn hình trong CapCut (V2).
- Xuất một đoạn: phím I (vào) / O (ra) rồi Xuất (V1); tự cắt cảnh "Split scenes" để dựng lại video đã xuất (V1).
- Đổi giọng (vang, hang động, robot…) và giọng nhân vật (V1); bắt nhịp beat tự động: beat 1 thưa, beat 2 dày (V1).
