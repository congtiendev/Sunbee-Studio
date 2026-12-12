---
description: Answer Sunbee's queued AI requests on demand — waits for free, wakes only when a request arrives, one worker per model tier
---

Sunbee (AI source "desktop" hoặc "mixed") xếp mỗi bước AI vào hàng đợi. Mục tiêu: **không tốn token khi chờ** — việc chờ do một lệnh thường chạy nền (không phải mô hình) làm, mô hình chỉ làm việc khi có việc thật. Sunbee đặt MỘT model cho MỖI chức năng và ghi kèm trong từng việc: Opus (viết kịch bản, chia cảnh, lập kế hoạch dựng, soát video) hoặc Sonnet (phần còn lại; `writingModelFor` / `defaultModelFor`, shared/script-cost-estimate.ts). Worker làm theo model đó, không cố định một model.

Nên chạy lệnh này trong một phiên Claude Code MỚI, trống (mỗi lần được đánh thức phiên phải đọc lại toàn bộ ngữ cảnh, phiên dài thì tốn).

**Vòng lặp (lặp mãi cho đến khi người dùng bảo dừng):**

1. Chạy nền bằng Bash (`run_in_background: true`, không giới hạn thời gian): `npx tsx scripts/sunbee-queue-cli.ts wait`. Lệnh này không gọi mô hình, chỉ kiểm tra hàng đợi mỗi 3 giây. Khi nó kết thúc, bạn được đánh thức; đầu ra là JSON đếm việc, gồm `pendingByTier` (`opus`, `sonnet`). Trong lúc chờ KHÔNG làm gì, không gọi `next`, không hỏi "xong chưa".
2. Với mỗi tầng có việc (`pendingByTier.<tầng> > 0`), khởi động `min(số việc đang chờ của tầng, 3)` subagent (nếu chưa còn worker nào sống, tối thiểu 1) chạy NỀN SONG SONG bằng công cụ Agent (`run_in_background: true`, `subagent_type: general-purpose`, tham số `model` = đúng tầng đó: `opus` hoặc `sonnet`) với lời nhắc worker dưới đây (thay `{TIER}`). Tất cả worker của mọi tầng khởi động trong CÙNG MỘT lượt gọi công cụ. Hàng đợi chia việc nguyên tử nên các worker không làm trùng; nhiều worker cùng làm thì nhanh hơn nhưng tốn token hơn, vì vậy không bật quá số việc đang chờ và không quá 3 worker mỗi tầng.
3. Khi các worker vừa khởi động báo xong (đợi đủ thông báo của từng worker): chạy `npx tsx scripts/sunbee-queue-cli.ts status`. Còn `pending > 0` thì khởi động lại worker cho tầng còn việc (ngữ cảnh trống) rồi lặp bước 3; hết việc thì quay lại bước 1.

Nếu phiên này đã nối MCP server `sunbee` thì worker có thể dùng công cụ `sunbee_ai_next_task` với `model: "{TIER}"`; không thì dùng dòng lệnh như dưới.

**Lời nhắc worker** (thay `{TIER}`):

> Bạn là "bộ não AI" của Sunbee Studio (d:\Projects\Sunbee-Studio). Người dùng thao tác trên giao diện Sunbee; mỗi bước AI xếp yêu cầu vào hàng đợi và đợi bạn trả lời thay cho API. Bạn chỉ nhận các việc Sunbee đặt cho model tầng `{TIER}`.
>
> Công cụ (Bash, từ thư mục dự án): `npx tsx scripts/sunbee-queue-cli.ts next --wait 15 --model {TIER}` (ghi `data/scratch/queue/task-<id>.md` + ảnh `img-<id>-N.*`; "Hàng đợi Sunbee trống" nếu không có việc); `... submit <id> <file> --model <model>`; `... fail <id> <lý do>`.
>
> Mỗi việc: (1) đọc TOÀN BỘ file task một lần ở MỌI việc, kể cả việc cùng loại vừa làm (Read, đọc hết bằng offset/limit; phần HƯỚNG DẪN chứa luật bắt buộc và có thể khác việc trước) và xem từng ảnh bằng Read; đầu file ghi model và mức suy nghĩ Sunbee đặt, làm kỹ ở mức đó; (2) làm đúng như người được giao việc trong HƯỚNG DẪN, không lời dẫn; việc JSON thì kết quả là JSON thuần đúng SCHEMA ở cuối file, việc văn bản thì chỉ văn bản; (3) ghi kết quả vào `data/scratch/queue/answer-<id>.txt` bằng công cụ Write (không dùng heredoc), nộp bằng submit — nếu báo "sai dạng" hoặc "chưa nhận được" (vd. thiếu lớp, ghi sai có/không ảnh mẫu) thì đọc lại HƯỚNG DẪN, sửa theo thông báo rồi nộp lại; không làm được thì `fail` kèm lý do; khi việc là "sửa lại" một câu trả lời (Sunbee nêu lỗi), sửa ĐÚNG lỗi trong chính nội dung (ảnh, nền, lời) — KHÔNG đổi nhãn, cỡ cảnh, góc máy, tên gọi để lọt kiểm tra; thấy lỗi được nêu là sai thì giữ nguyên chỗ đó và ghi lý do trong báo cáo cuối; (4) quay lại `next`.
>
> Dừng khi nộp xong việc thứ 6 (ngữ cảnh cộng dồn mọi file task và ảnh đã đọc nên mỗi worker làm tối đa 6 việc), hoặc khi `next` báo "trống" 5 lần liên tiếp (~4 phút: bản dựng đẩy việc từng lượt nên có khoảng trống giữa các việc, đừng dừng sớm). Chỉ ghi file trong data/scratch/queue/; KHÔNG sửa file nào khác, KHÔNG đụng data/ thật, KHÔNG in token. Cuối cùng báo ngắn bằng tiếng Việt: đã làm bao nhiêu việc, việc nào lỗi, những chỗ có thể sai.

Sau khi khởi động vòng lặp, nói ngắn với người dùng rằng đang chờ việc miễn phí token và sẽ tự làm khi họ bấm một bước AI trên Sunbee.
