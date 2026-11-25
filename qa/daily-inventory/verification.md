# Daily inventory verification — 2026-11-25

## Daily receipt editing follow-up

- Migration 013 records a confirmed receipt day; actual totals then replace forecast allowances, including omitted ingredients and a confirmed day with zero receipts.
- Every calendar cell has Nhập/Sửa. The editor preloads forecast before first confirmation, then saved actual totals; save replaces the entire day rather than incrementing quantities.
- Browser test passed: open the selected day's Sửa button, change 500g to 250g, save, verify actual=250g while original plan=500g, verify draft budget=250g, reject stale revision, require publication again and reopen saved values. Desktop/mobile captures refreshed at 08:12:53 on 25Nov2026. Fixtures restored/removed afterward.
- 35 unit tests, two isolated database tests, production build and lint passed. Database checks cover omitted/added ingredients, empty receipt day, idempotency, stale edits, consumed-stock and reservation guards, pantry carryover and reset metadata. No real AI call.
- Fresh finish review after the user's concrete correction: **ship**, scoped to per-day entry/editing and replacement UX. Documenter confirmed incumbent tokens/primitives; design artifacts unchanged. Detector reconcile-detector.json is empty.
- Current local build includes the later backend-only reset-metadata correction. No visual changes after captures/review. No commit/push/deployment.

Shipped scope: dated weekly forecasts, separate daily receipts, pantry carryover, actual-only sales/reservations, FIFO consumption on packing, selectable clear preview/confirmation and daily human publication.

- Migration 012 applied locally. Historical uploaded rows recovered as forecasts; no seed/forecast promoted to actual receipts.
- Production build passed; TypeScript passed.
- Unit suite: 34 passed.
- Isolated database test passed: dated import split, duplicate forecast handling, actual-only availability, idempotent receipts, pantry FIFO, one-time consumption, clear reservation guard, stale-preview rejection, scoped actual reset and soft catalog reset. Tests use session-local tables and rollback.
- New browser integration passed: recipe approval and actual receipt are independent publication gates; duplicate receipt does not add twice; customer sees published day; Excel download has current forecast instructions/catalog; desktop/mobile calendar, receipt and clear confirmation work; no document overflow at 360px.
- This round did not rerun the older E2E suite built around pooled weekly stock; the new integration targets the replacement contract. No real AI call was made.
- Fixture cleanup confirmed: QA fresh/pantry ingredients 0; remaining actual receipt rows 0; published QA days 0; real CLEAR audit events 0. User inventory was not cleared.
- Impeccable finish review: **ship**, scoped to daily inventory and daily publication UI. Documenter checked incumbent palette/type/primitives and preserved DESIGN.md plus schema-2 sidecar with 22 specimens. Existing operational prose about weekly stock in those design artifacts remains historical drift; current workflow is documented in PRODUCT.md and docs/kitchen-workflow.md.
- Detector ran once. Four old 10/11/12px caption advisories were resolved to the incumbent 13px step before final captures; no additional detector run.

Captures: inventory-1440.png and inventory-360.png are full-page captures at viewport 1440×900 and 360×800. Receipt/clear mobile captures are viewport 360×800. Publication captures are viewport 1440×900 and 360×800, scrolled to the approval section. Rows labelled “kiểm thử tổng hợp” are synthetic fixtures, removed after the run. No new product raster assets.

Local server: http://127.0.0.1:3000/kitchen/ingredients, normal existing configuration. Database: local PGlite on 54329. No commit, push or deployment.

## Prepared daily proposal follow-up

- Corrected normal flow: weekly forecast prepares each scheduled day’s receipt automatically. On arrival, Confirm planned receipt records the prepared list unchanged; adjustment before receipt is secondary, and later add/remove remains available. No actual stock is created just because the date arrives.
- Proposal browser integration passed on an otherwise empty past day, with synthetic labelled ingredients. Checked future-day confirmation disabled, prepared names/quantities, prefilled editor, direct unchanged confirmation, then removing a planned ingredient and adding an unplanned ingredient after receipt. Own temporary rows, receipt markers, events and newly created shifts were cleaned up.
- Existing daily approval/actual-stock browser integration also passed with the updated wording; these are two distinct successful scoped runs. The first combined run exposed fixture pool sharing after pool.end(), corrected by a dedicated one-connection fixture pool in the new spec.
- Production build, 35 unit tests, lint and whitespace checks passed. No backend inventory rules, actual receipts or real AI calls added by this UI extension.
- Fresh full finish review following the user correction: ship for prepared proposal, normal confirmation and optional adjustment UX. Documenter confirmed incumbent system; DESIGN.md and schema-2 sidecar unchanged. proposal-detector.json is empty.
- Captures: proposal-1440.png and proposal-360.png full-page at 1440×900/360×800; proposal-editor-360.png viewport; proposal-received-360.png full-page after optional editing. Test server used port3001 and stopped afterward; the user-owned server on3000 was not stopped. Restart CHAY-LOCAL.cmd after stopping its existing console to load the new production build.
