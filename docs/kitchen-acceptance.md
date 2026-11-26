# Ma trận nghiệm thu vận hành bếp — 25–26/11/2026

Phạm vi: bản local, PGlite/PostgreSQL protocol. 35 unit tests, 5 nhóm DB dùng bảng tạm và 25 E2E đã chạy đạt; sau vòng sửa giao diện chạy lại 5 E2E liên quan và 5 nhóm DB. Không skip test. Các bài cũ đã chuyển hợp đồng kho tuần/công bố cả ngày sang kho theo ngày/mở từng bữa; giữ các mục đích Excel, quyền, giá, tranh tồn, khảo sát, mã/lượt và UI. Gói tương lai cũ được thay bằng mua phần đang mở theo quyết định A.

Các dòng dưới là truy vết 59 tình huống yêu cầu vào bằng chứng, không phải 59 bài test độc lập. Browser QA dùng database riêng cổng54330, ID synthetic; không thêm đơn thử vào database người dùng54329. AI thật tắt và mạng nguồn được mô phỏng, không giả vờ đã nghiệm thu provider thật.

| Mã | Điều kiện | Bằng chứng đã chạy |
|---|---|---|
| A1 | File tuần không tạo hàng bán | inventory-db; kitchen E2E Excel |
| A2 | Tách đúng ngày | inventory-db; kitchen E2E Excel |
| A3 | Quy đổi đơn vị hợp lệ | domain/recipe-source unit; kitchen E2E Excel |
| A4 | File lỗi không ghi một phần | kitchen E2E Excel preview/commit lỗi |
| A5 | File lặp không cộng trùng | inventory-db; kitchen E2E Excel |
| A6 | Sửa kế hoạch giữ thực nhập | inventory-db; kitchen E2E Excel |
| A7 | Dự kiến không nhận không dùng món | inventory unit; inventory-reconcile-db |
| B8 | 5kg dự kiến, nhận 4kg | stock-operations-db |
| B9 | Bổ sung 2kg thành 6kg | stock-operations-db |
| B10 | Sửa 6kg thành 5,5kg | stock-operations-db |
| B11 | Bỏ thành phần khỏi tổng thực nhập | inventory-reconcile-db; planned-receipt E2E |
| B12 | Ngày không nhận hàng | inventory unit; inventory-reconcile-db |
| B13 | Yêu cầu lặp không ghi hai lần | inventory-db; stock-operations-db |
| B14 | Phiên bản cũ không ghi đè | inventory-reconcile-db; stock-operations-db |
| B15 | Lịch sử trước/sau | stock-operations-db, phiếu INITIAL/SUPPLEMENT/CORRECTION |
| B16 | Thiếu thật cảnh báo nghĩa vụ | stock-operations-db, 3kg giữ/2kg hợp lệ/thiếu1kg |
| C17 | DAILY không chuyển ngày | inventory unit; inventory-db |
| C18 | PANTRY FIFO/chuyển tồn | inventory unit; inventory-db |
| C19 | Không dùng hàng nhận tương lai | inventory unit; stock-operations-db |
| C20 | Hai phần giữ đúng lượng | domain unit; flows E2E mua hai phần |
| C21 | Tranh phần cuối | flows E2E confirm đồng thời |
| C22 | Chuẩn và cá nhân dùng cùng tồn | flows E2E hai draft khác nguồn tranh100g |
| C23 | Xuất sơ chế không lặp | kitchen-operations-db; operations E2E |
| C24 | Đóng không trừ lại | kitchen-operations-db; operations E2E |
| C25 | Hủy sau xuất không hoàn toàn bộ | kitchen-operations-db |
| D26 | Lưu nháp không có hàng | menu-meals-db: nguồn ký hợp lệ, inventory_stock rỗng |
| D27 | Thiếu thành phần không xếp menu hợp lệ | weekly-menu/recipe-source unit; kitchen E2E |
| D28 | Tên có dấu và đúng loại | recipe-source unit: bơ/bò, cà/cá |
| D29 | Không đoán đơn vị nguồn | recipe-source unit; recipe-source E2E 18 dòng thiếu mapping |
| D30 | Chuẩn bị+nấu là điều kiện thật | domain/recipe-source/weekly-menu unit; credits E2E quiz |
| D31 | Món bếp đứng đầu đúng bữa | weekly-menu unit; kitchen E2E |
| D32 | Sửa một bữa giữ phần còn lại | menu-meals-db; kitchen E2E regenerate |
| D33 | Phiên bản duyệt dùng lại | menu-meals-db; kitchen E2E ít hơn42 bản cho42 vị trí |
| D34 | Đổi phiên bản không đổi snapshot đơn | flows E2E snapshot; menu-meals-db revision |
| D35 | Mở trưa độc lập tối | menu-meals-db; daily-inventory/operations E2E |
| D36 | Chưa duyệt không ra khách | flows E2E công thức riêng không có trong menu; daily-inventory E2E |
| D37 | Chờ hàng không mua được | operations E2E checkout409 trước mở |
| D38 | Xem/tạo kế hoạch không giữ hàng | operations E2E count allocation=0 sau tạo7ngày |
| E39 | Quá giờ chốt không nhận đơn | operations E2E draft409 sau cutoff |
| E40 | Đơn và giữ hàng nguyên khối | flows E2E tranh phần/confirm cùngdraft; operations E2E |
| E41 | Hủy trước xuất trả đúng giữ | kitchen-operations-db |
| E42 | Đổi thất bại giữ nguyên đơn/giữ | operations E2E thiếu50g và transaction rollback |
| E43 | Checklist còn sau tải lại | operations E2E reload đủ9mục |
| E44 | Mã kit nhiều lượt không trùng | kitchen-operations-db; operations E2E |
| E45 | Thiếu điều kiện không đóng | kitchen-operations-db; operations E2E buttondisabled |
| E46 | Hoàn tất một lượt không cả đơn | kitchen-operations-db aggregate hai lượt; kiểm tra lịch sử nhiều ngày |
| F47 | Miễn phí đầu tiên một lần | credits E2E tranh free hai yêu cầu |
| F48 | Tạo lỗi không mất lượt | credits E2E ngân sách/kiểu ăn không có món |
| F49 | Cùng request không trừ thêm | credits E2E PLAN/SWAP retry |
| F50 | Mã đúng chủ/không nạp trùng | credits E2E redeem đồng thời và tài khoản khác |
| F51 | AI/nguồn lỗi không báo menu giả | domain unit adapter timeout/provider; kitchen E2E needsReview khôngcycle |
| F52 | Không gọi AI thật | QA process AI_API_KEY/AI_MODEL rỗng; source-http-qa chặn origin ngoài; adapter unit dùng fetchmock |
| G53 | Desktop/mobile | 25 E2E; route captures360/768/1440/1920 và final390/1440 |
| G54 | Số liệu không bị che | work-table mobile nhãn/giá trị; final-kit/final-overview390; kiểm tra overflow |
| G55 | Lỗi/nút chỉ rõ cách xử lý | E2E stale/thiếu kho/chờ hàng; reviewer bốn sửa đã resolved |
| G56 | CHAY-LOCAL mở DB và web | Chạy đúng cmd từ trạng thái dừng, log Dang mo database + Dang mo web + DA SAN SANG |
| G57 | Mở lại không reset | SHA256 kho/đơn/wallet trước/sau trùng |
| G58 | Lỗi khởi động rõ | launcher-failure.mjs: cổng bị chiếm → KHONG MO DUOC, exit1 |
| G59 | Kiểm tra phản hồi thật | GET /api/health200 service/ready/migrations18; /auth200; /kitchen307 về đăng nhập |

