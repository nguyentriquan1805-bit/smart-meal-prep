# Đủ nguyên liệu và nhân viên duyệt trước — 24/11/2026

- Công thức nguồn phải giữ đủ đúng toàn bộ dòng nguyên liệu, gồm cả gia vị/sốt/nước dùng. Không thể chọn một loại có trong kho để thay cho loại khác của nguồn. Đối chiếu tên giữ dấu tiếng Việt, phân biệt bơ/bò, cà/cá; đơn vị/định lượng chưa rõ vẫn cần bếp xác nhận. Nhập nguồn kiểm tồn tuần; xếp menu kiểm đủ lượng của mọi thành phần cho số phần và cả tuần.
- Món bếp chỉ định chịu cùng bộ lọc. Recipe nguồn bị bỏ/thay/thêm sai thành phần không được duyệt. Kiểm tra được thực hiện tại server, không chỉ bằng danh sách chọn trên giao diện.
- Mọi món phía khách phải có reviewed_by/reviewed_at. Seed mới là DRAFT, dữ liệu cũ chưa có dấu duyệt được chuyển về nháp bằng migration 011. Không tự tạo dấu duyệt cho dữ liệu vận hành.
- Menu tuần cần đủ 42 công thức đã duyệt và xác nhận toàn bộ menu trước khi bấm **Duyệt & công bố menu tuần**. Migration 010 lưu published_by/published_at. Xác nhận UI mất hiệu lực khi phiên bản công thức/kho thay đổi. Một món bị gắn SELLING sớm cũng không xuất hiện trong payload planner nếu menu chưa công bố; không thể mở bán lẻ món của tuần chưa công bố qua API.
- E2E đã thử trạng thái SELLING sớm có dấu duyệt riêng: payload khách không chứa ID món. Thiếu xác nhận công bố trả 422; đủ 42 công thức vẫn chưa công bố khi checkbox chưa chọn. Sau thao tác xác nhận qua UI, database lưu actor/thời điểm và payload khách mới chứa ID món.
- 32 unit tests, build/types/lint qua. Bộ 21 E2E có 19 ca qua ở lượt đầu; hai fixture cũ được sửa theo kho tuần và kết quả cần xác nhận khi không đủ món, rồi cả hai qua. Ca menu được chạy lại lần cuối để chụp đúng 1440/360px: qua 6,6 giây. Không sửa mã ứng dụng sau bản build này.
- Các ca thương mại cũ dùng fixture gọi đúng API duyệt bằng tài khoản bếp demo, rồi hoàn nguyên status/reviewed_by/reviewed_at; fixture cũng hoàn nguyên nếu chuẩn bị thất bại. Không nạp fixture trong server vận hành. HTTP menu có nhãn QA rõ; nguồn preview đọc HTTP thật. Không gọi thêm AI thật.
- Detector một lượt: approval-detector.json = []. Finish reviewer độc lập: ship trong phạm vi giao diện duyệt và đối chiếu nguồn. Documenter giữ nguyên 22 specimens/schema2, không đổi tokens hoặc thế giới thị giác.

Ảnh: menu-approval-1440.png, menu-approval-360.png và menu-published-360.png là các viewport của phần duyệt, không phải ảnh từ đầu tài liệu. Nguồn đầy đủ xem ../recipe-source/review-360.png.

Chỉ local, không commit/push/deploy. Khi vận hành, danh sách khách có thể trống cho tới khi nhân viên bếp duyệt/công bố công thức phù hợp.
