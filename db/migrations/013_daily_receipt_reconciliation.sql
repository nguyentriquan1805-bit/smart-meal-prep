CREATE TABLE inventory_days (
 day text PRIMARY KEY,
 confirmed_by text REFERENCES users,
 confirmed_at timestamptz NOT NULL DEFAULT now()
);
-- Preserve actual entries already recorded, including their distinction from plans.
INSERT INTO inventory_days(day)
 SELECT day FROM inventory_stock GROUP BY day HAVING SUM(received)>0;
