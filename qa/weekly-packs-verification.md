# Weekly style packages — local verification, 2026-11-30

Scope: replace day-count package identities with Everyday Balance, Asian Comfort, Diverse Mix, Fresh Rotation and Home-style Mix. Days are selected inside each style. The exact seven lunch/dinner pairs supplied by the user are in `src/lib/weekly-packs.ts`.

- 44 unit tests pass, including exact matrix/slot checks and nonconsecutive-day/two-person price checks.
- 2 browser tests pass: all five package routes and default menus, per-day checkboxes, fixed meals with no dropdowns, serving changes, day-cache restore, legacy custom-meal cache ignored, empty selection, horizontal lunch/dinner row at 360px with no overflow.
- TypeScript and targeted ESLint pass.
- Fresh list/detail renders at 1440px and 360px have no horizontal overflow and all dish images loaded. Captures: `.impeccable/review/weekly-packs/`; measured values in `metrics.json`.
- A pre-existing mobile header overflow was fixed by adjusting narrow-screen padding/gap and the logo text size.
- Detector ran once over the component/global CSS. Global stylesheet findings largely describe pre-existing DESIGN.md drift; no new component findings. Existing design files were preserved.

Behavior boundary: prices sum selected catalog dishes (1 or 2 people), exclude shipping, and do not reserve inventory. Save selection writes only the current tab's package configuration and explicitly says that no order was created. The prior unrelated 3/5-dinner kit shortcut was removed so choosing a style cannot silently check out a different package. A purchase flow for these catalog configurations still requires approved recipe/date mapping and a server quote; no claim of a completed order is made.

No database writes, real AI calls, payment calls, commits, GitHub pushes or deployments were made for this change.

Latest correction: before slash = lunch, after slash = dinner. Meals are fixed to the supplied 35 pairs, no replacements. A horizontal day/lunch/dinner board follows the user screenshots, omits breakfast, lives below the right info column, and only contains selected days. Gallery is filtered to the same selected days. Ingredient/allergen details remain available under the board.

Current-week update: 4 targeted unit tests and 3 browser scenarios passed, including Sunday-to-Monday Vietnam midnight rollover in an open tab and a week spanning two years. Date range and day labels update automatically; fixed menu codes do not rotate. TypeScript and targeted lint pass.
