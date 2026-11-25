---
version: 1
slug: src-components-dailyinventory-tsx
primary_target: src/components/DailyInventory.tsx
related_targets: [src/components/KitchenMenu.tsx, src/components/StockImport.tsx, src/app/kitchen.css]
---

# Daily kitchen inventory
Mode: Operate. Scope: /kitchen/ingredients, StockImport, daily publication in KitchenMenu.

## Direction contract
THESIS: Show what arrives on each day and separate a forecast from food actually available to cook.
OWN-WORLD: Extend the existing cream and olive kitchen workspace, square controls, Be Vietnam Pro, ruled calendar columns and tabular quantities. No new artwork.
STORY: Weekly plans automatically supply a proposed receipt for each scheduled day. When that day arrives, the kitchen normally confirms the prepared list unchanged; editing before receipt is optional. After receipt, staff can still add/remove ingredients or adjust totals. Confirmation, never the passage of time alone, creates actual stock. Pantry stock carries forward and published meals continue to require human checks.
FIRST VIEWPORT: Preserve the week calendar and direct day actions. The selected unconfirmed day shows a prepared receipt with names, quantities and Confirm planned receipt as its primary action, plus optional adjustment before receipt. After confirmation the entry point becomes Add/remove received ingredients. Original forecast remains visible for comparison below; the interface explains the normal plan-to-receipt path before adjustment details.
FORM: seed: none (pinned), user requests “1 cái lịch ... từng ngày ... nút nhập thêm hàng từng ngày”. Reuse the established kitchen calendar structure and mobile day selector.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
