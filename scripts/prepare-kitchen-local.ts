import nextEnv from "@next/env";
import type { Session } from "../src/lib/types";
nextEnv.loadEnvConfig(process.cwd());
// This helper prepares reviewable drafts only; it never signs a chef review.
process.env.AI_API_KEY = "";
process.env.AI_MODEL = "";
const { pool, transaction } = await import("../src/lib/db");
const { kitchenAction } = await import("../src/lib/kitchen-service");
const s: Session = {
  hash: "local-preparation",
  user: {
    id: "demo-kitchen",
    name: "Bếp Smart Meal-Prep",
    email: "bep@mealprep.vn",
    role: "KITCHEN",
  },
};
const archived = await kitchenAction("kitchen/archive-demo-orders", {}, s);
const qa = await transaction(async (db) => {
  const rows = (
    await db.query(
      "SELECT id FROM ingredients WHERE id ~ '^qa-[0-9]+$' AND name='Rau mẫu kiểm thử' AND source='Dữ liệu demo kiểm thử' AND NOT EXISTS(SELECT 1 FROM reservations r WHERE r.ingredient_id=ingredients.id) AND NOT EXISTS(SELECT 1 FROM recipes r WHERE r.status!='DRAFT' AND r.data->'parts' @> jsonb_build_array(jsonb_build_object('ingredientId',ingredients.id)))",
    )
  ).rows;
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.query(
      "DELETE FROM recipes WHERE id=ANY($1::text[]) AND status='DRAFT'",
      [ids],
    );
    await db.query(
      "DELETE FROM ingredient_stock WHERE ingredient_id=ANY($1::text[])",
      [ids],
    );
    await db.query("DELETE FROM ingredients WHERE id=ANY($1::text[])", [ids]);
  }
  return ids.length;
});
console.log(
  JSON.stringify({
    archived,
    removedQAIngredients: qa,
    status:
      "Kho theo ngày sẵn sàng. Tải file dự kiến và ghi nhận thực nhập qua lịch kho.",
  }),
);
await pool.end();
