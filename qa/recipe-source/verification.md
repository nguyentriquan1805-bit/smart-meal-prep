# Nguồn trực tiếp và món bếp ưu tiên — 23/11/2026

- HTTP thật: tìm `gà` đọc được 8 công thức, không warning (`search-evidence.json`). Đọc lại Lẩu Gà sau bỏ cache xác nhận 4 người, tổng 20 phút, 18 dòng nguyên liệu kể cả gia vị, 3 đoạn hướng dẫn (`http-evidence.json`). Chỉ 1/18 dòng khớp tự động kho demo; còn lại cần bếp xác nhận hoặc bổ sung nguyên liệu. Không tự thay/bỏ để tạo menu thành công giả.
- Migration 009 bỏ bảng cache nguồn của bản thử 008. Tìm/đọc không ghi HTML, thư viện hoặc cache vào DB/filesystem; xem trước giữ trong trình duyệt với token ký gắn tài khoản 30 phút, reload/restart cần đọc lại. Chỉ công thức bếp chủ động lưu, menu và snapshot đơn được lưu theo nghiệp vụ.
- Tìm nhóm đạm trước, thêm bún bò/phở, chia nguồn giữa các nhóm và ưu tiên rau có sẵn. Chỉ nhận host Món Ngon Mỗi Ngày/redirect cùng host; tối đa 1,5 MB/trang, timeout 10 giây/lượt và 24 công thức.
- Khớp tên/đơn vị rõ ràng, không đoán gram từ muỗng/củ hoặc bỏ gia vị. Chia lượng gốc theo số người, làm tròn lên bước cân và hiện lượng mỗi phần. Giá bán do bếp nhập. Giữ link nguồn, chỉ trích đoạn hướng dẫn ngắn; bếp viết/kiểm tra hướng dẫn của mình.
- AI xếp hạng ID; server thử nhiều tổ hợp cả tuần, giảm lặp món/đạm/cách nấu. Tìm kiếm có giới hạn, không cam kết tối ưu toàn cục. UI hiện số món khác nhau và cảnh báo mức lặp.
- Món bếp chọn theo bữa được giữ ở đề xuất đầu tiên, AI bổ sung hai món sau; để trống dùng AI thông thường. Món bếp vẫn phải duyệt và đáp ứng kho/dị ứng/kiểu ăn/giá/kcal/thời gian. API giữ nguồn/origin từ DB, chặn client giả xuất xứ.
- Parser dùng totalTime gồm chuẩn bị+nấu. Nhãn và xác nhận bếp được sửa theo review để nêu tổng thời gian khách làm tại nhà. Thành phần kit làm sẵn chỉ được giảm thời gian sau khi bếp xác nhận và sửa hướng dẫn. Planner và món đổi lọc theo giới hạn thời gian khách trả lời.
- 30 unit, build production/types/lint qua. HTTP menu trong E2E dùng adapter `scripts/source-http-qa.mjs` chỉ import khi chạy server QA, món có nhãn giả lập; nguồn Lẩu Gà vẫn đọc HTTP thật. Server vận hành không nạp adapter đó. Không dùng fixture làm bằng chứng truy xuất nguồn thật.
- Detector chạy một lượt: `detector.json` = `[]`. Review độc lập có một finding về ngữ nghĩa tổng thời gian; đã sửa nhãn/confirmation để chụp lại chấm verdict. Không thêm raster.

Chỉ local, không commit/push/deploy. Provider/model/key không sửa, không gọi thêm AI thật; phép thử một lượt được cấp trước đã dùng cho phiên bản cũ.

Nghiệm thu cuối: bộ production 21 ca có 20 ca qua; một ca menu dừng vì selector vẫn dùng nhãn xác nhận thời gian cũ. Đã cập nhật selector và chạy lại chính ca đó thành công (5,9 giây), gồm khóa món bếp đứng đầu, duyệt đủ 42 món, publish một gói, hai món đổi và giữ tồn. `full-regression-results.json` giữ lượt 21 ca, `../playwright-results.json` giữ lượt kiểm lại. Build/types/lint và 30 unit đều qua. Review độc lập chấm finding tổng thời gian **resolved**, verdict **ship** cho finding đó, không ghi nhận hồi quy. DESIGN/sidecar hợp lệ schema2, giữ 20 specimen và thêm hai mẫu source preview/review.

Đã chạy lại local bằng `npm start` với cấu hình gốc, không nạp adapter HTTP QA. Đơn demo đã được ẩn; một menu DRAFT có đủ 42 món mang nhãn QA được lưu trữ riêng, giữ lịch sử. Xác minh bảng cache nguồn không còn. Menu vận hành mới cần dữ liệu kho/công thức thật được bếp xác nhận.
