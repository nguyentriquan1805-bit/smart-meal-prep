CREATE TABLE recipe_sources (
  id text PRIMARY KEY,
  url text NOT NULL UNIQUE,
  data jsonb NOT NULL,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
-- Older generated demo drafts have no web provenance. Preserve records/history
-- while removing them from the current menu workflow.
UPDATE recipes SET data=data || '{"retiredMenu":true}'::jsonb
WHERE data->'menuSlot'->>'cycleId' IN (
  SELECT id FROM kitchen_menu_cycles c WHERE c.status='DRAFT' AND NOT EXISTS (
    SELECT 1 FROM recipes r WHERE r.data->'menuSlot'->>'cycleId'=c.id AND r.data ? 'source'
  )
);
UPDATE kitchen_menu_cycles c SET status='ARCHIVED'
WHERE c.status='DRAFT' AND NOT EXISTS (
  SELECT 1 FROM recipes r WHERE r.data->'menuSlot'->>'cycleId'=c.id AND r.data ? 'source'
);
