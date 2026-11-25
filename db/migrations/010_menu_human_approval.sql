ALTER TABLE kitchen_menu_cycles ADD COLUMN published_by text REFERENCES users(id);
ALTER TABLE kitchen_menu_cycles ADD COLUMN published_at timestamptz;
-- Existing publications have no recorded whole-menu confirmation. Keep their
-- data and order snapshots; require an explicit kitchen confirmation again.
UPDATE meal_kits k SET active=false WHERE EXISTS (
 SELECT 1 FROM kitchen_menu_cycles c WHERE c.status='PUBLISHED' AND k.id=c.id||'-week'
);
UPDATE recipes r SET status='APPROVED' WHERE EXISTS (
 SELECT 1 FROM kitchen_menu_cycles c WHERE c.status='PUBLISHED' AND r.data->'menuSlot'->>'cycleId'=c.id
);
UPDATE kitchen_menu_cycles SET status='DRAFT' WHERE status='PUBLISHED';
