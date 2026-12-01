---
name: Smart Meal-Prep
description: "Bữa nhà, nguyên liệu đã chuẩn bị."
colors:
  paper: "#f7f5ed"
  surface: "#fffdf8"
  ink: "#20291d"
  muted: "#525b4f"
  olive: "#2f482b"
  olive-hover: "#233820"
  leaf: "#e8ece0"
  line: "#d4d9cc"
  input: "#687460"
  error: "#9b3025"
  focus: "#245b49"
  white: "#ffffff"
  backdrop: "rgb(32 41 29 / 40%)"
  quiz-bg: "#e5f1e8"
  quiz-ink: "#203d50"
  quiz-green: "#337c43"
  quiz-line: "#64b870"
  quiz-green-hover: "#276536"
  quiz-selected: "#f9fdfa"
  quiz-field-line: "#d7e2da"
  quiz-muted: "#486450"
  quiz-focus: "#244f6d"
  quiz-progress-track: "#d4e2d8"
  quiz-progress-inactive: "#d0dfd4"
  quiz-progress-text: "#607867"
  quiz-disabled: "#acc9b1"
  quiz-disabled-ink: "#24492e"
typography:
  display:
    fontFamily: "Lora, Georgia, serif"
    fontSize: "64px"
    fontWeight: 600
    lineHeight: 1.08
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "Lora, Georgia, serif"
    fontSize: "48px"
    fontWeight: 600
    lineHeight: 1.12
    letterSpacing: "-0.035em"
  section:
    fontFamily: "Lora, Georgia, serif"
    fontSize: "36px"
    fontWeight: 600
    lineHeight: 1.18
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Lora, Georgia, serif"
    fontSize: "25px"
    fontWeight: 600
    lineHeight: 1.24
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.55
  button:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.3
  caption:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  kitchen-headline:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: "-0.02em"
  kitchen-menu-title:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "-0.02em"
  kitchen-option-name:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.5
  kitchen-library-title:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "-0.02em"
  quiz-question:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.025em"
  quiz-option:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 400
    lineHeight: 1.4
  quiz-help:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "19px"
    fontWeight: 400
    lineHeight: 1.55
  quiz-button:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "20px"
    fontWeight: 600
    lineHeight: 1.3
  quiz-number:
    fontFamily: "Be Vietnam Pro, Arial, sans-serif"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  none: "0px"
  quiz-card: "20px"
  quiz-control: "18px"
  quiz-compact: "12px"
  quiz-recipe: "24px"
  quiz-check: "5px"
  quiz-node: "50%"
spacing:
  xs: "4px"
  sm: "8px"
  control: "12px"
  md: "16px"
  field: "20px"
  base: "24px"
  lg: "32px"
  xl: "40px"
  section: "48px"
  spacious: "64px"
  page: "80px"
components:
  button-primary:
    backgroundColor: "{colors.olive}"
    textColor: "{colors.white}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: "12px 20px"
  button-primary-hover:
    backgroundColor: "{colors.olive-hover}"
    textColor: "{colors.white}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.olive}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: "12px 20px"
  button-secondary-hover:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.olive}"
  button-inline:
    backgroundColor: "transparent"
    textColor: "{colors.olive}"
    typography: "{typography.button}"
    rounded: "{rounded.none}"
    padding: "8px 0px"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "10px"
    width: "44px"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "12px"
    height: "48px"
  navigation:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.none}"
  choice:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "10px 16px"
  choice-selected:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.ink}"
  status:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.olive}"
    rounded: "{rounded.none}"
    padding: "5px 9px"
  summary-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "28px"
  notice:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "16px 20px"
  kitchen-meal:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "12px"
  stock-import:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "24px"
  kitchen-library-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "24px"
  kitchen-review:
    backgroundColor: "{colors.leaf}"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "20px"
  weekly-kit-meal:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.none}"
    padding: "20px"
  quiz-next:
    backgroundColor: "{colors.quiz-green}"
    textColor: "{colors.white}"
    typography: "{typography.quiz-button}"
    rounded: "{rounded.quiz-control}"
    padding: "12px 20px"
    width: "100%"
  quiz-next-hover:
    backgroundColor: "{colors.quiz-green-hover}"
    textColor: "{colors.white}"
  quiz-next-disabled:
    backgroundColor: "{colors.quiz-disabled}"
    textColor: "{colors.quiz-disabled-ink}"
  quiz-option:
    backgroundColor: "{colors.white}"
    textColor: "{colors.quiz-ink}"
    typography: "{typography.quiz-option}"
    rounded: "{rounded.quiz-card}"
    padding: "19px 23px"
    width: "100%"
  quiz-option-selected:
    backgroundColor: "{colors.quiz-selected}"
    textColor: "{colors.quiz-ink}"
  quiz-number-input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.quiz-ink}"
    typography: "{typography.quiz-number}"
    rounded: "{rounded.quiz-control}"
    padding: "15px 56px 15px 20px"
    width: "100%"
  quiz-progress-node:
    backgroundColor: "transparent"
    textColor: "{colors.quiz-progress-text}"
    rounded: "{rounded.quiz-node}"
    height: "25px"
    width: "25px"
  quiz-progress-node-active:
    backgroundColor: "{colors.quiz-green}"
    textColor: "{colors.white}"
  quiz-energy:
    backgroundColor: "{colors.quiz-selected}"
    textColor: "{colors.quiz-ink}"
    rounded: "{rounded.quiz-card}"
    padding: "20px"
