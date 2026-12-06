// Uses the real planner with a captured, read-only catalog. Only stock and the
// calendar are synthetic, so every recipe can be exercised through all 7 days.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { mock } from "node:test";
import { performance } from "node:perf_hooks";
import type { DB } from "../src/lib/db";
import { addDays, today, weekStart, normalizePlannerText } from "../src/lib/domain";
import { loadWeeklyPlanner, personalizedWeeklyMeal, proposeWeeklyMeals, refreshWeeklyMeals, weeklyCalorieTarget, weeklyReplacementOptions } from "../src/lib/weekly-planner";
import { plannerAnswersSchema, plannerProfile, weeklyPlannerSlots, weeklyPlannerValidation, timeLimits } from "../src/lib/planner-questionnaire";
import { WEEKLY_MENU_DISHES } from "../src/lib/weekly-menu-42";
import { findSeasoningIngredient, seasoningStockQuantity } from "../src/lib/recipe-components";
import type { PlannerCosting } from "../src/lib/planner-pricing";
import type { DraftData, Ingredient, Meal, Profile, Recipe } from "../src/lib/types";

type Snapshot = {
  capturedAt: string;
  recipes: Recipe[];
  ingredients: Ingredient[];
  packages: { id: string; name: string; description: string; week_start: string; active: boolean; entries: { dayIndex: number; meal: "LUNCH" | "DINNER"; recipeId: string; version: number }[]; [key: string]: unknown }[];
  weeks: { week_start: string; [key: string]: unknown }[];
  ingredientPrices: { ingredient_id: string; cost_per_unit: number }[];
  costing: PlannerCosting[];
};
const directory = process.argv[2] || ".local/planner-audit-20261205";
const snapshot: Snapshot = JSON.parse(await readFile(directory + "/catalog.json", "utf8"));
const started = performance.now();
const originalDate = new Date().toISOString();
const simulationMonday = weekStart(today());
mock.timers.enable({ apis: ["Date"], now: Date.parse(simulationMonday + "T01:00:00+07:00") });
const days = Array.from({ length: 7 }, (_, i) => addDays(simulationMonday, i));
const allSlots = days.flatMap((day) => ["LUNCH", "DINNER"].map((meal) => ({ day, meal: meal as "LUNCH" | "DINNER" })));
const checks: Record<string, number> = {};
let failures = 0;
const examples: { group: string; case: unknown; error: string }[] = [];
function verify(group: string, label: unknown, run: () => void) {
  checks[group] = (checks[group] ?? 0) + 1;
  try { run(); } catch (error) {
    failures++;
    if (examples.length < 30) examples.push({ group, case: label, error: (error as Error).message });
  }
}
const ingredientById = new Map(snapshot.ingredients.map((i) => [i.id, i]));
const ingredients = snapshot.ingredients.map((i) => ({ ...i, kcal_100: Number(i.kcal_100), step: Number(i.step) }));
const prices = {
  ingredientCosts: new Map(snapshot.ingredientPrices.filter((p) => p.cost_per_unit !== null).map((p) => [p.ingredient_id, Number(p.cost_per_unit)])),
  dishes: new Map(snapshot.costing.map((p) => [p.dish_code, p])),
};
const profile: Profile = { age: 30, sex: "male", height: 170, weight: 70, activity: 1.375,
  goal: "healthy", servings: 1, likes: [], dislikes: [], avoid: [], minutes: 30,
  budget: 3000000, save: false, diet: "TRADITIONAL", slots: allSlots };
const allergies = ["Sữa", "Hải sản", "Trứng", "Các loại hạt", "Gluten", "Đậu nành", "Mè"];
const dislikes = ["Hành tây", "Ngò rí", "Mướp đắng", "Nội tạng", "Ớt cay", "Nấm", "Tỏi"];
const combinations = (items: string[]) => Array.from({ length: 2 ** items.length }, (_, bits) => items.filter((_, i) => bits & 2 ** i));
const allergySets = combinations(allergies), dislikeSets = combinations(dislikes);
const outcomes: Record<string, number> = {};
const problemData: { id: string; name: string; issues: string[] }[] = [];

