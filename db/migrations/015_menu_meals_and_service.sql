ALTER TABLE delivery_shifts ADD COLUMN opens_at timestamptz;
ALTER TABLE delivery_shifts ADD COLUMN cutoff_at timestamptz;
ALTER TABLE delivery_shifts ADD COLUMN prep_at timestamptz;
ALTER TABLE delivery_shifts ADD COLUMN handoff_at timestamptz;
ALTER TABLE delivery_shifts ADD COLUMN handoff_end_at timestamptz;
ALTER TABLE delivery_shifts ADD COLUMN capacity_servings integer CHECK(capacity_servings>0);
ALTER TABLE delivery_shifts ADD COLUMN booked_servings integer NOT NULL DEFAULT 0 CHECK(booked_servings>=0);
ALTER TABLE delivery_shifts ADD COLUMN configuration_version integer NOT NULL DEFAULT 1;
ALTER TABLE delivery_shifts ADD COLUMN configured_by text REFERENCES users;
UPDATE delivery_shifts s SET booked_servings=COALESCE((SELECT SUM((m->>'servings')::integer) FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.snapshot->'meals') m WHERE NOT o.kitchen_archived AND m->>'deliveryDay'=s.day AND m->>'shift'=s.shift AND EXISTS(SELECT 1 FROM deliveries d WHERE d.order_id=o.id AND d.day=s.day AND d.shift=s.shift AND d.status NOT IN ('CANCELLED','DELIVERED','HANDED_OFF'))),0);
CREATE TABLE kitchen_menu_meals(
 id text PRIMARY KEY,cycle_id text NOT NULL REFERENCES kitchen_menu_cycles,day text NOT NULL,meal text NOT NULL CHECK(meal IN ('LUNCH','DINNER')),
 content_status text NOT NULL DEFAULT 'DRAFT' CHECK(content_status IN ('DRAFT','PENDING','APPROVED','NEEDS_REVIEW')),
 sale_status text NOT NULL DEFAULT 'WAITING_STOCK' CHECK(sale_status IN ('WAITING_STOCK','WAITING_RECONCILIATION','READY','OPEN','PAUSED','SOLD_OUT','CLOSED')),
 recipe_refs jsonb NOT NULL DEFAULT '[]',version integer NOT NULL DEFAULT 1,approved_by text REFERENCES users,approved_at timestamptz,opened_by text REFERENCES users,opened_at timestamptz,
 UNIQUE(cycle_id,day,meal)
);
CREATE INDEX kitchen_menu_meals_day ON kitchen_menu_meals(day,meal,sale_status);
-- Existing content remains intact. Staff must configure service and review each meal.
INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,content_status)
 SELECT c.id||'-'||(e->>'day')||'-'||(e->>'meal'),c.id,e->>'day',e->>'meal','NEEDS_REVIEW'
 FROM kitchen_menu_cycles c CROSS JOIN LATERAL jsonb_array_elements(c.data->'entries') e WHERE c.status!='ARCHIVED' GROUP BY c.id,e->>'day',e->>'meal';
