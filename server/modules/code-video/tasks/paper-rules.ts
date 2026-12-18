/**
 * The order of rules every paper-film task works by (the user, 15/12/2026: "luật skill trong này sẽ ưu tiên hơn nếu
 * dùng luật nhà"). Part of each prompt's default, stated once.
 */
export const SKILL_FIRST =
  "THỨ TỰ LUẬT: skill `papercraft` là luật CAO NHẤT cho mọi việc về hình, giấy, ánh sáng, ống kính, máy quay, chuyển động và quy trình. " +
  "Luật nhà Sunbee (ghi trong hướng dẫn này) chỉ áp dụng ở chỗ skill không nói; hai bên lệch nhau thì làm theo skill. " +
  "Riêng ÂM THANH: phần âm của skill đã bỏ — giọng đọc, hiệu ứng, âm nền, nhạc là của Sunbee, ghép sau khi quay; cảnh không tạo âm.";

/**
 * The user's rule for films that sell something for the skin (acne, skincare, cosmetics), 18/12/2026: the viewer must
 * see the skin big, and the skin is a flat printed plane, never a heap of square blocks. Asked in the storyboard task and
 * written into the spec's LOCKED line, so every scene's program is given it.
 */
export const SKIN_FILM_RULE =
  "VIDEO VỀ DA (mụn, chăm sóc da, mỹ phẩm) — quyết định của người dùng, ghi nguyên văn vào dòng LOCKED của spec: " +
  "(1) các shot ĐẦU (hook, nêu vấn đề) chủ yếu là CẬN MẶT/CẬN DA (má, mũi, trán, nốt mụn to gần đầy khung), KHÔNG quay cả người đứng trong phòng; toàn cảnh chỉ dùng tối đa một shot ngắn nếu thật cần. " +
  "(2) Nền của các shot da là MỘT MẶT PHẲNG liền mô phỏng da: một tấm giấy in màu da, có chấm lỗ chân lông và gợn nhẹ, trải kín khung (mép khung cắt), không lát gạch, không ô vuông, không khối hộp, không tường gạch; đồ vật (nốt mụn, gel, tay) là mảnh giấy đặt/dựng TRÊN mặt phẳng da đó. " +
  "(3) Mô hình da cắt ngang là các lớp giấy mỏng cong lượn nối liền (biểu bì, lớp sừng, nang lông), KHÔNG xếp từ những khối vuông chồng nhau. " +
  "Phần còn lại của skill giữ nguyên.";