function budgetOracle(meals: Meal[], p: Profile) {
  assert.ok(meals.reduce((n, m) => n + m.price, 0) <= p.budget, "weekly budget exceeded");
  for (const day of new Set(meals.map((m) => m.day)))
    if (p.dailyBudget !== undefined)
      assert.ok(meals.filter((m) => m.day === day).reduce((n, m) => n + m.price, 0) <= p.dailyBudget, "daily budget exceeded");
}
function allergyBlocked(i: Ingredient, avoid: string) {
  const exact = (text: string) => text.normalize("NFC").toLocaleLowerCase("vi").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const text = exact([i.name, ...(i.constituents ?? []), ...(i.allergens ?? [])].join(" "));
  const word = (key: string) => (` ${text} `).includes(` ${exact(key)} `);
  switch (avoid) {
    case "Sữa": return i.dietary_class === "DAIRY" || ["sữa", "phô mai", "whey"].some(word);
    case "Hải sản": return ["FISH", "SEAFOOD"].includes(i.dietary_class ?? "") || ["cá", "tôm", "cua", "hàu", "nhuyễn thể", "giáp xác"].some(word);
    case "Trứng": return i.dietary_class === "EGG" || word("trứng");
    case "Các loại hạt": return ["đậu phộng", "lạc", "hạt điều", "hạnh nhân", "óc chó", "mắc ca"].some(word);
    case "Gluten": return ["gluten", "lúa mì", "bột mì", "wheat", "barley", "rye"].some(word);
    case "Đậu nành": return ["đậu nành", "đậu tương", "đậu hũ", "đậu phụ", "nước tương", "soy"].some(word);
    default: return word(avoid);
  }
}
function mealOracle(meal: Meal, p: Profile, target: number) {
  const recipe = snapshot.recipes.find((r) => r.id === meal.recipeId)!;
  assert.ok(recipe, "unknown recipe ID");
  assert.equal(meal.minutes, recipe.data.minutes);
  assert.ok(Number.isFinite(meal.minutes) && meal.minutes > 0 && meal.minutes <= p.minutes, "cooking time exceeded");
  assert.equal(meal.servings, p.servings);
  assert.ok(Math.abs(meal.kcal - target) <= target * 0.1, "calorie tolerance exceeded");
  assert.equal(meal.budgetPriceCap, undefined, "artificial price cap");
  assert.ok(Number.isSafeInteger(meal.price) && meal.price > 0, "invalid price");
  const energy = meal.parts.reduce((n, part) => {
    assert.ok(Number.isFinite(part.quantity) && part.quantity > 0, "invalid ingredient quantity");
    if (part.displayUnit) {
      assert.ok(Number.isInteger(part.displayQuantity) && part.displayQuantity! > 0, "invalid measured amount");
      const conversion = part.conversions?.find((c) => c.unit === part.displayUnit);
      const factor = conversion?.factor ?? 1 / Number(part.pack_size);
      assert.ok(Math.abs(part.quantity - part.displayQuantity! * factor) < 1e-8, "bottle fraction does not match g/ml");
    } else assert.ok(Number.isInteger(part.quantity), "unrounded quantity");
    assert.ok(ingredientById.has(part.id), "invented ingredient");
    assert.ok(p.avoid.every((a) => !allergyBlocked(part, a)), "allergen escaped filter: " + part.name);
    const text = normalizePlannerText([part.name, ...(part.constituents ?? [])].join(" "));
    for (const dislike of p.dislikes) {
      const terms = dislike === "Ớt cay" ? ["ớt tươi", "bột ớt", "tương ớt", "sa tế"] : dislike === "Ngò rí" ? ["ngò rí", "rau mùi"] : dislike === "Mướp đắng" ? ["mướp đắng", "khổ qua"] : [dislike];
      assert.ok(!terms.some((s) => (` ${text} `).includes(` ${normalizePlannerText(s)} `)), "disliked ingredient escaped: " + part.name);
    }
    return n + part.quantity * (part.unit === "g" || part.unit === "ml" ? 1 : Number(part.pack_size)) * Number(part.kcal_100) / 100;
  }, 0);
  assert.equal(meal.kcal, Math.round(energy / p.servings));
  const costing = prices.dishes.get(recipe.data.dishCode ?? "");
  let expected = p.servings === 2 && recipe.data.price2 ? recipe.data.price2 : recipe.data.price * p.servings;
  if (costing && meal.portionFactor !== undefined) {
    const two = p.servings === 2;
    const cost = meal.parts.every((part) => prices.ingredientCosts.has(part.id))
      ? meal.parts.reduce((n, part) => n + part.quantity * prices.ingredientCosts.get(part.id)!, 0)
      : Number(two ? costing.ingredient_cost_2 : costing.ingredient_cost_1) * meal.portionFactor;
    expected = Math.max(1, Math.round((cost + Number(two ? costing.fixed_cost_2 : costing.fixed_cost_1)) /
      (1 - Number(two ? costing.margin_2 : costing.margin_1) - Number(costing.payment_fee))));
  }
  assert.equal(meal.price, expected, "price differs from costing");
}

