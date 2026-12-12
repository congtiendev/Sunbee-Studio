# Họ mẫu "2 ảnh theo nhạc remix" — học từ 13 timeline

Nguồn: 13 mẫu CapCut 2 ảnh (12 link gửi 7/12/2026 + "Hồ trên núi"), đọc từ `template.json` + file beat của CapCut trong gói mẫu (`package/beats/*_beat_5_gear.json`), không từ MP4. Công cụ đọc: `D:/Projects/capcut-mcp/rebuild/learn/` (`timeline.mjs`, `cut.mjs`, `drop.mjs`, `photo2-curves.mjs`). Chi tiết từng mẫu dựng lại được: `template-hotrenhy.md`.

## 1. Khung chung

Mọi mẫu là **một bài remix 125–154 BPM (9/13 mẫu ≈ 139,5 BPM), 19–34 s, khung 720×1280 (9:16), đúng 2 ảnh trên track chính**, chia hai phần:

| | Phần 1 — "dạo" (ảnh 1) | Phần 2 — "drop" (ảnh 2) |
|---|---|---|
| Độ dài | đến điểm cắt: 26–59% video; mẫu ~20 s cắt sau **4 ô nhịp (16 beat)** ≈ 7,5 s; mẫu 28–34 s sau 8–10 ô nhịp | đến hết |
| Ảnh | in/out dài hoặc 1 hoạt ảnh nhóm phủ cả đoạn | lắc–thở chậm suốt đoạn + nảy mỗi beat |
| Lớp phủ theo beat | ít hoặc không | **mỗi beat** một nhịp sáng/tối, **mỗi ô nhịp** một chớp |
| Hiệu ứng | 1 hiệu ứng nền chạy cả đoạn + 1–2 hiệu ứng "điểm" ở ô 2–3 | nhoè nghiêng 0,1 s **mỗi beat** |
| Chữ | lời bài hát | lời bài hát |

**Điểm cắt ảnh 1 → ảnh 2 nằm trên vạch ô nhịp** (Level1 của CapCut, lệch ≤ 30 ms ở 6/9 mẫu đo được; 2 mẫu sớm 1 beat để chuyển cảnh chồng lên vạch) và trùng chỗ nhạc "lên" (đo bằng độ to 2 ô trước/sau: điểm cắt nằm trong ±1 s chỗ tăng mạnh nhất ở 5/9 mẫu). Remix nén rất chặt nên độ to chỉ tăng 0,6–4 dB: tìm drop bằng độ to + mật độ kick, không chỉ RMS.

## 2. Ảnh 1 (phần dạo)

Hai kiểu, ngang nhau:

- **Hoạt ảnh nhóm phủ cả đoạn** ("Đồ thị sóng và trượt", "Thoát màn hình", "Kéo dài và biến dạng"), ảnh không keyframe.
- **In + out + keyframe theo beat**: in "Ánh sáng ngược" 2 s / "Rõ dần cổ điển 2" 1,1–2 s / "Cuộn lên" 4,3 s / "Rõ dần" 0,8–1 s; out "Lắc trượt" 1,7–2 s (kết thúc đúng điểm cắt). Keyframe **đặt trên từng beat**: scale thở 1,00 → 1,03 → 1,06 → 1,09 → 1,06 → 1,03 (mỗi beat một bậc, 6 beat một vòng) rồi đứng; từ ô nhịp 2 thêm **lắc vị trí ±0,03 khung** mỗi beat theo vòng (+x−y, −x−y, 0, −x+y, +x+y, 0). Có mẫu đặt scale 1,15–1,2 sẵn và lắc ±0,034.

Chuyển cảnh sang ảnh 2 (luôn kiểu chồng, `is_overlap`): Glitch Blur 0,7–1,3 s · Glitch flash ii 0,7–1 s · Ký ức 1 1,1–1,2 s · Vuốt dạng lưới 1,5 s · Méo tiếng 1,5 s · Kết hợp 1,6 s · Dịch chuyển dư ảnh / Quét bóng 2,5 s. Giữa chuyển cảnh nằm trên vạch ô nhịp.

