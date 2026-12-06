-- LOCAL QA FIXTURE ONLY. Kept outside db/migrations by the owner's request.
-- Owner confirmed on 2026-12-05: one bottle of this oyster sauce is 350 ml.
-- Keep stock/history in bottles and preserve existing mass/nutrition metadata.
-- Only fill a missing conversion; never overwrite an existing verified mapping.
UPDATE ingredients
SET conversions = COALESCE(conversions, '[]'::jsonb) ||
    '[{"unit":"ml","factor":0.002857142857142857,"source":"Chủ bếp xác nhận 05/12/2026: 1 chai = 350 ml"}]'::jsonb,
    version = version + 1
WHERE id = 'dau-hao-2' AND name = 'Dầu hào' AND unit = 'chai'
  AND archived_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(COALESCE(conversions, '[]'::jsonb)) c
    WHERE c->>'unit' = 'ml'
  );
UPDATE inventory_state SET revision = revision + 1 WHERE id = 1;
