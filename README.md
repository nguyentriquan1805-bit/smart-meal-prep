<!-- Operational contract updated 25/11/2026; older QA evidence remains dated historical evidence. -->
# Smart Meal-Prep

**Hiển thị thực đơn và mở bán:** sau migration `022_weekly_menu_publication.sql`, bếp chọn món → **Lưu danh sách tuần** → xác nhận đã kiểm tra → **Duyệt & hiển thị thực đơn**. Khách xem được thực đơn đã duyệt ngay cả khi chưa thực nhập; món chưa mở bán được ghi rõ là xem trước. Nhận đặt vẫn đi qua kiểm tra thực nhập, số phần và ca giao. Sửa danh sách hoặc phiên bản công thức làm mất hiệu lực lần duyệt cũ; bếp cần duyệt lại. Gói tuần vẫn phải tạo và công bố riêng.

**Cập nhật 30/11/2026:** bếp chủ động biên soạn tại `/kitchen/recipes`: nhập/thêm công thức → chọn 42 món cho từng tuần (7 ngày × trưa/tối × 3) → tinh chỉnh định lượng và duyệt → ghép gói gồm tên, mô tả, cặp món cố định theo ngày, giá cộng tự động và ảnh tổng hợp từ thư viện. Khách chỉ thấy gói tuần hiện tại đã công bố với đúng phiên bản công thức được duyệt; dữ liệu mẫu cố định phía khách đã được thay bằng dữ liệu của bếp. Migration `021_manual_weekly_curation.sql` bổ sung lưu tuần, gói và xóa công thức khỏi thư viện theo cơ chế lưu trữ, giữ lịch sử đơn. Sau khi kéo mã cần chạy `npm run db:migrate` trước khi mở web.

**Ảnh món:** 42 ảnh có sẵn M01–M42 được khớp chính xác theo mã hoặc tên đầy đủ khi nhập món. Có chọn ảnh/xem trước trong màn chỉnh công thức; file mẫu Excel thêm cột mã món tùy chọn. Không suy đoán ảnh theo nhóm thực phẩm. Xem [kiểm chứng luồng bếp mới](qa/curation-verification.md) và [kiểm chứng gắn ảnh](qa/dish-images-verification.md). Các bản sao dữ liệu nằm trong `.local/backups`, không đưa lên Git.

**Luồng bếp hiện tại:** tải dự kiến tuần để có sẵn phiếu nhập cho từng ngày. Đến ngày, bếp **Xác nhận nhập theo dự kiến**; có thể thêm/bớt trước hoặc sau khi nhập. Gia vị dùng dần chuyển tồn. Soạn menu nháp theo dự kiến/nguồn công thức; duyệt nội dung theo từng bữa; chỉ mở bán bữa đủ thực nhập, giờ nhận đơn và năng lực ca. Xem [luồng hiện hành](docs/kitchen-workflow.md) và [kiểm chứng kho theo ngày](qa/daily-inventory/verification.md).

**Nguồn công thức mới:** AI kéo HTTP trực tiếp từ Món Ngon Mỗi Ngày theo nhóm đạm/rau, có bún/phở, không lưu thư viện nguồn local. Bếp tự thêm công thức và chọn món ưu tiên từng bữa; AI bổ sung sau. Thời gian là tổng khách chuẩn bị+nấu. Xem [luồng bếp](docs/kitchen-workflow.md) và [kiểm chứng nguồn](qa/recipe-source/verification.md).

Trang `/kitchen/recipes` có lịch/ô cho **một tuần, 14 bữa × 3 món** để bếp duyệt. Khách thấy một đề xuất mỗi bữa; bấm **Đổi món** mới thấy hai món còn lại. `/kitchen/ingredients` có lịch nguyên liệu, mẫu Excel dự kiến, phiếu nhập từng ngày, tùy chọn xóa và lịch sử nhập/xuất. Gói được tạo từ các bữa đang mở bán, có thể chỉ trưa, chỉ tối hoặc cả ngày. Migrations 005–018 nâng cấp từ bản khảo sát trước đó; lịch sử đơn được giữ nguyên.

