# Staff weekly curation — 2026-11-30

Migration 021 adds recipe archival, versioned weekly selections and weekly packages. Staff now choose 42 unique library dishes and slot them into 7 days × lunch/dinner × 3. Existing recipe editor handles per-component weights and human re-review. Staff then choose a fixed lunch/dinner pair per day for each package, enter name and description, and see daily prices and an image collage derived from the selected recipes. Server recalculates prices; it never accepts client price totals. Only explicitly published current-week packages with matching reviewed recipe versions reach the customer catalog.

Archive operations are permission checked, version checked, audited and transactional. Orders and their snapshots are retained. File reimport clears archival on the imported recipe IDs and clears stale review status. No inventory was reset.

Performed as explicitly requested: 304 existing recipes archived, 0 live recipes remain, 104 orders retained. Pre-reset backup: `.local/backups/library-before-reset-1796011959869.json`. The one-off reset script was removed after use.

Validation:
- 47 unit tests passed, including a new isolated PGlite workflow test.
- Browser verified real empty library, selected-week empty state, package form, Excel import panel and public empty catalog.
- Populated UI test used intercepted business requests only: select 42 recipes, save week, choose 14 meals, calculated-price preview, existing-image collage, publish request; no test recipes were written into the user's database.
- TypeScript and targeted ESLint passed.
- Desktop 1440 and mobile 390 captures are under `.impeccable/review/curation`.

Boundary: package cart remains a temporary browser selection; this change does not introduce payment or a new checkout/reservation path. Existing per-meal stock and service checks remain available in the human-review section.
