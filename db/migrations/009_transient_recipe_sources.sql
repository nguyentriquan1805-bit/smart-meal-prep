-- Source search/previews are now fetched live and held in browser memory.
-- Only kitchen-saved recipes and committed menu/order snapshots persist.
DROP TABLE IF EXISTS recipe_sources;