## 3. Ảnh 2 (phần drop) — công thức chung của 11/13 mẫu

- **Thở chậm**: scale từ ~1,03 lên đỉnh 1,12–1,21 ở khoảng 40–50% đoạn rồi về lại giá trị đầu ở cuối đoạn (vòng khép, vài mẫu đi ngược: lớn → nhỏ → lớn).
- **Lắc xoay**: 0° → ±1,5…3° → ∓1,5…3° → 0°, đổi chiều 1–2 lần trong đoạn (tuyến tính giữa các đỉnh).
- **Nảy mỗi beat**: PositionY −0,004 trên beat, về 0 ở ~0,75 beat (chuyển động rất nhỏ, chỉ để ảnh "sống" theo nhịp).
- Keyframe **2 cái mỗi beat** (trên beat và ~0,75 beat sau); 54–90 keyframe mỗi thuộc tính.
- **Đường cong giữa hai keyframe** (CapCut: chọn keyframe → "Đường cong"), 7/13 mẫu dùng — không có nó chuyển động thành đều, ảnh trông cứng:
  - "Bốn góc phóng ra" bezier (0,4 0,8)(0,74 1) — bật nhanh rồi đậu êm: 07a5f871, 14431a1f, bb947b1b, cc88960d.
  - "Ra chậm dần" (0 0)(0,58 1) — ease-out: 06fccb8e.
  - "Tăng tốc dần" (0,42 0)(1 1) — ease-in: 03a3bffa, 5fb51af6.
  - "Chậm bốn góc" (0,48 0,04)(0,52 0,96) — chậm hai đầu: 5fb51af6.
  - Không đường cong (tuyến tính): 2edd85d1, 40c4e487, 4576e1c9, c8c11657, dabccece, e4c03ee8.
  - Bản dựng tự động dùng đường cong của "kiểu" mẫu đã chọn; mặc định "Bốn góc phóng ra" cho nảy beat.
- In: "Thu phóng 2" 0,5–1,6 s / "Gợn sóng" 1,6 s / "Câu chuyện màu nước" 3,2 s / không. Out (kết video): "Mờ dần" ~1 s / "Rõ dần mờ" 2 s / "Đèn chiếu tối dần biến mất" 2 s.
- Đặt sẵn r ±2–3°, scale 1,02–1,1 ở vài mẫu (che mép khi xoay).

## 4. Lớp phủ theo nhạc (phần drop, bắt đầu đúng điểm cắt)

| Lớp | Nhịp | Nội dung | Thông số |
|---|---|---|---|
| **Nhịp beat** | mỗi beat, dài đúng 1 beat | một ảnh tĩnh phủ cả khung (scale 1,8–4,4 để phủ), cùng một file cho mọi beat — 4 mẫu ghi tên vật liệu `黑` (đen) | alpha 0,08–0,2; in "Rõ dần" ≈ 1 beat (0,27–0,47 s); blend thường / Làm tối / Trình chiếu. Lớp hiện dần trong beat rồi biến mất trên beat sau |
| **Chớp ô nhịp** | mỗi 4 beat (vạch ô), dài 1 beat | một clip ngắn 0,43–0,51 s, cùng clip mỗi lần | alpha 0,07–0,13; blend Làm tối / Cháy sáng / Trình chiếu; bắt đầu từ ô thứ 1–2 sau điểm cắt |
| **Lớp sáng nền** | liên tục (cả video hoặc từng phần) | một clip dài bằng đoạn nó phủ | blend "Bộ lọc" hoặc Làm sáng, alpha 0,65–1; có mẫu in/out mờ 0,5–0,9 s |
| **Nhoè beat** | mỗi beat, 0,1 s (≈ 0,23 beat) | VFX "Làm mờ nghiêng" blur 0,15–0,26 rotate 0,14–0,3 (hoặc "Mờ" blur 0,08–0,12) | bắt đầu trên beat; 2 track xen kẽ khi dày |

