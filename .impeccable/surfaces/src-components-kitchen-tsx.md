---
version: 1
slug: src-components-kitchen-tsx
primary_target: src/components/Kitchen.tsx
related_targets: [src/components/KitchenMenu.tsx, src/components/StockImport.tsx, src/app/kitchen.css]
---

Mode: Operate. Nhân viên bếp nhập kho, soạn lịch món và duyệt công thức. Mở rộng hệ kem/olive, Be Vietnam Pro, đường chia và góc vuông hiện có.

## Direction contract

THESIS: Bếp theo dõi theo ngày và từng bữa; bảng dài công thức được thay bằng lịch tuần và ô món theo yêu cầu người dùng.

OWN-WORLD: Kế thừa token kem/olive và góc vuông. Trạng thái nháp/đã duyệt/đang bán có chữ. Lịch và thẻ là vùng thao tác, không thêm artwork minh họa sai món.

STORY: Nhập Excel dự kiến tách đúng từng ngày; nhận hàng thực tế riêng, gia vị dùng dần. Kéo nguồn HTTP trực tiếp theo nhóm đạm/rau, khớp toàn bộ nguyên liệu và số người, không lưu cache nguồn. Bếp có thể tự thêm/duyệt/chọn món cho từng bữa; món bếp chọn đứng đầu, AI bổ sung hai món sau. Soạn một tuần 14×3, kiểm kho/thời gian/dị ứng và tính đa dạng, dùng lại phiên bản công thức, duyệt nội dung từng bữa; chỉ mở bán bữa đủ thực nhập, giờ và năng lực ca. Khách thấy một đề xuất; bấm Đổi mới hiện hai món đúng bữa.

FIRST VIEWPORT: Rail giữ nguyên, bốn tab có Công thức từ nguồn. Form menu chọn tuần/số phần/giá dự kiến; mục món bếp muốn phục vụ và ràng buộc có thể mở. Hiện số món đề xuất khác nhau, cảnh báo mức lặp. Nguồn có tìm kiếm/link và từng dòng đối chiếu số người/lượng/đơn vị. Lịch desktop bảy cột, mobile chọn ngày; bếp có 14 nhóm đề xuất nháp và drawer hai món chỉ mở sau Đổi món.

FORM: seed: none (pinned). Người dùng sửa: “1 tuần nhưng mỗi buổi thì tạo ít nhất 3 món”, “khi nào khách muốn đổi lựa chọn đề xuất thì mới đưa ra cho khách 2 lựa chọn còn lại”. Giữ lịch/ô và thương hiệu kem/olive/góc vuông.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Daily inventory extension 25/11/2026: lịch kho, dự kiến Excel theo ngày, thực nhập riêng, gia vị chuyển tồn. Duyệt nội dung và mở bán riêng từng bữa; mỗi bữa ba công thức đã duyệt, đủ thực nhập, giờ nhận đơn và số phần. Xác nhận cũ mất hiệu lực khi phiên bản/kho thay đổi. Xóa kho có phạm vi và xác nhận, không xóa đơn hoặc công thức. Kế thừa primitive recipe-review/check-line và bảng/card responsive; không đổi palette/type/shape.

Operational extension 25/11/2026: nhận ban đầu / bổ sung / sửa có lý do; ghi hỏng hàng và nghĩa vụ thiếu; xuất khi sơ chế, checklist chín mục theo kit lưu server, đóng không trừ lại; hủy/đổi có lịch sử; đối chiếu cuối ngày. Bảng thao tác mobile chuyển thành dòng nhãn/giá trị để thấy cả lượng một phần và cả kit. Không đổi token hay specimen đã có.