---

# Design System: Smart Meal-Prep

## Overview

**Creative North Star: "Bữa nhà, nguyên liệu đã chuẩn bị."**

Bữa nhà là điểm tựa: giấy kem, xanh ô-liu, chữ serif cho nội dung hướng khách và ảnh nguyên liệu có ánh sáng tự nhiên. Đây là hướng người dùng đã chỉ định trong docs/brief.txt; tài liệu ghi lại bản đã xây, không mở một hướng thị giác mới.

Giao diện khách có nhịp thoáng, còn khu bếp dùng cùng màu và chữ nội dung với mật độ cao hơn. Ảnh ImageGen tạo riêng minh họa kit và thành phẩm; chú thích phải phân biệt hàng nhận được với món sau khi tự nấu (xem ASSETS.md).

Khảo sát `/planner` hiện có 10 bước theo mẫu Stitch À POINT. Nền kem hạt giấy `#FCFBEC`, thẻ `#FFEFD4` bo 24 px viền olive, lựa chọn và tiến độ xanh `#0E8223`, CTA chính đỏ `#D3160C`. Patriot dành cho số bước, Barlow Condensed cho nhãn và điều hướng, Bricolage Grotesque cho câu hỏi và các trường nhập, Material Symbols Outlined cho biểu tượng. Luồng có phần xem lại tại bước 10 và giữ nháp qua đăng nhập, nạp lượt. Các mô tả Eatr và token quiz cũ bên dưới ghi lại bản khảo sát trước đó.

**Key Characteristics:**

- Giấy kem và ô-liu làm nền tảng.
- Headline Lora; thao tác và dữ liệu Be Vietnam Pro.
- Cửa hàng và bếp có góc vuông; phân cấp bằng chữ, ảnh và đường chia.
- Thực đơn khách theo dòng; bếp soạn menu bằng lịch/ô, thư viện và gói bằng thẻ; kho, đơn và sơ chế dùng bảng.
- Khảo sát từng câu có nền mint, thẻ trắng bo góc và một cột nội dung tập trung.

## Colors

Tên và giá trị chuẩn nằm trong frontmatter, lấy từ `src/app/globals.css` và phần ngoại lệ khảo sát trong `src/app/quiz.css`. Các token có tiền tố `quiz-` chỉ dành cho `/planner`.

Tonal ramp trong sidecar là dải OKLCH tổng hợp để xem màu trong panel, không phải bảng màu bổ sung đang dùng trên giao diện.

### Primary

- **Olive / Olive hover:** CTA, đường nhấn, trạng thái chọn và rail bếp.
- **Soft leaf:** nền lựa chọn, tóm tắt dinh dưỡng và vùng thông tin.
- **Quiz green / Quiz green hover:** nút tiếp tục và mốc tiến độ đã tới trong khảo sát; **Quiz line:** viền câu trả lời đã chọn và đoạn tiến độ hoàn thành.

### Neutral

- **Paper / Surface:** nền trang và bề mặt form, bảng, tổng kết, drawer.
- **Ink / Muted:** nội dung chính và thông tin phụ.
- **Line / Input:** đường phân cách và viền trường; viền trường đậm hơn đường chia.
- **White:** chữ trên ô-liu; **Backdrop:** lớp che modal.
- **Quiz mint / Quiz navy:** nền toàn màn khảo sát và chữ chính; **White:** nền thẻ lựa chọn và trường số.
- **Quiz selected / Quiz field line:** nền trạng thái chọn và viền trường số; **Quiz muted:** hướng dẫn nhỏ và metadata khảo sát.
- **Quiz progress track / inactive / text:** đường nối, vòng và số của nhóm chưa tới. **Quiz disabled / disabled ink:** CTA chưa đủ câu trả lời.

Error và Focus là màu chức năng, đi cùng chữ lỗi hoặc outline. Khảo sát dùng Quiz focus cho outline riêng. CSS có khai báo `--accent` nhưng chưa dùng; không đưa màu dự trữ này thành quy tắc mở rộng.

