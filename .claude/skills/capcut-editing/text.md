# Chữ trên hình: phông, bố cục, chuyển động chữ

> Phần của skill `capcut-editing`. Luật nhà Sunbee (số liệu chung cho mọi phần) và các mâu thuẫn đã chốt (§10) nằm ở `SKILL.md` — khi file này và luật nhà lệch nhau, luật nhà thắng.

> Nguyên lý chuyển động chung (easing, so le, làm mờ chuyển động) ở `motion.md`; file này giữ phần riêng của chữ.

Học từ bài "How to Master Smooth Text Animations in CapCut" (Zeven 7), rồi chỉnh theo bản review dựng lại video Sunbee cảnh 1–16 (17/11/2026). **Chữ là để dẫn mắt, không để trang trí. Mỗi thời điểm chỉ một điểm nhìn chính.**

Mọi chữ có ba phần, phải làm đủ cả ba: **typography** (chữ trông thế nào), **composition** (chữ nằm đâu), **motion** (chữ vào, nhấn, ra thế nào). Hai nguyên tắc người dùng đã chốt:
- **AI quyết bằng code, không chọn tay.** Không gắn cứng phông hay hiệu ứng cho một video. Muốn đổi thì sửa task, prompt hoặc bộ lọc.
- **Hiệu ứng theo tình huống.** Mỗi video và mỗi câu chữ một khác. Không áp một kiểu cho mọi chữ.

## 1. Typography: phông và cách vẽ chữ (AI chọn cho cả video)

**Task:** `editPlan.pickFonts` (`server/modules/edit-plan/tasks/pick-fonts.ts`, sửa prompt ở Settings → Prompts). AI xem:
- mô tả và ảnh mẫu của skill đồ hoạ của video;
- một ảnh mẫu chữ: mỗi phông ứng viên in cùng câu tiếng Việt.

AI chọn hai thứ:
- **Phông cho ba vai:** `title` (tiêu đề và từ khoá lớn), `body` (nhãn, dòng giải thích), `emphasis` (từ chính).
- **`look`:**
  - màu chữ tiêu đề và nhãn, màu nhấn;
  - viền: không, mảnh hoặc dày, kèm màu viền;
  - bóng: không, mềm hoặc kiểu nhãn dán.

  Màu lấy từ chính tranh (màu nét viền, màu điểm nhấn). Ví dụ tranh giấy vẽ tay: chữ kem, viền nâu cùng màu nét tranh, nhấn vàng cam.

Lựa chọn lưu đệm theo phong cách (`text-fonts.ts`). Báo cáo QA ghi lại (`TXT_FONTS`).

**Ứng viên phông:**
- **Chỉ phông miễn phí của CapCut.** Danh mục `server/services/capcut/catalog.ts` bỏ mọi mục `vip`.
- **Chỉ phông viết đủ dấu tiếng Việt.** `server/services/capcut/fonts.ts` đọc bảng ký tự (cmap) của chính file phông: kho đệm CapCut trước, không có thì bản Google Fonts cùng tên. Đọc cả độ rộng thật từng chữ cái (hmtx).
  - Đủ dấu: Coiny, Grandstander, Nunito, Kanit, Bungee, Cabin, Exo, Hepta Slab, Inter, Old Standard TT, Pacifico, Playfair Display, Roboto, Sansita Swashed.
  - Thiếu dấu: Caveat, Poppins, Sora, DM Sans, Staatliches.

**Code giữ cho chữ đọc được** (`readableLook`, `drawnText`):
- **Viền phải tương phản với màu chữ ở mọi vai** (tỉ lệ ≥ 2,2). Chữ nâu viền nâu sẽ nhoè thành khối, nên viền được đổi sang màu sáng.
- **Cỡ chữ trong bản nháp CapCut = cỡ plan × 1,07** (`POPUP_TEXT_GAIN`; đo trên MP4 V29 27/11: với 1,35 chữ ra to 1,19–1,30 lần ước lượng). Nhãn đi kèm hình nhỏ hơn tiêu đề; tiêu đề thẻ chương không quá 60% bề ngang, không đè lên hình.
- **Viền tối đa 6,5% cỡ chữ ("dày"), 4% ("mảnh"); mặc định mảnh.** (27/11/2026, người dùng: "text quá nhiều shadow" — viền 12% trên phông đậm thành vệt tối quanh chữ.) Chữ không ép đậm thêm: phông nào tự đậm thì dùng độ đậm của nó. Chữ có viền dày được giãn chữ 1 bước. Tiêu đề được giãn dòng.
- **Màu nhấn khác hẳn màu tiêu đề.** Chữ sáng trên nền tối thì nhấn bằng vàng.
- **Phụ đề chỉ cần dễ đọc:** chữ trắng đậm viền đen, không dùng phông AI chọn.
- **Chữ khó đọc trên cảnh rối:** làm tối nền + người tách nền ở trên, hoặc bóng đổ (công thức ở `motion.md` §3).

