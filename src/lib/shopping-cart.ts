import { z } from "zod";
import type { Recipe } from "./types";
export const cartItemsSchema = z
  .array(
    z.object({
      recipeId: z.string().min(1).max(200),
      quantity: z.number().int().min(1).max(20),
    }),
  )
  .min(1)
  .max(42)
  .refine(
    (items) =>
      new Set(items.map((item) => item.recipeId)).size === items.length,
    "Mỗi món chỉ có một dòng trong giỏ.",
  );
export type CartItem = z.infer<typeof cartItemsSchema>[number];
export const dishProductId = (recipe: Recipe) =>
  recipe.data.sourceRecipeId ?? recipe.id;
export const dishHref = (recipe: Recipe) =>
  `/dishes/${encodeURIComponent(dishProductId(recipe))}`;
