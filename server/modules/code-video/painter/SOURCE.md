# Nguồn của bộ họa sĩ

Bản chép nguyên `lib/` của [cloveric/claude-drawing-skill](https://github.com/cloveric/claude-drawing-skill) (MIT, xem `LICENSE`), commit `6af36dc717b63d6ddafb54d2eaa120cacd99ab4d`.

- Không sửa các file chép về: Sunbee thêm `sunbee_fonts.py` (phông đủ dấu tiếng Việt), `sunbee_pixel_font.py` (phông 5×7 ô đủ dấu cho `pixelart`, cài đè `PixelArt.text`) và `layers.py` (tách lớp bằng hiệu ảnh), và gọi họa sĩ qua `../paint.ts`.
- Cập nhật: chép lại `lib/` của commit mới, đổi commit ở đây và `PAINTER_COMMIT` trong `scripts/setup-code-video.ts`.
- Ảnh minh hoạ phong cách cho ô chọn (`docs/GIFS.md`, `docs/GALLERY.md`) lấy ở cùng commit, vào `data/code-video/style-previews/`.
