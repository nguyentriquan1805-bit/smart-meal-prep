import assert from "node:assert/strict";
import test from "node:test";
import { calculateMeal, demands, recipeMatches } from "../src/lib/domain";
import { dishRecipeDetail } from "../src/lib/dish-recipe-detail";
import { mealAllergenSources, quantizeIngredient, recipeAllergenSources } from "../src/lib/recipe-components";
import { planFitsBudget } from "../src/lib/planner-pricing";
import { loadWeeklyPlanner, personalizedWeeklyMeal, proposeWeeklyMeals, refreshWeeklyMeals, weeklyReplacementOptions } from "../src/lib/weekly-planner";
import { lastPlannerStep, timeLimits, normalizeWeeklyPlannerAnswers, plannerAnswersSchema, plannerProfile, restorePlannerAnswers, weeklyPlannerSteps, weeklyPlannerValidation } from "../src/lib/planner-questionnaire";
import { plannerMealBudgets, plannerTimeLimits } from "../src/lib/planner-options";
import { profileSchema } from "../src/lib/validation";
import type { DraftData } from "../src/lib/types";
import { day, week, lunch, profile, food, ingredient, ingredients, localFixture } from "./helpers/weekly-planner-fixture";

const noAI = async () => ({ value: null, status: "Mô phỏng, không gọi AI" });

test("Nine survey steps quote a single portion, even when resuming a two-portion survey", () => {
  assert.deepEqual(plannerMealBudgets, [55000, 65000, 75000, 85000, 90000]);
  assert.deepEqual(plannerTimeLimits, { UNDER30: 29, UNDER45: 44, UNDER60: 59 });
  assert.equal(lastPlannerStep, 8);
  assert.deepEqual(weeklyPlannerSteps.slice(-2).map((step) => step.id), ["time", "budget"]);
  const pack = { id: "pack", name: "Test", description: "", weekStart: week };
  for (const amount of plannerMealBudgets) for (const time of Object.keys(plannerTimeLimits) as (keyof typeof plannerTimeLimits)[])
    for (const servings of ["1", "2"] as const) {
      const answers = plannerAnswersSchema.parse({ ...profile, age: "25", height: "170", weight: "70", activity: "1.2", goal: "BALANCED", servings,
        weeklyPackId: pack.id, selectedSlots: [day + "-LUNCH", day + "-DINNER"], time, budgetUnit: "MEAL", amount: String(amount), allergies: ["NONE"] });
      for (let step = 0; step < weeklyPlannerSteps.length; step++) assert.equal(weeklyPlannerValidation(step, answers, [pack], day), "");
      const p = profileSchema.parse(plannerProfile(answers, [day]));
      assert.equal(p.budget, amount * 2);
      assert.equal(p.mealBudget, amount);
      assert.equal(p.minutes, plannerTimeLimits[time]);
      assert.equal(p.servings, 1);
      assert.equal(normalizeWeeklyPlannerAnswers(answers).servings, undefined);
      assert.equal(p.dailyBudget, undefined);
    }
  const old = normalizeWeeklyPlannerAnswers(plannerAnswersSchema.parse({ time: "FROM15", budgetUnit: "DAY", amount: "150000" }));
  assert.equal(old.time, undefined);
  assert.equal(old.amount, "");
  assert.equal(old.budgetUnit, "MEAL");
  assert.equal(profileSchema.safeParse({ ...profile, mealBudget: 60000 }).success, false);
  const packAnswers = plannerAnswersSchema.parse({
    menuWeek: week, weeklyPackId: pack.id, individualMeals: false,
    selectedSlots: [day + "-LUNCH"], age: "25", sex: "male", height: "170", weight: "70",
    activity: "1.2", goal: "BALANCED", allergies: ["NONE"], time: "UNDER30", budgetUnit: "MEAL", amount: "65000",
  });
  assert.equal(profileSchema.safeParse(plannerProfile(packAnswers, [day])).success, true);
  const individualAnswers = plannerAnswersSchema.parse({
    menuWeek: week, individualMeals: true,
    selectedSlots: [day + "-LUNCH", day + "-DINNER"], age: "25", sex: "male", height: "170", weight: "70",
    activity: "1.2", goal: "BALANCED", allergies: ["NONE"], time: "UNDER30", budgetUnit: "MEAL", amount: "75000",
  });
  for (let step = 0; step < weeklyPlannerSteps.length; step++)
    assert.equal(weeklyPlannerValidation(step, individualAnswers, [pack], day, Date.parse(day + "T08:00:00+07:00"), [day + "-LUNCH", day + "-DINNER"]), "");
  const individualProfile = profileSchema.parse(plannerProfile(individualAnswers, [day]));
  assert.equal(individualProfile.budget, 150000);
  assert.equal(individualProfile.mealBudget, 75000);
  assert.equal(restorePlannerAnswers(individualProfile).individualMeals, true);
});

