<!--
Sunbee's additions to the drawing skill's 卡通手绘 (cartoon) style — PEOPLE, which the skill's cartoon style does not
draw (it has faced objects with rubber-hose gloved arms only). The skill's own text comes from upstream
(data/code-video/style-guides, overwritten by scripts/setup-code-video.ts); these lines live here so a re-setup keeps
them. `stylePackage("cartoon")` lays each `## ` part right after the skill's part of the same name. Learned 11/12/2026
on V4 (wedding scene), the people look approved by the user that day.
-->

## 一、流程（Sunbee 补充·人物）

Cảnh có người thì quy trình trên thêm các bước này, không bỏ bước nào:

1. **Lên bố cục có người**: trước khi vẽ, ghi ra mỗi người đứng ở đâu (chân chạm đất ở y nào), cao bao nhiêu mét thật (người lớn ~1.6–1.7 m, trẻ em theo tuổi) và cỡ ấy suy từ phối cảnh của nền: đường chân trời, tầm mắt máy (mét), chỗ chân chạm đất → số px một mét ở đó. Đồ vật quanh người (cửa ~2 m, bàn ~0.75 m, bậc ~0.15–0.2 m, ghế ~0.45 m) cũng đo bằng cùng phép ấy, để người và đồ cùng một thước.
2. **Chép mẫu gần nhất**: người vẽ bằng `sunbee_people` — mẫu gần nhất là một nhân vật trong `P.CHARACTERS` cùng dáng người / trang phục; dáng riêng của shot (tay với, nhìn ai, cầm gì, cúi chào) là tham số hành động của `P.figure(..., **act)`, không vẽ tay hay mặt riêng. Bộ dựng thiếu thứ cảnh cần (ngồi, nghiêng, quay lưng, cận mặt, kiểu tóc / trang phục mới) thì viết thêm vào module theo cách các hàm sẵn có được viết, rồi mới vẽ cảnh.
3. **Render rồi tự xem người ở cỡ 100%** (cắt riêng từng người, không chỉ nhìn cả tranh): viền liền ở cổ, vai, khuỷu tay, cổ tay; đếm ngón và xem đúng tay trái/phải; chân chạm đất có bóng; người so với cửa/bàn/bậc có đúng cỡ không; và đọc hình như người xem lần đầu — bóng dáng có đọc ra đúng là cái nó là (vai, bàn tay, điện thoại) không, hay đọc thành một cục, một vật khác.
4. Mỗi vòng sửa giữ bản cũ (`_v1`, `_v2`…) như quy trình trên; sửa đúng chỗ đã ghi, 2–4 vòng.

## 三、毛病清单（Sunbee 补充·人物）

**卡通手绘·人物（Sunbee）**：
- **Mất viền ở khuỷu tay / đỉnh vai**: tô da của phần sau che mất nét của phần trước. Cánh tay vẽ hai đoạn (tay trên, cẳng tay); chỗ nối chỉ che phần *trong lòng* nét (mask đã co lại), đỉnh vai chỉ che phần nằm trong thân — viền ngoài không bao giờ bị che.
- **Người khổng lồ / tí hon**: cỡ người đặt bằng mắt, không theo phối cảnh của nền. Tính số px một mét tại chỗ chân chạm đất (đường chân trời + tầm mắt máy), người cao theo mét thật; đặt cạnh cửa/bàn/bậc để kiểm.
- **Người lơ lửng**: không có bóng tiếp xúc dưới chân, hoặc chân không nằm trên mặt sàn / mặt sân khấu của chỗ đứng.
- **Bàn tay ngược**: tay trái vẽ thành tay phải (ngón cái sai phía). Khi cầm điện thoại nhìn qua vai: tay trái → các ngón ôm mép trái máy, ngón cái từ dưới bên phải; xác định tay nào trước khi vẽ.
- **Vai thành một cục**: cận qua vai vẽ bằng một hình bầu dục trơn thì không đọc ra là vai. Cần đường vai dốc xuống cổ, cổ áo / viền áo, một chi tiết của trang phục (ren, đường may, dây áo) và tóc rủ đúng phía.
- **Tự vẽ người bằng `c.arm` / `c.face` / hình tròn**: ra người kiểu đồ vật có mặt, khác hẳn người đã duyệt. Luôn dùng `sunbee_people`; thiếu gì thì thêm vào module.
- **Hai người đứng sát**: như mục 卡通手绘 ở trên — chỉ vẽ tay phía ngoài, tay phía trong khuất sau người kia.
- **Bộ dựng chưa có**: dáng ngồi (chân gập), nhìn nghiêng hẳn, quay lưng, cận mặt — đừng chắp bằng hình rời; viết thêm vào module rồi vẽ.

## 作画要点（Sunbee 补充·人物）

- **卡通手绘·人物（Sunbee）**：người vẽ bằng `sunbee_people` (dáng, nét, mặt, bàn tay người dùng đã duyệt) · cỡ người theo mét thật trên phối cảnh của nền · chân chạm đất kèm bóng · tay chân vẽ trước thân, khuỷu và vai không bao giờ mất viền · dáng của shot là tham số hành động, không vẽ chắp · xem từng người ở cỡ 100% trước khi giao.
