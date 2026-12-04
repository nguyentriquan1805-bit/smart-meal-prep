ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_lunch_window text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS preferred_evening_window text;
ALTER TABLE customer_addresses ADD COLUMN IF NOT EXISTS preferred_window text;

CREATE TABLE IF NOT EXISTS customer_support_tickets (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id text REFERENCES orders(id) ON DELETE SET NULL,
  delivery_id text REFERENCES deliveries(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (
    category IN (
      'MISSING_SEASONING',
      'DAMAGED_INGREDIENT',
      'LATE_DELIVERY',
      'WRONG_ITEM',
      'OTHER'
    )
  ),
  subject text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_REVIEW', 'RESOLVED')),
  kitchen_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS support_tickets_user_idx
  ON customer_support_tickets(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS password_resets (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  identifier text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_resets_user_idx
  ON password_resets(user_id, created_at DESC);
