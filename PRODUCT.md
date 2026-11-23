# Smart Meal-Prep

Nguồn yêu cầu: tài liệu người dùng PROMPT TRIỂN KHAI SMART MEAL-PREP. Bổ sung theo trao đổi ngày 22/11/2026: một lần tạo tuần miễn phí, mã từ cả gói lượt và đơn meal-kit; bộ ảnh khảo sát Eatr dùng để tham khảo câu hỏi.

Website B2C tiếng Việt cho khách TP.HCM mua nguyên liệu đã sơ chế để tự nấu. Hai hành trình: gói chuẩn không qua hồ sơ và thực đơn cá nhân hóa 1–7 ngày trong một tuần, mặc định 14 bữa trưa/tối. Cùng checkout, đơn, kho và phiếu sơ chế. Nhân viên bếp thao tác kho theo ngày, duyệt công thức và vận hành theo ca. Múi giờ Asia/Ho_Chi_Minh, VND.

Thành công: hai luồng đặt thật vào cơ sở dữ liệu; cộng tồn nguyên liệu chung; tạo đơn có tính idempotent; cập nhật bếp xuất hiện phía khách; lịch sử đơn giữ ảnh chụp món và giá. Mọi quyền kiểm tra tại server. Thanh toán và giao nhận mô phỏng, AI thật khi cấu hình, fallback có nhãn.

Thiết kế được người dùng chỉ định toàn bộ: giấy kem #F7F5ED, xanh olive #2F482B, Lora 600 cho headline, Be Vietnam Pro cho nội dung; tất cả góc vuông, không gradient/shadow/carousel. Hero chữ 5 cột ảnh 7 cột, hai CTA, ba bước mua. Khảo sát /planner từng câu theo mẫu Eatr; thực đơn theo dòng; checkout hai cột; khu bếp theo bảng. Giữ nguyên hướng này, không cần chọn lại ý tưởng.

Phạm vi MVP: một bếp, 8 công thức mở bán, 2 gói, 1/2 phần. Giao tại Quận 1, Quận 3, Bình Thạnh, Phú Nhuận là cấu hình demo tĩnh. Không gia hạn tự động, cổng thanh toán hay đăng nhập shipper.

Lượt sử dụng: một lần tạo tuần đầu miễn phí trên mỗi tài khoản, không làm mới theo thời gian; từ lần sau dùng lượt tạo tuần, thay một bữa dùng lượt đổi món. Mua gói lượt riêng hoặc xác nhận đơn meal-kit nhận mã thuộc tài khoản để nạp. Giá/quà hiện là cấu hình demo. Không thu tiền thật. Lượt trừ khi thao tác thành công, mã/request không cộng hoặc trừ lặp.

Cập nhật ngày 23/11/2026 theo yêu cầu “chỉnh lại hết” giống bộ ảnh Eatr: /planner là khảo sát 38 màn từng câu trong 5 nhóm. Riêng khảo sát dùng nền xanh nhạt #E5F1E8, navy #203D50, xanh lá #337C43, Be Vietnam Pro và thẻ bo 20px. Đây là ngoại lệ do người dùng yêu cầu; phần cửa hàng/bếp giữ palette kem/olive và góc vuông.

Nội dung gồm giới tính, nhóm tuổi và tuổi chính xác; mục tiêu, vóc dáng tự nhận xét, số đo và mục tiêu cân nặng; biến động cân nặng, bối cảnh và thói quen ăn; số bữa, khả năng/thời gian nấu, thang 1–5; vận động, công việc, năng lượng, ngủ/nước; kiểu ăn, dị ứng, không thích, ẩm thực và loại món; số phần/ngân sách, lịch và xác nhận. Câu về vóc dáng, trải nghiệm và cảm xúc cho phép bỏ qua. Không sao chép artwork hoặc logo Eatr, không chẩn đoán từ hình thể, không hứa ngày đạt cân nặng.

Khảo sát giữ bước/câu trả lời bằng sessionStorage theo tài khoản trong tab; draft server đăng nhập/nạp lượt vẫn kiểm chủ sở hữu và có hạn truy cập 2 giờ. Không dùng bộ nhớ trình duyệt làm ví. Lưu dài hạn toàn bộ hồ sơ chỉ khi opt-in. Plan chỉ giữ tiêu chí món, mức năng lượng và ghi chú sinh hoạt đã suy ra; không chứa số đo hoặc các câu tự nhận xét thô. AI nhận ứng viên và sở thích món/ẩm thực, không nhận dữ liệu cảm xúc, giấc ngủ hoặc số đo. Câu số bữa ảnh hưởng phân bổ năng lượng; thói quen sinh hoạt tạo ghi chú, không tự giảm calo.

Giữ sửa của Antigravity trong commit 7563039: khôi phục draft sau nạp lượt và adapter Gemini bên cạnh OpenAI. Cấu hình provider/model có sẵn không đồng nghĩa đã kiểm chứng thành công cuộc gọi thật ở lượt chỉnh UI này.
