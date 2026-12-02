ALTER TABLE kitchen_weekly_selections ADD COLUMN direct_sale boolean NOT NULL DEFAULT false;
ALTER TABLE kitchen_menu_meals ADD COLUMN direct_sale boolean NOT NULL DEFAULT false;
