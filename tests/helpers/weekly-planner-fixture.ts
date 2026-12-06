import type { DB } from "../../src/lib/db";
import { addDays, today, weekStart } from "../../src/lib/domain";
import type { Ingredient, Profile, Recipe } from "../../src/lib/types";

export const day = addDays(weekStart(addDays(today(), 1)), 6);
export const week = weekStart(day);
export const lunch = { day, meal: "LUNCH" as const };
export const dinner = { day, meal: "DINNER" as const };
export const profile: Profile = {
  age: 25,
  sex: "male",
  height: 170,
  weight: 70,
  activity: 1.2,
  goal: "gain",
  likes: [],
  dislikes: [],
  avoid: [],
  servings: 1,
  budget: 140000,
  minutes: 30,
  save: false,
  weeklyPackId: "pack",
  slots: [lunch, dinner],
};

export function ingredient(
  id: string,
  name: string,
  kcal: number,
  category: string,
  extra: Partial<Ingredient> = {},
): Ingredient {
  return {
    id,
    name,
    kcal_100: kcal,
    category,
    allergens: [],
    constituents: [],
    unit: "g",
    step: 1,
    data_status: "KNOWN",
    source: "fixture",
    inventory_mode: "DAILY",
    ...extra,
  };
}
export const ingredients = [
  ingredient("meat", "Gà", 200, "Gia cầm"),
  ingredient("rice", "Gạo", 400, "Ngũ cốc và tinh bột"),
  ingredient("veg", "Cải thìa", 30, "Rau"),
  ingredient("soy", "Nước tương", 100, "Gia vị lỏng và chất nêm", {
    unit: "ml",
    allergens: ["Lúa mì", "Đậu nành"],
    inventory_mode: "PANTRY",
  }),
];
export function food(id: string, extra: Partial<Recipe["data"]> = {}): Recipe {
  return {
    id,
    name: id,
    status: "SELLING",
    version: 1,
    reviewed_by: "chef",
    reviewed_at: day,
    data: {
      minutes: 20,
      price: 70000,
      image: "",
      tools: [],
      steps: [],
      tags: [],
      openDays: [],
      description: "",
      parts: [
        {
          ingredientId: "meat",
          quantity: 100,
          min: 70,
          max: 150,
          prep: "",
          role: "PROTEIN",
        },
        {
          ingredientId: "rice",
          quantity: 110,
          min: 30,
          max: 150,
          prep: "",
          role: "STARCH",
        },
        {
          ingredientId: "veg",
          quantity: 100,
          min: 100,
          max: 100,
          prep: "",
          role: "FIXED",
        },
      ],
      ...extra,
    },
  };
}

export function localFixture() {
  const recipes = [
    food("base"),
    food("slow", { minutes: 45 }),
    food("alternative"),
    food("expensive", { price: 100000 }),
  ];
  const packEntries = Array.from({ length: 7 }, (_, dayIndex) => [
    { dayIndex, meal: "LUNCH", recipeId: "base", version: 1 },
    { dayIndex, meal: "DINNER", recipeId: "slow", version: 1 },
  ]).flat();
  const selections = {
    week_start: week,
    direct_sale: true,
    reviewed_at: day,
    reviewed_by: "chef",
    entries: recipes.map((recipe, index) => ({
      recipeId: recipe.id,
      dayIndex: index % 2,
      meal: index % 2 === 0 ? "LUNCH" : "DINNER",
    })),
    reviewed_recipes: recipes.map((recipe) => ({
      recipeId: recipe.id,
      version: recipe.version,
    })),
  };
  const offerRows = selections.entries.map((entry) => ({
    id: entry.recipeId,
    day: addDays(week, entry.dayIndex),
    meal: entry.meal,
    cycle_id: "cycle",
    sale_status: "OPEN",
    direct_sale: true,
    recipe_refs: [{ recipeId: entry.recipeId, version: 1, option: 1 }],
  }));
  const rows = ingredients.map((item) => ({
    ingredient_id: item.id,
    day,
    inventory_mode: item.inventory_mode,
    name: item.name,
    unit: item.unit,
    received: "2000",
    planned: "2000",
    consumed: "0",
    actual_confirmed: true,
  }));
  const db = {
    async query(sql: string, args: unknown[] = []) {
      let result: unknown[];
      if (sql.includes("kitchen_weekly_selections")) result = [selections];
      else if (sql.includes("kitchen_weekly_packages"))
        result = [
          {
            id: "pack",
            week_start: week,
            name: "Everyday Balance",
            description: "",
            active: true,
            revision: 2,
            entries: packEntries,
          },
        ];
      else if (sql.includes("kitchen_menu_meals")) result = offerRows;
      else if (sql.includes("FROM recipes"))
        result = Array.isArray(args[0])
          ? recipes.filter((recipe) =>
              (args[0] as string[]).includes(recipe.id),
            )
          : recipes;
      else if (sql.includes("inventory_stock")) result = rows;
      else if (sql.includes("inventory_allocations")) result = [];
      else if (
        sql.includes("ingredient_prices") ||
        sql.includes("planner_recipe_costing")
      )
        result = [];
      else if (sql.includes("inventory_days")) result = [{ day }];
      else if (sql.includes("FROM ingredients")) result = ingredients;
      else throw Error(sql);
      return { rows: result, rowCount: result.length };
    },
  } as unknown as DB;
  return { db, rows, recipes, selections, packEntries };
}
