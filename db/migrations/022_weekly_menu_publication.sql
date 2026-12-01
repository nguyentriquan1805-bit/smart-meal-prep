-- Reviewing a menu makes it visible; stock and service approval still control sales.
ALTER TABLE kitchen_weekly_selections
  ADD COLUMN reviewed_at timestamptz,
  ADD COLUMN reviewed_by text REFERENCES users(id),
  ADD COLUMN reviewed_recipes jsonb NOT NULL DEFAULT '[]'::jsonb;
