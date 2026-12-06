# Kiểm tra Meal Planner — 05/12/2026

Đã sửa trên mã local. Database Neon không thay đổi, theo lựa chọn của chủ bếp.

## Cập nhật lựa chọn thời gian/ngân sách

Theo yêu cầu tiếp theo: giao diện chỉ có **Dưới 30 / 45 / 60 phút**, lọc nghiêm ngặt lần lượt tối đa 29/44/59 phút. Ngân sách là năm nút **55.000 / 65.000 / 75.000 / 85.000 / 90.000 ₫ mỗi bữa**; không có ô nhập hoặc đơn vị ngày/tuần. Chọn số phần trước ngân sách; mức tiền áp dụng cho toàn bộ số phần của bữa. Tổng tối đa = số bữa được chọn × mức tiền mỗi bữa, tự tính và hiển thị.

Ràng buộc `mealBudget` được kiểm tra riêng cho từng bữa, lưu vào kế hoạch và áp dụng lại khi đổi món/báo giá. Bữa rẻ không bù cho bữa vượt trần. Các hồ sơ cũ theo ngày/tuần vẫn đọc được; khi mở khảo sát mới, khách chọn lại thời gian và mức tiền mới.

Đã đạt **89 bài kiểm thử**, kiểm tra kiểu dữ liệu, lint không có lỗi và **16 trường hợp chạy trực tiếp**: một luồng mobile từ khảo sát đến tạo kế hoạch, cộng đủ 15 tổ hợp 3 mức thời gian × 5 mức tiền qua API local. Xem `qa/planner-presets-results.json` và `qa/planner-presets-smoke.mjs`. Ma trận đầy đủ bên dưới ghi nhận lần rà trước khi đổi các nút lựa chọn này.

## Kết quả

- Ma trận: **189.680 kiểm tra, 0 lỗi**.
- 42 món và 45 nguyên liệu lấy từ bản chụp danh mục đang cấu hình; một gói đang hoạt động.
- 20.160 kiểm tra kết hợp giới tính, năm mục tiêu, bốn mức vận động, bốn mức thời gian và 1/2 phần.
- 43.008 kiểm tra cho toàn bộ 128 tập con dị ứng; 43.008 cho 128 tập con nguyên liệu không thích; 43.008 cho các cặp kết hợp hai nhóm này.
- 32.766 kiểm tra: mọi lịch không rỗng trong 14 ô trưa/tối (16.383 lịch), với cả ngân sách ngày và tuần.
- 3.008 trường hợp tạo kế hoạch ở các mức ngân sách/lịch/giới hạn khác nhau; 4.680 kiểm tra món thay thế.
- 42 kiểm tra tổng thời gian nguồn = sơ chế + nấu.
- Hồi quy: 88 bài kiểm thử; kho/bếp/database: 6; luồng HTTP và giao diện: 9.

**Phạm vi:** chạy hàm lập thực đơn thật của ứng dụng với bản chụp danh mục. Kho đủ hàng dự kiến và lịch thứ Hai–Chủ nhật được dựng riêng để thử cả tuần. AI được thay bằng kết quả mô phỏng; không gọi API AI trả phí. Các trường nhập số được thử ở giá trị biên/mức đại diện; không thể liệt kê vô hạn mọi số tiền, số đo và mọi tích chéo. Lượt kiểm tra không có tổ hợp đáp ứng được tính là từ chối đúng, không được ép thành thực đơn.

## Thay đổi đã xác minh

1. Bỏ cách tự giảm giá món cho vừa ngân sách. Tìm tổ hợp theo giá tính từ định lượng; chặn vượt tổng tuần hoặc từng ngày, cả khi AI trả kết quả vượt tiền. Không có tổ hợp thì báo rõ.
2. Lúc đổi món, làm mới báo giá và xác nhận đơn đều kiểm tra lại điều kiện và giá. Giá thay đổi trước thanh toán bị chặn, khách cần xem báo giá mới.
3. Giới hạn thời gian là trần cứng. “Dưới 15 phút” tương ứng tối đa 14 phút. Dữ liệu hiện tại là **18–30 phút** nên trường hợp này từ chối và báo món nhanh nhất cần 18 phút.
4. Dị ứng được đối chiếu cả dữ liệu nguyên liệu gia vị. Nhuyễn thể/giáp xác thuộc nhóm hải sản. Các lựa chọn không thích nhận các tên tương đương ớt cay/ớt tươi, ngò rí/rau mùi, mướp đắng/khổ qua, nội tạng/gan/lòng.
5. Bản nháp dùng dự kiến nhập; kiểm tra mua dùng thực nhập. Thiếu hàng chặn mua. Đơn mô phỏng chỉ được tạo một lần khi lặp yêu cầu và vẫn tạo giữ nguyên liệu thật trong database thử.
6. Tạo lỗi do thời gian/ngân sách không dùng mất lượt miễn phí. Tạo lại cùng mã thao tác không trừ lặp; đổi món kiểm tra phiên bản và trừ đúng một lượt.
7. Tránh làm tròn lượng chai/gói lên thành một đơn vị chứa. Bếp/khách xem g/ml nguyên; giữ và trừ kho bằng phần lẻ đúng đơn vị kho.
8. Dùng lại bộ định dạng ngày và phép chuẩn hóa chuỗi có bộ nhớ giới hạn, để mô phỏng/lập kế hoạch không lặp xử lý tên nguyên liệu quá nhiều. Giữ phân biệt dấu giữa cá/cà và bò/bơ.

## Dầu hào: chỉ cấu hình local

Chủ bếp xác nhận **1 chai = 350 ml**. Trước xác nhận, 17 món bị chặn vì thiếu quy đổi ml → chai. Sau khi áp dụng trên database thử, không còn món thiếu quy đổi trong danh mục kiểm tra. Ví dụ 12 ml dùng `12/350` chai, không làm tròn thành một chai; dị ứng nhuyễn thể và lúa mì vẫn loại món.

Quy đổi nằm ở `qa/fixtures/oyster-sauce-350ml.sql`, ngoài thư mục migration tự động. Công cụ chuẩn bị luồng chỉ chạy với database `127.0.0.1:54339`. Bảo toàn dữ liệu khối lượng/dinh dưỡng đã có và đơn vị kho. Không suy ra quy đổi gram/ml mới.

## Chạy lại

`npm test` gồm các hồi quy mới trong `tests/planner-constraints.test.ts`. Bộ mô phỏng nhận thư mục bản chụp: `node --import tsx qa/simulate-meal-planner.ts <thư-mục>`. File đầu vào là `catalog.json`; kết quả là `report.json`. Bản chụp và ảnh/log trong `.local/planner-audit-20261205` được giữ local.

Luồng trình duyệt dùng `qa/prepare-planner-flow.ts` và `qa/planner-flow-smoke.mjs`, database riêng cổng 54339 và web cổng 3002; đặt `PLANNER_AUDIT=true` để dựng vào thư mục riêng. Tắt AI và mọi cờ bỏ qua kiểm tra tồn kho khi chạy.
