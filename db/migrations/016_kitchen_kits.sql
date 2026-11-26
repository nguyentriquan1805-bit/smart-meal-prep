ALTER TABLE deliveries ADD COLUMN version integer NOT NULL DEFAULT 1;
ALTER TABLE deliveries ADD COLUMN issued_by text REFERENCES users;
ALTER TABLE deliveries ADD COLUMN issued_at timestamptz;
ALTER TABLE deliveries ADD COLUMN packed_by text REFERENCES users;
ALTER TABLE deliveries ADD COLUMN packed_at timestamptz;
ALTER TABLE deliveries ADD COLUMN handed_by text REFERENCES users;
ALTER TABLE deliveries ADD COLUMN handed_at timestamptz;
ALTER TABLE deliveries ADD COLUMN delivered_by text REFERENCES users;
ALTER TABLE deliveries ADD COLUMN delivered_at timestamptz;
ALTER TABLE deliveries ADD COLUMN cancellation_reason text;
CREATE TABLE kitchen_kits(
 id text PRIMARY KEY,code text NOT NULL UNIQUE,delivery_id text NOT NULL REFERENCES deliveries,order_id text NOT NULL REFERENCES orders,meal_id text NOT NULL,
 meal_data jsonb NOT NULL,recipient jsonb NOT NULL,checklist jsonb NOT NULL DEFAULT '{}',status text NOT NULL DEFAULT 'WAITING' CHECK(status IN ('WAITING','PREPARED','PACKED','HANDED_OFF','DELIVERED','CANCELLED')),
 version integer NOT NULL DEFAULT 1,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(delivery_id,meal_id)
);
CREATE INDEX kitchen_kits_delivery ON kitchen_kits(delivery_id,status);
INSERT INTO kitchen_kits(id,code,delivery_id,order_id,meal_id,meal_data,recipient,status)
 SELECT md5(d.id||'|'||(m->>'id')),'KIT-'||upper(md5(d.id||'|'||(m->>'id'))),d.id,o.id,m->>'id',m,o.address,
 CASE WHEN d.status IN ('PACKED','HANDED_OFF','DELIVERED','CANCELLED') THEN d.status WHEN d.status='PREPARING' THEN 'PREPARED' ELSE 'WAITING' END
 FROM deliveries d JOIN orders o ON o.id=d.order_id CROSS JOIN LATERAL jsonb_array_elements(o.snapshot->'meals') m WHERE NOT o.kitchen_archived AND m->>'deliveryDay'=d.day AND m->>'shift'=d.shift;
-- Historical consumed allocations remain consumed, with a documented transition.
UPDATE deliveries d SET issued_at=now() WHERE EXISTS(SELECT 1 FROM inventory_allocations a WHERE a.order_id=d.order_id AND a.day=d.day AND a.shift=d.shift AND a.status='CONSUMED');
CREATE TABLE order_revisions(id text PRIMARY KEY,order_id text NOT NULL REFERENCES orders,actor text NOT NULL REFERENCES users,reason text NOT NULL,snapshot jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