for (const recipe of snapshot.recipes) {
  const standard = WEEKLY_MENU_DISHES.find((d) => d.maMon === recipe.data.dishCode);
  if (standard) verify("source-total-time", recipe.id, () => {
    assert.equal(standard.tongThoiGianPhut, standard.soChePhut + standard.nauPhut);
    assert.equal(recipe.data.minutes, standard.tongThoiGianPhut);
  });
  const issues: string[] = [];
  for (const seasoning of recipe.data.seasonings ?? []) {
    const item = findSeasoningIngredient(seasoning, ingredients);
    if (!item) issues.push("Chưa khớp gia vị: " + seasoning.name);
    else if (seasoningStockQuantity(seasoning, item) === undefined) issues.push("Chưa có quy đổi: " + seasoning.name + " " + seasoning.unit + " → " + item.unit);
  }
  if (issues.length) problemData.push({ id: recipe.id, name: recipe.name, issues });
}
function probe(group: string, p: Profile, target = weeklyCalorieTarget(p)) {
  for (const recipe of snapshot.recipes) {
    const result = personalizedWeeklyMeal(recipe, ingredients, p, allSlots[0], target, undefined, prices);
    outcomes["meal:" + ("reason" in result ? result.reason : "ACCEPTED")] = (outcomes["meal:" + ("reason" in result ? result.reason : "ACCEPTED")] ?? 0) + 1;
    verify(group, { recipe: recipe.id, time: p.minutes, avoid: p.avoid, dislikes: p.dislikes }, () => {
      if ("meal" in result) mealOracle(result.meal, p, target);
      if (recipe.data.minutes > p.minutes) assert.ok("reason" in result);
    });
  }
}
for (const sex of ["male", "female", "other"] as const)
  for (const goal of ["BALANCED", "MAINTAIN", "LOSE", "GAIN", "HEALTH"] as const)
    for (const activity of [1.2, 1.375, 1.55, 1.725])
      for (const servings of [1, 2] as const)
        for (const minutes of Object.values(timeLimits))
          probe("personal-time-serving", { ...profile, sex, goal: goal === "LOSE" ? "lose" : goal === "GAIN" ? "gain" : "healthy", activity, servings, minutes });
console.log("Personal/time matrix complete");
for (let bits = 0; bits < 128; bits++) {
  for (const servings of [1, 2] as const)
    for (const minutes of Object.values(timeLimits)) {
      probe("all-allergy-subsets", { ...profile, servings, minutes, avoid: allergySets[bits] });
      probe("all-dislike-subsets", { ...profile, servings, minutes, dislikes: dislikeSets[bits] });
      probe("combined-restrictions", { ...profile, servings, minutes, avoid: allergySets[bits], dislikes: dislikeSets[(bits * 37) % 128] });
    }
}
console.log("All 128 allergy subsets and 128 dislike subsets complete");

