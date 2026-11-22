# Review độc lập phần mở rộng

Disposition: **fix** — một lỗi P2 còn mở, bàn giao cho Antigravity theo yêu cầu chuyển công cụ của người dùng. Không coi verdict này là ship toàn bộ phần mở rộng.

## Persistence

Back/Next giữ dữ liệu trong form; khách vãng lai gửi cuối luồng lưu draft để đăng nhập. Luồng đi nạp khi hết lượt tạo tuần còn thiếu khôi phục form.

## Fidelity

Reviewer độc lập đã xem 13 ảnh desktop/mobile được cung cấp. Nền kem/olive, Lora/Be Vietnam Pro, góc vuông và bề mặt phẳng nhất quán; không thấy tràn ngang hoặc nội dung không đọc được trọng yếu ở 360/1440px. Không có comp được duyệt bổ sung.

## Truth/states

UI giải thích lần đầu miễn phí, hai loại lượt, trừ khi lưu thành công, mã gắn tài khoản dùng một lần và thanh toán mô phỏng. Ảnh nạp thành công và hết lượt đổi phù hợp source. Review chỉ dựa trên mã và ảnh; không có browser pass của reviewer hoặc URL detector pass.

## Material findings

P2: `WeeklyPlanner.tsx` ở bước xác nhận hết quota trỏ thẳng `/credits` mà chưa lưu câu trả lời/lịch/bước. Draft hiện chỉ lưu khi khách vãng lai submit. Nút tạo tuần của `Credits.tsx` trỏ `/planner` không có input, làm tải mặc định hoặc hồ sơ cũ. Cần draft tạm và URL trở về, không buộc opt-in hồ sơ lâu dài. Đã ghi thành nhiệm vụ đầu tiên trong `ANTIGRAVITY_HANDOFF.txt`; bộ E2E hiện chưa bao phủ hành trình hồi phục này.

## Keep

Giữ hệ thị giác hiện tại, lịch bảy ngày, thanh số dư, thông tin lượt trước tạo, và bước nhận mã/nạp mã tách riêng.