Lệch beat đo được (mẫu khớp lưới): lớp video 0–8 ms trung vị, hiệu ứng 0 ms — **tất cả đặt đúng beat của file beat CapCut**.

4/13 mẫu (dabccece, 4576e1c9, bb947b1b; 40c4e487/2edd85d1 không có lưới) có lớp phủ cách nhau ~0,43–0,47 s trong khi nhạc của chúng ở tempo khác: tác giả dựng bộ hiệu ứng trên một bài ~139,5 BPM rồi thay nhạc. Bản dựng tự động phải tính mọi nhịp từ **beat của bài người dùng**, không chép số giây.

## 5. Phần dạo — hiệu ứng điểm

Một hiệu ứng chạy suốt phần dạo, cường độ nhẹ: "Đèn nháy rung" (0,1–0,15), "Lóe sáng ngang 2", "Điểm ảnh tivi", "Mờ chrome" (cả video, chromatic ~0,5). Thêm 1–2 hiệu ứng ngắn đặt trên beat 4–5 / 8 / 12 (vạch ô 2–3): "Tàng hình" 1,7 s, "Nhiễu màu 2" 3–3,9 s, "Gợn sóng dao động" 1,3–1,5 s, "Tiêu điểm mở rộng" 1,7–3 s, "Đèn flash rung" 2 beat, "Kéo rung" 1,3 s ngay trước điểm cắt. Mẫu "TÌNH KA" và "Hồ trên núi" thêm dồn nén 3 beat cuối trước cắt (Bốn/Sáu/Chín màn hình + Lắc 0,1 s).

## 6. Màu và toàn cục

- Lớp điều chỉnh cả video: **Viền mờ dần (vignette) ở 12/13 mẫu**, thường kèm bộ lọc "Hoài niệm Insta" / "Phù thủy" / "4K" / "Đen trắng 1" / "Trong như pha lê"; có mẫu thêm làm sắc nét, đường cong màu.
- Chỉnh màu đặt trên từng clip (độ sáng, HSL, đường cong) đi **trước** blend của clip đó: lớp sáng nền "Bộ lọc" của `e4c03ee8` được tăng sáng rồi mới hoà vào ảnh. Đảo thứ tự thì hình khác hẳn.
- Hiệu ứng phần dạo có thể gắn thẳng lên clip ảnh 1 (clip và track hiệu ứng dùng chung một vật liệu hiệu ứng).
- Có mẫu dùng bộ chỉnh đặt sẵn ("Giá trị điều chỉnh đặt sẵn1", `bb947b1b`) hoặc bật tự khớp màu trên lớp lọc (`03a3bffa`).
- Hiệu ứng chữ "白字双层投影" (bóng đổ hai lớp) ở `06fccb8e` để mức 0 — chỉ mang kiểu, không đậm thêm.
- Nhạc: từ 0 s của bài (1 mẫu từ 6,96 s), dài hết video, âm lượng 1 (vài mẫu 2–10), fade hiếm (0–1,2 s).

## 7. Chữ — lời bài hát

- 4–12 dòng, mỗi dòng **2,5–5 s ≈ 6–12 beat (thường 8 = 2 ô)**, bắt đầu trên beat ở các mẫu khớp lưới, nối tiếp nhau theo lời hát.
- Phông chủ đạo `7044879462717985281` (8/13 mẫu), CHỮ HOA, trắng, bóng mờ, cỡ scale ~0,4, giữa ngang, **y ≈ −0,28…−0,4** (dưới giữa khung, trên phụ đề). Hai kiểu dòng xen kẽ hai track: `LỜI THƯỜNG` và `~ LỜI ~` / `“ LỜI ”` (y thấp hơn ~0,04).
- In dài 1,4–3 s (chữ hiện dần theo câu hát): "Loại 2" nhiều nhất, rồi "Nâng ngẫu nhiên", "Lắc lư", "Bước sang trái", "Cụm sao", "Flash tụ tập", "Sóng dồn", "Nhảy vào"; out luôn "Mờ dần" 0,35–0,9 s.
- Nhiều mẫu viết không dấu vì phông thiếu chữ Việt — Sunbee dùng phông có đủ dấu (`COVER_FONTS`, `writesVietnamese`).