Website B2C tiếng Việt bán bộ nguyên liệu sơ chế để khách tự nấu. Next.js App Router, TypeScript, PostgreSQL, session lưu phía server, CSS thuần. Một bếp tại TP.HCM, múi giờ `Asia/Ho_Chi_Minh`, VND. Đặt từng lần, 1 hoặc 2 phần, hai gói chuẩn và planner cá nhân hóa.

**Thanh toán và giao nhận đều mô phỏng.** Xác nhận vẫn tạo đơn, dành nguyên liệu và phiếu sơ chế trong cơ sở dữ liệu. Không thu tiền và không gửi đơn ra dịch vụ giao hàng.

Xem [hướng dẫn một ngày làm việc của bếp](docs/kitchen-day-guide.md), [sơ đồ/trạng thái và migration](docs/kitchen-operations-blueprint.md), [ma trận 59 tình huống](docs/kitchen-acceptance.md).

## Tiếp tục bằng Antigravity

Clone repo, mở thư mục `smart-meal-prep` trong Antigravity rồi dán nội dung [ANTIGRAVITY_HANDOFF.txt](ANTIGRAVITY_HANDOFF.txt) vào agent. Prompt ghi trạng thái đã kiểm chứng và các việc còn lại, gồm kiểm chứng AI/thanh toán thật và bổ sung món; lỗi giữ khảo sát khi nạp đã được sửa và giữ lại. Máy mới cần Node.js 20.9+; chạy hai lệnh dưới đây để tạo database demo mới. Dữ liệu local, tài khoản đăng nhập GitHub và khóa API không nằm trong repo.

## Chạy nhanh

Trên Windows đã cài dependency: bấm đúp **CHAY-LOCAL.cmd** ở thư mục gốc repository. File tự mở database và web, áp dụng migration, rồi mở trình duyệt. Giữ cửa sổ dòng lệnh mở trong lúc dùng. Nếu đang chạy bản cũ, dừng cửa sổ đó trước khi mở lại file. Máy mới cần `npm ci` trước.

Yêu cầu Node.js 20.9+ và npm; bản bàn giao đã kiểm tra với Node 24.13.1 trên Windows.

```powershell
npm ci
node scripts/start-local.mjs
```

