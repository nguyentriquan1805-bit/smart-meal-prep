import type { Recipe } from "./types";

export function recipePrice(recipe: Pick<Recipe, "data">, servings = 1) {
  const pairPrice = recipe.data.price2;
  return servings === 2 &&
    typeof pairPrice === "number" &&
    Number.isFinite(pairPrice) &&
    pairPrice >= 10000
    ? pairPrice
    : recipe.data.price * servings;
}
