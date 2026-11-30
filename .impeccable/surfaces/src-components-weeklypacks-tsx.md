---
version: 1
slug: src-components-weeklypacks-tsx
primary_target: src/components/WeeklyPacks.tsx
related_targets: [src/lib/weekly-packs.ts, src/app/globals.css]
---

# Gói ăn theo phong cách

Mode: Operate. Ordinary extension of the current À Point shop. Preserve the current inherited typography, cream dotted background, green navigation, existing dish illustrations and red package actions; do not replace the visual world or update DESIGN.md.

THESIS: Choose one of five culinary styles first, then choose days while keeping every lunch/dinner pair fixed.
OWN-WORLD: Inherit the live shop and WeeklyPacks CSS. Existing cream/green/brown/red tokens and display/sans fonts remain; scope new controls under .wp-styles. No new assets. Existing DESIGN.md describes an older olive/Lora world: report that pre-existing drift, do not repair it.
STORY: /weekly-packs shows Everyday Balance, Asian Comfort, Diverse Mix, Fresh Rotation, Home-style Mix with the user's exact briefs. Each detail defaults to its seven specified lunch/dinner pairs. Days (3/4/5/6/7 quick presets or arbitrary weekdays), and servings are options inside each package. Meals cannot be replaced or restored from old custom choices. Totals sum selected dish prices. Save restores the chosen package in this tab and explicitly does not create an order.
FIRST VIEWPORT: Five style-based image package links in the existing responsive grid, followed by package detail with dish gallery and day controls; calendar sits underneath controls in the right-hand information column like the supplied Fitfood reference. Each selected day is one horizontal row: day marker, lunch picture/name, dinner picture/name. The same two-meal row remains horizontal on mobile, with no breakfast and no dropdowns. Selecting days filters the board and gallery.
FORM: Ordinary extension; no concept/world replacement or comp tournament. User: “có 5 gói theo 5 phong cách này đừng làm theo ngày mà cái ngày này sẽ là cái option để lựa chọn ngày tinh chỉnh trong từng gói”. Names, briefs and all 35 menu pairs are in src/lib/weekly-packs.ts exactly as supplied. Preserve the inherited shop world. No invented health claims, subscription promises or arbitrary legacy-kit checkout. A true backend mapping/payment flow is outside this UI change; button says Save selection and does not claim an order.

Latest user clarification: “PICK CỐ ĐỊNH THEO BỮA VÀ THEO NGÀY ... TRƯỚC DẤU / LÀ BUỔI TRƯA VÀ SAU DẤU / LÀ BUỔI TỐI”. References: C:/Users/DELL/AppData/Local/Temp/codex-clipboard-383b7f15-43e6-4248-b511-29b688f3f9a2.png and codex-clipboard-fcc1d936-cbb3-4cff-8841-d03138a6db9b.png. Adapt references to the inherited illustrated dish images and omit breakfast. Red board frame and arrow day labels are intentional reference-driven geometry.

Verification: exact codes and lunch/dinner validity for all five packs; nonconsecutive days; quantities/prices; empty state; ignore legacy custom meal cache; restore selected days/servings; mobile 360px and desktop 1440px; all image loads. Tests in tests/weekly-packs.test.ts and tests/e2e/weekly-packs.spec.ts. Captures and detector in .impeccable/review/weekly-packs.

Current-week dates: list/detail labels and each weekday show the live Monday–Sunday date range in Asia/Ho_Chi_Minh. A 30-second refresh and focus/visibility refresh update an already-open tab at the week boundary. Render begins without date strings until client hydration to avoid server/browser clock mismatch. Saved v3 selections carry weekStart; stale dated selections are not restored. Fixed meal codes stay unchanged.
