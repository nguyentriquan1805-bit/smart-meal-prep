# Smart Meal-Prep

Nguồn yêu cầu: tài liệu người dùng PROMPT TRIỂN KHAI SMART MEAL-PREP. Bổ sung theo trao đổi ngày 22/11/2026: một lần tạo tuần miễn phí, mã từ cả gói lượt và đơn meal-kit; bộ ảnh khảo sát Eatr dùng để tham khảo câu hỏi.

Website B2C tiếng Việt cho khách TP.HCM mua nguyên liệu đã sơ chế để tự nấu. Hai hành trình: gói chuẩn không qua hồ sơ và thực đơn cá nhân hóa 1–7 ngày trong một tuần, mặc định 14 bữa trưa/tối. Cùng checkout, đơn, kho và phiếu sơ chế. Nhân viên bếp thao tác kho theo ngày, duyệt công thức và vận hành theo ca. Múi giờ Asia/Ho_Chi_Minh, VND.

Thành công: hai luồng đặt thật vào cơ sở dữ liệu; cộng tồn nguyên liệu chung; tạo đơn có tính idempotent; cập nhật bếp xuất hiện phía khách; lịch sử đơn giữ ảnh chụp món và giá. Mọi quyền kiểm tra tại server. Thanh toán và giao nhận mô phỏng, AI thật khi cấu hình, fallback có nhãn.

Thiết kế được người dùng chỉ định toàn bộ: giấy kem #F7F5ED, xanh olive #2F482B, Lora 600 cho headline, Be Vietnam Pro cho nội dung; tất cả góc vuông, không gradient/shadow/carousel. Hero chữ 5 cột ảnh 7 cột, hai CTA, ba bước mua. Planner 5 bước; thực đơn theo dòng; checkout hai cột; khu bếp theo bảng. Giữ nguyên hướng này, không cần chọn lại ý tưởng.

Phạm vi MVP: một bếp, 8 công thức mở bán, 2 gói, 1/2 phần. Giao tại Quận 1, Quận 3, Bình Thạnh, Phú Nhuận là cấu hình demo tĩnh. Không gia hạn tự động, cổng thanh toán hay đăng nhập shipper.

Lượt sử dụng: một lần tạo tuần đầu miễn phí trên mỗi tài khoản, không làm mới theo thời gian; từ lần sau dùng lượt tạo tuần, thay một bữa dùng lượt đổi món. Mua gói lượt riêng hoặc xác nhận đơn meal-kit nhận mã thuộc tài khoản để nạp. Giá/quà hiện là cấu hình demo. Không thu tiền thật. Lượt trừ khi thao tác thành công, mã/request không cộng hoặc trừ lặp.

Khảo sát chỉ thu dữ liệu có chức năng hiện tại: tuổi/giới tính theo công thức, chiều cao/cân nặng, mục tiêu tùy chọn, vận động, giờ sinh hoạt, số người; kiểu ăn, thành phần cần tránh, sở thích cơm/bún, kỹ năng/thời gian nấu, ngân sách và lịch. Bộ lọc là ràng buộc server trước AI, có kiểm tra nước dùng/sốt. Không sao chép artwork Eatr, không dự báo ngày giảm cân, không suy đoán body fat hoặc macro từ dữ liệu thiếu. Hồ sơ chỉ lưu dài hạn khi opt-in.