**The Cream and Olive Rule.** Giữ nền giấy kem và ô-liu làm bản sắc cửa hàng và bếp; màu lỗi và focus chỉ phục vụ trạng thái.

**The Quiz Scope Rule.** Mint, navy, xanh lá khảo sát và thẻ bo góc chỉ áp dụng trong `/planner`; không lan các token `quiz-` sang cửa hàng hoặc bếp.

## Typography

Font tự host từ Fontsource, subset Việt và Latin. Fallback Lora là Georgia, serif; fallback Be Vietnam Pro là Arial, sans-serif. Nội dung dài giới hạn khoảng 65ch. Số liệu dùng tabular figures và tiền định dạng vi-VN/VND.

Frontmatter ghi kiểu desktop mặc định; CSS có biến thể theo ngữ cảnh. Hero qua 54px tại ≤1150px, 46px tại ≤850px, rồi 40px/1.12 tại ≤600px. Mobile: H1 trang 34px/1.15, H2 28px/1.22, H3 22px/1.28; H1 bếp 26px/1.15. Khu bếp dùng H2 21px, H3 17px; caption thường 13px, một số metadata 12px. Label và bảng hiện kế thừa line-height thân bài; không ghi chuẩn 1.4 của brief như đã triển khai.

Phần menu bếp dùng kitchen-menu-title cho tiêu đề nhóm trưa/tối (18px/1.5) và kitchen-option-name cho nút tên món (16px/1.5, tăng 18px tại ≤650px). Cả hai giữ Be Vietnam Pro, weight 600; tiêu đề nhóm có letter-spacing -0.02em, nút tên món dùng khoảng chữ mặc định. Tiêu đề thẻ thư viện và gói giữ kitchen-library-title (22px/1.4). Nhãn ngày, nhãn Món đề xuất / Đổi món, trạng thái, chi tiết định lượng và metadata bếp dùng 14px; nhãn ngày có line-height 1.6. Chế độ ô dùng tiêu đề ngày 18px. Đây là bổ sung có phạm vi cho bếp, không đổi hệ chữ khảo sát.

Khảo sát dùng Be Vietnam Pro cả tiêu đề: câu hỏi 34px/1.3, weight 700, letter-spacing -0.025em; lựa chọn 20px/1.4, weight 400; trợ giúp 19px/1.55; CTA 20px/1.3, weight 600. Tại ≤600px, câu hỏi còn 29px, lựa chọn và trợ giúp 17px, CTA 18px. Màn đầu dùng câu giới tính 25px, weight 500 (22px trên mobile), dưới lời mở đầu 34px (29px trên mobile). Trường số 24px/1.4, riêng input số trên mobile 23px.

**The Two Type Voices Rule.** Lora dành cho headline khách ngoài khảo sát; Be Vietnam Pro dành cho nội dung, điều khiển, số liệu, toàn bộ khu bếp và toàn bộ khảo sát `/planner`.

## Layout

Container khách tối đa 1280px; lề mỗi bên 56px, giảm còn 32px tại ≤1150px và 20px tại ≤600px. Khoảng cách lặp lại theo scale trong frontmatter; khoảng nhỏ 8–16px cho điều khiển, 24–32px cho nhóm, 40–80px cho vùng nội dung. Page mặc định padding trên/dưới 48/80px, mobile 32/48px.

| Vùng | Desktop | ≤850px | ≤600px |
| --- | --- | --- | --- |
| Header | Cao 72px, nav ngang | Nav xuống hàng | Cao 60px, nút mở menu vuông |
| Hero | Chữ/ảnh 5:7, gap 48px | Hai cột 1:1 | Chữ → hai CTA full width → ảnh 4:3 |
| Gói | Hai cột ảnh 4:3, chữ dưới | Hai cột | Một cột |
| Planner | Một cột tối đa 560px, lề ngang 20px | Giữ một cột; không có aside | Lề ngang 20px; thẻ một hoặc hai cột theo loại câu |
| Plan / checkout | Nội dung/tổng kết 8:4, gap 48px | Một cột, tổng kết sau nội dung | Dòng bữa có thumbnail nhỏ và hành động xuống hàng |
| Bếp | Rail 216px; lịch/ô cho menu, thẻ cho thư viện/gói, bảng cho kho/đơn/sơ chế | Menu ngang có wrap | Padding 20px; lịch chọn một ngày, bữa xếp dọc; bảng cuộn trong vùng riêng |
| Drawer | Cạnh phải, tối đa 640px | Giữ cạnh phải | Toàn màn hình, cao 100dvh |

Tại ≤1150px, commerce chuyển 7:5, gap 32px; rail bếp còn 185px. Tổng kết sticky cách trên 24px ở desktop, về static tại ≤850px. Bảng bếp có min-width 650px; không làm tràn toàn trang. Bản in ẩn nav, toolbar và nút; giữ phiếu chuẩn bị liền khối.

