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
rounded:
  none: "0px"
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
---

# Design System: Smart Meal-Prep

## Overview

**Creative North Star: "Bữa nhà, nguyên liệu đã chuẩn bị."**

Bữa nhà là điểm tựa: giấy kem, xanh ô-liu, chữ serif cho nội dung hướng khách và ảnh nguyên liệu có ánh sáng tự nhiên. Đây là hướng người dùng đã chỉ định trong docs/brief.txt; tài liệu ghi lại bản đã xây, không mở một hướng thị giác mới.

Giao diện khách có nhịp thoáng, còn khu bếp dùng cùng màu và chữ nội dung với mật độ cao hơn. Ảnh ImageGen tạo riêng minh họa kit và thành phẩm; chú thích phải phân biệt hàng nhận được với món sau khi tự nấu (xem ASSETS.md).

**Key Characteristics:**

- Giấy kem và ô-liu làm nền tảng.
- Headline Lora; thao tác và dữ liệu Be Vietnam Pro.
- Mọi góc vuông; phân cấp bằng chữ, ảnh và đường chia.
- Thực đơn theo dòng, vận hành theo bảng.

## Colors

Tên và giá trị chuẩn nằm trong frontmatter, lấy từ `src/app/globals.css`.

Tonal ramp trong sidecar là dải OKLCH tổng hợp để xem màu trong panel, không phải bảng màu bổ sung đang dùng trên giao diện.

### Primary

- **Olive / Olive hover:** CTA, đường nhấn, trạng thái chọn và rail bếp.
- **Soft leaf:** nền lựa chọn, tóm tắt dinh dưỡng và vùng thông tin.

### Neutral

- **Paper / Surface:** nền trang và bề mặt form, bảng, tổng kết, drawer.
- **Ink / Muted:** nội dung chính và thông tin phụ.
- **Line / Input:** đường phân cách và viền trường; viền trường đậm hơn đường chia.
- **White:** chữ trên ô-liu; **Backdrop:** lớp che modal.

Error và Focus là màu chức năng, đi cùng chữ lỗi hoặc outline. CSS có khai báo `--accent` nhưng chưa dùng; không đưa màu dự trữ này thành quy tắc mở rộng.

**The Cream and Olive Rule.** Giữ nền giấy kem và ô-liu làm bản sắc chính; màu lỗi và focus chỉ phục vụ trạng thái.

## Typography

Font tự host từ Fontsource, subset Việt và Latin. Fallback Lora là Georgia, serif; fallback Be Vietnam Pro là Arial, sans-serif. Nội dung dài giới hạn khoảng 65ch. Số liệu dùng tabular figures và tiền định dạng vi-VN/VND.

Frontmatter ghi kiểu desktop mặc định; CSS có biến thể theo ngữ cảnh. Hero qua 54px tại ≤1150px, 46px tại ≤850px, rồi 40px/1.12 tại ≤600px. Mobile: H1 trang 34px/1.15, H2 28px/1.22, H3 22px/1.28; H1 bếp 26px/1.15. Khu bếp dùng H2 21px, H3 17px; caption thường 13px, một số metadata 12px. Label và bảng hiện kế thừa line-height thân bài; không ghi chuẩn 1.4 của brief như đã triển khai.

**The Two Type Voices Rule.** Lora dành cho headline khách; Be Vietnam Pro dành cho nội dung, điều khiển, số liệu và toàn bộ khu bếp.

## Layout

Container khách tối đa 1280px; lề mỗi bên 56px, giảm còn 32px tại ≤1150px và 20px tại ≤600px. Khoảng cách lặp lại theo scale trong frontmatter; khoảng nhỏ 8–16px cho điều khiển, 24–32px cho nhóm, 40–80px cho vùng nội dung. Page mặc định padding trên/dưới 48/80px, mobile 32/48px.

| Vùng | Desktop | ≤850px | ≤600px |
| --- | --- | --- | --- |
| Header | Cao 72px, nav ngang | Nav xuống hàng | Cao 60px, nút mở menu vuông |
| Hero | Chữ/ảnh 5:7, gap 48px | Hai cột 1:1 | Chữ → hai CTA full width → ảnh 4:3 |
| Gói | Hai cột ảnh 4:3, chữ dưới | Hai cột | Một cột |
| Planner | Form tối đa 680px + aside, gap 80px | Một cột, ẩn aside | Padding form 24px 20px; ba bước vẫn cùng route |
| Plan / checkout | Nội dung/tổng kết 8:4, gap 48px | Một cột, tổng kết sau nội dung | Dòng bữa có thumbnail nhỏ và hành động xuống hàng |
| Bếp | Rail 216px, bảng theo tác vụ | Menu ngang có wrap | Padding 20px; bảng cuộn trong vùng riêng |
| Drawer | Cạnh phải, tối đa 640px | Giữ cạnh phải | Toàn màn hình, cao 100dvh |

