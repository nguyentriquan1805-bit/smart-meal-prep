CREATE TABLE IF NOT EXISTS menu_notifications (
  id text PRIMARY KEY,
  email text NOT NULL,
  week_start text NOT NULL,
  user_id text NULL,
  status text NOT NULL DEFAULT 'PENDING',
  ai_subject text NULL,
  ai_body text NULL,
  sent_at timestamptz NULL,
  error text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (email, week_start)
);

CREATE INDEX IF NOT EXISTS menu_notifications_week_status_idx
  ON menu_notifications (week_start, status);