Menu bếp chỉ hiển thị một tuần từ thứ Hai đến Chủ nhật: 14 nhóm bữa, mỗi nhóm có ba món để nhân viên kiểm tra. Trong khu bếp tại ≥1280px, lịch có bảy cột ngày vừa vùng nội dung, gap 12px, nhóm trưa trước nhóm tối trong mỗi ngày. Ở khoảng 651–1279px, lịch cuộn ngang trong vùng riêng (cột tối thiểu 180px; tại ≤1200px là 210px). Tại ≤650px, bảy nút T2–CN vẫn chung một hàng, gap 4px; chỉ ngày đang chọn hiện nội dung, hai nhóm trưa/tối xếp dọc và mỗi nhóm hiển thị đủ ba món. Chế độ ô giữ đủ 14 nhóm bữa: hai cột nhóm, gap 24px, xuống một cột tại ≤1000px; bên trong mỗi nhóm là ba cột món, gap 12px, chuyển xếp dọc tại ≤650px. Thư viện/gói giữ ba cột, xuống hai tại ≤1200px và một tại ≤650px, gap 20px.

Vùng nhập Excel và tạo menu dùng surface có viền 1px, padding 24px, về 20px 16px tại ≤650px. Cả hai có field chọn tuần bắt đầu thứ Hai, bước bảy ngày; kho là một quỹ dùng chung cả tuần. Form tạo menu giữ field tuần, số phần và CTA, thêm giá dự kiến cho món mới; xuống hai cột tại ≤1200px với CTA phủ hàng, rồi một cột tại ≤650px. Ràng buộc nằm trong native details phủ hàng: giá/kcal/thời gian có tóm tắt hiện ngay; mở ra để chỉnh các giá trị, kiểu ăn và thành phần tránh. Một native details mặc định đóng khác, “Món bếp muốn phục vụ”, giữ 14 select theo ngày/bữa và nút tự thêm công thức; các field hai cột, xuống một tại ≤650px. Upload và toolbar xếp dọc trên mobile; CTA upload và mở bán phủ chiều ngang. Đối chiếu Excel giữ bảng cuộn trong panel, lỗi và nút xác nhận ở ngoài vùng cuộn.

Nội dung quản lý thực đơn có bốn nút: Menu tuần / Công thức từ nguồn / Thư viện công thức / Gói cho khách; vẫn dùng aria-pressed và wrap theo chiều rộng. Công thức từ nguồn dùng form tuần/nguyên liệu hai cột, gap ngang 24px (16px tại ≤600px), cùng CTA tìm theo kho; link món cụ thể nằm trong native details mặc định đóng. Kết quả dùng lưới thẻ thư viện ba/hai/một cột hiện có. Chọn đối chiếu thay danh sách bằng editor trong trang, tối đa 960px và cách trên 32px; từng dòng nguồn là fieldset viền 1px, padding 16px, margin dọc 20px, legend chừa ngang 8px. Hai field chọn nguyên liệu/lượng cả công thức giữ lưới form hiện có; dòng gốc và URL được ngắt ở mọi vị trí khi cần để không làm tràn trang.

Trang gói tuần của khách giữ bố cục ảnh/thông tin hiện có. Ban đầu chỉ hiển thị 14 món đề xuất, mỗi bữa một món; danh sách dùng hai cột, gap 20px trong vùng tối đa 960px, mỗi ô có nhãn trưa/tối và số ngày; xuống một cột tại ≤650px. Ô dùng padding 20px, viền 1px, tên món Lora 24px và ẩn thumbnail để giữ nhịp đọc lịch. Chỉ sau khi bấm Đổi món mới mở drawer với hai món còn lại hợp lệ cho đúng ngày/bữa đó. Drawer dùng kích thước hiện có: tối đa 640px cạnh phải, toàn màn hình mobile; hai lựa chọn xếp dọc với đường chia và padding dọc 20px. Gói không có lịch tuần vẫn dùng dòng bữa hiện có. Đây là ngoại lệ theo tác vụ cho menu/gói tuần được yêu cầu, không thay bố cục kho, đơn hoặc phiếu sơ chế.

Khảo sát có 38 màn trong năm nhóm, mỗi màn tập trung một câu hoặc một tác vụ xác nhận. Không có header mua hàng, hero, sidebar hoặc dải lượt ở đầu khảo sát. Header riêng gồm quay lại, tên nhóm (màn đầu là Meal-Prep) và Thoát; cao 78px, 76px tại ≥900px, 68px tại ≤600px. Năm mốc tiến độ bắt đầu xuất hiện sau màn đầu; thanh tiến độ 3px trên cùng thể hiện số màn đã tới. Thẻ cách nhau 12px; giới tính, nhóm tuổi, vóc dáng và các câu có cấu hình hai cột giữ hai cột trên mobile. CTA full width nằm sau câu trả lời, được đẩy về cuối vùng nội dung khi đủ chỗ; màn dài cuộn theo tài liệu. Số thứ tự câu nằm dưới CTA.

