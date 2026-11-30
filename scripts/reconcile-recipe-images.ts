import nextEnv from "@next/env";
import { mkdir, writeFile } from "node:fs/promises";
nextEnv.loadEnvConfig(process.cwd());
const { pool } = await import("../src/lib/db");
const { matchDishImage } = await import("../src/lib/dish-images");
const { randomUUID } = await import("node:crypto");
const client = await pool.connect();
try {
  await client.query("BEGIN");
  const rows = (
    await client.query(
      "SELECT * FROM recipes WHERE archived_at IS NULL AND COALESCE(data->>'retiredMenu','false')!='true' FOR UPDATE",
    )
  ).rows;
  const matched = rows
    .map((r) => ({
      recipe: r,
      image: matchDishImage({ code: r.data.dishCode, name: r.name, id: r.id }),
    }))
    .filter((item) => !!item.image);
  const changes = matched.filter(
    ({ recipe: r, image }) => r.data.image !== image!.image || !r.data.dishCode,
  );
  if (process.argv.includes("--apply") && changes.length) {
    const user = (
      await client.query(
        "SELECT id,name,email,role FROM users WHERE role='KITCHEN' AND kitchen_permissions @> ARRAY['MANAGE']::text[] ORDER BY id LIMIT 1",
      )
    ).rows[0];
    if (!user)
      throw new Error("Cần tài khoản quản lý bếp để ghi nhận cập nhật ảnh.");
    await mkdir(".local/backups", { recursive: true });
    await writeFile(
      ".local/backups/recipe-image-linkage-" + Date.now() + ".json",
      JSON.stringify(rows, null, 2),
    );
    for (const { recipe: r, image } of changes) {
      const data = {
        ...r.data,
        image: image!.image,
        dishCode: r.data.dishCode || image!.code,
      };
      await client.query(
        "UPDATE recipes SET data=$2 WHERE id=$1 AND version=$3",
        [r.id, data, r.version],
      );
      await client.query(
        "INSERT INTO kitchen_audit(id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          randomUUID(),
          "RECIPE_ARTWORK",
          user.id,
          r.id,
          { image: r.data.image, dishCode: r.data.dishCode },
          { image: data.image, dishCode: data.dishCode },
          "Khớp ảnh có sẵn; không đổi nội dung nấu hoặc xác nhận duyệt",
        ],
      );
    }
  }
  await client.query("COMMIT");
  console.log(
    JSON.stringify({
      activeRecipes: rows.length,
      matched: matched.length,
      updated: process.argv.includes("--apply") ? changes.length : 0,
      unmatched: rows.length - matched.length,
      archivedRecipesUntouched: true,
    }),
  );
} catch (e) {
  await client.query("ROLLBACK");
  throw e;
} finally {
  client.release();
  await pool.end();
}
