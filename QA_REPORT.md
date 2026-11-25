> **Cập nhật luồng bếp 23/11/2026:** một tuần, 14 bữa × 3 món để bếp duyệt; khách thấy một đề xuất và chỉ mở hai món còn lại khi bấm Đổi món. Excel nhập vào kho dùng chung cả tuần, có ràng buộc tồn/giá/kcal/thời gian/kiểu ăn/dị ứng. 21 unit và toàn bộ 19 E2E đã qua; kiểm lại 3 ca bếp production cùng build/types/lint. Xem [báo cáo bếp](qa/kitchen-flow/verification.md) và [hướng dẫn](docs/kitchen-workflow.md). Chỉ chạy local, chưa push GitHub.

> **Cập nhật khảo sát 23/11/2026:** khảo sát đã thay thành 38 màn theo Eatr. Bản production trước đó qua 16 E2E,16 unit, build/types/lint; 76 ảnh riêng khảo sát và 60 route/viewport. Lỗi P2 giữ form khi nạp đã được sửa và kiểm lại. Xem [báo cáo khảo sát](qa/quiz-redesign-report.md) và [review](qa/eatr-design-review.md). Phần bên dưới là lịch sử nghiệm thu bản 22/11.

# Báo cáo nghiệm thu Smart Meal-Prep

Ngày: 22/11/2026, múi giờ Asia/Ho_Chi_Minh. Dữ liệu, tài khoản, tên người nhận, điện thoại và địa chỉ dùng để kiểm thử đều là demo.

**Kết quả:** build production thành công; TypeScript và lint không lỗi/cảnh báo; 10 kiểm thử đơn vị và 15 kịch bản E2E qua (bao gồm kiểm thử P2 phục hồi draft sau nạp mã). Sau bản build cuối, bộ chụp 15 trang × 4 kích thước đã chạy lại thành công; drawer được chụp riêng theo viewport để không lẫn trang nền ngoài màn hình.

## Bằng chứng chức năng

| Kịch bản | Kết quả đã quan sát | Bằng chứng |
| --- | --- | --- |
| Gói chuẩn | Trang chủ → ba bữa → 2 phần → đăng nhập quay đúng checkout → đơn có 3 kit, bò 260 g | `qa/standard-order-evidence.json`, E2E “Mua nhanh” |
| Free một lần | Tài khoản mới tạo một tuần; request đồng thời chỉ một thành công, request lặp không trừ thêm; lỗi giữ free | `tests/e2e/credits.spec.ts` |
| Mã/lượt | Mua mô phỏng trả mã, chưa cộng ví trước nạp; hai lần nạp đồng thời chỉ cộng một; mã tài khoản khác trả 404 | `tests/e2e/credits.spec.ts` |
| Giữ draft khi nạp (P2) | Khách hết lượt tạo tuần điền form khác mặc định → sang nạp lưu draft tạm & returnTo → mua/nạp mã → trở về đúng khảo sát/lịch ở bước 4 → tạo thành công trừ 1 lượt | `tests/e2e/credits.spec.ts` (test 6) |
| Quà meal-kit | Đơn mới có một mã tặng; xác nhận lặp không có thêm mã; nạp cộng đúng lượt tạo/đổi | `tests/e2e/credits.spec.ts` |
| Bộ câu hỏi | Khách điền rồi đăng ký giữ hồ sơ, tạo đủ 14 ô/7 ngày; mua/nạp/đổi qua UI; thuần chay và kỹ năng lọc món thật | `tests/e2e/credits.spec.ts`, `qa/quiz-*.png` |
| Cá nhân hóa | Planner giữ form khi quay lại, 3 ngày ra đúng 4 ô; bún bò đổi sang cơm bò, chỉ một ô đổi; bếp có món cuối và 130 g bò | `qa/personalized-order-evidence.json`, E2E “Planner” |
| Hai phiên thật | Bếp chuyển chuẩn bị → đóng gói → bàn giao → đã giao mô phỏng; khách tải lại thấy trạng thái mới | `qa/standard-order-evidence.json`, `qa/prep-live-update-1440.png` |
| Tồn dùng chung | Cộng cả hai bữa trong một ngày; ngày bò 250 g không chọn hai bữa 130 g; món thay thế kiểm tra tổng plan | E2E “Ngân sách thấp…” |
| Hết hàng ở checkout | Tạo draft, bếp đưa thực tế bò về 0, confirm 409 nêu nguyên liệu, không có đơn mới | E2E “Tồn kho dùng chung…” |
| Thiếu cho đơn cũ | Đưa thực tế thấp hơn lượng đã dành, bếp có cảnh báo; đơn cũ vẫn đọc được | `qa/kitchen-shortage-1440.png` |
| Đơn cạnh tranh | Hai draft tranh đúng lượng 130 g còn lại: một 200, một 409; lượng đã dành chỉ tăng 130 g | E2E “Hai draft tranh lượng cuối cùng…” |
| Chống trùng | Hai confirm đồng thời cùng draft trả cùng mã đơn, chỉ một bản ghi đơn | E2E “Confirm đồng thời…” |
| Giá thay đổi | Gói đổi giá sau báo giá: confirm 409; refresh và chấp nhận lại mới đặt được | E2E “Confirm đồng thời…” |
| Lịch sử bất biến | Sửa giá/các bước của công thức, snapshot đơn cũ không đổi | E2E “Tồn kho dùng chung…” |
| Quyền server | Khách gọi kitchen API bị 403; khách khác xem đơn bị 404; plan sở hữu tài khoản/phiên | E2E “Tồn kho dùng chung…” và server owner checks |
| Món ngừng bán | Plan seed `/plan/demo-ngung-ban` còn xem được, checkout 409 nêu món ngừng bán | E2E “Tồn kho dùng chung…” |
| Bếp tạo dữ liệu | Thêm nguyên liệu, nhập kho, lưu công thức nháp: khách không được gợi ý; mở bán: khách nhận được | E2E “Bếp tạo nguyên liệu…” |
| Dị ứng/ngân sách | Thành phần mè trong gia vị được lọc; ngân sách không đủ trả 422, không báo tạo plan thành công giả | E2E “Ngân sách thấp…” |
| Cỡ gói/gram/kcal | Gói 25 g được tính khối lượng và kcal đúng cho 2 phần, làm tròn trước tính kcal | `tests/domain.test.ts`, 10/10 qua |
| AI lỗi | Thiếu khóa, timeout, lỗi provider, ID lạ/thiếu ô/trùng ô và phản hồi chuẩn được kiểm bằng mock có kiểm soát | `tests/domain.test.ts` |
| Keyboard | Tab/Enter đăng nhập, phím trái/phải đổi tab, focus bước mới, mở/đóng/Esc/return focus drawer, menu mobile | E2E “Bàn phím…” và “Planner” |