## Elevation & Depth

Hệ thống phẳng: giấy, surface, soft leaf và đường 1px tạo phân cấp. Drawer dùng backdrop trong suốt tối, không có shadow. Cửa hàng và bếp không có animation hoặc transition trình diễn; smooth scroll tắt khi prefers-reduced-motion. Khảo sát dùng lớp mint/trắng và viền 2px để phân cấp, không tạo độ nổi bằng shadow. Chỉ chuyển màu nền/viền thẻ 120ms ease-out và chiều rộng thanh tiến độ 180ms ease-out; tắt transition/animation khi prefers-reduced-motion. Khảo sát dùng cuộn auto và đưa câu mới về đầu trang.

**The Flat Surfaces Rule.** Không dùng shadow hoặc gradient; đường chia và lớp màu phẳng tạo phân cấp.

## Shapes

Trong cửa hàng và bếp, tất cả khung, ảnh, nút, field, tab, badge, menu, dialog và pseudo-element có radius 0. Radio/checkbox hiển thị ô vuông 18px với dấu chọn và giữ semantics native. Không thêm pill hoặc avatar tròn ở các vùng này. Viền thông thường 1px; tiến độ/tab active dùng đường 2px.

Ngoại lệ `/planner`: thẻ lựa chọn và tổng kết năng lượng bo 20px; trường số, đổi đơn vị, phản hồi và CTA bo 18px; thẻ công thức và nhãn thời lượng bo 24px. Nút lịch/ô bữa bo 12px, dấu chọn bo 5px, mốc nhóm là vòng tròn 25px. Trên mobile, thẻ lựa chọn bo 18px, thang 1–5 bo 16px và CTA bo 17px. Đây là hình dạng có chủ đích theo bộ tham chiếu, không phải thay đổi quy tắc góc vuông toàn site.

## Components

Các primitive cửa hàng và bếp tiếp tục dùng hệ kem/ô-liu/góc vuông:

- **Nút:** chính và phụ min-height 48px; inline/icon 44px. Chính dùng ô-liu/chữ trắng, hover đậm; phụ trong suốt, hover soft leaf. CSS hiện dùng padding ngang 20px cho cả hai. Disabled giảm opacity 0.55; nhãn thao tác thể hiện đang xử lý.
- **Field:** input/select cao 48px, padding 12px; label cách 8px, hint/error bên dưới. Textarea từ 96px. Label gắn ID, hint/error nối aria-describedby; input lỗi đổi viền Error. Focus-visible outline 2px, offset 3px.
- **Lựa chọn / tab:** ô chữ nhật, chọn dùng soft leaf và viền ô-liu; tab active có đường dưới. Tab hỗ trợ phím trái/phải, Home/End.
- **Navigation:** trạng thái hiện tại bằng aria-current và đường dưới; mobile dùng menu mở/đóng có nhãn. Rail bếp dùng nền ô-liu và nền soft leaf cho mục hiện tại.
- **Gói / tổng kết:** gói là ảnh 4:3 + chữ + dòng giá, không hộp nổi; tổng kết dùng surface, viền 1px, padding 28px (24px tại ≤1150px).
- **Dòng bữa / bảng:** thực đơn cá nhân hóa chia theo ngày, trưa trước tối, có ảnh và hành động riêng. Kho, đơn và sơ chế bếp giữ bảng 14px, header soft leaf, ô padding 16px 14px; input bảng cao 44px. Menu tuần, thư viện công thức và gói dùng các mẫu bên dưới.
- **Trạng thái / thông báo:** nhãn chữ góc vuông; notice dùng status, lỗi dùng alert và chỉ dẫn. Màu hỗ trợ thông tin, không thay nội dung.
- **Drawer:** native dialog, focus vào nút đóng, Esc đóng, trả focus về nút mở. Chi tiết món giữ ảnh, nguyên liệu, gram/ml, kcal ước tính và hướng dẫn theo bước.

Phần mở rộng bếp từ `KitchenMenu.tsx`, `SourceRecipes.tsx`, `StockImport.tsx`, `Kitchen.tsx` và `kitchen.css`:

