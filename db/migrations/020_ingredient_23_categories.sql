UPDATE ingredients
SET category = CASE id
  WHEN 'beef' THEN 'Thịt'
  WHEN 'chicken' THEN 'Gia cầm'
  WHEN 'fish' THEN 'Cá'
  WHEN 'shrimp' THEN 'Hải sản'
  WHEN 'tofu' THEN 'Đạm thực vật'
  WHEN 'mushroom' THEN 'Nấm'
  WHEN 'greens' THEN 'Rau'
  WHEN 'broccoli' THEN 'Rau'
  WHEN 'carrot' THEN 'Củ, rễ'
  WHEN 'tomato' THEN 'Quả dùng nấu ăn'
  WHEN 'ginger' THEN 'Rau thơm và gia vị tươi'
  WHEN 'rice' THEN 'Ngũ cốc và tinh bột'
  WHEN 'noodle' THEN 'Bún, mì và bánh'
  WHEN 'broth' THEN 'Sốt và nước dùng'
  WHEN 'sauce' THEN 'Gia vị lỏng và chất nêm'
  WHEN 'spice' THEN 'Dầu và chất béo'
  ELSE category
END
WHERE id IN ('beef','chicken','fish','shrimp','tofu','mushroom','greens','broccoli','carrot','tomato','ginger','rice','noodle','broth','sauce','spice')
  AND category IN ('Chưa phân nhóm','Thịt & Gia cầm','Cá & Hải sản','Rau củ & Thảo mộc','Tinh bột & Bún/Gạo','Đậu & Nấm','Nước dùng & Sốt','Gia vị & Dầu','Trứng & Sữa','Mới thêm từ Excel');