## 2. Composition: bố cục

- **Hook/chữ nhấn: 3–6 từ, một khối chữ chính.** Chỉ hiện khi nó BỔ SUNG thông tin, không chép lời đọc.
- **Mỗi chữ chỉ MỘT từ khoá** do AI chọn theo nghĩa, chép nguyên văn. Không có thì lấy cụm trong ngoặc kép, rồi đến con số. Từ khoá to hơn 10% và mang màu nhấn (`emphasisOf`). Không đổi màu cả câu.
- **Tiêu đề thay phụ đề.** Khi tiêu đề/từ khoá đang hiện mà phụ đề nói đúng những chữ đó, phụ đề câu đó bị ẩn (`TXT_HEADLINE_REPLACES_SUBTITLE`). Không bao giờ hai lớp cùng nội dung.
- **Phụ đề tô vàng tối đa 1 từ khoá mỗi dòng** (`subtitleKeys`). Câu chỉ nhắc lại nguyên tiêu đề thì không tô. Phụ đề 1–2 dòng, cỡ ~5% chiều cao, vùng đáy cố định, căn giữa theo cả khung.
- **Chữ trong card nằm trong card**, không thêm tiêu đề nổi ngoài card. Shot phản ứng/câu chốt không có tiêu đề lớn (`LAY_REACTION_CLEAR`).
- **Vùng an toàn:** cách mép trái/phải/trên 6%, dưới 7%. Không đặt chữ vào dải phụ đề. Chữ tràn bị báo `TXT_OVERFLOW`, đo theo độ rộng thật của phông đang dùng.
- **Cùng một chữ nằm qua hai shot liền nhau thì đứng yên,** không hiện lại.

**Nhãn của một hình** (27/11/2026, người dùng: "chữ quá to, chữ cần bé hơn item minh họa"; "chữ bị lệch so với item"): là chú thích của hình — hẹp hơn hình, cao không quá ~1/3 hình (nhưng vẫn đọc được trên điện thoại), căn giữa NGAY DƯỚI hình (trên hình chỉ khi dưới không còn chỗ trước phụ đề), mỗi hình một nhãn, mọi nhãn của shot cùng một kiểu, không đè lên hình hay nhãn khác. Tiêu đề và dòng của danh sách (icon bên trái dòng) không phải nhãn. Bộ dựng tự làm: `TXT_LABEL_UNDER_ITEM`.

## 3. Motion: êm, đúng lúc, theo tình huống

**Không dùng:** nảy, xoay, bay vào từ nhiều hướng, rung liên tục, đập mạnh. Không thêm SFX chỉ vì chữ có hiệu ứng.

**Task:** `editPlan.textMotion` (`tasks/text-motion.ts`, gọi trong `text-direction.ts`). AI đọc từng chữ: nội dung, vai trò, có được đọc lên không, câu lời đọc quanh nó, vai trò cảnh. Rồi chọn cách hiện và một từ khoá:

| Kiểu | Khi nào | Cách chạy (30 khung/giây) |
|---|---|---|
| `settle` | Mặc định: tiêu đề, từ khoá, nhãn, dòng danh sách | Hiện dần, phóng 96% → 100% trong 6 khung |
| `fade` | Cảnh trầm, nghiêm túc, lưu ý/disclaimer | Chỉ hiện mờ dần, 6 khung |
| `typewriter` | CHỈ chữ đang được gõ trên màn hình (ô tìm kiếm, tin nhắn đang soạn, link ≤ 48 ký tự) | Từng ký tự cách nhau 45 ms |

- **Đúng lúc:** chữ hiện 3 khung trước khi giọng đọc tới (`SPOKEN_LEAD_MS` 100 ms), nên đã đọc được khi lời tới.
- **Từ khoá sáng lên khi được nói:** trước đó nó đã có cỡ to (không xô chữ), mang màu chữ thường; đúng lúc giọng đọc tới từ đó thì đổi sang màu nhấn (`highlightWhenSaid`).
- **Tiêu đề/từ khoá được đọc lên tự tắt** 0,55 s sau chữ cuối được nói (giữ ít nhất 1 s). Nhãn và dòng danh sách ở lại với hình của nó.
- **Rời màn giữa shot:** mờ ra trong 5 khung, không nhích. Tới chỗ cắt thì cắt luôn.
- **Item (hình) vào bằng pop rõ:** 65% → 107% → 100% kèm mờ → rõ trong 200–233 ms (`pop` của `layout.ts`); rời giữa shot thì mờ ra 5 khung.
- **Không có API key hoặc AI lỗi:** mọi chữ `settle`. Báo cáo QA ghi `TXT_MOTION_FALLBACK`.

