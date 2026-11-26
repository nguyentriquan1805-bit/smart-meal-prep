# Kế hoạch triển khai vận hành bếp — 25/11/2026

Nguồn yêu cầu: tài liệu “PROMPT TRIỂN KHAI TOÀN BỘ FLOW VẬN HÀNH BẾP SMART MEAL-PREP”, 32 mục. Bản local khởi điểm `4f93768`. Không pull/commit/push/deploy hoặc gọi AI thật trong đợt này.

## Quyết định áp dụng

- Áp dụng A–D: kế hoạch tuần tách khỏi mua; duyệt/mở bán từng bữa; nhận ban đầu, nhận bổ sung và sửa sai là ba thao tác; xuất kho lúc xác nhận sơ chế, đóng gói không xuất lại.
- Giữ Next/pg/PGlite, dữ liệu thực nhập và snapshot đơn. Migration bổ sung cấu trúc, không xóa lịch sử.
- Giờ nhận/chốt/chuẩn bị/giao do bếp cấu hình theo Asia/Ho_Chi_Minh. Chưa cấu hình thì chưa mở nhận đơn; mẫu kiểm thử được ghi rõ mô phỏng.
- Nháp tuần dùng dự kiến theo ngày; sau chốt dùng thực nhập. Chỉ mua các bữa mở bán. Không đặt cọc/thu tiền các bữa chờ hàng.

## Rà soát và điểm thay đổi

| Phần hiện có | Giữ | Cần sửa/bổ sung |
|---|---|---|
| Excel bốn cột, lịch ngày, phiếu đề xuất | Parser, quy đổi, chống lặp, đối chiếu ngày | Xem chênh lệch kế hoạch trước khi lưu |
| inventory_stock/events/allocations | Giao dịch, phiên bản, DAILY/PANTRY | Phiếu nhận có dòng; bổ sung riêng; sửa có lý do; chặn/hỏng/kiểm kê; nghĩa vụ thiếu |
| Danh mục nguyên liệu | Mã, dinh dưỡng, dị ứng, thành phần | Sửa hoàn thiện UNKNOWN, nhóm/quy đổi, kiểm tra công thức phụ thuộc |
| Thư viện nguồn HTTP | Giới hạn host/preview/token, khớp đủ thành phần | Lưu nháp không phụ thuộc tồn; phiên bản duyệt dùng lại |
| Chu kỳ menu 14 bữa × 3 | Ràng buộc, ưu tiên món bếp, lịch/ô | Tham chiếu công thức dùng lại; sửa từng bữa; duyệt nội dung khác mở bán |
| Catalog/planner/checkout | Lọc hồ sơ, mã lượt, báo giá, giữ hàng | Menu xem trước; mua phần chọn đang mở; giờ chốt và số phần theo ca |
| Đơn/delivery/snapshot | Nội dung đơn bất biến, trạng thái lượt giao | Hủy/đổi có audit, xử lý cung ứng, xuất sơ chế và checklist kit lưu server |
| Launcher local | File CHAY-LOCAL, DB loopback | Kiểm tra khởi động/thông báo lỗi, không reset kho |

## Trạng thái mục tiêu

```mermaid
flowchart LR
  W[Kế hoạch tuần] --> R[Phiếu nhận đề xuất]
  R -->|Người xác nhận| A[Thực nhận]
  A --> S[Đối chiếu nguyên liệu]
  L[Công thức / phiên bản đã duyệt] --> M[Menu bữa đã duyệt nội dung]
  M --> S
  S -->|Đủ hàng, giờ và năng lực| O[Mở bán bữa]
  O --> H[Đơn giữ hàng]
  H -->|Xác nhận xuất| P[Sơ chế / cân chia]
  P --> K[Checklist kit]
  K --> D[Đóng gói / bàn giao]
  D --> C[Đối chiếu cuối ca]
```

Nội dung menu: Nháp → Chờ duyệt → Đã duyệt → Cần kiểm tra lại. Phục vụ bữa: Chờ hàng → Sẵn sàng → Mở bán → Tạm dừng / Hết hàng / Chốt bữa. Hỏng hàng tạo vấn đề cung ứng và chặn bán; không tự đổi lựa chọn khách.

## Tiến độ và cấu trúc dữ liệu

- Giai đoạn 1: bản đồ và A–D đã áp dụng.
- Giai đoạn 2: danh mục sửa được; phiếu ban đầu/bổ sung/sửa; chặn/hỏng/kiểm kê/hoàn; nghĩa vụ thiếu và lịch sử.
- Giai đoạn 3: thư viện phiên bản; menu tham chiếu dùng lại; duyệt nội dung và mở từng bữa; thay/tạo lại đúng một bữa.
- Giai đoạn 4: kế hoạch nội dung tuần không giữ kho; mua phần đang mở; chốt giờ và số phần/lượt giao chung cho cả hai hành trình.
- Giai đoạn 5: xuất khi sơ chế, chín mục checklist, mã kit, đóng/bàn giao từng lượt; hủy/đổi và đối chiếu cuối ngày.
- Giai đoạn 6: hoàn tất nghiệm thu local: 35 unit, 5 nhóm DB, 25 E2E và 5 E2E liên quan sau review; typecheck/lint/build đạt. Launcher khởi động lại và health HTTP thực đã kiểm tra; xem ma trận kiểm chứng.

| Migration | Dữ liệu bổ sung |
|---|---|
| 014 | Quyền nghiệp vụ, metadata nguyên liệu, phiếu nhận/dòng, movement, recipe revisions, issue, audit, day closure |
| 015 | Trạng thái nội dung/phục vụ từng bữa, giờ ca và năng lực phần |
| 016 | Kit cố định theo lượt/bữa, checklist, actor/time xuất/đóng/giao, phiên bản đơn |
| 017 | Vòng đời công thức DRAFT/PENDING/APPROVED/RETIRED; SELLING cũ chỉ tương thích |
| 018 | Năng lực chuẩn bị theo bữa, tách số lượt giao khi ghép ca |

Tồn vật lý = nhận + điều chỉnh/hoàn − xuất − loại bỏ. Tồn hợp lệ = vật lý − đang chặn. Khả dụng = hợp lệ − đang giữ. Dự kiến chỉ tham gia bản nháp; sau chốt ngày không nhận món nào thì món đó bằng 0. DAILY đúng ngày, PANTRY FIFO từ ngày trước, không dùng hàng tương lai. Sửa metadata/phiên bản thu hồi hiệu lực bữa phụ thuộc, không sửa snapshot đã mua.

Nội dung bữa: DRAFT → PENDING → APPROVED, thay đổi phụ thuộc → NEEDS_REVIEW. Phục vụ: WAITING_STOCK / WAITING_RECONCILIATION → OPEN khi người xác nhận đủ điều kiện; PAUSED, SOLD_OUT, CLOSED là trạng thái biểu diễn được. Khả năng đặt thực tế được tính lại bằng kho/giờ/năng lực, kể cả khi nhãn lưu vẫn OPEN.

Chưa có AI/thanh toán/giao vận thật được nghiệm thu; không pull/commit/push/deploy trong đợt này. Database local vẫn `.local/pglite`; QA tách riêng cổng 54330, không thêm đơn thử vào bếp của người dùng.
