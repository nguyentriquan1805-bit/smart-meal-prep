# Kiểm chứng luồng bếp — 23/11/2026

## Bản hiện tại: một tuần, một đề xuất và hai món đổi

- Migration 007 đã áp dụng local: kho nguyên liệu chung theo tuần thứ Hai–Chủ nhật; chu kỳ ba tuần cũ được lưu trữ, snapshot đơn cũ giữ nguyên.
- Excel bốn cột thực phẩm/ngày nhập/đơn vị/số lượng đi kèm tuần sử dụng. Xem trước không ghi; xác nhận nguyên khối; đổi kg→g, l→ml; chặn công thức và đơn vị không rõ; cùng file/cùng tuần không cộng trùng.
- Một menu gồm 7 ngày × trưa/tối × 3 món = 42 bản công thức cho 14 bữa. Mỗi bữa có một món đề xuất; hai món còn lại chỉ xuất hiện phía khách khi bấm Đổi món và phải thuộc đúng bữa.
- Máy chủ kiểm nguyên liệu đã biết, tổng kho cả tuần, lượng đã dành, kcal, giá, thời gian, kiểu ăn và thành phần cần tránh. Dự trù ba lựa chọn dùng mức tối đa từng nguyên liệu trong một bữa, không cộng ba món thành ba suất. Thiếu điều kiện trả lỗi, không tự bỏ ràng buộc.
- Hai xác nhận duyệt định lượng/công thức và hướng dẫn nấu bắt buộc tại server. Đủ 42 công thức mới mở được một gói với 14 đề xuất và 14 nhóm thay thế.
- Khách đổi một ô thì các ô khác giữ nguyên; báo giá tính lại. Đặt hàng cộng nhu cầu cả tuần và khóa tồn trong giao dịch. Kiểm thử hai đơn tranh tồn cho kết quả một thành công/một 409, không dành trùng.
- 21 unit qua; toàn bộ 19 E2E đã qua ở lượt hồi quy của bản sửa một tuần. Sau sửa giao diện cuối, build production/types thành công và 3 E2E bếp production qua; lint không lỗi. Kết quả máy đọc gần nhất gồm 3 ca bếp tại `../playwright-results.json`.
- Lịch ở 1440/768/390/360px không tràn trang (`metrics.json`). Mobile có thanh chọn bảy ngày; chế độ ô có đủ 14 nhóm. Customer actions đã được nhóm riêng với khoảng cách rõ; có ảnh `customer-week-1440.png`, `customer-week-360.png` và drawer hai món riêng.
- Detector nguồn của bản một tuần chạy một lượt: `weekly-detector.json` = `[]`. Rà giao diện độc lập và tài liệu thiết kế ghi riêng tại `design-review.md`.
- Menu local đã chuẩn bị ở trạng thái DRAFT, chưa ký duyệt thay bếp hoặc mở bán. Kho dự kiến đi kèm là dữ liệu demo một tuần. Dọn đơn demo có tính lặp an toàn, không xóa lịch sử đơn khách thật.

Các lượt kiểm thử bản hiện tại dùng fallback/mocks, không gọi thêm AI thật. Phép thử AI thật duy nhất đã được người dùng cho phép và sử dụng ở phiên bản ba tuần trước; không coi nó là kiểm chứng task `kitchen_weekly_choices`. `.env.local` không sửa. Không commit/push GitHub hoặc deploy.

## Lịch sử trước khi người dùng sửa yêu cầu một tuần

Các kết quả dưới đây chỉ áp dụng bản ba tuần trước, không mô tả hành vi hiện tại.

- Build production hoàn tất; typecheck và lint không lỗi.
- 16 unit tests qua.
- Toàn bộ 19 E2E qua ở lượt hồi quy gồm khảo sát, ví/lượt, đặt hàng, kho và bếp.
- Sau khi chỉnh pool SQL dùng chung cho các bundle production và giới hạn 5 kết nối, 6 E2E production qua: Excel, menu/duyệt/gói tuần, tranh tồn cuối, giữ snapshot và confirm đồng thời.
- Sau sửa mô tả công khai, 3 E2E bếp production qua lần cuối; kiểm tra lại bằng chính file `public/templates/nhap-kho.xlsx` và assert không còn câu chờ duyệt trong món đã mở bán. Mẫu được tạo bằng Artifact Tool và chuẩn hóa namespace XML để tương thích bộ đọc ExcelJS; giá trị/định dạng giữ nguyên.
- Excel: guest bị chặn; kg→g; xem trước không ghi; file có một dòng lỗi không ghi dòng hợp lệ; nhập hợp lệ cộng một lần, nhập lại cùng file không cộng; ô công thức bị từ chối; upload từ trình duyệt có thông báo lỗi đúng dòng.
- Menu: 42 tên và recipe ID khác nhau, 21 ngày, trưa/tối; request tạo lặp không tạo thêm; không có hai xác nhận không duyệt; chưa đủ 42 dấu duyệt không publish; đủ duyệt tạo đúng ba gói, mỗi gói 14 bữa/7 ngày, gồm 7 trưa/7 tối.
- 1440, 768, 390 và 360px không tràn trang trong lịch. Ở tablet, vùng lịch cuộn ngang riêng; mobile chia theo ngày với hai bữa. Có chế độ ô một cột trên mobile. Xem `metrics.json` và các PNG trong thư mục này.
- Detector source chạy một lần: không có finding chặn; hai advisory 18/22px được đưa vào phần tài liệu thiết kế của extension.
- `npm audit --omit=dev`: 0 lỗ hổng sau override `exceljs → uuid 11.1.1`.
- Dọn đơn demo dùng transaction, đánh dấu lưu trữ và hoàn giữ kho/chỗ giao một lần. Chạy lại trả 0. Đơn khách khác giữ lại; hiện không có đơn demo/QA còn trong vận hành bếp.

Các kiểm thử tự động dùng fallback trong process. Sau khi người dùng cho phép rõ ràng đúng một lượt AI thật, `scripts/check-kitchen-ai.ts` đã gọi provider hiện có thành công: task `kitchen_three_week_menu`, 2.190 ms, trạng thái `Gợi ý bằng AI API`, 42 bữa và 42 recipe ID khác nhau. Script đã xóa riêng cycle/công thức nháp do lượt thử đó tạo. Đây là xác nhận cấu trúc đầu ra, không ký duyệt công thức thay bếp.

`.env.local` và cấu hình provider/model/key gốc không sửa. Server local đã chạy lại với cấu hình gốc; menu chuẩn bị cho người dùng vẫn ở trạng thái nháp. Không push GitHub hoặc deploy.

Các ảnh `review-actions-360.png` là trạng thái drawer đã cuộn tới nút duyệt; các ảnh trang chính chụp từ đầu trang. Capture hiện có và kiểm thử là bằng chứng phạm vi luồng, không chứng nhận toàn bộ hệ thống quản lý bếp thực tế.