- **Lịch / ô món:** mỗi nhóm bữa là vùng thao tác phẳng, nền surface, viền 1px, padding 12px; có tiêu đề trưa/tối, nhãn 3 món và số phần chung của bữa. Ba lựa chọn đều hiện cho bếp, phân bằng đường trên 1px và padding dọc 16px: Món đề xuất (hoặc Món bếp ưu tiên khi bếp chọn), Đổi món 1, Đổi món 2. Tên món là nút gạch dưới mở editor, kèm trạng thái bằng chữ, kcal/thời gian/giá; trạng thái nhóm dùng soft leaf. Mỗi món có native details Định lượng & kho mặc định đóng, ghi lượng một phần/cả bữa và thiếu kho bằng chữ Error; nhóm có details Chỉnh số phần của bữa riêng. Các nút nội dung, cách xem và chọn ngày dùng aria-pressed, không kế thừa tương tác bàn phím của tablist khách. Thanh duyệt hiển thị 0–42 công thức cùng số món đề xuất khác nhau trên 14 bữa; khi ít hơn bảy món, notice ghi rõ có món lặp và cách tăng độ đa dạng. Phía trên thanh là vùng soft leaf “Nhân viên bếp duyệt menu tuần”, dùng recipe-review padding 20px và checkbox vuông hiện có: lời dẫn nói nháp chỉ dành cho bếp, yêu cầu kiểm tra cả 42 công thức, nguyên liệu/lượng kho, dị ứng, thời gian và hướng dẫn. Đủ 42 dấu duyệt mới mở checkbox “Tôi đã kiểm tra toàn bộ menu và đồng ý công bố cho khách.”; nút “Duyệt & công bố menu tuần” chỉ mở sau xác nhận. Thay phiên bản công thức, dữ liệu menu, nguyên liệu hoặc kho tuần đặt lại xác nhận. Công bố lưu published_by/published_at tại server; vùng duyệt đổi sang thông báo đã công bố cùng thời điểm, nút đổi thành “Đã mở bán” và bị khóa. Một gói tuần có 14 đề xuất cùng hai lựa chọn thay thế cho từng bữa; catalog, planner và checkout đều từ chối tuần chưa công bố, kể cả khi một món đã bị gắn SELLING sớm.
- **Tạo menu / món bếp chọn:** lời dẫn nói rõ mỗi lần tạo kéo nguồn mới theo nhóm đạm và rau đang có; CTA “AI tìm món & xếp menu tuần” đổi nhãn thành đang kéo công thức/thử tổ hợp khi xử lý. “Món bếp muốn phục vụ” có số đã chọn trên 14 bữa trong summary, chỉ chọn công thức bếp đã duyệt; để trống hiển thị “Để AI gợi ý”. Món bếp chọn giữ vị trí đầu ở đúng bữa, AI bổ sung hai món thay thế; vẫn kiểm tra kho và ràng buộc. Nút “Tự thêm công thức của bếp” dùng kiểu phụ và mở editor công thức hiện có. Giá dự kiến cho món mới có hint riêng, yêu cầu bếp kiểm tra lại trước khi duyệt.
- **Công thức từ nguồn:** tiêu đề và toàn bộ nội dung giữ Be Vietnam Pro. Lời dẫn gắn link Món Ngon Mỗi Ngày, nói rõ kết quả chỉ giữ trong phiên đang xem và tải lại phải kéo nguồn lại. Thẻ kết quả dùng H3 bếp, số người/thời gian gốc (hoặc chữ chưa rõ), số dòng khớp trên tổng nguyên liệu, link gốc và CTA phụ full width “Khớp nguyên liệu & định lượng”; không biến preview thành thư viện lưu nguồn. Link cụ thể chỉ mở khi cần. Tìm/đọc nguồn dùng nhãn đang xử lý, notice cho cảnh báo, alert cho lỗi và lời hướng dẫn khi chưa có kết quả.
- **Đối chiếu nguồn trước khi nhập:** editor hiện link/provider, thời điểm lấy và số người của toàn bộ công thức gốc trước mọi fieldset nguyên liệu. Giữ tất cả dòng nguồn bằng chữ đậm; select chỉ cho nguyên liệu KNOWN khớp đúng loại của dòng gốc, giữ dấu tiếng Việt để phân biệt bơ/bò và cà/cá. Không thay bằng loại khác hoặc bỏ dòng, kể cả rau, gia vị, sốt và nước dùng; mọi nguyên liệu phải có kho tuần khả dụng trước khi nhập. Lượng nhập là lượng cả công thức theo đơn vị kho. Hint giữ số/đơn vị nguồn hoặc yêu cầu bếp cân, xác nhận quy đổi khi chưa rõ gram/ml; không suy đoán muỗng hoặc miếng. Dòng “Sau chia và làm tròn” ghi lượng mỗi phần theo bước cân. Giá, tổng thời gian khách chuẩn bị + nấu, dụng cụ và hướng dẫn bếp đối chiếu dùng field hiện có; hướng dẫn thiếu đoạn và kho chưa khả dụng có notice riêng. Checkbox native xác nhận toàn bộ đối chiếu nằm trước CTA nhập nháp; thay field đặt lại xác nhận. CTA “Nhập công thức nháp & mở duyệt” bị khóa trước xác nhận; server từ chối nhập nếu thiếu đúng nguyên liệu hoặc kho, sau nhập mở drawer duyệt thông thường. Trong drawer, vùng nguồn nền soft leaf ghi số người gốc và native details mặc định đóng lưu dòng gốc → lượng cả công thức đã quy đổi; phần duyệt hai checkbox vẫn giữ nguyên.
- **Thư viện / gói cho khách:** thẻ góc vuông, nền surface, viền 1px, padding 24px, gap 12px; CTA phụ full width được đẩy về cuối thẻ. Thư viện có tìm tên, lọc trạng thái và ngày bếp duyệt. Thẻ gói có số bữa, giá cho 1/2 phần và native details để xem danh sách món. Thanh duyệt dùng soft leaf, padding 16px 20px (16px mobile), hiển thị số đã duyệt và điều kiện mở bán bằng chữ; trạng thái disabled giữ hành vi nút hiện có.
- **Nhập Excel:** field Tuần sử dụng nguyên liệu bắt đầu thứ Hai nằm trước upload; label file luôn hiện, nút tải mẫu riêng và bốn cột Thực phẩm / Ngày nhập / Đơn vị / Số lượng. Preview có đường chia trên, ghi khoảng thứ Hai–Chủ nhật và bảng đối chiếu giá trị gốc với lượng sẽ cộng một lần vào quỹ kho tuần; ngày nhập chỉ là lịch sử, không nhân lượng theo ngày hoặc tách thành bảy quỹ. Lỗi dùng alert, ghi số dòng và hướng dẫn sửa rồi tải lại; nút xác nhận disabled khi còn lỗi hoặc file đã nhập. Lịch sử dùng native details. Giữ bảng preview và tồn kho, không chuyển chúng thành thẻ.
- **Nhân viên duyệt công thức:** trong drawer, ba nút điều hướng Định lượng / Hướng dẫn / Duyệt món cuộn đến phần tương ứng, scroll-margin-top 24px. Vùng duyệt nền soft leaf, padding 20px; hai checkbox native xác nhận định lượng/nguyên liệu/dị ứng và hướng dẫn/dụng cụ/tổng thời gian khách chuẩn bị + nấu. Nút lưu nháp, duyệt và duyệt/mở bán xếp dọc, gap 12px; thao tác duyệt yêu cầu đủ hai xác nhận và lưu reviewed_by/reviewed_at tại server. Tất cả nguyên liệu của mọi món, gồm gia vị, phải đúng loại KNOWN và đủ lượng trong kho tuần; món AI và món bếp chọn dùng cùng điều kiện. Thay dữ liệu công thức đặt lại xác nhận để kiểm tra lại. Seed mới và món SELLING cũ chưa có dấu duyệt là DRAFT; phía khách chỉ nhận món đã có nhân viên duyệt. Với món thuộc menu tuần chưa công bố, drawer chỉ cho duyệt công thức; nút duyệt/mở bán xuất hiện sau khi menu được công bố.
- **Bữa trong gói tuần:** mỗi ô khách chỉ có một đề xuất hiện tại, nhãn bữa/ngày, tên món Lora, định lượng theo số phần, kcal ước tính, thời gian, trọng lượng kit và nút Xem chi tiết mở drawer. Nút Đổi món tải và kiểm tra hai lựa chọn còn lại của đúng bữa theo lịch/số phần/kho tuần hiện tại; drawer có trạng thái đang kiểm tra, lỗi hoặc không còn món hợp lệ. Mỗi lựa chọn ghi kcal/thời gian/giá, tổng tiền kit sau đổi và nút Chọn món này; chọn xong thay đúng ô và đóng drawer. Không hiện trước hai món thay thế trong 14 ô khách và không đưa giọng chữ vận hành Be Vietnam Pro vào tiêu đề món hướng khách.

