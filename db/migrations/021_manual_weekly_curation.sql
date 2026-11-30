ALTER TABLE recipes ADD COLUMN archived_at timestamptz;
CREATE TABLE kitchen_weekly_selections (
 week_start text PRIMARY KEY,
 entries jsonb NOT NULL DEFAULT '[]',
 revision integer NOT NULL DEFAULT 0,
 updated_by text REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE kitchen_weekly_packages (
 id text PRIMARY KEY, week_start text NOT NULL REFERENCES kitchen_weekly_selections(week_start),
 name text NOT NULL, description text NOT NULL DEFAULT '', entries jsonb NOT NULL DEFAULT '[]',
 active boolean NOT NULL DEFAULT false, revision integer NOT NULL DEFAULT 1,
 updated_by text REFERENCES users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX kitchen_weekly_packages_week ON kitchen_weekly_packages(week_start,active);
