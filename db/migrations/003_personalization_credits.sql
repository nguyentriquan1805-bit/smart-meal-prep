CREATE TABLE personalization_wallets (
  user_id text PRIMARY KEY REFERENCES users,
  free_plan_used boolean NOT NULL DEFAULT false,
  plan_credits integer NOT NULL DEFAULT 0 CHECK(plan_credits>=0),
  swap_credits integer NOT NULL DEFAULT 0 CHECK(swap_credits>=0)
);
CREATE TABLE personalization_ledger (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users,
  request_id text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('FREE_PLAN','PLAN','SWAP','REDEEM','FALLBACK')),
  plan_delta integer NOT NULL DEFAULT 0,
  swap_delta integer NOT NULL DEFAULT 0,
  description text NOT NULL,
  response jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,request_id)
);
CREATE TABLE credit_products (
  id text PRIMARY KEY,
  name text NOT NULL,
  price integer NOT NULL CHECK(price>0),
  plan_credits integer NOT NULL CHECK(plan_credits>=0),
  swap_credits integer NOT NULL CHECK(swap_credits>=0),
  active boolean NOT NULL DEFAULT true,
  CHECK(plan_credits+swap_credits>0)
);
CREATE TABLE credit_purchases (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users,
  product_id text NOT NULL REFERENCES credit_products,
  request_id text NOT NULL,
  price integer NOT NULL CHECK(price>0),
  plan_credits integer NOT NULL,
  swap_credits integer NOT NULL,
  status text NOT NULL DEFAULT 'MOCK_PAID',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,request_id)
);
CREATE TABLE redemption_codes (
  id text PRIMARY KEY,
  owner_user_id text NOT NULL REFERENCES users,
  code_hash text UNIQUE NOT NULL,
  code_value text NOT NULL,
  plan_credits integer NOT NULL CHECK(plan_credits>=0),
  swap_credits integer NOT NULL CHECK(swap_credits>=0),
  source text NOT NULL CHECK(source IN ('MEAL_KIT','CREDIT_PACK')),
  source_id text UNIQUE NOT NULL,
  redeemed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(plan_credits+swap_credits>0)
);
CREATE TABLE planner_inputs (
  id text PRIMARY KEY,
  session_hash text NOT NULL REFERENCES sessions(token_hash),
  user_id text REFERENCES users,
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '2 hours'
);
CREATE INDEX credits_owner ON redemption_codes(owner_user_id,created_at DESC);
CREATE INDEX ledger_owner ON personalization_ledger(user_id,created_at DESC);
ALTER TABLE plans ALTER COLUMN expires_at SET DEFAULT now()+interval '365 days';
UPDATE plans SET expires_at=GREATEST(expires_at,created_at+interval '365 days') WHERE user_id IS NOT NULL;
INSERT INTO personalization_wallets(user_id) SELECT id FROM users WHERE role='CUSTOMER' ON CONFLICT DO NOTHING;
INSERT INTO credit_products VALUES
 ('tuan-moi','Thêm một tuần',29000,1,3,true),
 ('linh-hoat','Chủ động cả tháng',79000,4,12,true);