Các primitive riêng của khảo sát được ghi từ `MealQuiz.tsx`, `quiz.ts` và `quiz.css`:

- **Thẻ câu trả lời:** nền trắng, viền 2px trong suốt, cao tối thiểu 84px, padding 19px 23px; chọn có viền Quiz line và nền Quiz selected. Hover dùng viền xanh nhạt hơn. Mobile cao tối thiểu 76px; thẻ hai cột không minh họa từ 80px. Button dùng aria-pressed; nhiều lựa chọn có dấu tick, không dùng màu làm dấu hiệu duy nhất. Câu một lựa chọn thường tự chuyển sau 160ms; kỹ năng nấu và kiểu ăn ở lại để hiển thị phản hồi.
- **Thẻ minh họa:** ảnh nhân vật chiếm ô vuông phía trên, nhãn ở dưới, góc ngoài theo thẻ. Sprite `/images/quiz-people.png` chỉ dùng cho chân dung giới tính, nhóm tuổi và cảnh ngủ/nước. Vóc dáng dùng sheet riêng `/images/quiz-body-types.png`, bốn cột × bốn hàng, background-size 400% 400%: hàng 0/1 là hiện tại Nam/Nữ, hàng 2/3 là mục tiêu Nam/Nữ. Cột theo lựa chọn; hàng theo giới tính đã chọn và màn hiện tại/mục tiêu. Ảnh trang trí ẩn khỏi cây truy cập, nhãn chữ giữ nghĩa lựa chọn. Không sao chép logo hoặc artwork Eatr.
- **Trường số / đơn vị / thang 1–5:** trường số cao tối thiểu 68px, viền 2px, padding 15px 20px và chừa 56px phía phải cho đơn vị; label luôn hiện. Chuyển cm/kg và ft/lb bằng hai nút aria-pressed. Thang 1–5 có năm nút đều nhau, hai nhãn đầu/cuối và trạng thái chọn rõ; câu tự nhận xét có nút Bỏ qua.
- **CTA / tiến độ:** nút tiếp tục cao tối thiểu 68px (60px trên mobile), xanh lá/chữ trắng, disabled giữ opacity 1 với màu riêng. Focus-visible outline 3px, offset 4px. Năm mốc nhóm có nhãn truy cập, nhóm hiện tại dùng aria-current="step"; màn mới đưa focus vào H1. Nút bỏ qua là chữ gạch dưới với vùng bấm 44px.
- **Lịch:** mỗi ngày có hai ô trưa/tối dùng checkbox native, shortcut cả tuần và tổng số bữa/người.
- **Xác nhận gọn:** năng lượng ước tính và các tiêu chí chính hiện trước. Thẻ năng lượng padding 20px ở mọi viewport, số chính 46px (40px mobile); phép tính nằm trong native details mặc định đóng, nhãn “Cách tính năng lượng ước tính”. Các dòng tóm tắt padding dọc 10px, nút Chỉnh nằm cùng dòng giá trị và wrap khi cần. Chi tiết câu trả lời, “Gợi ý theo thói quen của bạn” và “Dữ liệu của bạn được dùng thế nào?” cũng dùng native details mặc định đóng; gợi ý thói quen chỉ có khi có nội dung. Thẻ lượt padding 18px, opt-in lưu hồ sơ và CTA vẫn hiện trực tiếp để khách kiểm tra trước khi tạo. Đồ thị mục tiêu chỉ minh họa số người dùng nhập, không dự báo kết quả hoặc ngày đạt cân nặng.

