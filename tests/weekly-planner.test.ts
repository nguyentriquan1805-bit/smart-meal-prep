import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, energyEstimate, today } from "../src/lib/domain";
import {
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
import type { DraftData } from "../src/lib/types";
import { planFitsBudget, plannerMealPrice } from "../src/lib/planner-pricing";
import { profileSchema } from "../src/lib/validation";

import { day, week, lunch, profile, food, ingredients, localFixture } from "./helpers/weekly-planner-fixture";

test("Weekly questionnaire keeps independent lunch/dinner slots and per-meal budget", () => {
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
    time: "UNDER30",
    budgetUnit: "MEAL",
    amount: "75000",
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
  assert.equal(result.dailyBudget, undefined);
  assert.equal(result.mealBudget, 75000);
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

test("Weekly planner rejects over-budget AI selections and keeps real meal prices", async () => {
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
  assert.equal(plan.meals[1].recipeId, "alternative");
  assert.ok(plan.meals.every((meal) => meal.stockDay === day));
  assert.deepEqual(
    plan.meals.map((meal) => meal.price),
    [70000, 70000],
  );
  assert.match(plan.status, /AI không hợp lệ/);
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
  await assert.rejects(
    () => proposeWeeklyMeals(ctx, { ...profile, budget: 100000, dailyBudget: 100000 },
      async () => ({ value: null, status: "Gợi ý theo tiêu chí" })),
    /ngân sách/,
  );
  const data: DraftData = {
    source: "PERSONALIZED", title: "Thực đơn", servings: 1,
    meals: plan.meals, weeklyPlan: plan.settings, preferences: profile,
    target: plan.target, subtotal: 140000, shipping: 30000, total: 170000,
  };
  assert.ok(!weeklyReplacementOptions(ctx, data, data.meals[1]).some(
    (option) => option.meal.recipeId === "expensive",
  ));
  assert.equal(planFitsBudget(plan.meals, { budget: 140000, dailyBudget: 140000 }), true);
  assert.equal(planFitsBudget(plan.meals, { budget: 200000, dailyBudget: 100000 }), false);
  assert.equal(planFitsBudget(plan.meals, { budget: 139999 }), false);
  const legacy = { ...data, weeklyPlan: { ...plan.settings, capBudget: true },
    preferences: { ...profile, budget: 100000 },
    meals: plan.meals.map((meal) => ({ ...meal, price: 50000, budgetPriceCap: 50000 })),
  };
  assert.throws(() => refreshWeeklyMeals(ctx, legacy, true), /ngân sách/);
  for (const row of fixture.rows) { row.planned = "0"; row.received = "0"; }
  const noStock = await loadWeeklyPlanner(fixture.db, "pack");
  const withoutStock = await proposeWeeklyMeals(noStock, profile, async () => ({ value: null, status: "Gợi ý theo tiêu chí" }));
  assert.equal(withoutStock.meals.length, profile.slots.length);
});

test("Published meals can be purchased and swapped without stock, and expired dates are excluded", async () => {
  const fixture = localFixture();
  fixture.rows.length = 0;
  const ctx = await loadWeeklyPlanner(fixture.db, "pack");
  const plan = await proposeWeeklyMeals(ctx, { ...profile, slots: [lunch] },
    async () => ({ value: null, status: "Gợi ý theo tiêu chí" }));
  const data: DraftData = {
    source: "PERSONALIZED", title: "Thực đơn", servings: 1, meals: plan.meals,
    weeklyPlan: plan.settings, target: plan.target, preferences: profile,
    subtotal: 70000, shipping: 15000, total: 85000,
  };
  const [meal] = refreshWeeklyMeals(ctx, data, false);
  assert.equal(meal.orderable, true);
  assert.equal(meal.menuState, "OPEN");
  assert.equal(weeklyMealAvailability(ctx, { ...meal, deliveryDay: addDays(meal.day, 1) }).orderable, false);
  const yesterday = addDays(today(), -1);
  assert.equal(weeklyMealAvailability(ctx, { ...meal, day: yesterday, deliveryDay: yesterday }).menuState, "EXPIRED");
  assert.ok(weeklyReplacementOptions(ctx, data, meal).some((option) => option.meal.orderable));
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