## 4. Kiểm tra

Lệnh:
- test: `npx tsx --test server/modules/edit-plan/text-motion.test.ts server/services/capcut/fonts.test.ts`;
- dựng: `npx tsx scripts/edit-plan-dump.ts <videoId> --json plan.json --capcut <tên>`;
- xem trước: `npx tsx scripts/edit-plan-preview.ts plan.json out.jpg <giây…>`.

Bản xem trước vẽ đúng phông CapCut, độ dày viền, màu nhấn và chữ ẩn. Nó **không** vẽ được giãn chữ, nên chữ bay vào có thể lệch vài pixel so với chữ thật trên bản xem trước. Phải xem bản xuất CapCut thật để chắc.

Các hệ số ước lượng chưa đo trên bản xuất CapCut thật:
- 1 em ≈ 1,07 × cỡ chữ (`EM_PER_SIZE`);
- giãn chữ 1 bước ≈ 0,05 em;
- khoảng cách dòng ≈ 1,25 em.

Nếu thấy chữ bay vào đáp lệch chỗ, chỉnh các số này.

## 5. Làm tay trong CapCut (khi sửa một dự án bất kỳ)

- **Trượt lên nảy** (ngoài Sunbee — luật nhà cấm nảy; trong Sunbee dùng `settle`): keyframe Transform ở khung 0, 10 và 18. Khung 0 đặt Y thấp hơn khoảng 200. Mở đồ thị keyframe, kéo thành đường nảy. Blend: độ mờ 0 → 100 trong 3 khung, đường cubic out.
- **Từng chữ không lệch chỗ:** nhân đôi lớp chữ, hạ độ mờ lớp gốc làm lớp dẫn. Tách mỗi chữ một lớp, xếp bậc thang trên timeline cho khớp lời. Đặt từng chữ đè lên lớp dẫn, xong thì xoá lớp dẫn.
- **Loé màu:** nhân đôi lớp chữ mới, đổi màu nhấn, gộp thành compound clip. Blend độ mờ 100 → 0 trong khoảng 5 khung. Thêm hiệu ứng Glow nếu muốn phát sáng.
- **Đẩy cả cụm:** gộp các lớp chữ thành compound clip. Keyframe từ cỡ 150% lệch phải, về 100% ở giữa, đường cubic out.
- **Chữ từng từ kiểu Apple** (Zeven 7 — "5 Effects In CapCut…", đo từng frame ở 30 fps): mỗi từ một lớp, xếp bậc thang theo lời; căn theo dòng phụ đề gốc rồi xoá dòng gốc. Keyframe vị trí lệch dọc ~250 px → 0 trong **8 khung**, **cubic out**; tuỳ chọn nảy: keyframe thứ ba sau 5 khung (ngoài Sunbee; trong Sunbee vượt ≤ 3%). Thêm "blur in" **0,3 s**. Đo: mỗi từ mờ → rõ ~4–5 khung, ~3 khung sau mới đứng yên, từ sau bắt đầu khi từ trước chưa xong, cách ~4–6 khung. Phong cách: nền trắng ngà, chữ đen, MỘT từ nhấn màu, một họ phông (SF Pro Display), 2–3 màu.
- **Highlighter kiểu Apple** (chưa có trong bộ dựng): dải nền xanh nhạt, mask split quay −90°, keyframe X quét trái sang phải trong khoảng 1 s.

## 6. Tự duyệt trước khi giao

- [ ] Phông miễn phí, đủ dấu. Chữ không dính nhau. Viền tương phản với màu chữ.
- [ ] Chữ hiện êm (96 → 100%, 6 khung), không nảy/xoay/rung. Mỗi chữ một từ khoá, sáng lên đúng lúc được nói.
- [ ] Tiêu đề không chồng phụ đề cùng nội dung; tiêu đề đọc xong thì tắt.
- [ ] Không chữ nào tràn khung (`TXT_OVERFLOW` = 0), đè phụ đề hay đè mặt nhân vật.
- [ ] Phụ đề dễ đọc, mỗi dòng tô tối đa 1 từ khoá.
