# Nghiệm thu khảo sát theo Eatr — 23/11/2026

Nguồn mã đã cập nhật fast-forward từ origin/main commit 7563039 trước sửa. Giữ adapter Gemini và phục hồi returnTo/draft từ Antigravity. Thay WeeklyPlanner bằng MealQuiz 38 màn từng câu; không sửa cửa hàng/bếp sang thế giới thị giác mới.

## Đã kiểm chứng

- Production build, TypeScript, lint qua. 16 kiểm thử đơn vị, 16 E2E qua trên next start. Kết quả máy đọc tại ../playwright-results.json.
- Khảo sát đủ 38 màn ở 1440px và 360px: 76 ảnh trong thư mục eatr. Hình giới tính/tuổi/vóc dáng được tạo riêng, không sao chép Eatr. Nền mint/navy, sans, thẻ trắng bo tròn, tiến độ năm nhóm; không còn form năm bước/sidebar của bản cũ.
- Đăng ký sau khảo sát giữ câu trả lời, tạo đủ 14bữa/7ngày miễn phí, hết lượt đổi có đường dẫn nạp; mua/nạp mã/đổi một món trừ đúng lượt.
- Khách hết free, điền tuổi32/175cm/68kg/mục tiêu65kg/ăn cá, đi nạp mã rồi trở về đúng xác nhận và tạo plan trừ một lượt. Không buộc lưu hồ sơ lâu dài.
- Đổi ft/in sangcm chính xác, reload giữ bước và số đo trong tab; nhiều đáp án “Không có” loại trừ nhau; đổi một câu từ tổng kết trở lại xác nhận. Bàn phím và focus bước mới được kiểm.
- Thời gian/kỹ năng/kiểu ăn/allergen được lọc ở server, gồm sốt/nước dùng. Số bữa điều chỉnh phân bổ năng lượng; ngủ/cảm xúc không tự giảm calo. Đáp án thói quen dùng cho ghi chú không chẩn đoán.
- Checkout hai luồng, idempotency, tồn chung, tranh lượng cuối, ảnh snapshot đơn và quyền khách/bếp vẫn qua. Fixture test thiếu hàng tự đặt/phục hồi dựa trên tồn ngày hiện tại, không phụ thuộc ngày chạy seed.
- 15 route × 4 viewport=60 lần tải: không tràn trang, một H1, font đúng, ảnh tải được. Riêng planner có thẻ bo tròn theo yêu cầu, các trang khác vẫn radius 0.

## Trạng thái AI, dữ liệu và review

Môi trường có cấu hình Gemini; lượt sửa UI này KHÔNG kiểm chứng API thật. E2E chạy với key/model tạm tắt trong tiến trình QA, không sửa .env.local và không gửi số đo/đáp án tự nhận xét đến provider. Kiểm thửmock không được tính là lần gọi AI thật. Thanh toán/giao nhận/giá/dinh dưỡng vẫn là demo. Kho ít món có thể lặp hoặc không đáp ứng Paleo; báo lỗi và giữ lượt khi không có món hợp lệ.

Review độc lập theo Impeccable ghi ở ../eatr-design-review.md. Detector nguồn báo các palette/type/radius ngoài hệ cũ; đây là ngoại lệ khảo sát do người dùng yêu cầu, được documenter nhập vào DESIGN.md và sidecar. Không tuyên bố detector browser đã qua. Kiểm tương phản cặp màu chính ở contrast-quiz.json không phải chứng nhận WCAG.
