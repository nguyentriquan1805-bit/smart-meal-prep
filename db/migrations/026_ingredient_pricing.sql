CREATE TABLE ingredient_prices (
  ingredient_id text PRIMARY KEY REFERENCES ingredients(id),
  cost_per_unit numeric CHECK (cost_per_unit >= 0),
  sale_price_per_unit numeric CHECK (sale_price_per_unit >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE inventory_receipt_lines ADD COLUMN cost_per_unit numeric;
ALTER TABLE inventory_receipt_lines ADD COLUMN sale_price_per_unit numeric;

CREATE TABLE planner_recipe_costing (
  dish_code text PRIMARY KEY,
  ingredient_cost_1 numeric NOT NULL CHECK (ingredient_cost_1 >= 0),
  ingredient_cost_2 numeric NOT NULL CHECK (ingredient_cost_2 >= 0),
  fixed_cost_1 numeric NOT NULL CHECK (fixed_cost_1 >= 0),
  fixed_cost_2 numeric NOT NULL CHECK (fixed_cost_2 >= 0),
  margin_1 numeric NOT NULL CHECK (margin_1 >= 0),
  margin_2 numeric NOT NULL CHECK (margin_2 >= 0),
  payment_fee numeric NOT NULL CHECK (payment_fee >= 0),
  CHECK (margin_1 + payment_fee < 1 AND margin_2 + payment_fee < 1)
);
