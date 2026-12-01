CREATE TABLE kitchen_package_images (
 id uuid PRIMARY KEY,
 content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
 content bytea NOT NULL CHECK (octet_length(content) BETWEEN 12 AND 2097152),
 file_name text NOT NULL,
 uploaded_by text NOT NULL REFERENCES users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE kitchen_weekly_packages ADD COLUMN package_images jsonb NOT NULL DEFAULT '[]';