## 8. Công thức cho bản dựng tự động (2 ảnh)

Đầu vào: 2 ảnh, bài nhạc, số giây N, tỉ lệ. Từ beat của bài (beat, vạch ô, độ to theo beat):

1. Cắt nhạc dài N s, bắt đầu ở vạch ô trước đoạn sôi nhất sao cho drop rơi vào 25–60% N.
2. Điểm cắt = vạch ô của drop; không thấy drop → vạch ô sau 16 beat (N ≤ 24 s) hoặc ~45% N.
3. Ảnh 1: một trong hai kiểu §2, keyframe đặt trên beat; chuyển cảnh chồng giữa trên điểm cắt.
4. Ảnh 2: thở + lắc + nảy §3 tính theo số beat của đoạn; out mờ 1–2 s ở cuối.
5. Từ điểm cắt: 4 lớp §4 trên beat của bài; phần dạo §5; vignette + 1 bộ lọc §6.
6. Chữ người dùng gõ (nếu có) theo §7: mỗi dòng 8 beat, bắt đầu trên vạch ô.
7. Các số lấy theo một mẫu đã học (một "kiểu"), không trộn giữa các mẫu trong một bản dựng.
8. Lưới của mẫu là lưới tác giả đặt hiệu ứng: một track lặp đều ≥ 8 lần ở 86–200 BPM lệch nhạc > 3% thì lấy track đó làm lưới (4/13 mẫu dựng hiệu ứng trên bài khác), không thì lưới nhạc.
9. Phần dạo giữ đúng số beat của mẫu (bắt đầu bài sao cho điểm cắt rơi đúng vạch ô); video ngắn quá (phần dạo > 62% N) thì phần dạo = số ô nhịp gần 45% N.
10. Phần drop kéo đến hết N theo beat: thứ lặp theo beat (lớp phủ, chớp ô, nhoè, keyframe ≥ 0,8 điểm/beat) đặt lại trên TỪNG beat của bài, lấy theo ô nhịp của mẫu (ô lặp lại hoặc bỏ bớt khi drop dài/ngắn hơn), giữ vị trí trong beat (nhoè sớm 100 ms vẫn sớm); thứ dài (ảnh, lớp sáng, bộ lọc) co giãn.
11. Đổi tỉ lệ khung: mọi hình giữ mức phủ khung (scale × hệ số phủ mới / cũ, cả keyframe scale). Chữ có dấu mà phông của mẫu không viết được dấu → phông thay thế thường, rộng vừa (Nunito); phông hẹp (Oswald) làm chữ mảnh dính nhau.
12. Không có lời → bỏ chữ của mẫu (lời bài khác); có lời → mỗi dòng 8 beat theo kiểu chữ của mẫu, xen kẽ hai track, giữ dấu trang trí "~ … ~".

Sunbee làm đúng các bước này trong "Tạo template" (`server/modules/capcut-templates/auto/`, `retime.ts`).

## 9. Từng mẫu