`qa/ui-metrics.json` là bằng chứng lịch sử của giao diện trước đợt sửa khảo sát, ở các viewport 1440×900, 768×1024, 390×844 và 360×800; không dùng số route hoặc số test cũ để xác nhận 38 màn hiện tại. Tài liệu này ghi lại source, không thay cho đánh giá ảnh chụp mới hay chứng nhận WCAG. Provider AI live cũng chưa được xác nhận bởi lượt cập nhật tài liệu; trạng thái mô phỏng/fallback phải giữ nhãn theo sản phẩm.

## Do's and Don'ts

### Do:

- Do giữ label luôn hiện, đơn vị rõ và thông báo lỗi cạnh trường.
- Do dùng ảnh đúng món, alt tiếng Việt và chú thích ảnh minh họa.
- Do giữ tổng kết sau nội dung khi bố cục chuyển một cột.
- Do kiểm tra bàn phím, tiếng Việt, hình dạng đúng phạm vi và tràn trang ở bốn viewport QA.
- Do giữ mỗi màn khảo sát tập trung vào một câu, cho bỏ qua câu nhạy cảm và cho chỉnh lại trước khi tạo thực đơn.

### Don't:

- Don't thêm font thứ ba, gradient, shadow hoặc carousel; pill và góc bo chỉ dùng theo ngoại lệ khảo sát đã ghi.
- Don't biến kho, đơn hoặc phiếu sơ chế thành lưới thẻ trang trí; lịch/ô menu, thẻ thư viện/gói bếp và ô bữa trong gói tuần là các bố cục thao tác đã được yêu cầu và ghi ở trên.
- Don't dùng màu làm dấu hiệu trạng thái duy nhất hoặc bỏ nhãn mô phỏng.
- Don't mở rộng palette hoặc góc bo của khảo sát sang cửa hàng/bếp, sao chép artwork Eatr hoặc hứa ngày đạt cân nặng.
