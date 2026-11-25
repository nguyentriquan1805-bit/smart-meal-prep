ALTER TABLE recipes ADD COLUMN reviewed_by text REFERENCES users(id);
ALTER TABLE recipes ADD COLUMN reviewed_at timestamptz;
ALTER TABLE orders ADD COLUMN kitchen_archived boolean NOT NULL DEFAULT false;
CREATE TABLE stock_imports (
 id text PRIMARY KEY, file_hash text UNIQUE NOT NULL, filename text NOT NULL,
 imported_by text NOT NULL REFERENCES users(id), rows jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE kitchen_menu_cycles (
 id text PRIMARY KEY, start_day text NOT NULL, status text NOT NULL DEFAULT 'DRAFT',
 data jsonb NOT NULL, created_by text NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
