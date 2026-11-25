ALTER TABLE ingredients ADD COLUMN inventory_mode text NOT NULL DEFAULT 'DAILY' CHECK(inventory_mode IN ('DAILY','PANTRY'));
ALTER TABLE ingredients ADD COLUMN archived_at timestamptz;
UPDATE ingredients SET inventory_mode='PANTRY' WHERE id IN ('sauce','spice');
CREATE TABLE inventory_state(id integer PRIMARY KEY CHECK(id=1), revision integer NOT NULL DEFAULT 1);
INSERT INTO inventory_state VALUES(1,1);
CREATE TABLE inventory_stock(
 day text NOT NULL, ingredient_id text NOT NULL REFERENCES ingredients,
 planned numeric NOT NULL DEFAULT 0 CHECK(planned>=0),
 received numeric NOT NULL DEFAULT 0 CHECK(received>=0),
 consumed numeric NOT NULL DEFAULT 0 CHECK(consumed>=0 AND consumed<=received),
 PRIMARY KEY(day,ingredient_id)
);
CREATE TABLE inventory_events(id text PRIMARY KEY, kind text NOT NULL, actor text NOT NULL REFERENCES users,
 payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE inventory_plan_weeks(week_start text PRIMARY KEY, file_hash text NOT NULL);
CREATE TABLE inventory_allocations(
 order_id text NOT NULL REFERENCES orders, day text NOT NULL, shift text NOT NULL,
 ingredient_id text NOT NULL REFERENCES ingredients, quantity numeric NOT NULL CHECK(quantity>0),
 status text NOT NULL DEFAULT 'RESERVED' CHECK(status IN ('RESERVED','CONSUMED','RELEASED')),
 PRIMARY KEY(order_id,day,shift,ingredient_id)
);
CREATE TABLE kitchen_menu_days(cycle_id text NOT NULL REFERENCES kitchen_menu_cycles,day text NOT NULL,
 published_by text NOT NULL REFERENCES users,published_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(cycle_id,day));
-- Uploaded files were forecasts. Recover their dates, never actual receipts.
WITH latest AS (SELECT DISTINCT ON (week_start) * FROM stock_imports WHERE week_start IS NOT NULL ORDER BY week_start,created_at DESC),
 rows AS (SELECT r FROM latest CROSS JOIN LATERAL jsonb_array_elements(rows) r)
INSERT INTO inventory_stock(day,ingredient_id,planned)
 SELECT r->>'day',r->>'ingredientId',SUM((r->>'quantity')::numeric) FROM rows
 WHERE EXISTS(SELECT 1 FROM ingredients i WHERE i.id=r->>'ingredientId')
 GROUP BY r->>'day',r->>'ingredientId';
-- Existing publications need a fresh daily receipt check; history stays intact.
UPDATE meal_kits SET active=false WHERE data ? 'recipeOptions';
UPDATE recipes SET status='APPROVED' WHERE data ? 'menuSlot' AND status='SELLING';
UPDATE kitchen_menu_cycles SET status='DRAFT' WHERE status='PUBLISHED';
INSERT INTO inventory_allocations(order_id,day,shift,ingredient_id,quantity)
 SELECT o.id,d.day,d.shift,p->>'id',SUM((p->>'quantity')::numeric)
 FROM orders o JOIN deliveries d ON d.order_id=o.id
 CROSS JOIN LATERAL jsonb_array_elements(o.snapshot->'meals') m
 CROSS JOIN LATERAL jsonb_array_elements(m->'parts') p
 WHERE NOT o.kitchen_archived AND d.status IN ('CONFIRMED','PREPARING')
 AND m->>'deliveryDay'=d.day AND m->>'shift'=d.shift
 GROUP BY o.id,d.day,d.shift,p->>'id';
