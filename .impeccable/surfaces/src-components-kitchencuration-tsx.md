---
version: 1
slug: src-components-kitchencuration-tsx
primary_target: src/components/KitchenCuration.tsx
related_targets: [src/components/KitchenMenu.tsx, src/components/CuratedWeeklyPacks.tsx, src/app/kitchen.css, src/lib/curation-service.ts]
---

# Bếp chủ động chọn 42 món và biên soạn gói

Mode: Operate. Ordinary extension; inherit the kitchen's existing cream/olive rectangular controls and shop's incumbent illustrated dishes. Preserve DESIGN.md and sidecar; pre-existing shop typography drift is outside scope.

THESIS: Staff own weekly food selection and package composition. No AI chooses the week's dishes.
OWN-WORLD: Use existing Field, Notice, drawer RecipeForm, recipe cards, tab buttons and review panel. Image compositions are DOM grids of existing selected recipe images, not new raster artwork.
STORY: Import Excel or add recipe → choose individual library recipes → 42 unique weekly dishes, at most 3 per day/meal → refine ingredient weights in existing versioned editor → save week → compose named/ described packages with one fixed lunch and dinner per day → show server-calculated daily and weekly prices and collage → review/publish. Current-week approved packages replace static/demo customer menus. Publication requires 42 week entries, 14 package entries and reviewed recipe versions. Editing a published recipe hides stale packages until re-reviewed. Existing inventory/service opening gate remains in the per-meal review panel.
FIRST VIEWPORT: Week input and selected count with Save week, tabs for library/42 dishes/package builder. Empty library has import/add recovery. Recipe cards offer Choose / Refine / Delete. Package form has the user's four fields (name, description, computed per-day price, existing-image collage), plus the required fixed day/meal grouping controls.
FORM: Scoped functional extension of the existing kitchen. User explicitly asked for staff-owned weekly library selection, refinement of component weights, manual package grouping and four package fields. User also explicitly requested deleting current recipes to reimport. Implemented archival with audit/version checking: 304 recipes removed from live library, 104 orders preserved, full pre-reset recipe backup saved locally. No database test data was inserted into the user's library.

Verification: 47 unit tests pass including isolated PGlite service test for unique slots, server totals/tamper rejection, stale revisions, human approval, permissions and deletion preserving orders. Real empty state and public empty state verified in browser. Populated UI test intercepts ALL business writes and exercises selecting 42, arranging 14 package meals, collage, price preview, and publish request at 1440/390. Snapshots in .impeccable/review/curation. Customer temporary cart remains a tab-local selection, not payment/order integration, as before this task.
