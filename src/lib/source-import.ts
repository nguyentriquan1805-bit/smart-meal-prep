import { menuStock } from "./inventory";
import { z } from "zod";
import type { DB } from "./db";
import type { Ingredient, Recipe } from "./types";
import { recipeFromSource } from "./recipe-source";
import { openSourcePreview } from "./source-preview";
import { AppError } from "./errors";
import { weekStart } from "./domain";
import { recipeStockIssues } from "./weekly-menu";
export async function importSourceRecipe(
  raw: unknown,
  ownerId: string,
  ingredients: Ingredient[],
  db: DB,
) {
  const input = z
    .object({
      previewToken: z.string().min(20).max(60000),
      servings: z.number().min(1).max(100),
      day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      mappings: z
        .array(
          z.object({
            ingredientId: z.string().min(1),
            batchQuantity: z.number().positive().max(1000000),
          }),
        )
        .min(2)
        .max(40),
      price: z.number().int().min(10000).max(1000000),
      minutes: z.number().int().min(5).max(120),
      tools: z.array(z.string().min(1).max(100)).min(1).max(10),
      steps: z.array(z.string().min(5).max(1000)).min(3).max(12),
      confirmed: z.literal(true),
    })
    .parse(raw);
  const source = openSourcePreview(input.previewToken, ownerId);
  const data = recipeFromSource(
    source,
    input.mappings,
    input.servings,
    ingredients,
    input,
  );
  if (data.parts.length < 2 || data.parts.length > 20)
    throw new AppError(
      "Công thức cần từ 2 đến 20 nguyên liệu kho khác nhau.",
      422,
    );
  const id = "web-" + source.id;
  const stock = await menuStock(db, weekStart(input.day));
  const missing = recipeStockIssues(
    { id, name: source.name, status: "DRAFT", version: 1, data },
    stock,
    weekStart(input.day),
    1,
    input.day,
  );
  if (missing.length)
    throw new AppError(
      "Chưa có đủ nguyên liệu trong kho tuần: " +
        missing
          .map((id) => ingredients.find((i) => i.id === id)?.name ?? id)
          .join(", ") +
        ". Bổ sung đúng nguyên liệu trước khi nhập món.",
      422,
    );
  await db.query(
    "INSERT INTO recipes(id,name,status,data) VALUES($1,$2,'DRAFT',$3) ON CONFLICT(id) DO NOTHING",
    [id, source.name, data],
  );
  return {
    recipe: (await db.query("SELECT * FROM recipes WHERE id=$1", [id]))
      .rows[0] as Recipe,
  };
}
