# Ghi chép: lịch sử và lý do của skill audio-mix

> Lịch sử và lý do của luật âm thanh/giọng đọc. App không đọc file này. Lịch sử âm thanh trước khi tách bộ luật (SFX, nhạc nền, âm nền, mix) vẫn ở `capcut-editing/notes.md`.

## Giọng đọc cảm xúc (30/11/2026)

Người dùng: "VieNeu hơi ít giọng và chưa có cảm xúc khi đọc" → làm ba việc: thẻ cảm xúc trong câu, giọng riêng theo cảm xúc, thông số đọc theo cảm xúc; "áp dụng cho tất cả các nơi sử dụng voice".
- VieNeu-TTS v3 Turbo (gói `vieneu` 3.8.4) đổi `[cười]`/`[chuckle]` → `<|emotion_1|>`, `[thở dài]`/`[sigh]` → `<|emotion_2|>`, `[hắng giọng]`/`[clear throat]` → `<|emotion_3|>` (`vieneu_utils/phonemize_text.py`). Thử bộ tách câu: `[NHẠC NỀN VÀO]` bị phiên âm và đọc thành chữ, "haizz" đọc "ha-iz" → bộ đặt thẻ bỏ mọi ghi chú khác và đổi tiếng cười/thở gõ tay thành thẻ.
- Tham số `style` của v3 Turbo đã bỏ: cách đọc lấy từ mẫu giọng → cảm xúc thật = giọng clone từ mẫu thu đúng cảm xúc (`VoiceProfile.moodVoices`). `temperature` mặc định 0,8; đặt theo cảm xúc (0,75–0,95).
- Không có nhịp "nhanh" vì §2 giữ giọng 1,0×; nhịp chậm = 0,94× (§2: chậm hơn 5–8%).
- Code: `shared/voice-delivery.ts` (thuật toán + giới hạn), `voiceover.planDelivery` (lời cảnh), `threadsVideo.speechText` (dòng Threads), `voiceover/speaker.ts` (mọi chỗ đọc).
- Người dùng: "cảm xúc phải được chèn theo thuật toán vì văn bản sẽ không chứa sẵn" → `shared/voice-rules.ts` (`autoVoice`) nhận cảm xúc từ chữ, chạy cho mọi lời được đọc, không cần AI; kế hoạch của AI (khi trả lời) chồng lên và được gộp thêm thẻ của bộ luật. "Train lại skill kịch bản chèn thêm cảm xúc" → tài liệu training `docs/training/viet-loi-co-cam-xuc.md` (viết cảm xúc bằng chữ, không viết thẻ) cho các skill kịch bản.
- Người dùng: "đoạn cuối cảnh có cảm xúc nhưng đang hay bị cắt ngang chuyển cảnh" → đo bản dựng 28/11 của V4: mọi cảnh cắt hình đúng 0,5 s sau tiếng cuối, giọng cảnh sau vào sau 0,62 s. Sửa: câu cuối mang cảm xúc (`endsOnFeeling`: tiếng cười/thở dài cuối câu, "!", "?!", "…") giữ hình 1 s [PACE_SCENE_HOLD]; đuôi file giọng cắt nhẹ hơn (−55 dB, giữ 0,15 s) để tiếng cười/thở dài cuối câu không bị xén. BUILD_RULES_VERSION 63. Với V4: 9/100 cảnh được giữ thêm.
- 11/12/2026 — khi bộ dựng tự lấy âm theo nghĩa (không ai chọn tên âm, vd. meme bị hạ về nghĩa "pop" của cú diễn), nó lấy âm ĐẦU TIÊN của nghĩa đó trong thư viện: với "pop" là "Mario nhảy" (một meme) — trái §7 (meme chỉ ở nhịp hài). Sửa trong code thực thi luật, không thêm luật: `soundForMeaning` (`edit-plan/sound-library.ts`) lấy âm thường trước meme cho một nghĩa thường; meme chỉ khi thư viện không còn âm nào khác của nghĩa đó; nghĩa hài (meme) giữ thứ tự thư viện.