Kết quả máy đọc: [playwright-results.json](qa/playwright-results.json), gồm 14 expected, 0 unexpected, 0 skipped, 0 flaky. Bộ chạy hoàn chỉnh gần nhất dùng **bản production `next start`**, Chromium 159 qua Playwright 1.65.1. Sau bộ kiểm thử production, có thêm một lần chạy UI quiz để chụp các bước mục tiêu/lịch/xác nhận ở 1440px và 360px; kết quả qua. Không sửa source ứng dụng sau bản build này. Log tóm tắt cuối nằm trong `qa/check-summary.json`.

## Bền vững dữ liệu và lệnh chạy

`npm run demo` đã tự khởi động PGlite, chạy migration/seed, mở Next.js và trả HTTP 200. Dừng DB/website rồi khởi động lại: **11 đơn, 212 dòng dành nguyên liệu và 36 lượt giao** giữ nguyên. Đây là số liệu tại mốc thử restart, không phải số cuối sau các lần E2E tiếp theo. Xem [persistence-before.json](qa/persistence-before.json) và [persistence-after.json](qa/persistence-after.json).

Database thực nghiệm: PostgreSQL 18.7 trong PGlite 0.5.17, persistent filesystem. PostgreSQL native trên Windows bị hạn chế tài khoản hệ điều hành; Docker không có trong môi trường. Mã nguồn có `DATABASE_URL`, migration SQL và Docker Compose cho PostgreSQL chuẩn, nhưng không coi các phương án đó là đã được chạy nghiệm thu.

## Giao diện

15 route ở 1440×900, 768×1024, 390×844, 360×800: **60/60** lần tải HTTP 200, một H1 mỗi trang, ảnh tải được, body Be Vietnam Pro, không tràn ngang toàn trang, không có radius khác 0 ở các thành phần được đo. [ui-metrics.json](qa/ui-metrics.json) ghi từng route/viewport.

Xem [thư viện ảnh](qa/index.html). Tên ảnh mặc định:

`home`, `meal-kits`, `product`, `planner`, `plan`, `checkout`, `orders`, `order`, `auth`, `kitchen`, `ingredients`, `recipes`, `kitchen-orders`, `prep`, `credits`, kèm `-1440.png`, `-768.png`, `-390.png` hoặc `-360.png`.

Ảnh bổ sung cho phần mới: `energy-estimate-1440.png`, `quiz-preferences`, `quiz-week`, `quiz-review` ở 1440/360px, `credits-paywall-1440.png`, `credits-after-redeem-1440.png`. Ảnh các luồng gốc: `planner-error-390.png`, `checkout-error-1440.png`, `replacement-390.png` (đang tải), `replacement-options-390.png`, `replacement-options-bottom-390.png` (3 lựa chọn hợp lệ, cuộn trong dialog), `kitchen-shortage-1440.png`, `prep-live-update-1440.png`.

