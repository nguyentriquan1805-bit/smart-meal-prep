---
version: 1
slug: "src-components-mealquiz-tsx"
primary_target: "src/components/MealQuiz.tsx"
related_targets: ["src/app/quiz.css","src/lib/quiz.ts"]
---

# Khảo sát từng câu theo bộ ảnh Eatr

Yêu cầu ngày 23/11/2026: “lấy bản mới nhất xuống từ git chỉnh lại mấy bộ câu hỏi ấy sao nó không giống eatr gì hết vậy chỉnh lại hết cho tôi”. Cập nhật fast-forward từ origin/main trước sửa; giữ sửa draft/lượt và Gemini của Antigravity.

## Direction contract

THESIS: Khảo sát là một cuộc hỏi đáp từng câu, không phải form hồ sơ năm bước. Tham chiếu trực tiếp 35 ảnh Eatr do người dùng cung cấp, gồm thông tin, hình thể tự nhận xét, thói quen, sinh hoạt, kiểu ăn và sở thích.

OWN-WORLD: Chỉ trang /planner chuyển sang nền xanh nhạt #E5F1E8, chữ navy #203D50, nền thẻ trắng và xanh lá cho chọn/tiếp tục; sans Be Vietnam Pro, khung thẻ bo 20px. Đây là ngoại lệ được yêu cầu theo mẫu Eatr cho khảo sát. Các trang còn lại giữ hệ kem/olive/góc vuông hiện có. Minh họa người tạo mới, không dùng logo/artwork Eatr.

STORY: Chọn giới tính → nhóm tuổi → mục tiêu → lần lượt trả lời từng câu trong năm nhóm → xác nhận hồ sơ, lịch, số lượt sẽ dùng → đăng nhập/nạp mã vẫn giữ dữ liệu → tạo tuần từ công thức hợp lệ.

FIRST VIEWPORT: Toàn trang xanh nhạt, cột nội dung tối đa 560px nằm giữa. Đầu trang có quay lại, tên nhóm và thoát; năm mốc tiến độ có nhãn truy cập. Câu hỏi sans đậm 32–36px ở giữa, thẻ lựa chọn lớn, CTA xanh bên dưới. Mở đầu có hai thẻ nhân vật Nam/Nữ. Không có hero, sidebar, credit strip hoặc header mua hàng trong khảo sát.

FORM: seed: none (pinned). Người dùng chỉ định mẫu qua 35 ảnh và yêu cầu chỉnh lại toàn bộ để giống Eatr. Luồng code-led Operate; lời đáp tự nhận xét không được biến thành chẩn đoán hoặc cam kết ngày giảm cân. Câu nhạy cảm cho bỏ qua, số liệu cơ thể chỉ lưu dài hạn khi khách chọn.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Kiểm tra: từng câu, nhiều lựa chọn/không có loại trừ nhau, đổi đơn vị, quay lại/tải lại, đăng nhập và nạp lượt giữ dữ liệu, bàn phím, mobile 360/390px, desktop; bộ lọc phía server và mã/lượt tiếp tục hoạt động. Không vẽ ngày đạt cân nặng như ảnh tham khảo; thay bằng kế hoạch thực tế và số liệu ước tính.
