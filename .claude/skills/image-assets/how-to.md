# Tài nguyên hình — làm tay

> Các bước làm tay (chép nguyên văn từ SKILL.md cũ). App không đọc file này.

### Kiểm hồi quy khi sửa luật lên shot

`SUNBEE_DATA_DIR=<bản sao data> npx tsx scripts/shot-plan-regression.ts <videoId> <versionId> <từ> <đến> --baseline <versionId v1>` — lên shot lại từ đầu rồi in số shot/ảnh/sprite/item/nền trơn, ảnh trên 10 giây và lỗi luật cạnh bản v1. Không sửa luật bằng cách sửa tay dữ liệu: lỗi nào cũng sửa ở luật hoặc code rồi chạy lại.

### Nhập hàng loạt ảnh thật (từ mục «Nền ảnh thật» và «Item ảnh thật»)

- **Nhập hàng loạt:** hộp "Nền ảnh thật" liệt kê mỗi nền với mã **r1, r2…** (`realBackgroundGroups`), tải danh sách `.md`/`.csv`, kéo ảnh đặt tên `r1.jpg`… (`BatchImageImport` với `codePrefix="r"`).
- **Nhập hàng loạt như ảnh ChatGPT:** hộp "Item ảnh thật" liệt kê mã **i1, i2…**, tải danh sách, kéo file đặt tên `i1.png`…, "ghép theo thứ tự"; khi nhập chạy cùng các bước của cutout ChatGPT (`keyOutBackground` phông xanh/tím, `trimToSubject`), cảnh báo nếu còn nền (sẽ hiện như ảnh có khung, `realItemOpaque`). `keyOutBackground` không tách nền trắng của ảnh chụp: PNG nên đã xoá nền sẵn.
