UPDATE recipes
SET data=jsonb_set(data,'{description}',to_jsonb(name || '. Nguyên liệu được chia theo từng phần; xem định lượng và cách nấu trong hướng dẫn.'))
WHERE id LIKE '%-menu-library-%'
AND data->>'description'='Bản đề xuất để bếp kiểm tra và nấu thử trước khi duyệt. Định lượng cho 1 phần.';
