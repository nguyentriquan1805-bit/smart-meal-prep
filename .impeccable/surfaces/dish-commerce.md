---
version: 1
slug: dish-commerce
primary_target: src/components/DishDetail.tsx
related_targets: [src/components/ShoppingCart.tsx, src/components/ProductReviews.tsx, src/components/CuratedWeeklyPacks.tsx, src/components/HomeMenuCarousel.tsx]
mode: operate
---

## Direction contract

THESIS: Browse meals without interruption, then explicitly open the cart to check out. Clicking a dish's image or name opens its own page.

OWN-WORLD: Extend the incumbent À Point cream, green, red and mustard palette and configured fonts. Keep dish artwork and header/footer. Ordinary extension; preserve existing DESIGN.md and design.json, whose older token descriptions predate the current brand.

STORY: Pick a meal in place, see quantity one, increase/decrease it, continue browsing, and retain selections across pages/reloads. Open the cart explicitly for payment. Dish and package detail pages end with real customer ratings, comments and photos, including login, empty, loading, retry and author-delete states.

FIRST VIEWPORT: Menu grid keeps images uniform and action rows pinned 20px above each card's bottom. Dish detail pairs one large image with name, description, serving day, nutrition, price and quantity; ingredients and cooking steps follow.

FORM: Existing product-page pattern, code-led; seed: none (pinned). User asks for detail pages like existing packages. Buttons change from green to red and lift on hover; reduced motion preserves color without movement.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

No new shipping raster assets. QA uses existing user artwork. Review images are stored in PostgreSQL; customer login required to post, three images maximum. Cart checkout reprices live offers on the server and keeps existing order confirmation.