Bản gốc đã được review ở phạm vi thị giác với verdict ship. Review độc lập mới cho khảo sát/lượt có verdict **fix**: còn một lỗi P2 giữ dữ liệu khi đi nạp lượt, đã bàn giao Antigravity theo yêu cầu người dùng. Không xem 14 E2E đang qua là bằng chứng cho hành trình hồi phục chưa được bao phủ. Xem [review bản gốc](qa/final-design-review.md) và review phần mở rộng trong `qa/credits-design-review.md`. Có kiểm tra tỷ lệ tương phản của các cặp màu chính trong `qa/contrast.json`; đây không phải chứng nhận toàn diện WCAG.

Impeccable 4.10.0/engine 0.1.27: scan nguồn trả `[]`. Detector URL bị lỗi kết nối OS 10054 nên **không có kết quả scan browser của Impeccable**; Playwright và ảnh được dùng cho review browser. Không có QUALITY BAR card ngoài đặc tả; người review dùng thiết kế đã được người dùng ghim, không dùng hình tham chiếu chưa được cung cấp.

## Phụ thuộc và giới hạn còn lại

- **Đã kiểm chứng gọi AI thật:** Đã tích hợp adapter Google Gemini 3.5 Flash Lite (`gemini-3.5-flash-lite`) với structured outputs qua `responseSchema`. Lệnh `npm run ai:smoke` đã chạy thành công thực tế (`status: "ok"`, `elapsedMs: 1442ms`, `schemaValid: true`, `slots: 1`). Khóa API được lưu trữ bảo mật tại `.env.local` ở server, không lộ ra source hay UI.
- Thanh toán, giao nhận và trạng thái “Đã giao” là mô phỏng được ghi ngay trên UI. Không có dịch vụ thu tiền/giao hàng thật.
- Ảnh AI, giá và dữ liệu dinh dưỡng là demo; cần dữ liệu vận hành được duyệt trước khi bán thật. Font được self-host; nguồn ảnh/prompt ở `ASSETS.md`.
- Checklist đánh dấu thành phần không lưu qua tải lại; trạng thái lượt giao có lưu. Không triển khai gia hạn tự động, shipper, QR công khai, nhiều bếp, OAuth hoặc khôi phục mật khẩu qua email.
- Chưa thử Safari/Firefox, điện thoại thật, tải lớn, pentest hoặc PostgreSQL native nhiều kết nối. Không tuyên bố tuân thủ toàn bộ WCAG chỉ dựa trên các phép đo này.

## Phần mở rộng khảo sát và lượt

Đã thêm migrations 003/004: ví, ledger, sản phẩm lượt, giao dịch mô phỏng, mã sở hữu tài khoản, bản nháp hồ sơ, phân loại kiểu ăn và độ khó. Tuần mặc định 14 bữa trưa/tối, không hứa đủ bữa sáng/snack. Plan mới giữ điều kiện chọn món và năng lượng mục tiêu; số đo thô không gửi AI, chỉ lưu hồ sơ dài hạn khi opt-in.

Gói lượt/giá/quà hiện là cấu hình demo. Nhấn xác nhận mô phỏng vẫn có thể nhận mã; chưa có webhook/đối soát tiền thật. Không coi tính năng này là sẵn sàng thu tiền. Kho tám món có thể lặp khi tạo một tuần hoặc lọc chay; điều kiện không có món trả lỗi không mất lượt.

Documenter độc lập chỉ đọc đã đối chiếu palette, font, radius, focus, field/choice/progress, commerce grid/summary/drawer và code cards/ledger: đây là mở rộng hệ hiện tại, không cần system change. DESIGN.md và sidecar được giữ nguyên; mô tả ba bước/14 route trong tài liệu đó là mốc bản đầu, luồng hiện tại ghi ở PRODUCT.md và surface contract. Không có thay đổi raster sản phẩm mới; nguồn ảnh hiện có vẫn tại ASSETS.md.

Bàn giao việc còn lại và quy tắc tiếp tục tại [ANTIGRAVITY_HANDOFF.txt](ANTIGRAVITY_HANDOFF.txt).

> **Nguồn trực tiếp / món bếp ưu tiên:** bản hiện tại kéo HTTP khi tạo menu, không lưu cache nguồn; chọn đạm/rau, có bún/phở, xét tổ hợp đa dạng và tổng thời gian khách chuẩn bị+nấu. Bếp chọn món đứng đầu từng bữa; AI bổ sung hai món sau. 30 unit và build/types/lint qua. Bằng chứng hiện tại: [kiểm chứng nguồn](qa/recipe-source/verification.md); các số liệu bên dưới là các mốc trước.



## Kitchen daily inventory update — 25/11/2026

Current verification is recorded in qa/daily-inventory/verification.md: dated weekly forecasts, prepared daily receipt proposals, explicit confirmation, optional editing, pantry carryover, actual-only sales, and daily staff publication. Production build, lint and 35 unit tests passed. Two isolated database tests and the scoped browser flows passed; this is not a claim that every historical weekly-pool E2E fixture has been migrated. Local data and API keys remain excluded from Git.
