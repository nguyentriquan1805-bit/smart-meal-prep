import type { Recipe } from "./types";

export function portionSelectionPrice(unitPrice: number, pairPrice: number, quantity: number) {
  return Math.floor(quantity / 2) * pairPrice + (quantity % 2) * unitPrice;
}

export function recipePrice(recipe: Pick<Recipe, "data">, servings = 1) {
  const pairPrice = recipe.data.price2;
  return servings === 2 &&
    typeof pairPrice === "number" &&
    Number.isFinite(pairPrice) &&
    pairPrice >= 10000
    ? pairPrice
    : recipe.data.price * servings;
}
