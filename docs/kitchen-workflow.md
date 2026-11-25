# Luồng bếp hiện hành — 25/11/2026

## Lịch dự kiến và thực nhập

1. Vào **Nguyên liệu**, chọn tuần bắt đầu thứ Hai. **Tải dự kiến tuần → Tải mẫu Excel** nhận mẫu bốn cột cùng danh mục hiện tại. Điền Thực phẩm, Ngày nhập, Đơn vị, Số lượng; ngày mọi dòng thuộc tuần đã chọn.
2. Xem trước lỗi và định lượng quy đổi. Lưu sẽ **thay thế dự kiến cả tuần**, cộng các dòng trùng nguyên liệu/ngày, không thay đổi thực nhập. File đang dùng không nhập lặp; sau sửa hoặc xóa có thể tải lại.
3. Dự kiến tuần tự tạo **phiếu nhập đề xuất cho từng ngày**. Đến ngày nhận hàng, bếp bấm **Xác nhận nhập theo dự kiến** để nhận nguyên danh sách và số lượng đã chuẩn bị; không cần gõ lại. **Thêm/bớt trước khi nhập** là tùy chọn. Sau xác nhận vẫn có **Thêm/bớt nguyên liệu** để bổ sung, bỏ hoặc sửa tổng lượng. Chỉ xác nhận của bếp mới tạo thực nhập; không tự nhập khi sang ngày mới. Ngày tương lai có sẵn phiếu để xem và chờ đến ngày xác nhận. Giữ dự kiến gốc để đối chiếu; ngày đã xác nhận dùng thực nhập cho nháp/bán, không bù nguyên liệu thiếu từ dự kiến. Phiếu cũ và giảm dưới lượng đã xuất/giữ đơn đều bị chặn; sửa thực nhập yêu cầu duyệt lại menu liên quan.
4. Chọn cách lưu khi thêm tên nguyên liệu: **Dùng đúng ngày** cho thực phẩm tươi; **Dùng dần** cho gia vị/hàng khô. Dùng dần chuyển số dư, không dùng hàng chưa đến ngày nhận. Không đổi cách lưu khi còn tồn hoặc đang giữ cho đơn.
5. Bảng ngày hiện dự kiến, thực nhận, đã xuất và số còn khả dụng sau giữ cho đơn. Mobile hiện từng nguyên liệu cùng số liệu bên dưới. Có lịch sử và **Xuất dùng / hao hụt** cho sử dụng ngoài đơn.

## Menu nháp và duyệt từng ngày

Soạn **một tuần, 14 bữa trưa/tối, ba món nội bộ mỗi bữa** theo dự kiến đúng ngày cộng tồn dùng dần. Các phương án thay thế cho một bữa: tính lượng lớn nhất mỗi nguyên liệu trong ba món, rồi cộng giữa các bữa. Không lấy thực phẩm tươi ngày khác, không đếm lại gia vị mỗi ngày.

Mở từng công thức, kiểm tra đủ nguyên liệu/định lượng và hướng dẫn, xác nhận hai mục rồi duyệt. Chọn ngày công bố, xác nhận người duyệt rồi **Duyệt & công bố ngày**. Server kiểm lại đủ sáu công thức, ràng buộc, lịch và **thực nhập** trong giao dịch. Dự kiến không mở bán được. Gói ngày có hai bữa; khách thấy một món đề xuất, bấm đổi mới thấy hai món thay thế hợp lệ.

Catalog, planner và checkout cùng kiểm tra dấu duyệt/công bố ngày. Món gắn ngày không được đổi sang ngày giao khác. Menu chưa công bố không ra khách dù món bị gắn SELLING sớm. Migration 012 yêu cầu công bố lại menu cũ theo thực nhập ngày, giữ lịch sử đơn. Seed không tự ký duyệt.

## Giữ và trừ nguyên liệu

Xác nhận đơn khóa giao dịch kho và giữ thực nhập. Hai hành trình mua dùng chung kiểm tra. Chuyển sang **Đã đóng gói** xuất một lần: hàng ngày dùng đúng ngày, gia vị lấy tồn cũ trước. Lặp thao tác không trừ hai lần. Dọn đơn demo chỉ giải phóng phần đang giữ, không hoàn phần đã xuất.

## Xóa theo lựa chọn

**Xóa nguyên liệu…** chọn dự kiến, tồn thực tế còn lại, cả hai hoặc gồm danh mục; phạm vi ngày/tuần/toàn bộ. Phải xem số dòng và nhập XÓA. Kho thay đổi phải xem lại. Chặn xóa tồn đang giữ cho đơn; xóa tồn thu hồi công bố từ ngày liên quan. Danh mục áp dụng toàn bộ, ẩn mềm tên nguyên liệu, giữ công thức/snapshot đơn. Ghi tài khoản/thời điểm thao tác. Kiểm thử xóa dùng bảng tạm cô lập, không dùng kho của người dùng.

## Nguồn trực tiếp và món đầu bếp ưu tiên

Mỗi lần bấm **AI tìm món & xếp menu tuần**, server tìm nhóm đạm có kho trước (heo/bò/gà/cá/hải sản/đạm thực vật), thêm truy vấn bún bò/phở và ưu tiên công thức dùng rau đang có. Tối đa 24 trang công thức được đọc qua HTTP có giới hạn kích thước/timeout, chỉ host Món Ngon Mỗi Ngày và redirect cùng host được chấp nhận. Không lưu HTML, thư viện nguồn hoặc cache vào database/local; migration 009 đã bỏ bảng cache tạo ở migration 008. Bản xem trước nằm trong phiên trình duyệt; token 30 phút gắn tài khoản bếp, không dùng lại được sau restart.

Tab **Công thức từ nguồn** cho tìm theo kho hoặc dán link, xem nguồn gốc/số người/nguyên liệu đầy đủ. Chỉ tên và đơn vị rõ ràng được tự khớp. Muỗng/củ/gói hoặc thành phần chưa có trong kho phải được bếp quy đổi/xác nhận; không tự thay rau, bỏ gia vị hoặc bịa lượng. Bếp nhập giá, dụng cụ và viết/kiểm tra hướng dẫn trước khi lưu công thức nháp, rồi duyệt qua hai xác nhận như thường. Giữ link và định lượng gốc trong công thức đã lưu để đối chiếu; dùng trích đoạn hướng dẫn ngắn, không mirror ảnh hay toàn bộ trang nguồn.

Trong form menu có **Món bếp muốn phục vụ**: thêm công thức tự làm, duyệt rồi chọn từng bữa. Món bếp chọn được khóa thành đề xuất đầu tiên, AI bổ sung hai lựa chọn khác. Ô để trống dùng AI như bình thường. Món bếp vẫn bị kiểm tra kho, dị ứng, giá/kcal/thời gian. Hồ sơ khách tiếp tục lọc thời gian chuẩn bị+nấu đối với cả đề xuất và món thay thế; không tự xem phở ninh lâu là món nhanh khi chưa có bước sơ chế và xác nhận của bếp.

AI chỉ xếp hạng những công thức có dữ liệu hợp lệ; server dùng tìm kiếm tổ hợp có giới hạn (12 trạng thái tốt, tối đa 24 ứng viên), xem kho cả 14 bữa và ưu tiên đa dạng món/đạm/cách nấu. Đây không phải lời hứa tìm tối ưu toàn cục. UI hiện số món đề xuất khác nhau và cảnh báo nếu dưới 7; nếu thiếu ba món hợp lệ thì đưa nguồn về màn bếp xác nhận, không tạo menu thành công giả. Cơ chế miễn phí/lượt cá nhân hóa không đổi.