const packs = snapshot.packages.filter((p) => p.active).map((p) => ({ ...p, week_start: simulationMonday }));
const week = { ...snapshot.weeks.at(-1)!, week_start: simulationMonday };
const stock = ingredients.flatMap((i) => days.map((day) => ({ ingredient_id: i.id, name: i.name, unit: i.unit,
  inventory_mode: i.inventory_mode ?? "DAILY", day, planned: "1000000", received: "0", consumed: "0", actual_confirmed: false })));
const menuRows = packs.flatMap((p) => p.entries.map((entry) => ({ id: p.id + entry.dayIndex + entry.meal, cycle_id: "audit", day: addDays(simulationMonday, entry.dayIndex), meal: entry.meal,
  sale_status: "OPEN", direct_sale: true, recipe_refs: [{ recipeId: entry.recipeId, version: entry.version, option: 1 }] })));
const db = { async query(sql: string, args: unknown[] = []) {
  let rows: unknown[];
  if (sql.includes("kitchen_weekly_selections")) rows = [week];
  else if (sql.includes("kitchen_weekly_packages")) rows = packs;
  else if (sql.includes("kitchen_menu_meals")) rows = menuRows;
  else if (sql.includes("FROM recipes")) rows = Array.isArray(args[0]) ? snapshot.recipes.filter((r) => (args[0] as string[]).includes(r.id)) : snapshot.recipes;
  else if (sql.includes("inventory_stock")) rows = stock;
  else if (sql.includes("inventory_allocations")) rows = [];
  else if (sql.includes("inventory_days")) rows = [];
  else if (sql.includes("ingredient_prices")) rows = snapshot.ingredientPrices;
  else if (sql.includes("planner_recipe_costing")) rows = snapshot.costing;
  else if (sql.includes("FROM ingredients")) rows = ingredients;
  else throw new Error("Unexpected audit SQL: " + sql);
  return { rows, rowCount: rows.length };
} } as unknown as DB;

