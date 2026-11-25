CREATE TABLE weekly_ingredient_stock (
 week_start text NOT NULL, ingredient_id text NOT NULL REFERENCES ingredients(id),
 expected numeric NOT NULL DEFAULT 0 CHECK(expected>=0), actual numeric CHECK(actual>=0),
 reserved numeric NOT NULL DEFAULT 0 CHECK(reserved>=0), PRIMARY KEY(week_start,ingredient_id)
);
CREATE TABLE weekly_reservations (
 order_id text NOT NULL REFERENCES orders(id), week_start text NOT NULL,
 ingredient_id text NOT NULL REFERENCES ingredients(id), quantity numeric NOT NULL CHECK(quantity>0),
 PRIMARY KEY(order_id,week_start,ingredient_id)
);
ALTER TABLE stock_imports ADD COLUMN week_start text;
UPDATE stock_imports SET week_start=(SELECT date_trunc('week',MIN(r->>'day')::date)::date::text FROM jsonb_array_elements(rows) r);
INSERT INTO weekly_ingredient_stock(week_start,ingredient_id,expected,actual)
SELECT si.week_start,r->>'ingredientId',SUM((r->>'quantity')::numeric),SUM((r->>'quantity')::numeric)
FROM stock_imports si CROSS JOIN LATERAL jsonb_array_elements(si.rows) r
GROUP BY si.week_start,r->>'ingredientId';
INSERT INTO weekly_reservations
SELECT r.order_id,date_trunc('week',r.day::date)::date::text,r.ingredient_id,SUM(r.quantity)
FROM reservations r JOIN orders o ON o.id=r.order_id AND NOT o.kitchen_archived
JOIN weekly_ingredient_stock ws ON ws.week_start=date_trunc('week',r.day::date)::date::text AND ws.ingredient_id=r.ingredient_id
GROUP BY r.order_id,date_trunc('week',r.day::date)::date::text,r.ingredient_id;
UPDATE weekly_ingredient_stock ws SET reserved=COALESCE((SELECT SUM(quantity) FROM weekly_reservations wr WHERE wr.week_start=ws.week_start AND wr.ingredient_id=ws.ingredient_id),0);
UPDATE recipes SET data=data||'{"retiredMenu":true}'::jsonb,status=CASE WHEN status='SELLING' THEN 'APPROVED' ELSE status END
WHERE id IN (SELECT e->>'recipeId' FROM kitchen_menu_cycles c CROSS JOIN LATERAL jsonb_array_elements(c.data->'entries') e WHERE c.data->>'version' IS NULL);
UPDATE meal_kits k SET active=false WHERE EXISTS(SELECT 1 FROM kitchen_menu_cycles c WHERE c.data->>'version' IS NULL AND k.id LIKE c.id||'-week-%');
UPDATE kitchen_menu_cycles SET status='ARCHIVED' WHERE data->>'version' IS NULL;
