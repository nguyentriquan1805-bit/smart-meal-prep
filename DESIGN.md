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

Riêng khảo sát `/planner` theo thay đổi người dùng yêu cầu ngày 23/11/2026 và 35 ảnh tham chiếu Eatr: nền mint, chữ navy, xanh lá cho thao tác, toàn bộ chữ Be Vietnam Pro và thẻ trắng bo góc. Đây là ngoại lệ trong phạm vi khảo sát; cửa hàng và bếp giữ hệ kem/ô-liu/Lora/góc vuông. Hai sprite tạo riêng tách chân dung/sinh hoạt khỏi vóc dáng hiện tại/mục tiêu, không dùng logo hoặc artwork Eatr; hướng cụ thể nằm ở `docs/quiz-direction.md`.

**Key Characteristics:**

- Giấy kem và ô-liu làm nền tảng.
- Headline Lora; thao tác và dữ liệu Be Vietnam Pro.
- Cửa hàng và bếp có góc vuông; phân cấp bằng chữ, ảnh và đường chia.
- Thực đơn theo dòng, vận hành theo bảng.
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
| Bếp | Rail 216px, bảng theo tác vụ | Menu ngang có wrap | Padding 20px; bảng cuộn trong vùng riêng |
| Drawer | Cạnh phải, tối đa 640px | Giữ cạnh phải | Toàn màn hình, cao 100dvh |

Tại ≤1150px, commerce chuyển 7:5, gap 32px; rail bếp còn 185px. Tổng kết sticky cách trên 24px ở desktop, về static tại ≤850px. Bảng bếp có min-width 650px; không làm tràn toàn trang. Bản in ẩn nav, toolbar và nút; giữ phiếu chuẩn bị liền khối.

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
- **Dòng bữa / bảng:** thực đơn chia theo ngày, trưa trước tối, có ảnh và hành động riêng. Bếp dùng bảng 14px, header soft leaf, ô padding 16px 14px; input bảng cao 44px.
- **Trạng thái / thông báo:** nhãn chữ góc vuông; notice dùng status, lỗi dùng alert và chỉ dẫn. Màu hỗ trợ thông tin, không thay nội dung.
- **Drawer:** native dialog, focus vào nút đóng, Esc đóng, trả focus về nút mở. Chi tiết món giữ ảnh, nguyên liệu, gram/ml, kcal ước tính và hướng dẫn theo bước.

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
- Don't biến thực đơn hay bảng vận hành thành lưới thẻ trang trí.
- Don't dùng màu làm dấu hiệu trạng thái duy nhất hoặc bỏ nhãn mô phỏng.
- Don't mở rộng palette hoặc góc bo của khảo sát sang cửa hàng/bếp, sao chép artwork Eatr hoặc hứa ngày đạt cân nặng.

