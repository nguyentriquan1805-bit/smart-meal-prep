---
version: 1
slug: "src-components-app-tsx"
primary_target: "src/components/App.tsx"
related_targets: ["src/components/MealQuiz.tsx","src/components/Credits.tsx","src/components/Commerce.tsx","src/components/Kitchen.tsx"]
---

# Hướng triển khai giao diện Smart Meal-Prep

## Direction contract

THESIS: Khách chọn bữa và nhận nguyên liệu để tự nấu; mọi trang gắn với cùng hệ dữ liệu kho và đơn. Trang chủ phục vụ chọn gói hoặc planner; màn hình thao tác ưu tiên lịch, giá và trạng thái thật.

OWN-WORLD: Giấy kem #F7F5ED, bề mặt #FFFDF8, xanh ô-liu #2F482B; Lora cho headline khách, Be Vietnam Pro cho văn bản và bếp. Khung góc vuông, đường 1px, không shadow/gradient/carousel. Ảnh thực phẩm AI được tạo riêng, chú thích kit và thành phẩm.

STORY: Chọn bữa → nhận kit → tự nấu. Khách thấy giá/lịch trước đăng nhập, chọn 1/2 phần, đổi đúng bữa, xem tổng phí rồi xác nhận mô phỏng. Bếp đọc cùng đơn theo ca và cân theo gram.

FIRST VIEWPORT: Header 72px desktop/60px mobile. Hero desktop chữ 5 cột, ảnh 7 cột; H1 “Bữa nhà, nguyên liệu đã chuẩn bị.”, mô tả và hai CTA trước ảnh trên mobile. Planner một form 5 bước, thanh số lượt nằm trước form; plan theo dòng ngày; checkout 8:4; bếp rail trái và bảng.

FORM: seed: none (pinned). Người dùng chỉ định: “Hero chia 5 cột nội dung và 7 cột ảnh”, “Dùng Lora”, “Be Vietnam Pro”, “Bắt buộc border-radius: 0”. Đây là quyết định thực thi theo bản đặc tả, không có vòng chọn phong cách khác.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Phạm vi: 14 route gốc trong docs/brief.txt, thêm /credits theo yêu cầu mã/lượt. Trang chủ mode Persuade; planner, plan, checkout và khu bếp mode Operate. Dữ liệu demo và AI/giao nhận/thanh toán được ghi đúng trạng thái. Các giới hạn review được báo cáo trong QA_REPORT.md.

## Bổ sung khảo sát và mã/lượt

Mode Operate, kế thừa hệ màu/font/góc vuông. Planner giữ dữ liệu khi quay lại và đăng ký; bước Năng lượng giải thích BMR/TDEE, bước Mục tiêu áp dụng kiểu ăn và khả năng nấu. Tuần mặc định 7 ngày với 14 ô trưa/tối. Xác nhận nêu trước lượt sẽ dùng. Trang `/credits` có số dư, quy tắc lượt, nhập mã, gói giá demo, quà đơn meal-kit, mã và lịch sử. Hết lượt ở drawer giữ nguyên bữa và đưa khách đến nạp; không che chi phí sử dụng. Bấm mua mở xác nhận mô phỏng, bấm nạp mới cộng ví. Ảnh Eatr chỉ cung cấp bằng chứng nội dung câu hỏi, không thay thế thế giới thị giác hiện có.

Ngoại lệ /planner ngày 23/11/2026: direction contract riêng tại docs/quiz-direction.md và surface src-components-mealquiz-tsx. Người dùng yêu cầu bộ câu hỏi giống Eatr; luồng 38 màn, xanh nhạt/navy và bo tròn chỉ thuộc khảo sát. Quy tắc góc vuông/kem/serif trên tài liệu này áp dụng các trang khác.
