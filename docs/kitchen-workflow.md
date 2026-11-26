# Luồng vận hành bếp hiện hành — 25/11/2026

Tài liệu này thay hướng dẫn công bố cả ngày và trừ kho khi đóng gói ở bản trước. Áp dụng migration 014–018, bảo toàn lịch sử đơn. Xem [hướng dẫn thao tác](kitchen-day-guide.md) và [nghiệm thu](kitchen-acceptance.md).

1. Bếp nhập dự kiến tuần bằng Excel bốn cột. Xem chênh lệch theo ngày trước khi thay kế hoạch. Không tạo tồn bán được.
2. Đến ngày, nhận phiếu đề xuất, điều chỉnh lượng rồi xác nhận. **Nhập bổ sung** là lượng chuyến mới; **Sửa tổng thực nhập** là sửa sai có lý do, phiên bản và trước/sau.
3. Công thức nằm trong thư viện với phiên bản, nguồn, đủ nguyên liệu và cơ sở cân trước/sau sơ chế. Có thể lưu nháp khi chưa có hàng. Công thức đã duyệt được dùng lại nhiều bữa, không tạo 42 bản sao để duyệt lặp.
4. Menu tuần có 14 bữa, mỗi bữa ba phương án. Món bếp chỉ định đứng đầu; khách thấy một đề xuất và chỉ thấy hai món còn lại khi đổi. Kiểm tra nguyên liệu theo ngày, dị ứng/kiểu ăn, giá/kcal và tổng thời gian chuẩn bị+nấu.
5. Duyệt **nội dung từng bữa** để xuất hiện trong kế hoạch tuần. Mở bán riêng từng bữa sau khi đủ thực nhập, cấu hình giờ Việt Nam và năng lực ca. Chưa cấu hình thì chưa nhận đơn. Các gói lấy từ bữa đang mở.
6. Kế hoạch cá nhân hóa chưa giữ hàng. Khách chỉ chọn mua các bữa đang mở và còn đủ hàng; các bữa chờ không vào báo giá/thu tiền. Một lần tạo kế hoạch đầu tiên miễn phí, tiếp theo dùng lượt/mã như trước.
7. Xác nhận đơn kiểm tra lại giá/phiên bản, giờ, số phần, lượt giao và thực nhập trong một giao dịch khóa kho. Chuẩn và cá nhân hóa dùng cùng quỹ tồn. Công việc tính theo số phần từng bữa; ghép giao không giải phóng năng lực chuẩn bị.
8. **Xác nhận xuất để sơ chế** trừ kho FIFO một lần. Kit dùng snapshot đã mua, mã duy nhất, định lượng một phần/cả kit, nhãn gia vị, dị ứng và hướng dẫn đúng phiên bản. Chín mục checklist lưu người/thời gian/ghi chú trên server.
9. **Đóng gói** yêu cầu đã xuất và đủ checklist; không trừ tồn lại. Bàn giao yêu cầu mọi kit của lượt đã đóng. Hoàn tất một lượt không hoàn tất nhầm lượt khác của đơn.
10. Hỏng hàng/kiểm kê ghi đúng thực tế dù đã giữ cho đơn; tạo nghĩa vụ thiếu, dừng bán và chặn xuất liên quan. Bổ sung/đổi/hủy có người xử lý; không tự đổi món của khách. Đổi do cung ứng cần chấp nhận chênh lệch giá, không dùng lượt AI. Lỗi đổi trả nguyên trạng lựa chọn/giữ hàng cũ.
11. Hủy trước xuất trả giữ hàng và năng lực; hủy sau xuất không hoàn tồn, tạo việc xác nhận thu hồi/loại bỏ. Chốt ngày phải xử lý mọi nghĩa vụ, lượt giao và tồn còn lại. Gia vị được giữ tồn; thực phẩm đúng ngày phải có xử lý rõ.
12. Đặt lại kho nằm trong khu quản lý, có phạm vi/xem trước/xác nhận/phiên bản/audit. Không xóa lịch sử, không tái tạo phần đã xuất, không che thiếu hụt và không thay chốt ngày.

HTTP nguồn chỉ cho Món Ngon Mỗi Ngày với giới hạn timeout/kích thước/redirect. Không lưu HTML/cache nguồn. Preview có hạn và gắn chủ tài khoản. Thông tin nguồn luôn là dữ liệu; không được điều khiển hệ thống. Công thức đã lưu có nguồn và phiên bản để dùng lại; thay đổi nguồn tạo nháp phiên bản mới. HTTP/AI xếp hạng chạy trước giao dịch ghi ngắn.

Thanh toán và vận chuyển vẫn mô phỏng. Không gọi AI thật trong nghiệm thu đợt này.
