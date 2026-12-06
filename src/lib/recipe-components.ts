import { ingredientNamesMatch } from "./ingredient-match";
import type { Ingredient, Meal, Recipe, RecipeData, RecipePart } from "./types";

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

export const mainProteinRules = [
  { key: "Thịt heo", category: "Thịt", match: /(?:^| )heo(?: |$)/u },
  { key: "Thịt bò", category: "Thịt", match: /(?:^| )bò(?: |$)/u },
  { key: "Gà", category: "Gia cầm", match: /(?:^| )gà(?: |$)/u },
  { key: "Cá", category: "Cá", match: /(?:^| )cá(?: |$)/u },
  { key: "Tôm", category: "Hải sản", match: /(?:^| )tôm(?: |$)/u },
  { key: "Trứng", category: "Trứng", match: /(?:^| )trứng(?: |$)/u },
  { key: "Đậu hũ", category: "Đạm thực vật", match: /(?:^| )đậu (?:hũ|phụ)(?: |$)/u },
] as const;

export function recipeMainProteins(recipe: Recipe, ingredients: ReadonlyMap<string, Ingredient>) {
  const result = new Set<string>();
  for (const part of recipe.data.parts) {
    const ingredient = ingredients.get(part.ingredientId);
    if (!ingredient || recipePartRole(part, ingredient) !== "PROTEIN") continue;
    const name = ingredient.name.normalize("NFC").toLocaleLowerCase("vi")
      .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    for (const { key, category, match } of mainProteinRules) {
      if (ingredient.category === category && match.test(name)) result.add(key);
    }
  }
  return result;
}

export function findSeasoningIngredient(seasoning: Seasoning, ingredients: Ingredient[]) {
  const matches = ingredients.filter((item) =>
    seasoning.ingredientId
      ? item.id === seasoning.ingredientId
      : ingredientNamesMatch(seasoning.name, item.name),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

type AllergenComponent = { name: string; allergens?: readonly string[] };

function collectAllergenSources(components: readonly AllergenComponent[]) {
  const sources = new Map<string, Set<string>>();
  for (const { name, allergens = [] } of components) {
    for (const rawLabel of allergens) {
      const label = rawLabel.trim().normalize("NFC");
      if (!label) continue;
      const names = sources.get(label) ?? new Set<string>();
      names.add(name);
      sources.set(label, names);
    }
  }
  return [...sources].map(([label, names]) => ({ label, names: [...names] }));
}

export function recipeAllergenSources(recipe: Recipe, ingredients: Ingredient[]) {
  const byId = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  return collectAllergenSources([
    ...recipe.data.parts.flatMap(({ ingredientId }) => {
      const ingredient = byId.get(ingredientId);
      return ingredient ? [ingredient] : [];
    }),
    ...(recipe.data.seasonings ?? []).flatMap((seasoning) => {
      const ingredient = findSeasoningIngredient(seasoning, ingredients);
      return ingredient ? [ingredient] : [];
    }),
  ]);
}

export function mealAllergenSources(meal: Pick<Meal, "parts" | "seasonings">) {
  return collectAllergenSources([...meal.parts, ...(meal.seasonings ?? [])]);
}

export function formatAllergenSources(sources: ReturnType<typeof mealAllergenSources>) {
  return sources.map(({ label, names }) => `${label} (từ ${names.join(", ")})`).join(" · ");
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
