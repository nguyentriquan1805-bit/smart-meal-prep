import type { DB } from "./db";
import type { Meal, Part, PlanPreferences, Recipe } from "./types";
import { recipePrice } from "./recipe-pricing";

export type PlannerCosting = {
  dish_code: string;
  ingredient_cost_1: number | string;
  ingredient_cost_2: number | string;
  fixed_cost_1: number | string;
  fixed_cost_2: number | string;
  margin_1: number | string;
  margin_2: number | string;
  payment_fee: number | string;
};
export type PlannerPrices = {
  ingredientCosts: Map<string, number>;
  dishes: Map<string, PlannerCosting>;
};

export async function loadPlannerPrices(db: DB): Promise<PlannerPrices> {
  const [ingredients, dishes] = await Promise.all([
    db.query(
      "SELECT ingredient_id,cost_per_unit FROM ingredient_prices WHERE cost_per_unit IS NOT NULL",
    ),
    db.query("SELECT * FROM planner_recipe_costing"),
  ]);
  return {
    ingredientCosts: new Map(
      ingredients.rows.map((row) => [
        row.ingredient_id,
        Number(row.cost_per_unit),
      ]),
    ),
    dishes: new Map(
      dishes.rows.map((row: PlannerCosting) => [row.dish_code, row]),
    ),
  };
}

export function plannerMealPrice(
  recipe: Recipe,
  servings: number,
  parts: Pick<Part, "id" | "quantity">[],
  portionFactor: number | undefined,
  prices?: PlannerPrices,
) {
  const listed = recipePrice(recipe, servings);
  const costing = prices?.dishes.get(recipe.data.dishCode ?? "");
  // Saved plans from before proportional scaling use their listed price.
  if (!prices || !costing || portionFactor === undefined) return listed;
  const pair = servings === 2;
  const ingredientCost = parts.every(({ id }) => prices.ingredientCosts.has(id))
    ? parts.reduce(
        (sum, part) =>
          sum + part.quantity * prices.ingredientCosts.get(part.id)!,
        0,
      )
    : Number(pair ? costing.ingredient_cost_2 : costing.ingredient_cost_1) *
      portionFactor;
  const fixed = Number(pair ? costing.fixed_cost_2 : costing.fixed_cost_1);
  const margin = Number(pair ? costing.margin_2 : costing.margin_1);
  const price = Math.round(
    (ingredientCost + fixed) / (1 - margin - Number(costing.payment_fee)),
  );
  return Math.max(1, price);
}

export function capMealPrice(meal: Meal, limit: number): Meal {
  const ceiling = Math.min(meal.budgetPriceCap ?? Infinity, Math.max(0, limit));
  return meal.price > ceiling || meal.budgetPriceCap !== undefined
    ? { ...meal, price: Math.min(meal.price, ceiling), budgetPriceCap: ceiling }
    : meal;
}

function capMealGroup(meals: Meal[], limit: number) {
  const subtotal = meals.reduce((sum, meal) => sum + meal.price, 0);
  if (subtotal <= limit) return meals;
  // Divide the cap proportionally, assigning whole đồng without losing any
  // of the agreed total. The order is the saved lunch/dinner schedule.
  let cumulative = 0;
  let charged = 0;
  return meals.map((meal, index) => {
    cumulative += meal.price;
    const next =
      index === meals.length - 1
        ? limit
        : Math.floor((cumulative * limit) / subtotal);
    const result = capMealPrice(meal, next - charged);
    charged = next;
    return result;
  });
}

export function capPlanPrices(
  meals: Meal[],
  { budget, dailyBudget }: Pick<PlanPreferences, "budget" | "dailyBudget">,
) {
  if (dailyBudget === undefined) return capMealGroup(meals, budget);
  const capped = new Map<string, Meal>();
  for (const day of new Set(meals.map((meal) => meal.day))) {
    for (const meal of capMealGroup(
      meals.filter((m) => m.day === day),
      dailyBudget,
    ))
      capped.set(meal.id, meal);
  }
  return capMealGroup(
    meals.map((meal) => capped.get(meal.id)!),
    budget,
  );
}

export function remainingMealBudget(
  meals: Meal[],
  day: string,
  { budget, dailyBudget }: Pick<PlanPreferences, "budget" | "dailyBudget">,
) {
  const remaining = budget - meals.reduce((sum, meal) => sum + meal.price, 0);
  if (dailyBudget === undefined) return remaining;
  const daySubtotal = meals.reduce(
    (sum, meal) => sum + (meal.day === day ? meal.price : 0),
    0,
  );
  return Math.min(remaining, dailyBudget - daySubtotal);
}
