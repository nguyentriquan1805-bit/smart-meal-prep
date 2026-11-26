# Nghiệm thu 25–26/11/2026

Xem ma trận đầy đủ tại [docs/kitchen-acceptance.md](../../docs/kitchen-acceptance.md).

- Full E2E: 25/25, không skip.
- Sau batch review: 5/5 E2E liên quan.
- Unit:35/35. DB cô lập:5/5 nhóm.
- TypeScript/lint/build: đạt ở bước chốt.
- Final UI review: ship cho bốn sửa đã chấm; design check giữ schema2/22specimens.
- Launcher cmd: database/web tự mở, health200; kiểm lỗi cổng bị chiếm; dấu dữ liệu trước/sau không đổi.

Sau cùng bổ sung kiểm thử đơn lịch sử khác ngày: thiếu của ngày khác không chặn nhầm ca hiện tại; giao xong một lượt không kết thúc cả đơn. Nhóm DB này chạy lại đạt. Bản production local được mở lại bằng launcher và xác minh health18migrations, state mới, trang sơ chế200.