const answerBase = plannerAnswersSchema.parse({ sex: "male", age: "30", height: "170", weight: "70", goal: "BALANCED", activity: "1.375", allergies: ["NONE"], servings: "1", time: "FROM15", budgetUnit: "WEEK", amount: "1400000" });
for (const pack of packs) {
  const choice = { id: pack.id, name: String(pack.name), description: String(pack.description ?? ""), weekStart: simulationMonday };
  for (let bits = 1; bits < 16384; bits++) {
    const selected = allSlots.filter((_, i) => bits & 2 ** i).map((s) => s.day + "-" + s.meal);
    const dayCount = new Set(selected.map((s) => s.slice(0, 10))).size;
    for (const budgetUnit of ["DAY", "WEEK"] as const) verify("all-16383-schedules", { bits, budgetUnit }, () => {
      const a = { ...answerBase, weeklyPackId: pack.id, selectedSlots: selected, budgetUnit, amount: budgetUnit === "DAY" ? "100000" : String(dayCount * 100000) };
      assert.equal(weeklyPlannerValidation(6, a, [choice], simulationMonday), "");
      assert.equal(weeklyPlannerValidation(8, a, [choice], simulationMonday), "");
      const p = plannerProfile(a, [...new Set(selected.map((s) => s.slice(0, 10)))]);
      assert.equal(p.slots.length, selected.length);
      assert.equal(p.budget, dayCount * 100000);
      assert.equal(p.dailyBudget, budgetUnit === "DAY" ? 100000 : undefined);
      assert.deepEqual(p.slots, weeklyPlannerSlots(a));
    });
  }
  const context = await loadWeeklyPlanner(db, pack.id);
  const schedules = [allSlots, allSlots.filter((_, i) => [0, 3, 6, 9, 12].includes(i)), [allSlots[0]]];
  const modes = [[], ...allergies.map((a) => [a])];
  let index = 0;
  for (const minutes of Object.values(timeLimits))
    for (const servings of [1, 2] as const)
      for (const budgetUnit of ["DAY", "WEEK"] as const)
        for (const slots of schedules) {
          const dayCount = new Set(slots.map((s) => s.day)).size;
          const budgets = budgetUnit === "WEEK" ? [50000, 350000, 500000, 700000, 1050000, 1400000, 2100000, 3000000] : [10000, 50000, 80000, 100000, 150000, 200000, 300000, Math.floor(3000000 / dayCount)];
          for (const amount of budgets) for (const avoid of modes) {
            const p = { ...profile, weeklyPackId: pack.id, slots, minutes, servings, avoid, budget: amount * (budgetUnit === "DAY" ? dayCount : 1), ...(budgetUnit === "DAY" ? { dailyBudget: amount } : {}) };
            if (p.budget < 50000 || p.budget > 3000000) continue;
            index++;
            checks["full-plans"] = (checks["full-plans"] ?? 0) + 1;
            try {
              const plan = await proposeWeeklyMeals(context, p, async () => ({ value: null, status: "Offline simulation" }));
              outcomes["plan:ACCEPTED"] = (outcomes["plan:ACCEPTED"] ?? 0) + 1;
              assert.equal(plan.meals.length, slots.length);
              budgetOracle(plan.meals, p);
              for (const meal of plan.meals) mealOracle(meal, p, plan.target);
              const data: DraftData = { source: "PERSONALIZED", title: "Audit", servings, meals: plan.meals, weeklyPlan: plan.settings, target: plan.target, preferences: p,
                subtotal: plan.meals.reduce((n, m) => n + m.price, 0), shipping: 0, total: 0 };
              refreshWeeklyMeals(context, data, true);
              for (const slot of (index % 16 === 0 ? plan.meals.slice(0, 2) : [])) for (const option of weeklyReplacementOptions(context, data, slot)) {
                verify("replacements", { index, slot: slot.id, recipe: option.meal.recipeId }, () => {
                  budgetOracle(plan.meals.map((m) => m.id === slot.id ? option.meal : m), p);
                  mealOracle(option.meal, p, plan.target);
                });
              }
            } catch (error) {
              if ((error as { status?: number }).status === 422) {
                const key = minutes === 14 ? "plan:NO_UNDER15_MEAL" : "plan:NO_FEASIBLE_COMBINATION";
                outcomes[key] = (outcomes[key] ?? 0) + 1;
              } else {
                failures++;
                if (examples.length < 30) examples.push({ group: "full-plans", case: { minutes, servings, budgetUnit, amount, avoid, slots: slots.length }, error: (error as Error).message });
              }
            }
            if (index % 200 === 0) console.log(`Full plans ${index}, failures ${failures}`);
          }
        }
}
mock.timers.reset();
const report = { executedAt: originalDate, capturedAt: snapshot.capturedAt, simulationMonday,
  scope: "Production planner functions; read-only live recipe/ingredient/pricing snapshot; simulated ample forecast stock and a full Monday-Sunday calendar; AI stubbed, no paid calls, no source-database writes. All 16,383 nonempty schedules and all 128 subsets of each 7-item restriction list. Numeric fields/budgets are continuous: sampled boundaries, not all possible cross-products.",
  recipes: snapshot.recipes.length, ingredients: ingredients.length, packages: packs.length,
  minMinutes: Math.min(...snapshot.recipes.map((r) => r.data.minutes)), maxMinutes: Math.max(...snapshot.recipes.map((r) => r.data.minutes)),
  checks, totalChecks: Object.values(checks).reduce((n, v) => n + v, 0), failures, examples, outcomes, problemData,
  elapsedSeconds: Math.round((performance.now() - started) / 100) / 10 };
await mkdir(directory, { recursive: true });
await writeFile(directory + "/report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (failures) process.exitCode = 1;