Tại ≤1150px, commerce chuyển 7:5, gap 32px; rail bếp còn 185px. Tổng kết sticky cách trên 24px ở desktop, về static tại ≤850px. Bảng bếp có min-width 650px; không làm tràn toàn trang. Bản in ẩn nav, toolbar và nút; giữ phiếu chuẩn bị liền khối.

## Elevation & Depth

Hệ thống phẳng: giấy, surface, soft leaf và đường 1px tạo phân cấp. Drawer dùng backdrop trong suốt tối, không có shadow. Không có animation hoặc transition trình diễn; smooth scroll tắt khi prefers-reduced-motion.

**The Flat Surfaces Rule.** Không dùng shadow hoặc gradient; đường chia và lớp màu phẳng tạo phân cấp.

## Shapes

Tất cả khung, ảnh, nút, field, tab, badge, menu, dialog và pseudo-element có radius 0. Radio/checkbox hiển thị ô vuông 18px với dấu chọn và giữ semantics native. Không thêm pill hoặc avatar tròn. Viền thông thường 1px; tiến độ/tab active dùng đường 2px.

## Components

- **Nút:** chính và phụ min-height 48px; inline/icon 44px. Chính dùng ô-liu/chữ trắng, hover đậm; phụ trong suốt, hover soft leaf. CSS hiện dùng padding ngang 20px cho cả hai. Disabled giảm opacity 0.55; nhãn thao tác thể hiện đang xử lý.
- **Field:** input/select cao 48px, padding 12px; label cách 8px, hint/error bên dưới. Textarea từ 96px. Label gắn ID, hint/error nối aria-describedby; input lỗi đổi viền Error. Focus-visible outline 2px, offset 3px.
- **Lựa chọn / tab:** ô chữ nhật, chọn dùng soft leaf và viền ô-liu; tab active có đường dưới. Tab hỗ trợ phím trái/phải, Home/End.
- **Navigation:** trạng thái hiện tại bằng aria-current và đường dưới; mobile dùng menu mở/đóng có nhãn. Rail bếp dùng nền ô-liu và nền soft leaf cho mục hiện tại.
- **Gói / tổng kết:** gói là ảnh 4:3 + chữ + dòng giá, không hộp nổi; tổng kết dùng surface, viền 1px, padding 28px (24px tại ≤1150px).
- **Dòng bữa / bảng:** thực đơn chia theo ngày, trưa trước tối, có ảnh và hành động riêng. Bếp dùng bảng 14px, header soft leaf, ô padding 16px 14px; input bảng cao 44px.
- **Trạng thái / thông báo:** nhãn chữ góc vuông; notice dùng status, lỗi dùng alert và chỉ dẫn. Màu hỗ trợ thông tin, không thay nội dung.
- **Drawer:** native dialog, focus vào nút đóng, Esc đóng, trả focus về nút mở. Chi tiết món giữ ảnh, nguyên liệu, gram/ml, kcal ước tính và hướng dẫn theo bước.

Bằng chứng đã có: `qa/ui-metrics.json` ghi 14 route tại 1440×900, 768×1024, 390×844 và 360×800; suite được báo cáo 9 E2E + 8 unit. Đây không phải chứng nhận WCAG: source detector trả [] và URL detector thất bại, nên không suy ra accessibility đầy đủ. Tài liệu không xác nhận provider AI live; trạng thái mô phỏng/fallback phải giữ nhãn theo sản phẩm.

## Do's and Don'ts

### Do:

- Do giữ label luôn hiện, đơn vị rõ và thông báo lỗi cạnh trường.
- Do dùng ảnh đúng món, alt tiếng Việt và chú thích ảnh minh họa.
- Do giữ tổng kết sau nội dung khi bố cục chuyển một cột.
- Do kiểm tra bàn phím, tiếng Việt, góc vuông và tràn trang ở bốn viewport QA.

### Don't:

- Don't thêm font thứ ba, gradient, shadow, pill hoặc carousel.
- Don't biến thực đơn hay bảng vận hành thành lưới thẻ trang trí.
- Don't dùng màu làm dấu hiệu trạng thái duy nhất hoặc bỏ nhãn mô phỏng.