## Bằng chứng giao diện và review

`qa/operations/final-*.png`: actual route/DOM, desktop1440 và mobile390. Ảnh route bổ sung ở `qa/operations/routes/` có360/768/1440/1920. Không dùng ảnh dựng thay trang đang chạy. Finish reviewer đánh giá **ship** cho bốn sửa đã chấm: điều kiện nút đóng gói + đếm9mục, ngày menu có món, bảng việc mobile đủ trạng thái/thao tác, PRODUCT.md đúng luồng. Đây là verdict cho các sửa đó; không phải lời cam kết không có lỗi trên mọi thiết bị.

Documenter kiểm tra giữ nguyên DESIGN.md và sidecar: schema2, 22 specimens. Detector scoped chỉ chạy một lần, 0 primary/54 advisory cỡ chữ có sẵn, không có advisory ở CSS mới; không sửa hệ thiết kế ngoài yêu cầu.

## Launcher và dữ liệu

Đã chạy `cmd.exe /d /c "CHAY-LOCAL.cmd --no-browser"`, tự mở DB54329 và Next3000, áp dụng18migrations, không seed vì đã có người dùng. Kiểm tra lỗi bằng một HTTP server QA chiếm3000: launcher không coi đó là ứng dụng sẵn sàng, báo lỗi và dừng tiến trình nó mở. Sau đó khởi động lại thành công.

Dấu SHA256 JSON tồn kho, tổng số đơn và ví trước/sau: `4a82fc83752da907a2d965c17ad937327229413fee2a0c707e693e21225d5e31` ở cả hai lần. Không xóa/reset dữ liệu để vượt test. Các PNG lịch sử bị test ghi lại được phục hồi từ blob Git đọc-only; ảnh nghiệm thu mới ở thư mục operations riêng.

## Giới hạn và việc cấu hình vận hành

- Bếp phải nhập giờ/năng lực thực tế, hoàn thiện metadata/cơ sở cân và duyệt món. Không tự chọn giờ kinh doanh giả hoặc ký duyệt hộ bếp.
- Thanh toán/giao nhận vẫn mô phỏng. Chưa gọi AI thật, chưa xác minh provider đang cấu hình bằng API có phí.
- E2E dùng Chromium headless với viewport mô phỏng, chưa thử thiết bị cảm ứng vật lý hay PostgreSQL native/production.
- Không pull/reset/commit/push/deploy trong đợt này. Lịch sử đơn và snapshot được giữ.
