CREATE TABLE knowledge_articles (
  id uuid PRIMARY KEY,
  article_code text NOT NULL UNIQUE CHECK (article_code ~ '^[A-Z0-9][A-Z0-9_-]{0,39}$'),
  category text NOT NULL CHECK (category IN ('nutrition', 'training')),
  title text NOT NULL DEFAULT '',
  excerpt text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  content text NOT NULL DEFAULT '',
  references_markdown text NOT NULL DEFAULT '',
  featured boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','PUBLISHED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  CHECK (status <> 'PUBLISHED' OR (length(trim(title)) > 0 AND length(trim(content)) > 0 AND published_at IS NOT NULL))
);
CREATE INDEX knowledge_articles_public ON knowledge_articles (category, published_at DESC) WHERE status = 'PUBLISHED';

CREATE TABLE knowledge_images (
  id uuid PRIMARY KEY,
  article_id uuid REFERENCES knowledge_articles(id) ON DELETE CASCADE,
  position integer CHECK (position >= 0),
  file_name text NOT NULL,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg','image/png','image/webp')),
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 12 AND 2097152),
  uploaded_by text REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (article_id, position),
  CHECK ((article_id IS NULL) = (position IS NULL))
);
CREATE INDEX knowledge_images_pending ON knowledge_images (created_at) WHERE article_id IS NULL;
