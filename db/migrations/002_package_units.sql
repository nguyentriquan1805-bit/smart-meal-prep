ALTER TABLE ingredients ADD COLUMN pack_size numeric CHECK(pack_size>0);
ALTER TABLE ingredients ADD COLUMN pack_unit text CHECK(pack_unit IN ('g','ml'));
ALTER TABLE ingredients ADD CONSTRAINT package_definition CHECK(unit!='gói' OR (pack_size IS NOT NULL AND pack_unit IS NOT NULL AND step=1));