Mở [http://127.0.0.1:3000](http://127.0.0.1:3000). Launcher khởi động PGlite, chạy migration, chỉ seed khi chưa có tài khoản, rồi mở Next.js. Dùng Ctrl+C để dừng. Chỉ chạy một tiến trình `demo` cho cùng thư mục dữ liệu.

Bản local dùng **PGlite — PostgreSQL biên dịch sang WebAssembly**, lưu bền tại `.local/pglite`, mở giao thức PostgreSQL trên loopback `127.0.0.1:54329`. Đây là cơ sở dữ liệu SQL phía server; không dùng localStorage làm cơ sở dữ liệu. Socket local dành riêng cho demo, không cung cấp xác thực/SSL như PostgreSQL production. Không mở port này ra mạng. Multiplexer của PGlite khác mô hình nhiều kết nối PostgreSQL chuẩn; các giao dịch cạnh tranh đã được kiểm thử trong môi trường này.

Nếu cần chạy tách tiến trình:

```powershell
# Terminal 1
npm run db:local

# Terminal 2
npm run db:migrate
npm run dev
```

Seed dùng ngày tương đối: 28 ngày kho/ca, 21 ngày bắt đầu gói. Chạy lại seed bổ sung lịch mới, không xóa đơn hoặc đặt lại lượng đã dành. `db:native` là lựa chọn PostgreSQL native bổ sung; tiến trình này bị quyền tài khoản Windows của môi trường nghiệm thu chặn, nên không dùng cho kết quả QA.

## PostgreSQL chuẩn và production build

```powershell
Copy-Item .env.example .env.local
# Sửa DATABASE_URL theo PostgreSQL của bạn.
docker compose up -d
npm run db:migrate
npm run db:seed
npm run build
npm start
```

Docker Compose đã cấu hình PostgreSQL 18 và URL trùng `.env.example`. Docker không có trong môi trường bàn giao nên phương án Docker/PostgreSQL native chưa được chạy kiểm thử. Có thể dùng PostgreSQL được quản lý bằng cách đổi `DATABASE_URL`; Supabase không được cấu hình sẵn trong môi trường này. Khi deploy thật, dùng mật khẩu và tài khoản riêng, `APP_ORIGIN` đúng origin, `SESSION_SECURE=true` cùng HTTPS. Giữ `AI_API_KEY` trong môi trường server.

## Triển khai lên Netlify

File [netlify.toml](netlify.toml) đã cấu hình sẵn `command = "npm run netlify:build"` và `publish = ".next"` (Node 22).

1. Kết nối repository lên Netlify (`apoint-meal-prep` hoặc site mới qua Git CD).
2. Gắn cơ sở dữ liệu PostgreSQL trên cloud bằng **Netlify Database (Neon)** — package `@netlify/database` đã được cài để Netlify tự khởi tạo database và cấp biến `NETLIFY_DB_URL` theo từng production/preview branch (hoặc có thể đặt `DATABASE_URL` trỏ tới PostgreSQL ngoài nếu muốn).
3. Khi build trên Netlify, [netlify-build.mjs](scripts/netlify-build.mjs) tự động chạy `scripts/migrate.ts` để cập nhật 29 migration, và chỉ chạy `scripts/seed.ts` lần đầu nếu bảng `users` đang trống (có thể tắt bằng `APOINT_AUTO_SEED=false`).
4. Biến môi trường tùy chọn: `AI_PROVIDER`, `AI_MODEL`, `AI_FALLBACK_MODELS`, `AI_API_KEY`; `APP_ORIGIN` và `SESSION_SECURE` được tự suy ra an toàn theo HTTPS/origin của Netlify (chỉ cần đặt `APP_ORIGIN` nếu muốn khóa cứng một custom domain duy nhất).

## Tài khoản demo

| Vai trò                    | Email               | Mật khẩu       |
| -------------------------- | ------------------- | -------------- |
| Khách hàng                 | `khach@mealprep.vn` | `Mealprep123!` |
| Nhân viên bếp              | `bep@mealprep.vn`   | `Mealprep123!` |
| Khách khác, thử phân quyền | `khac@mealprep.vn`  | `Mealprep123!` |

Các tài khoản và địa chỉ trong QA là dữ liệu giả lập. Form auth có nút điền tài khoản mẫu, có đăng ký tài khoản khách. Mật khẩu lưu bằng scrypt với salt; cookie HttpOnly/SameSite, token session chỉ lưu hash tại DB. Đăng nhập luân chuyển session, nhận lại draft khách vãng lai và quay về checkout. Kitchen API kiểm tra vai trò, plan/draft/đơn kiểm tra chủ sở hữu tại server.

## Luồng đã triển khai

- Gói chuẩn: trang chủ → danh sách → chi tiết → 1/2 phần và lịch → checkout chung → đăng nhập quay lại đúng draft → đơn và hướng dẫn nấu. Không đi qua hồ sơ.
- Cá nhân hóa: khảo sát 38 màn từng câu giữ câu trả lời khi quay lại → chọn đúng các ô lịch → gợi ý → drawer xem/đổi đúng bữa → tính lại tiền kit và nguyên liệu dùng chung → checkout → đơn và phiếu bếp.
- Kho: dự kiến, thực tế, đã dành, khả dụng tách riêng. Thực tế có giá trị thì được ưu tiên; thiếu so với lượng đã dành có cảnh báo ở bếp. Lượng được kiểm tra theo ngày giao, cộng mọi bữa và cả hai luồng.
- Bếp: thêm nguyên liệu, khai báo nguồn/allergen/thành phần sốt/cỡ gói, nhập kho từng ngày, tạo/lưu nháp/duyệt/mở bán công thức, soạn gói, AI gợi ý nháp, xem đơn, tổng nguyên liệu, checklist cân chia, in phiếu và chuyển lần lượt đến Đã giao (mô phỏng).
- Order commit: khóa draft, công thức/gói, ca và tồn trong giao dịch; so lại giá/phiên bản; unique `draft_id` chống tạo trùng; dành nguyên liệu và tạo lượt giao cùng giao dịch. Khách phải chấp nhận báo giá thay đổi. Hai draft tranh lượng cuối cùng chỉ một đơn được xác nhận.
- Đơn lưu snapshot tên, ảnh, giá, số phần, gram đã làm tròn, kcal, dụng cụ, các bước và phiên bản hướng dẫn. Sửa công thức không đổi đơn cũ. Hồ sơ dinh dưỡng không chép vào snapshot đơn.
- Một ngày có thể gộp kit tối vào ca trưa; phí 15.000 ₫ mỗi lượt được tính lại và hiển thị trước xác nhận. Ngày nấu/nhận và ca của từng kit đều hiện rõ.

## Khảo sát tuần và lượt cá nhân hóa

Planner là **38 màn từng câu theo bộ ảnh Eatr**, chia 5 nhóm: Về bạn → Thói quen ăn uống → Lối sống/vận động → Sở thích → Kế hoạch. Có thẻ minh họa người, chọn nhiều đáp án, thang 1–5, đổi đơn vị cm/kg ↔ ft/lb, bỏ qua câu tùy chọn và chỉnh riêng câu từ tổng kết. Câu trả lời/bước đang điền giữ theo tab, draft server giữ khi đăng nhập hoặc đi nạp. Riêng /planner dùng xanh nhạt/navy/thẻ bo tròn theo yêu cầu mới; phần cửa hàng/bếp giữ thiết kế cũ. Mặc định 7 ngày, 14 bữa trưa/tối; có thể chọn 1–7 ngày trong cùng cửa sổ tuần và chỉ giữ những ô cần nấu. Chưa có bữa sáng/snack. Cân nặng mục tiêu là tùy chọn để gợi ý hướng tăng/giảm/duy trì; không dự đoán ngày đạt cân nặng.

Kiểu ăn truyền thống/chay/thuần chay/ăn cá được kiểm theo từng nguyên liệu và nước dùng; nguyên liệu chưa rõ nguồn bị loại ở các kiểu ăn hạn chế. Dị ứng/thành phần cần tránh là điều kiện bắt buộc. Kỹ năng và số phút lọc độ khó/thời gian; cơm/bún và lịch ca đêm ảnh hưởng xếp hạng. AI chỉ được chọn trong tập công thức bếp đã duyệt, còn mở bán và đủ tồn chung. Bộ mẫu có ít món chay nên một tuần có thể lặp món; điều kiện không đáp ứng trả lỗi, không tự bỏ bộ lọc. Xem [đối chiếu câu hỏi Eatr](docs/benchmark-credits.md).

- Tài khoản khách mới: **1 lần tạo thực đơn miễn phí cho tối đa 7 ngày**, không tự làm mới sau một tuần. Xem/sửa hồ sơ và xem lại plan không tốn lượt.
- Từ lần tạo tiếp theo: dùng 1 lượt tạo tuần. Lưu thay thế một bữa thành công: dùng 1 lượt đổi món. Mở chi tiết/xem lựa chọn không trừ lượt; hết lượt có đường dẫn nạp.
- Hai nguồn mã: mua gói lượt riêng, hoặc nhận quà khi xác nhận đơn meal-kit. Mã chỉ cộng lượt khi khách bấm nạp; gắn với tài khoản mua, dùng một lần, có thể tìm lại trong `/credits` và đơn tương ứng.
- Cấu hình **demo**: “Thêm một tuần” 29.000 ₫ = 1 lượt tạo + 3 lượt đổi; “Chủ động cả tháng” 79.000 ₫ = 4 + 12. Đơn meal-kit mới tặng 1 lượt tạo + số lượt đổi bằng số kit. Đây là giá/quà mẫu trong migration `003`, thanh toán hoàn toàn mô phỏng.
- Ví, mã, ledger và kết quả tạo/đổi được commit trong cùng giao dịch với khóa ví. Request UUID chống lặp; thao tác lỗi rollback, không mất lượt. Hai yêu cầu tranh free chỉ một thành công. Nếu provider đã cấu hình nhưng lỗi, gợi ý fallback được lưu mà không trừ lượt. Khi chưa có key/model, demo dùng “Gợi ý theo tiêu chí” và mô phỏng cơ chế lượt như được ghi trên UI.

Phải đăng nhập tài khoản khách trước khi tạo plan để chống nhận free lại bằng xóa cookie. Đăng nhập/đăng ký giữ câu trả lời qua bản nháp có hạn truy cập 2 giờ. Tuổi/chiều cao/cân nặng chỉ lưu hồ sơ lâu dài khi chọn “Lưu hồ sơ”; plan mới giữ tiêu chí chọn món và kcal mục tiêu. Plan có thời hạn truy cập 365 ngày. Không gửi số đo thô cho AI. Mã được tra bằng SHA-256 và bản hiển thị chỉ trả cho chủ tài khoản; chưa triển khai mã chuyển nhượng.

Hai khách demo được cấp một lần 20 lượt tạo + 40 lượt đổi để thử nhiều luồng. Seed lại không nạp lại ví. **Đăng ký email mới để thử chính xác lần đầu miễn phí.**

## 15 trang

| Khách                 | Bếp                    |
| --------------------- | ---------------------- |
| `/`                   | `/kitchen`             |
| `/meal-kits`          | `/kitchen/ingredients` |
| `/meal-kits/[id]`     | `/kitchen/recipes`     |
| `/planner`            | `/kitchen/orders`      |
| `/plan/[id]`          | `/kitchen/prep`        |
| `/checkout/[draftId]` |                        |
| `/orders`             |                        |
| `/orders/[id]`        |                        |
| `/auth`               |                        |
| `/credits`            |                        |

Các URL được resolve bởi một App Router optional catch-all, với whitelist route và kiểm tra quyền phía server tại `src/app/[[...slug]]/page.tsx`. Các trang dùng chung dữ liệu và dịch vụ server.

## AI API

Adapter server gọi trực tiếp **OpenAI Responses REST API**, `text.format.type=json_schema`, `strict=true`; không cài SDK. Hợp đồng trả về được kiểm tra bằng Zod, sau đó kiểm tra IDs, đủ ô lịch, ngân sách, công thức, lịch và tổng nguyên liệu. Không gửi tuổi/chiều cao/cân nặng, tên, email, điện thoại hoặc địa chỉ cho provider. Chỉ gửi kcal mục tiêu, khẩu vị, số phần, ngân sách và tập ứng viên.

```dotenv
AI_PROVIDER=openai
AI_MODEL=
AI_API_KEY=
AI_TIMEOUT_MS=12000
PAYMENT_MODE=mock
DELIVERY_MODE=mock
```

Chọn model hỗ trợ Structured Outputs trong tài khoản vận hành. Mẫu cố ý không gán model mặc định. Chỉ hỗ trợ `PAYMENT_MODE=mock` và `DELIVERY_MODE=mock` trong MVP.

```powershell
npm run ai:smoke
```

Smoke gửi một hồ sơ giả lập tối thiểu, xác nhận cả trạng thái provider và schema. Thiếu key/model: exit 2 với `SKIPPED`; lỗi/gợi ý fallback: exit 1; gọi thật hợp lệ: exit 0. **Môi trường bàn giao chưa có key/model, nên chưa có bằng chứng gọi AI thật.** Ứng dụng hiện dùng nhãn “Gợi ý theo tiêu chí · AI API chưa cấu hình”. Timeout, lỗi provider, JSON sai/mã lạ được kiểm thử bằng phản hồi giả lập, không được tính là kiểm chứng provider thật.

Endpoint chính: `POST /api/ai/plans`, `POST /api/ai/kitchen/recipe-ideas`, `POST /api/plans/[id]/replacement-options`, `POST /api/plans/[id]/replace`. Gói chuẩn không gọi AI. Có rate limit trong DB theo phiên, timeout có cấu hình và log loại tác vụ/thời gian/trạng thái, không log key hoặc hồ sơ.

## Dinh dưỡng và dữ liệu demo

Mifflin–St Jeor: `10 × kg + 6.25 × cm − 5 × tuổi + (5 nam / −161 nữ)`, nhân hệ số vận động. TDEE gốc được tách khỏi mục tiêu: giảm cân dùng 90%, duy trì 100%, tăng cân 110%; mỗi bữa trưa/tối phân bổ theo số bữa thường ngày đã trả lời: 2/3/4/5 bữa tương ứng 50/35/30/25% năng lượng mục tiêu (mặc định 35%). Đây là quy tắc demo cố định và TDEE là **ước tính**, không phải gói trị liệu. Một hồ sơ đại diện cho plan 2 người.

Backend chỉ điều chỉnh gạo trong min/max đã duyệt; mọi thành phần khác và cỡ gói gia vị giữ theo công thức. Làm tròn theo bước cân trước khi tính kcal. Kcal của kit 2 phần được ghi mỗi phần, khối lượng ghi cả kit. Đơn vị gói phải khai báo g/ml mỗi gói và bước chia 1; kcal dùng khối lượng/thể tích khai báo. Sốt A có đậu nành/lúa mì, gia vị B có mè; bộ lọc dùng cả thành phần bên trong, loại dữ liệu UNKNOWN.

Giá, dinh dưỡng và ảnh đều là demo. Nguồn dinh dưỡng tham chiếu USDA chỉ làm bộ dữ liệu minh họa, chưa phải phân tích thành phẩm. Danh sách nguồn ảnh và prompt nằm ở `ASSETS.md`.

## Tình huống demo có sẵn

1. `ba-bua-toi`: ba món với giá 219.000 ₫ / 1 phần hoặc 399.000 ₫ / 2 phần; `nam-bua-toi`: 369.000 ₫ / 689.000 ₫. Mỗi bữa giao riêng mặc định.
2. Ngày thứ 6 kể từ ngày chạy seed: thịt bò thực tế chỉ **250 g**. Hai bữa mỗi bữa dùng 130 g không được gợi ý cùng nhau. Kit 2 phần 260 g bị chặn; màn hình gói nêu đúng ngày/thiếu hàng.
3. Đăng nhập khách demo, mở `/plan/demo-ngung-ban`: plan cũ còn món đã chuyển sang Đã duyệt, không còn mở bán. Checkout bị chặn, có thể dùng drawer để đổi bữa.
4. Ở bếp, giảm thực tế thịt bò một ngày đã có đơn về 0. Khách mới không thể xác nhận đơn thiếu; bếp thấy thiếu cho đơn cũ; đơn đã đặt vẫn xem đúng snapshot.

## Kiểm thử và ảnh

```powershell
npm run typecheck
npm run lint
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

E2E dùng dữ liệu demo và tạo thêm đơn. Chạy trên một DB demo riêng, không trỏ bộ kiểm thử vào DB vận hành thật. Bộ kiểm thử có thao tác thay tồn/giá rồi phục hồi; đơn đã xác nhận được giữ để đối chiếu. Báo cáo mới nhất ở `QA_REPORT.md`, `qa/playwright-results.json`, `qa/ui-metrics.json` và `playwright-report/index.html`.

Ảnh mặc định cho 15 trang ở 1440×900, 768×1024, 390×844, 360×800 lưu `qa/<trang>-<chiều-rộng>.png`; có thêm planner lỗi, checkout lỗi, drawer đổi món và bếp thiếu nguyên liệu. Các đường dẫn plan/order trong metrics là bản nháp/đơn được tạo lúc nghiệm thu, không phải URL tồn tại vĩnh viễn.

Impeccable 4.10.0 (engine 0.1.27) đã được cài theo dự án. Cài lại khi cần:

```powershell
npx impeccable@4.10.0 install --providers=codex --scope=project
npx impeccable@4.10.0 detect src/
```

Scan nguồn đã chạy; detector URL trong môi trường này gặp lỗi kết nối trình duyệt, nên review responsive sử dụng Playwright Test 1.65.1 và ảnh thực tế. Kết quả scan không thay thế review bố cục. Hướng thiết kế do người dùng chỉ định được ghi ở `PRODUCT.md` và `DESIGN.md`.

## Trạng thái sáu giai đoạn

| Giai đoạn           | Kết quả                                                                          |
| ------------------- | -------------------------------------------------------------------------------- |
| 1. Nền tảng         | Route/layout/token/font/auth, migration/seed, hero responsive                    |
| 2. Bếp/kho/gói      | CRUD nguyên liệu/công thức/gói, trạng thái duyệt, kho ngày, gói/lịch phía khách  |
| 3. Planner/AI       | Khảo sát 38 màn, tuần 7 ngày, BMR/TDEE, bộ lọc kiểu ăn, lượt/mã; AI thật chờ key/model   |
| 4. Đổi món/checkout | Drawer, tổng tồn, định lượng, báo giá mới, giao dịch và idempotency              |
| 5. Vận hành         | Đơn hai nguồn, snapshot, gram theo ca/kit, hướng dẫn và trạng thái qua hai phiên |
| 6. QA/bàn giao      | Build/lint/typecheck/unit/E2E, ảnh responsive và báo cáo bằng chứng              |

Ngoài phạm vi: gia hạn tự động, cổng thanh toán/giao vận thật, tài khoản shipper, vùng giao động, nhiều bếp, QR công khai, gói trị liệu. Chưa triển khai đăng nhập OAuth hay quên mật khẩu qua email. Checklist cân chia là kiểm đếm tại màn hình; trạng thái lượt giao được lưu, dấu tick không lưu qua reload. Đã kiểm tra Chromium; chưa kiểm tra thiết bị thật, Safari/Firefox, tải lớn hoặc khả năng nhiều kết nối của PostgreSQL native.

## Tham khảo chính thức

- [Next.js App Router](https://nextjs.org/docs/app/getting-started/installation) và tài liệu đi kèm dependency `node_modules/next/dist/docs/`.
- [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs).
- [PGlite Socket](https://pglite.dev/docs/pglite-socket).
- [Impeccable](https://github.com/pbakaus/impeccable), [tài liệu](https://impeccable.style/docs/).
- [Playwright](https://playwright.dev/docs/intro).

## Bản khảo sát Eatr ngày 23/11/2026

Đã kéo và giữ commit Antigravity 7563039 trước khi thay UI. Các câu tự nhận xét có thể bỏ qua, không dùng để suy đoán bệnh lý, body fat hoặc hứa thời gian giảm cân. Paleo loại ngũ cốc/đậu/sữa, gồm thành phần sốt; Địa Trung Hải ưu tiên cá/thực vật/gà theo tập món hiện có. Kiểu không sữa/gluten thêm hạn chế bắt buộc, chọn “Không có” ở dị ứng không xóa hạn chế của kiểu ăn. Kho ít món có thể không đáp ứng Paleo; báo lỗi giữ lượt, không tự bỏ bộ lọc.

Xem [hướng khảo sát](docs/quiz-direction.md), [bằng chứng bản mới](qa/quiz-redesign-report.md) và các ảnh từng màn tại qa/eatr/. Cấu hình Gemini/OpenAI hiện có được giữ; kiểm thử UI chạy với key/model tạm tắt trong tiến trình QA, không thay .env.local và không phát sinh API thật. Không nhận kết quả mock là bằng chứng provider thật.
