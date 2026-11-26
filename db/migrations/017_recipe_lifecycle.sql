ALTER TABLE recipes DROP CONSTRAINT recipes_status_check;
ALTER TABLE recipes ADD CONSTRAINT recipes_status_check CHECK(status IN ('DRAFT','PENDING','APPROVED','SELLING','RETIRED'));
