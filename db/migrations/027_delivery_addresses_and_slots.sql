CREATE TABLE IF NOT EXISTS customer_addresses (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT 'Nhà',
  recipient_name text NOT NULL,
  phone text NOT NULL,
  district text NOT NULL,
  street text NOT NULL,
  apartment text NOT NULL DEFAULT '',
  floor text NOT NULL DEFAULT '',
  gate text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS customer_addresses_user ON customer_addresses(user_id, is_default DESC, updated_at DESC);

ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS delivery_window text;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS address jsonb;
ALTER TABLE deliveries ADD COLUMN IF NOT EXISTS address_key text NOT NULL DEFAULT 'default';

CREATE TABLE IF NOT EXISTS delivery_time_slots (
  day text NOT NULL,
  delivery_window text NOT NULL,
  shift text NOT NULL CHECK (shift IN ('LUNCH', 'EVENING')),
  capacity integer NOT NULL DEFAULT 40 CHECK (capacity >= 0),
  booked integer NOT NULL DEFAULT 0 CHECK (booked >= 0),
  cutoff_at timestamptz,
  disabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (day, delivery_window)
);
CREATE INDEX IF NOT EXISTS delivery_time_slots_day ON delivery_time_slots(day, shift);
