# Existing dish artwork linkage — 2026-11-30

All 42 existing user-created dish images were indexed by exact M01–M42 filename prefix. Forty are JPEG and M28/M41 use the existing JPG assets. Each canonical code/name/image path is recorded in `src/lib/dish-image-library.ts`.

Matching prioritizes explicit dish code, then an embedded code, then a unique full normalized dish name. It does not guess a photo from broad categories such as chicken or beef. Unknown dishes use a neutral SVG placeholder.

- Updated all 42 active recipe records; 42 matched, zero unmatched. Archived recipes remain untouched.
- Original cooking review confirmations preserved because food quantities/instructions were unchanged. Image-only metadata reconciliation is audited separately and keeps existing review state.
- Ma_Mon structured imports, old numbered recipe cards, plain names and the optional eighth code column in the Excel template persist the correct image and code.
- Recipe editor now offers all 42 named/code-labelled assets, automatic code matching and image preview. Staff cards display the code.
- 50 unit tests passed. TypeScript and targeted lint passed. Live browser check verified all 42 image URLs loaded and matched their displayed codes; editor M28 matching and mobile preview worked without saving test editor changes.
- No external image/AI service was called. Source artwork was not modified. No GitHub push.
