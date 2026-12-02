CREATE TABLE product_reviews (
  id uuid PRIMARY KEY,
  product_type text NOT NULL CHECK (product_type IN ('DISH','PACKAGE')),
  product_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL CHECK (length(comment) BETWEEN 2 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_reviews_product ON product_reviews(product_type,product_id,created_at DESC,id DESC);
CREATE TABLE review_images (
  id uuid PRIMARY KEY,
  review_id uuid NOT NULL REFERENCES product_reviews(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK(position BETWEEN 0 AND 2),
  content_type text NOT NULL CHECK(content_type IN ('image/jpeg','image/png','image/webp')),
  content bytea NOT NULL CHECK(octet_length(content) <= 2097152),
  UNIQUE(review_id,position)
);
