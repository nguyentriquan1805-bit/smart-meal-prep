import assert from "node:assert/strict";
import { test } from "node:test";
import type { DB } from "../src/lib/db";
import { addDays, energyEstimate, today, weekStart } from "../src/lib/domain";
import {
  assertWeeklyCombination,
  loadWeeklyPlanner,
  personalizedWeeklyMeal,
  proposeWeeklyMeals,
  refreshWeeklyMeals,
  weeklyCalorieTarget,
  weeklyMealAvailability,
  weeklyReplacementOptions,
} from "../src/lib/weekly-planner";
import {
  plannerAnswersSchema,
  plannerProfile,
  weeklyPlannerSlots,
  weeklyPlannerValidation,
} from "../src/lib/planner-questionnaire";
import type { DraftData, Ingredient, Profile, Recipe } from "../src/lib/types";
import { capPlanPrices, plannerMealPrice } from "../src/lib/planner-pricing";
import { profileSchema } from "../src/lib/validation";

const day = today();
const week = weekStart(day);
const lunch = { day, meal: "LUNCH" as const };
const dinner = { day, meal: "DINNER" as const };
const profile: Profile = {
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

function ingredient(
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
const ingredients = [
  ingredient("meat", "Gà", 200, "Gia cầm"),
  ingredient("rice", "Gạo", 400, "Ngũ cốc và tinh bột"),
  ingredient("veg", "Cải thìa", 30, "Rau"),
  ingredient("soy", "Nước tương", 100, "Gia vị lỏng và chất nêm", {
    unit: "ml",
    allergens: ["Lúa mì", "Đậu nành"],
    inventory_mode: "PANTRY",
  }),
];
function food(id: string, extra: Partial<Recipe["data"]> = {}): Recipe {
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

function localFixture() {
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
  return { db, rows };
}

test("Weekly questionnaire keeps independent lunch/dinner slots and per-day budget", () => {
  const pack = {
    id: "pack",
    name: "Everyday Balance",
    description: "",
    weekStart: week,
  };
  const answers = plannerAnswersSchema.parse({
    weeklyPackId: pack.id,
    selectedSlots: [day + "-LUNCH", day + "-DINNER"],
    servings: "2",
    age: "25",
    sex: "male",
    height: "170",
    weight: "70",
    activity: "1.2",
    goal: "GAIN",
    allergies: ["NONE"],
    time: "FROM15",
    budgetUnit: "DAY",
    amount: "150000",
  });
  for (let step = 0; step < 10; step++)
    assert.equal(weeklyPlannerValidation(step, answers, [pack], day), "");
  const result = plannerProfile(answers, [day]);
  assert.deepEqual(
    new Set(result.slots.map((slot) => slot.meal)),
    new Set(["LUNCH", "DINNER"]),
  );
  assert.equal(result.servings, 2);
  assert.equal(result.budget, 150000);
  assert.equal(result.dailyBudget, 150000);
  const weightLoss = plannerProfile({ ...answers, goal: "LOSE" }, [day]);
  assert.equal(profileSchema.parse(weightLoss).goal, "lose");
  assert.ok(
    !profileSchema.safeParse({ ...weightLoss, dailyBudget: 100000 }).success,
  );
  assert.equal(
    weeklyCalorieTarget(weightLoss),
    Math.round(energyEstimate(weightLoss).tdee * 0.85 * 0.35),
  );
  assert.equal(
    weeklyCalorieTarget(result),
    weeklyCalorieTarget({ ...result, goal: "healthy", slots: [lunch] }),
  );
  assert.equal(
    weeklyPlannerSlots({ ...answers, selectedSlots: [day + "-DINNER"] }).length,
    1,
  );
});

test("Weekly portions scale the entire recipe including seasonings and preserve allergy checks", () => {
  const recipe = food("base", {
    seasonings: [
      { ingredientId: "soy", name: "Nước tương", quantity: 5, unit: "ml" },
    ],
  });
  const result = personalizedWeeklyMeal(
    recipe,
    ingredients,
    { ...profile, servings: 2 },
    lunch,
    810,
    1.2,
  );
  assert.ok("meal" in result);
  assert.deepEqual(
    result.meal.parts.map(({ id, quantity }) => [id, quantity]),
    [
      ["meat", 240],
      ["rice", 264],
      ["veg", 240],
      ["soy", 12],
    ],
  );
  assert.equal(result.meal.kcal, 810);
  assert.equal(result.meal.portionFactor, 1.2);
  assert.deepEqual(
    personalizedWeeklyMeal(recipe, ingredients, profile, lunch, 810, 2),
    { reason: "PORTION" },
  );
  assert.deepEqual(
    personalizedWeeklyMeal(
      recipe,
      ingredients,
      { ...profile, avoid: ["Gluten"] },
      lunch,
      650,
    ),
    { reason: "FILTER" },
  );
  assert.deepEqual(
    personalizedWeeklyMeal(
      recipe,
      ingredients,
      { ...profile, minutes: 14 },
      lunch,
      650,
    ),
    { reason: "FILTER" },
  );
  assert.deepEqual(
    personalizedWeeklyMeal(recipe, ingredients, profile, lunch, 300),
    { reason: "PORTION" },
  );
  assert.deepEqual(
    personalizedWeeklyMeal(
      food("missing", {
        seasonings: [{ name: "Sốt chưa khai báo", unit: "ml", quantity: 5 }],
      }),
      ingredients,
      profile,
      lunch,
      650,
    ),
    { reason: "DATA" },
  );
});

test("Weekly planner keeps base meals and caps the price of AI selections to the food budget", async () => {
  const fixture = localFixture();
  const ctx = await loadWeeklyPlanner(fixture.db, "pack");
  let calls = 0;
  const plan = await proposeWeeklyMeals(ctx, profile, async (_task, input) => {
    calls++;
    const payload = input as {
      candidates: { slotId: string; recipes: { id: string }[] }[];
    };
    assert.equal(payload.candidates.length, 2);
    assert.deepEqual(
      payload.candidates[0].recipes.map((item) => item.id),
      ["base"],
    );
    assert.ok(
      payload.candidates[1].recipes.some((item) => item.id === "alternative"),
    );
    return {
      value: {
        selections: [
          {
            slotId: payload.candidates[0].slotId,
            recipeVariantId: "base",
            reason: "",
          },
          {
            slotId: payload.candidates[1].slotId,
            recipeVariantId: "expensive",
            reason: "",
          },
        ],
      },
      status: "Gợi ý bằng AI API",
    };
  });
  assert.equal(calls, 1);
  assert.equal(plan.meals[0].recipeId, "base");
  assert.equal(plan.meals[1].recipeId, "expensive");
  assert.ok(plan.meals.every((meal) => meal.stockDay === day));
  assert.deepEqual(
    plan.meals.map((meal) => meal.price),
    [57647, 82353],
  );
  assert.equal(plan.status, "Gợi ý bằng AI API");
  const stay = await proposeWeeklyMeals(
    ctx,
    { ...profile, slots: [lunch] },
    async (_, input) => {
      const { candidates } = input as {
        candidates: {
          slotId: string;
          recipes: { suggestedFactor: number }[];
        }[];
      };
      return {
        value: {
          selections: [
            {
              slotId: candidates[0].slotId,
              recipeVariantId: "base",
              portionFactor: candidates[0].recipes[0].suggestedFactor * 0.98,
              reason: "Giữ tỷ lệ công thức.",
            },
          ],
        },
        status: "Gợi ý bằng AI API",
      };
    },
  );
  assert.equal(stay.meals[0].recipeId, "base");
  assert.equal(stay.meals[0].reason, "Giữ tỷ lệ công thức.");
  assert.equal(stay.status, "Gợi ý bằng AI API");
  const fallback = await proposeWeeklyMeals(
    ctx,
    { ...profile, slots: [lunch] },
    async (_, input) => {
      const { candidates } = input as { candidates: { slotId: string }[] };
      return {
        value: {
          selections: [
            {
              slotId: candidates[0].slotId,
              recipeVariantId: "base",
              portionFactor: 999,
              reason: "",
            },
          ],
        },
        status: "Gợi ý bằng AI API",
      };
    },
  );
  assert.match(fallback.status, /AI không hợp lệ/);
  assert.ok(stay.meals[0].kcal < fallback.meals[0].kcal);
  const refreshed = refreshWeeklyMeals(
    ctx,
    {
      source: "PERSONALIZED",
      title: "Thực đơn",
      servings: 1,
      meals: stay.meals,
      weeklyPlan: stay.settings,
      target: stay.target,
      preferences: profile,
      subtotal: 70000,
      shipping: 15000,
      total: 85000,
    },
    true,
  );
  assert.deepEqual(refreshed[0].parts, stay.meals[0].parts);
  const lowBudget = await proposeWeeklyMeals(
    ctx,
    { ...profile, budget: 100000, dailyBudget: 100000 },
    async () => ({ value: null, status: "Gợi ý theo tiêu chí" }),
  );
  const lowData: DraftData = {
    source: "PERSONALIZED",
    title: "Thực đơn",
    servings: 1,
    meals: lowBudget.meals,
    weeklyPlan: lowBudget.settings,
    preferences: { ...profile, budget: 100000, dailyBudget: 100000 },
    target: lowBudget.target,
    subtotal: 100000,
    shipping: 30000,
    total: 130000,
  };
  assert.deepEqual(
    lowBudget.meals.map((meal) => meal.price),
    [50000, 50000],
  );
  const partial = refreshWeeklyMeals(
    ctx,
    { ...lowData, meals: [lowData.meals[0]] },
    false,
  );
  assert.equal(partial[0].price, 50000);
  const swap = weeklyReplacementOptions(ctx, lowData, lowData.meals[1]).find(
    (option) => option.meal.recipeId === "expensive",
  );
  assert.equal(swap?.meal.price, 50000);
  assert.equal(swap?.subtotal, 100000);
  const dateAfter = addDays(day, 1);
  const daily = capPlanPrices(
    [
      { ...plan.meals[0], price: 90000, budgetPriceCap: undefined },
      { ...plan.meals[1], price: 90000, budgetPriceCap: undefined },
      {
        ...plan.meals[0],
        id: dateAfter + "-LUNCH",
        day: dateAfter,
        price: 40000,
        budgetPriceCap: undefined,
      },
    ],
    { dailyBudget: 100000, budget: 200000 },
  );
  assert.deepEqual(
    daily.map((meal) => meal.price),
    [50000, 50000, 40000],
  );
  const meatRow = fixture.rows.find((row) => row.ingredient_id === "meat")!;
  meatRow.planned = "150";
  meatRow.received = "150";
  const scarce = await loadWeeklyPlanner(fixture.db, "pack");
  await assert.rejects(
    () => proposeWeeklyMeals(scarce, profile),
    /dùng chung nguyên liệu/,
  );
});

test("A Monday delivery funds a later meal and swaps while checkout still checks actual stock", async () => {
  const fixture = localFixture();
  if (day !== week) {
    fixture.rows.push(
      ...fixture.rows.map((row) => ({
        ...row,
        day: week,
        received: "0",
      })),
    );
    for (const row of fixture.rows.filter((item) => item.day === day))
      row.planned = "0";
  }
  fixture.rows.find((row) => row.ingredient_id === "meat")!.received = "80";
  const ctx = await loadWeeklyPlanner(fixture.db, "pack");
  // Real mode rejects when daily received stock is insufficient even if weekly planned stock is 2000
  await assert.rejects(
    () =>
      proposeWeeklyMeals(
        ctx,
        { ...profile, slots: [lunch] },
        async () => ({ value: null, status: "Gợi ý theo tiêu chí" }),
      ),
    /thực nhập chưa đủ/,
  );

  const plan = await proposeWeeklyMeals(
    ctx,
    { ...profile, slots: [lunch] },
    async () => ({ value: null, status: "Gợi ý theo tiêu chí" }),
    { useForecast: true },
  );
  const data: DraftData = {
    source: "PERSONALIZED",
    title: "Thực đơn",
    servings: 1,
    meals: plan.meals,
    weeklyPlan: plan.settings,
    target: plan.target,
    preferences: profile,
    subtotal: 70000,
    shipping: 15000,
    total: 85000,
  };
  // Demo bypass mode: even when actual stock is insufficient, open published meals remain orderable
  const demoMeal = refreshWeeklyMeals(ctx, data, false, {
    bypassActualStock: true,
  })[0];
  assert.equal(demoMeal.orderable, true);
  assert.equal(demoMeal.menuState, "OPEN");

  // Strict real stock mode flags PENDING_STOCK
  const pendingMeal = refreshWeeklyMeals(ctx, data, true, {
    bypassActualStock: false,
  })[0];
  assert.equal(pendingMeal.orderable, false);
  assert.equal(pendingMeal.menuState, "PENDING_STOCK");
  assert.match(pendingMeal.availabilityReason ?? "", /chưa thực nhập đủ/);
  const yesterday = addDays(day, -1);
  assert.deepEqual(
    weeklyMealAvailability(ctx, {
      ...pendingMeal,
      day: yesterday,
      deliveryDay: yesterday,
    }),
    {
      orderable: false,
      menuState: "EXPIRED",
      availabilityReason: "Ngày ăn đã qua.",
    },
  );
  assert.throws(
    () =>
      refreshWeeklyMeals(ctx, data, false, {
        bypassActualStock: false,
      }),
    /chưa đủ/,
  );
  assert.equal(weeklyReplacementOptions(ctx, data, plan.meals[0]).length, 0);
  fixture.rows.find((row) => row.ingredient_id === "meat")!.received = "2000";
  const ctxWithStock = await loadWeeklyPlanner(fixture.db, "pack");
  assert.ok(
    weeklyReplacementOptions(ctxWithStock, data, plan.meals[0]).some(
      (item) =>
        item.meal.recipeId === "alternative" &&
        item.meal.menuState === "OPEN" &&
        item.meal.orderable,
    ),
  );
});

test("Weekly planner rounds scaled part quantities to whole integers", () => {
  const recipe = food("base");
  const result = personalizedWeeklyMeal(
    recipe,
    ingredients,
    { ...profile, servings: 1 },
    lunch,
    673,
  );
  assert.ok("meal" in result);
  for (const part of result.meal.parts) {
    assert.equal(Number.isInteger(part.quantity), true);
    assert.ok(part.quantity >= 1);
  }
});

test("Weekly planning counts portions on different days against one delivery", async () => {
  const fixture = localFixture();
  for (const row of fixture.rows) {
    row.day = week;
    if (row.ingredient_id === "meat") row.planned = "150";
  }
  const ctx = await loadWeeklyPlanner(fixture.db, "pack");
  const target = weeklyCalorieTarget(profile);
  const meals = [2, 4].map((index) => {
    const deliveryDay = addDays(week, index);
    const result = personalizedWeeklyMeal(
      ctx.recipes.find((recipe) => recipe.id === "base")!,
      ctx.ingredients,
      profile,
      { day: deliveryDay, meal: "LUNCH" },
      target,
    );
    assert.ok("meal" in result);
    assertWeeklyCombination(ctx, [result.meal], profile.budget, true);
    return result.meal;
  });
  assert.throws(
    () => assertWeeklyCombination(ctx, meals, profile.budget, true),
    /dự kiến chưa đủ/,
  );
});

test("Planner price applies the dish margin to variable ingredient cost and fixed cost once", () => {
  const recipe = food("priced", {
    dishCode: "M01",
    price: 59000,
    price2: 109000,
  });
  const costing = {
    dish_code: "M01",
    ingredient_cost_1: 24000,
    ingredient_cost_2: 48000,
    fixed_cost_1: 12000,
    fixed_cost_2: 17000,
    margin_1: 0.36,
    margin_2: 0.38,
    payment_fee: 0.02,
  };
  const parts = [
    { id: "meat", quantity: 240 },
    { id: "rice", quantity: 180 },
  ];
  const prices = {
    dishes: new Map([["M01", costing]]),
    ingredientCosts: new Map([
      ["meat", 110],
      ["rice", 20],
    ]),
  };
  assert.equal(plannerMealPrice(recipe, 1, parts, 1.2, prices), 67742);
  assert.equal(
    plannerMealPrice(recipe, 2, parts, 1.2, {
      ...prices,
      ingredientCosts: new Map([["meat", 110]]),
    }),
    124333,
  );
  assert.equal(plannerMealPrice(recipe, 1, parts, undefined, prices), 59000);
});
