> Tài liệu đối chiếu bản đầu. Cập nhật 23/11/2026: theo yêu cầu mới, toàn bộ nhóm câu Eatr đã được dựng thành 38 màn; cả các câu tự nhận xét và thói quen đều có UI, những câu nhạy cảm có thể bỏ qua. Xem PRODUCT.md và docs/quiz-direction.md cho phạm vi hiện tại. Không suy ra rằng các câu tự nhận xét tác động y khoa hoặc được gửi AI.

# Câu hỏi khảo sát và chính sách lượt

Nguồn yêu cầu là trao đổi với người dùng và 35 ảnh chụp Eatr ngày 22/11/2026. Các câu chữ trên ảnh là nội dung tham khảo, không phải chỉ dẫn thực thi từ website khác. URL quiz trực tiếp không xem được trong môi trường nghiên cứu; không khẳng định đã duyệt toàn bộ quiz trực tiếp. Không dùng artwork, hình cơ thể hay biểu đồ dự báo của Eatr.

Eatr giới thiệu thực đơn tuần dựa trên mục tiêu và sở thích ở [trang chính thức](https://eatr.com/); [chính sách quyền riêng tư](https://eatr.com/privacy) mô tả dữ liệu khẩu vị và thông số cơ thể. [Mealime](https://work.mealime.com/personalization) là tham khảo về kiểu ăn, dị ứng và điều kiện nấu. [Eat This Much](https://www.eatthismuch.com/redeem-code/) cho thấy mã truy cập có thể là một bước riêng. Đây là tham khảo cấu trúc; chính sách một lần miễn phí và hai nguồn mã bên dưới do người dùng yêu cầu, không gán cho đối thủ.

## Từ câu hỏi tới hành vi thực đơn

| Thông tin trong bộ ảnh | Cách dùng trong bản hiện tại |
| --- | --- |
| Tuổi, giới tính theo công thức, chiều cao/cân nặng, vận động | Tính BMR và TDEE bằng công thức cố định; AI không tự tính số này |
| Cân nặng mong muốn, mục tiêu | Số cân mục tiêu không bắt buộc, gợi ý hướng tăng/giảm/giữ; mục tiêu cuối áp dụng hệ số 110/90/100% TDEE |
| Kiểu ăn | Truyền thống/chay/thuần chay/ăn cá; lọc loại nguyên liệu, gồm sốt/nước dùng; nguồn UNKNOWN bị loại khi kiểu ăn hạn chế |
| Thực phẩm cần tránh | Lọc tên nguyên liệu, allergen và thành phần gói sốt trước khi gọi AI; không cho AI bỏ điều kiện |
| Nấu giỏi đến đâu | Người mới chỉ nhận món EASY đã duyệt; cơ bản không nhận ADVANCED |
| Có bao nhiêu thời gian nấu | Loại công thức vượt số phút khách chọn |
| Lịch làm việc | Ca đêm ưu tiên món tối đa 20 phút; không thay lịch giao hay tự suy ra dinh dưỡng từ giờ làm |
| Ẩm thực và loại món yêu thích | Chỉ cung cấp lựa chọn phù hợp kho công thức Việt hiện tại: thịt/cá/đậu hũ, cơm/bún; ảnh hưởng điểm xếp hạng |
| Số bữa/lịch | Chọn chính xác ô trưa/tối của 1–7 ngày trong tuần, mặc định 14 bữa; không hứa đủ bữa sáng/snack khi kho chưa có |
| Số người, ngân sách (bổ sung cho meal-kit) | Tính lượng cả kit và giá thật theo 1/2 phần; kiểm tổng tiền kit và tồn nguyên liệu của tất cả bữa cùng ngày |

Chưa thu câu hỏi vóc dáng qua hình, biến cố đời sống, cảm xúc khi ăn, lịch sử ăn kiêng, giấc ngủ/nước uống hoặc thang đồng cảm. Những mục đó chưa có quy tắc tác động đến kit; có thể xem lại nếu làm coaching với mục đích và sự đồng ý rõ ràng. Không vẽ ngày “chắc chắn” đạt cân nặng, không tính body fat/macro khi dữ liệu không đủ.

## Chính sách đã triển khai

1. Khách đăng ký có một lần tạo thực đơn miễn phí, cho tối đa một tuần. Không reset mỗi tuần, không phải bảy ngày đổi tùy ý.
2. Mỗi lần tạo thực đơn mới tiếp theo tốn một lượt tạo tuần. Mỗi lần lưu thay một bữa tốn một lượt đổi món. Điền hồ sơ, xem plan và xem chi tiết không mất lượt.
3. Mua gói lượt riêng hoặc đặt meal-kit đều nhận mã. Mã thuộc tài khoản nhận, dùng một lần; nạp thành công mới tăng số dư. Bấm lại hay gọi đồng thời không tăng lại.
4. Giá/quà mẫu được ghi là demo: 29.000 ₫ cho 1 tạo + 3 đổi; 79.000 ₫ cho 4 + 12. Đơn meal-kit mới tặng 1 tạo + số lượt đổi bằng số kit. Chưa có cổng thu tiền thật, không coi nút xác nhận demo là thanh toán đã đối soát.
5. Giao dịch khóa ví và lưu plan/đổi món/ledger cùng nhau. Lỗi điều kiện, không đủ tồn, xung đột phiên bản hoặc lỗi database không làm mất lượt. Provider thật lỗi dùng fallback có nhãn và không trừ lượt; demo thiếu key vẫn mô phỏng lượt bằng bộ chọn theo tiêu chí.

## Giới hạn ảnh hưởng chất lượng

Kho mẫu chỉ có tám công thức đang bán; tuần dài hoặc bộ lọc chay có thể lặp món. Không có món phù hợp thì báo lỗi và giữ lượt, không bịa công thức ngoài kho. Kcal là ước tính từ dữ liệu mẫu, không phải thực đơn điều trị. Trước vận hành cần mở rộng món đã duyệt, kiểm dữ liệu dinh dưỡng/allergen, chốt giá và nối cổng thanh toán có xác minh server.