test("A cheaper meal cannot subsidize another meal over its selected cap", async () => {
  const fixture = localFixture();
  const context = await loadWeeklyPlanner(fixture.db, "pack");
  const p = { ...profile, budget: 180000, mealBudget: 90000 };
  const plan = await proposeWeeklyMeals(context, p, async (_task, input) => {
    const payload = input as { candidates: { slotId: string }[] };
    return { status: "AI simulation", value: { selections: payload.candidates.map((c, index) => ({ slotId: c.slotId, recipeVariantId: index === 0 ? "base" : "expensive", reason: "" })) } };
  });
  assert.ok(plan.meals.every((meal) => meal.price <= 90000));
  assert.match(plan.status, /AI không hợp lệ/);
  const mixed = [{ ...plan.meals[0], price: 50000 }, { ...plan.meals[1], price: 80000 }];
  assert.equal(planFitsBudget(mixed, { budget: 150000, mealBudget: 75000 }), false);
  const data: DraftData = { source: "PERSONALIZED", title: "Test", servings: 1, preferences: p,
    meals: plan.meals, weeklyPlan: plan.settings, target: plan.target, subtotal: 140000, shipping: 30000, total: 170000 };
  assert.ok(weeklyReplacementOptions(context, data, plan.meals[1]).every((o) => o.meal.price <= 90000));
  for (const amount of plannerMealBudgets) {
    fixture.recipes.find((r) => r.id === "base")!.data.price = amount + 1;
    fixture.recipes.find((r) => r.id === "alternative")!.data.price = amount;
    const ctx = await loadWeeklyPlanner(fixture.db, "pack");
    const result = await proposeWeeklyMeals(ctx, { ...profile, slots: [lunch], budget: amount, mealBudget: amount }, noAI);
    assert.equal(result.meals[0].price, amount);
    assert.equal(result.meals[0].recipeId, "alternative");
  }
});

test("350-ml bottles use fractional stock, display whole ml and retain oyster/gluten restrictions", () => {
  const oyster = ingredient("oyster", "Dầu hào", 51, "Gia vị lỏng và chất nêm", {
    unit: "chai", pack_size: 100, pack_unit: "g", allergens: ["Nhuyễn thể", "Lúa mì"],
    conversions: [{ unit: "ml", factor: 1 / 350, source: "Chủ bếp xác nhận: 1 chai = 350 ml" }],
  });
  assert.deepEqual(quantizeIngredient(oyster, 12 / 350), { quantity: 12 / 350, displayQuantity: 12, displayUnit: "ml" });
  const recipe = food("oyster-meal", { seasonings: [{ ingredientId: oyster.id, name: oyster.name, quantity: 12, unit: "ml" }] });
  const list = [...ingredients, oyster];
  const result = personalizedWeeklyMeal(recipe, list, profile, lunch, 670);
  assert.ok("meal" in result);
  const sauce = result.meal.parts.find((part) => part.id === oyster.id)!;
  assert.equal(sauce.displayQuantity, 12);
  assert.equal(sauce.displayUnit, "ml");
  assert.ok(Math.abs(sauce.quantity - 12 / 350) < 1e-8);
  assert.ok(Math.abs(demands([result.meal]).find((d) => d.ingredientId === oyster.id)!.quantity - 12 / 350) < 1e-8);
  const incorrectBottle = new Map(result.meal.parts.map((part) => [part.id, part.id === oyster.id ? 1 : part.quantity]));
  assert.deepEqual(personalizedWeeklyMeal(recipe, list, profile, lunch, 670, incorrectBottle), { reason: "PORTION" });
  for (const allergy of ["Hải sản", "Gluten"])
    assert.deepEqual(personalizedWeeklyMeal(recipe, list, { ...profile, avoid: [allergy] }, lunch, 670), { reason: "FILTER" });
});

