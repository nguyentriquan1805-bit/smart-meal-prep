import { z } from "zod";
import { pool, transaction, type DB } from "./db";
import { saveRecipeVersion } from "./recipe-versions";
import { lockInventory } from "./inventory";
import { requireKitchenPermission } from "./kitchen-permissions";
import type { Ingredient, Recipe } from "./types";
import { recipeFromSource } from "./recipe-source";
import { openSourcePreview } from "./source-preview";
import { AppError } from "./errors";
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
  const execute = async (writeDb: DB) => {
    const session = {
      hash: "",
      user: { id: ownerId, name: "", email: "", role: "KITCHEN" },
    };
    await requireKitchenPermission(writeDb, session, "RECIPE");
    await lockInventory(writeDb);
    const old = (
      await writeDb.query("SELECT * FROM recipes WHERE id=$1 FOR UPDATE", [id])
    ).rows[0];
    if (old && old.data.source?.hash !== source.hash)
      await saveRecipeVersion(
        { id, name: source.name, status: "DRAFT", data },
        old.version,
        session,
        writeDb,
      );
    else
      await writeDb.query(
        "INSERT INTO recipes(id,name,status,data) VALUES($1,$2,'DRAFT',$3) ON CONFLICT(id) DO NOTHING",
        [id, source.name, data],
      );
    return {
      recipe: (await writeDb.query("SELECT * FROM recipes WHERE id=$1", [id]))
        .rows[0] as Recipe,
    };
  };
  return db === pool ? transaction(execute) : execute(db);
}
