import { ingredientNamesMatch } from "./ingredient-match";
import type { Ingredient, RecipeData, RecipePart } from "./types";

type Seasoning = NonNullable<RecipeData["seasonings"]>[number];

const proteinCategories = new Set([
  "Thịt", "Gia cầm", "Cá", "Hải sản", "Trứng", "Đạm thực vật",
]);
const starchCategories = new Set(["Ngũ cốc và tinh bột", "Bún, mì và bánh"]);

export function recipePartRole(part: RecipePart, ingredient: Ingredient) {
  if (part.role) return part.role;
  if (proteinCategories.has(ingredient.category ?? "")) return "PROTEIN";
  if (starchCategories.has(ingredient.category ?? "")) return "STARCH";
  return "FIXED";
}

export function findSeasoningIngredient(seasoning: Seasoning, ingredients: Ingredient[]) {
  const matches = ingredients.filter((item) =>
    seasoning.ingredientId
      ? item.id === seasoning.ingredientId
      : ingredientNamesMatch(seasoning.name, item.name),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function seasoningStockQuantity(seasoning: Seasoning, ingredient: Ingredient) {
  const { unit, quantity } = seasoning;
  if (unit === ingredient.unit) return quantity;
  const packSize = Number(ingredient.pack_size);
  if (unit === ingredient.pack_unit && packSize > 0) return quantity / packSize;
  const conversion = ingredient.conversions?.find((item) => item.unit === unit);
  return conversion?.factor ? quantity * conversion.factor : undefined;
}

// Fractional bottles/packets are stock units, not amounts to round up to one.
// Show whole g/ml for cooking while keeping the native fraction for stock/cost.
export function quantizeIngredient(ingredient: Ingredient, raw: number): {
  quantity: number; displayQuantity?: number; displayUnit?: "g" | "ml";
} {
  if (["chai", "lọ", "hũ", "túi", "bao", "hộp", "gói"].includes(ingredient.unit)) {
    const conversion = ingredient.conversions?.find((c) =>
      ["g", "ml"].includes(c.unit) && Number.isFinite(c.factor) && c.factor > 0,
    );
    const unit = conversion?.unit ?? ingredient.pack_unit;
    const factor = conversion?.factor ?? 1 / Number(ingredient.pack_size);
    if ((unit === "g" || unit === "ml") && Number.isFinite(factor) && factor > 0) {
      const displayQuantity = raw > 0 ? Math.max(1, Math.round(raw / factor)) : 0;
      return { quantity: displayQuantity * factor, displayQuantity, displayUnit: unit };
    }
  }
  return { quantity: raw > 0 ? Math.max(1, Math.round(raw)) : 0 };
}