test("Time limits are hard ceilings, including strict under-15 and unknown cooking times", () => {
  for (const limit of Object.values(timeLimits)) {
    for (const minutes of [NaN, Infinity, 0, -1, 14, 15, 18, 30, 31, 45, 46, 120]) {
      const result = personalizedWeeklyMeal(food("clock", { minutes }), ingredients, { ...profile, minutes: limit }, lunch, 650);
      assert.equal("meal" in result, Number.isFinite(minutes) && minutes > 0 && minutes <= limit, `${minutes}/${limit}`);
    }
  }
});

test("Budget search changes the dish instead of discounting an expensive base", async () => {
  const fixture = localFixture();
  fixture.recipes.find((r) => r.id === "base")!.data.price = 90000;
  fixture.recipes.find((r) => r.id === "alternative")!.data.price = 50000;
  const context = await loadWeeklyPlanner(fixture.db, "pack");
  const plan = await proposeWeeklyMeals(context, { ...profile, slots: [lunch], budget: 50000 }, noAI);
  assert.equal(plan.meals[0].recipeId, "alternative");
  assert.equal(plan.meals[0].price, 50000);
  assert.equal(plan.meals[0].budgetPriceCap, undefined);
  assert.equal(plan.settings.capBudget, false);
  await assert.rejects(() => proposeWeeklyMeals(context, { ...profile, slots: [lunch], budget: 49999 }, noAI), /ngân sách/);
});

test("Impossible cooking times fail before AI and do not relax other constraints", async () => {
  const { db } = localFixture();
  const context = await loadWeeklyPlanner(db, "pack");
  let calls = 0;
  await assert.rejects(() => proposeWeeklyMeals(context, { ...profile, minutes: 14 }, async () => {
    calls++;
    return noAI();
  }), /thời gian/);
  assert.equal(calls, 0);
});

test("Daily budgets cannot be borrowed from another day and bad prices fail closed", () => {
  const result = personalizedWeeklyMeal(food("dish"), ingredients, profile, lunch, 650);
  assert.ok("meal" in result);
  const meals = [result.meal, { ...result.meal, id: "other-day", day: "2099-01-01", price: 30000 }];
  assert.equal(planFitsBudget(meals, { budget: 100000, dailyBudget: 50000 }), false);
  assert.equal(planFitsBudget(meals, { budget: 100000, dailyBudget: 70000 }), true);
  assert.equal(planFitsBudget(meals, { budget: 99999 }), false);
  for (const price of [NaN, Infinity, -1, 0, 10000.5])
    assert.equal(planFitsBudget([{ ...result.meal, price }], profile), false);
});

test("Seasonings use registered allergens, custom allergy combinations and dislike aliases", () => {
  const soyRecipe = food("sauce", { seasonings: [{ ingredientId: "soy", name: "Sốt A", quantity: 5, unit: "ml" }] });
  assert.equal(recipeMatches(soyRecipe, { ...profile, avoid: ["Gluten"] }, ingredients), false);
  assert.equal(recipeMatches(soyRecipe, { ...profile, avoid: ["Đậu nành"] }, ingredients), false);
  assert.equal(recipeMatches(soyRecipe, profile, ingredients), true);
  for (const [dislike, name] of [["Ớt cay", "Ớt tươi"], ["Ngò rí", "Rau mùi"], ["Mướp đắng", "Khổ qua"], ["Nội tạng", "Gan heo"]]) {
    const list = [...ingredients, ingredient("extra", name, 20, "Rau")];
    const recipe = food("alias", { parts: [...food("base").data.parts, { ingredientId: "extra", quantity: 5, min: 5, max: 5, prep: "" }] });
    assert.equal(recipeMatches(recipe, { ...profile, dislikes: [dislike] }, list), false, dislike);
  }
});