| Mẫu | BPM | Dài | Cắt (beat / %) | Chuyển cảnh | Lớp beat | Chớp ô | Nhoè beat |
|---|---|---|---|---|---|---|---|
| TÌNH KA REMIX `cc88960d` | 139,5 | 31,5 s | 42 / 58% | Glitch flash ii 0,8 | thường 0,11→0,16 | Làm tối 0,09 | có, + dồn nén |
| LÃNG QUÊN CHIỀU THU `dabccece` | 142,9* | 20,0 s | 13 / 26% | Glitch Blur 0,7 | thường 0,1/0,2 | Cháy sáng 0,1 | 0,2/0,25 |
| Xin Đừng Rời Xa Em `e4c03ee8` | 136,4 | 20,5 s | 17 / 37% | Dịch chuyển dư ảnh 2,5 | thường 0,2 | Làm tối 0,1 / 3 beat | 0,15/0,25 ×2 track |
| Mãi yêu em `2edd85d1` | — | 20,3 s | — / 29% | Méo tiếng 1,5 | — | — | — (chỉ Rò phim) |
| Giờ em như cơn gió `4576e1c9` | 125* | 21,3 s | 18 / 39% | Glitch Blur 1,3 | Làm tối 0,2 | Làm tối 0,09 | — |
| NTNTDLTTED REMIX `14431a1f` | 139,5 | 26,3 s | 31 / 52% | Glitch Blur 1,1 | thường 0,19 | Làm tối 0,09 | 0,25/0,14 (phần dạo) |
| 2 ẢNH CUỐN `07a5f871` | 139,5 | 21,2 s | 17 / 36% | Glitch flash ii 1 | Làm tối 0,19 cả video | Làm tối 0,08 | 0,2/0,3 cả video |
| Mưa Thủy Tinh `03a3bffa` | 139,5 | 20,5 s | 20 / 44% | Ký ức 1 1,2 | Trình chiếu 0,08/0,12 | Làm tối 0,09 | Mờ 0,1 |
| BEAT 2 ẢNH NHẸ NHÀNG `5fb51af6` | 139,5 | 21,2 s | 17 / 36% | Vuốt dạng lưới 1,5 | Làm tối 0,2 | Làm tối 0,07 | 0,2/0,25 |
| Đừng buồn đừng sầu `bb947b1b` | 153,9* | 19,5 s | 14 / 27% | Quét bóng 2,5 | Trình chiếu 0,19 | Trình chiếu 0,09 / 8 beat | 0,26/0,25 |
| Đừng Vì Người Không `06fccb8e` | 139,5 | 28,9 s | 40 / 59% | Glitch flash ii 0,7 | thường 0,16 | Làm tối 0,09 | Mờ 0,08/0,12 |
| Hồ trên núi `c8c11657` | 139,5 | 33,8 s | 33 / 42% | Ký ức 1 1,1 | thường 0,13 | Cháy sáng 0,13 | 0,16/0,16 |
| (cũ) `40c4e487` | — | 22,7 s | — / 33% | Kết hợp 1,6 | — | — | — (chỉ Rò phim) |

\* lớp phủ dựng trên nhịp ~139 BPM, nhạc thay sau (§4). "Mãi yêu em" và `40c4e487` là kiểu nhẹ: không lớp phủ theo beat, chỉ một clip ánh sáng nền + "Rò phim" ở điểm cắt + chữ.

Link ZSs3tDkns (mẫu 7413417622785576208) chưa vào: khung dựng công khai trả 404.

## 10. Dựng lại từ timeline — đã kiểm

Mỗi mẫu được đọc thành công thức (`Recipe2`), dựng lại thành dự án mới và xuất bằng CapCut, so với chính mẫu đó nhập nguyên (SSIM xám 540×960; hai lần xuất cùng một bản ≈ 0,995): ne 0,994, maiyeuem 0,993, TÌNH KA 0,992, Mưa Thủy Tinh 0,992, LÃNG QUÊN 0,991, NTNTDLTTED 0,991, BEAT 2 ẢNH 0,991, 2 ẢNH CUỐN 0,990, Xin Đừng Rời Xa Em 0,987, Giờ em như cơn gió 0,986, Đừng buồn đừng sầu 0,986, Đừng Vì Người Không 0,981. Mọi con số của §1–§9 đủ để dựng lại mẫu; hai mẫu thấp nhất lệch ở hiệu ứng "Tiêu điểm mở rộng" (cách CapCut vẽ, không phải luật dựng). Bản giao: dự án `<tên mẫu> (Sunbee)` — media riêng, không còn ID nào của mẫu.
