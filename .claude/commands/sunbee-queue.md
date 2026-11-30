---
description: Answer the AI requests Sunbee has queued (AI source "desktop") in this session instead of the API
---

Xử lý hàng đợi AI của Sunbee bằng MCP server `sunbee` (nếu phiên này chưa có công cụ `sunbee_*` thì dùng `npx tsx scripts/sunbee-queue-cli.ts`, hoặc chạy `/sunbee-workers` để có worker nền):

1. Gọi `sunbee_ai_next_task`. Việc nào cũng ghi model và mức suy nghĩ Sunbee đặt cho chức năng đó (Opus cho viết kịch bản/chia cảnh/lập kế hoạch dựng, Sonnet cho phần còn lại); nếu phiên này chạy bằng model khác thì truyền `model: "opus"` hoặc `"sonnet"` để chỉ nhận việc đúng tầng của mình. Hàng đợi trống thì dừng.
2. Đọc HẾT phần HƯỚNG DẪN (system) ở MỌI việc, kể cả việc cùng loại vừa làm, rồi làm đúng việc được giao theo HƯỚNG DẪN và NỘI DUNG, nhìn cả ảnh đính kèm. Không thêm lời dẫn ngoài kết quả.
3. Nộp bằng `sunbee_ai_submit` (`id`, `result`, `model`). Việc JSON thì `result` là JSON thuần đúng schema; nếu tool báo "sai dạng" hoặc "chưa nhận được" (câu trả lời thiếu hay trái hướng dẫn), đọc lại HƯỚNG DẪN, sửa theo thông báo rồi nộp lại.
4. Không làm được thì gọi `sunbee_ai_fail` kèm lý do, đừng bỏ lửng.
5. Quay lại bước 1 cho đến khi hàng đợi trống.

Không tự chọn hay đọc skill để thay phần hướng dẫn đã có trong việc; chỉ tra `sunbee_read_skill` khi cần làm rõ một chi tiết.