test("Allergy labels explain fish sauce and include seasonings outside the ingredient list", () => {
  const fishSauce = { ...ingredient("fish-sauce", "Nước mắm", 35, "Gia vị lỏng và chất nêm"), allergens: ["Cá"] };
  const sesame = { ...ingredient("sesame", "Mè trắng", 570, "Các loại đậu, hạt"), allergens: ["Mè"] };
  const catalog = [...ingredients, fishSauce, sesame];
  const base = food("chicken");
  const recipe = food("seasoned-chicken", {
    parts: [...base.data.parts, { ingredientId: fishSauce.id, quantity: 5, min: 5, max: 5, prep: "" }],
    seasonings: [
      { name: fishSauce.name, quantity: 5, unit: "ml" },
      { name: sesame.name, quantity: 1, unit: "g" },
    ],
  });
  const expected = [
    { label: "Cá", names: ["Nước mắm"] },
    { label: "Mè", names: ["Mè trắng"] },
  ];
  assert.deepEqual(recipeAllergenSources(recipe, catalog), expected);
  assert.deepEqual(mealAllergenSources(calculateMeal(recipe, catalog, 1, lunch)), expected);
  assert.equal(recipeMatches(recipe, { ...profile, avoid: ["Hải sản"] }, catalog), false);
  assert.equal(recipeMatches(recipe, { ...profile, avoid: ["Mè"] }, catalog), false);
});

test("Dish details show source quantities once and keep fractional and extra seasonings", () => {
  const garlic = ingredient("garlic", "Tỏi", 140, "Rau thơm và gia vị tươi");
  const base = food("base");
  const recipe = food("detail", {
    importedFromList: true,
    parts: [...base.data.parts, { ingredientId: garlic.id, quantity: 10, min: 10, max: 10, prep: "" }],
    seasonings: [
      { name: "tỏi", quantity: 8, unit: "g" },
      { name: "Muối", quantity: 0.5, unit: "g" },
    ],
    steps: ["Áp chảo gà với tỏi."],
    tools: ["Nồi"],
  });
  const catalog = [...ingredients, garlic];
  const result = dishRecipeDetail(recipe, calculateMeal(recipe, catalog, 1, lunch), catalog);
  assert.deepEqual(result.ingredients.filter(({ name }) => ["Tỏi", "Muối"].includes(name)), [
    { name: "Tỏi", quantity: 8, unit: "g" },
    { name: "Muối", quantity: 0.5, unit: "g" },
  ]);
  assert.deepEqual(result.tools, ["Nồi", "Chảo"]);
});

test("Draft and checkout honor recipe constraints with empty inventory", async () => {
  const fixture = localFixture();
  fixture.rows.length = 0;
  const context = await loadWeeklyPlanner(fixture.db, "pack");
  const p = { ...profile, slots: [lunch] };
  const plan = await proposeWeeklyMeals(context, p, noAI);
  const data: DraftData = { source: "PERSONALIZED", title: "Test", servings: 1, preferences: p,
    meals: plan.meals, weeklyPlan: plan.settings, target: plan.target, subtotal: 70000, shipping: 15000, total: 85000 };
  assert.equal(refreshWeeklyMeals(context, data, false)[0].orderable, true);
  assert.ok(weeklyReplacementOptions(context, data, plan.meals[0]).some(({ meal }) => meal.orderable));
  const changed = context.recipes.find((r) => r.id === plan.meals[0].recipeId)!;
  changed.data.minutes = 45;
  assert.throws(() => refreshWeeklyMeals(context, data, true), /điều kiện/);
  changed.data.minutes = 20;
  changed.data.price = 150000;
  assert.throws(() => refreshWeeklyMeals(context, data, true), /ngân sách/);
  assert.equal(day, plan.meals[0].day);
});
