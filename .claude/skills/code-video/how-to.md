# Làm tay với video code

> Các việc chạy tay, trên dữ liệu thử (`data/scratch`), không bao giờ trên `data/` thật.

## Dựng thử một chương

1. Chuẩn bị thư mục thử `<trial>` có `chapter.json`: `{ "fps": 30, "scenes": [{ "plan": <ScenePlan>, "narration": "...", "take": "<file giọng>" }] }`, đường dẫn lớp trong `plan.layers[].file` tính từ `<trial>`.
2. Chạy:

   ```bash
   SUNBEE_DATA_DIR=data/scratch/<trial-data> npx tsx scripts/code-video-chapter.ts --dir <trial> --workers 2 --concurrency 3 --out film.mp4
   ```

   Mỗi cảnh được căn từ (WhisperX), render (HyperFrames, cache theo cảnh), rồi ghép với giọng và phụ đề. Chạy lại khi không đổi gì chỉ tốn phần căn từ.
3. Xem ảnh tĩnh ở các khoá máy (lúc máy dừng) và lúc chữ vào: biển giữ trọn, chữ không đè thứ đã vẽ, máy về nhà trước cú cắt.

## Đo giới hạn zoom

Khi đổi phong cách mặc định hay cỡ tấm vẽ: lấy `full.png` của một thế giới, phóng tấm vẽ lên theo zoom 1,0 / 1,2 / 1,35 / 1,5 / 1,8 (máy nhìn vào mặt một nhân vật), đo độ dốc nét viền (phân vị 98 của độ lớn Sobel) so với 1,0. Zoom tối đa = mức cao nhất còn ≥ 60%; ghi vào `CAMERA_ZOOM_MAX` (`shared/code-video.ts`), dòng ghi đè ở `rules.md` §2 và bảng ở `notes.md`.

## Thử một phong cách mới

`scripts/code-video-style-trial.ts` (dữ liệu thử + hàng đợi AI): vẽ nhân vật và một thế giới bằng phong cách đó, báo thời gian, lớp, hộp, chữ đã viết. Bật phong cách (`enabled` trong `shared/code-styles.ts`) chỉ sau khi người dùng xem và đồng ý.
