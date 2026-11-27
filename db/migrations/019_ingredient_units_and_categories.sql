DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'ingredients'::regclass
      AND contype = 'c'
      AND (
        conname IN ('ingredients_unit_check', 'package_definition')
        OR (
          pg_get_constraintdef(oid) LIKE '%unit%'
          AND pg_get_constraintdef(oid) NOT LIKE '%pack_unit%'
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE ingredients DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE ingredients
  ADD CONSTRAINT ingredients_unit_check
  CHECK (char_length(trim(unit)) BETWEEN 1 AND 20);

ALTER TABLE ingredients
  ADD CONSTRAINT package_definition
  CHECK (unit IN ('g', 'ml') OR (pack_size IS NOT NULL AND pack_unit IS NOT NULL AND step > 0));

UPDATE ingredients
SET category = CASE id
  WHEN 'rice' THEN 'Tinh bột & Bún/Gạo'
  WHEN 'noodle' THEN 'Tinh bột & Bún/Gạo'
  WHEN 'beef' THEN 'Thịt & Gia cầm'
  WHEN 'chicken' THEN 'Thịt & Gia cầm'
  WHEN 'fish' THEN 'Cá & Hải sản'
  WHEN 'shrimp' THEN 'Cá & Hải sản'
  WHEN 'tofu' THEN 'Đậu & Nấm'
  WHEN 'mushroom' THEN 'Đậu & Nấm'
  WHEN 'greens' THEN 'Rau củ & Thảo mộc'
  WHEN 'broccoli' THEN 'Rau củ & Thảo mộc'
  WHEN 'carrot' THEN 'Rau củ & Thảo mộc'
  WHEN 'tomato' THEN 'Rau củ & Thảo mộc'
  WHEN 'ginger' THEN 'Rau củ & Thảo mộc'
  WHEN 'broth' THEN 'Nước dùng & Sốt'
  WHEN 'sauce' THEN 'Nước dùng & Sốt'
  WHEN 'spice' THEN 'Gia vị & Dầu'
  ELSE category
END
WHERE category = 'Chưa phân nhóm';
