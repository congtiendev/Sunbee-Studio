---
name: capcut-editing
description: 'Skill dựng và edit video (Sunbee / CapCut, áp được cho Premiere, DaVinci…) — một cửa vào cho mọi việc dựng: QUY TRÌNH từ kịch bản → dựng cảnh → tài nguyên → giọng đọc → edit → kiểm tra (ai quyết gì, khi nào là xong, xử lý phản hồi không chắp vá), LUẬT NHÀ Sunbee ở một nơi, và 4 file chuyên sâu: sound.md (SFX, âm nền, nhạc nền, mix, LUFS, riser/whoosh/drone/braam, mọi loại video), text.md (phông, viền, bố cục chữ, tiêu đề thay phụ đề, chữ hiện theo tình huống, từ khoá sáng lên), transitions.md (chuyển cảnh: cắt thẳng, match cut, cut on action, whip pan, crash zoom, hoà hình, morph, mặt nạ, paper wipe, độ dài theo frame), motion.md (animation: keyframe, easing cubic out, so le, motion blur, zoom nhấn, bộ đếm số, thanh tiến trình, khoanh vùng, làm tối nền cho chữ). Dùng TRƯỚC mọi thay đổi pipeline video (prompt kịch bản/cảnh, tài nguyên, build-timeline, âm thanh, xuất CapCut), khi dựng bản nháp, khi người dùng báo lỗi video, hoặc nói "edit", "dựng", "CapCut", "sound effect", "SFX", "âm thanh", "nhạc nền", "âm nền", "mix", "phông chữ", "chữ xấu", "hiệu ứng chữ", "tiêu đề", "phụ đề", "chuyển cảnh", "transition", "match cut", "animation", "chuyển động", "keyframe", "easing", "zoom", "motion blur", "giật", "cứng"; hoặc gõ /capcut-editing.'
---

# Dựng và edit video (Sunbee / CapCut)

**Đọc `rules.md` trước mọi thay đổi pipeline video** (prompt kịch bản/cảnh, tài nguyên, builder, âm thanh, xuất CapCut) và trước khi xử lý một lỗi người dùng báo.

## Luật ở đâu

Các bước AI của app đọc **`rules.md`** lúc chạy, mỗi bước một nhóm mục (`server/modules/script/edit-skill-rules.ts`, `editSkillRules(kind)`): kế hoạch dựng, chọn âm, chữ, nhạc, âm nền, bố cục, AI soát bản dựng, cách đọc của giọng. Muốn đổi luật thì sửa `rules.md` — lần chạy sau đổi theo, không sửa code. Giữ đúng 13 mục `## N.` và cỡ của từng mục: mỗi nhóm mục một bước đọc phải gọn.

## Các file

| File | Nội dung | Ai đọc |
|---|---|---|
| `rules.md` | bộ luật ngắn: nguyên tắc, số chung, bố cục, chữ, chuyển động, chuyển cảnh, âm, mix, nhạc, âm nền, lỗi đã gặp, tự kiểm, giọng đọc và cảm xúc | app (AI từng bước) + người sửa pipeline |
| `notes.md` | lịch sử và lý do: nguyên văn SKILL.md cũ — lỗi từng bản, nguồn học, quy trình, chỗ hở trong code | chỉ người; app không đọc |
| `how-to.md` | chỉ chỗ các hướng dẫn làm tay trong CapCut | chỉ người |
| `sound.md` | chi tiết âm: cách chọn ①–⑦, ba tầng, 10 loại SFX đo được, mức âm theo nền tảng, hồ sơ 11 loại video, tìm âm | tham khảo sâu |
| `text.md` | chi tiết chữ: phông, viền, bố cục, kiểu hiện, từ khoá sáng lên, công thức chữ CapCut | tham khảo sâu |
| `transitions.md` | chi tiết chuyển cảnh: nguyên lý đồng nhất, 18 loại kèm độ dài theo frame, keyframe/mặt nạ | tham khảo sâu |
| `motion.md` | chi tiết chuyển động: easing, so le, motion blur, 17 công thức có số, thời lượng theo vai trò | tham khảo sâu |
| `genre-template.md` | khung mẫu một skill thể loại (SKILL.md + script.md + edit.md) | khi tạo skill thể loại |

## File nào quyết gì

- **`rules.md` thắng** mọi file khác trong skill này, bộ nhớ và hằng số trong code. Số liệu dùng chung chỉ ở `rules.md` §2; file con nhắc lại thì phải khớp — lệch thì sửa cho khớp ngay.
- File con là chi tiết và cách làm, không phải luật riêng: shot **nối** shot trước bằng gì → `transitions.md`; chuyển động **trong** shot → `motion.md`; kiểu hiện riêng của chữ → `text.md`; âm gì, mức nào, sớm bao nhiêu → `sound.md`.
- Luật thể loại ở `.claude/skills/genre-<thể loại>/` chỉ thêm vào, ghi đè luật nhà ở dòng ghi rõ "Ghi đè luật nhà".
- Luật tạo ảnh (lên shot, tách lớp, sprite, prompt ảnh) thuộc skill `image-assets`; chia cảnh, cỡ cảnh, góc máy thuộc skill `shot-design`.
- Lịch sử, lý do của một luật → `notes.md`. Không ghi ngày, tên bản, lời trích vào `rules.md`.

## Khi người dùng báo lỗi

1. Xếp lỗi vào bước sở hữu (`rules.md` §1).
2. Viết thành luật chung cho mọi video (dấu hiệu lấy từ kịch bản hoặc từ hình), đối chiếu với luật đã có — lời mới nhất của người dùng thắng; xoá luật cũ ở mọi nơi.
3. Ghi luật vào `rules.md` (kiểm khi xem: §11), ghi lý do và nguồn vào `notes.md`.
4. Sửa ở bước sở hữu; luật bộ dựng tự làm thì ghi mã của nó trong ngoặc vuông ở cuối dòng.
5. Dựng lại qua app, chạy tự kiểm (§12) rồi mới giao.
