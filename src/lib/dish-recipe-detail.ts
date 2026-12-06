import { ingredientNamesMatch, normalizeFood } from "./ingredient-match";
import { findSeasoningIngredient } from "./recipe-components";
import type { Ingredient, Meal, Recipe } from "./types";

type IngredientLine = { name: string; quantity: number; unit: string };

export function dishRecipeDetail(recipe: Recipe, meal: Meal, catalog: Ingredient[]) {
  const ingredients: IngredientLine[] = meal.parts.map((part, index) => ({
    name: part.name,
    quantity: part.displayQuantity ?? recipe.data.parts[index].quantity,
    unit: part.displayUnit ?? part.unit,
  }));

  for (const seasoning of recipe.data.seasonings ?? []) {
    const registered = findSeasoningIngredient(seasoning, catalog);
    const name = registered?.name ?? seasoning.name;
    const index = ingredients.findIndex((line) => ingredientNamesMatch(line.name, name));
    const line = { name, quantity: seasoning.quantity, unit: seasoning.unit };
    if (index < 0) ingredients.push(line);
    else {
      const part = recipe.data.parts.find(({ ingredientId }) => ingredientId === registered?.id);
      // The imported inventory amount may be rounded to its stock step.
      if (!part || part.role === undefined || part.role === "FIXED") ingredients[index] = line;
    }
  }

  const stepsText = meal.steps.join(" ").normalize("NFC");
  const normalizedSteps = normalizeFood(stepsText);
  const hasIngredient = (name: string) =>
    ingredients.some((line) => ingredientNamesMatch(line.name, name));
  const tools = new Set(meal.tools);
  const notes: string[] = [];
  if (/\b(ap chao|chao dau|xao|chien|phi thom|phi toi)\b/.test(normalizedSteps)) {
    tools.add("Chảo");
  }
  if (/\b(hap cach thuy|luoc|chan|kho lua)\b/.test(normalizedSteps)) {
    tools.add("Nồi");
  }
  if (meal.steps.length && recipe.data.importedFromList) {
    if (hasIngredient("Gạo")) {
      tools.add("Nồi");
      if (!/\bnau (?:com|tu \d+ ?g gao)\b/.test(normalizedSteps)) {
        notes.push("Nấu phần gạo đã định lượng để ăn cùng món.");
      }
    }
    if (hasIngredient("Dầu ăn") && !/\bdầu\b/iu.test(stepsText)) {
      notes.push("Dùng phần dầu ăn đã định lượng để phi thơm, xào hoặc áp chảo theo các bước bên dưới.");
    }
    if (hasIngredient("Tiêu đen") && !/\btiêu\b/iu.test(stepsText)) {
      notes.push("Thêm tiêu đen đã định lượng khi nêm sốt.");
    }
    if (!hasIngredient("Muối") && /\bmuối\b/iu.test(stepsText)) {
      notes.push("Nếu nêm muối theo hướng dẫn, dùng muối có sẵn ở nhà theo khẩu vị.");
    }
  }
  return { ingredients, tools: [...tools], notes };
}
