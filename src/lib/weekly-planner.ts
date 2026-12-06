import {
  callAI,
  planOutputSchema,
  portionPlanOutputSchema,
  validSelections,
} from "./ai";
import { curationData, reviewedWeekMenu } from "./curation-service";
import type { CuratedPackage } from "./curation-types";
import type { DB } from "./db";
import {
  addDays,
  calculateMeal,
  dateLabel,
  energyEstimate,
  mealLabel,
  recipeMatches,
  today,
} from "./domain";
import { AppError } from "./errors";
import { offeredRecipes } from "./menu-meals";
import { findSeasoningIngredient, quantizeIngredient, recipePartRole, seasoningStockQuantity } from "./recipe-components";
import {
  planFitsBudget,
  loadPlannerPrices,
  plannerMealPrice,
  remainingMealBudget,
  type PlannerPrices,
} from "./planner-pricing";
import { hasOpenWindowForMeal, vietnamNowParts } from "./delivery-config";
import { CLOSED_ORDER_WEEK_MESSAGE, isOrderingWeekOpen } from "./ordering-week";
import type {
  DraftData,
  Ingredient,
  Meal,
  PlanPreferences,
  Profile,
  Recipe,
  RecipePart,
} from "./types";

type Slot = Profile["slots"][number];
type Component = RecipePart & {
  ingredient: Ingredient;
  kcalPerUnit: number;
  massPerUnit: number;
};
type PortionBounds = { baseKcal: number; minFactor: number; maxFactor: number };
type Candidate = {
  meal: Meal;
  recipe: Recipe;
  base: boolean;
  style: number;
  portionBounds?: PortionBounds;
};
type SlotOptions = { slot: Slot; options: Candidate[] };
const calorieShare = 0.35;
const calorieTolerance = 0.1;
const epsilon = 1e-6;

export function weeklyCalorieTarget(profile: Profile) {
  const dailyGoal =
    energyEstimate(profile).tdee * (profile.goal === "lose" ? 0.85 : 1);
  return Math.round(dailyGoal * calorieShare);
}

function canonicalComponents(recipe: Recipe, ingredients: Ingredient[]) {
  const components = new Map<string, Component>();
  for (const part of recipe.data.parts) {
    const ingredient = ingredients.find(
      (item) => item.id === part.ingredientId,
    );
    if (!ingredient || components.has(ingredient.id)) return null;
    const component = componentFor(ingredient, part);
    if (!component) return null;
    components.set(ingredient.id, component);
  }
  for (const seasoning of recipe.data.seasonings ?? []) {
    const ingredient = findSeasoningIngredient(seasoning, ingredients);
    if (!ingredient) return null;
    const previous = components.get(ingredient.id);
    if (previous && previous.role !== "FIXED") continue;
    const quantity = seasoningStockQuantity(seasoning, ingredient);
    if (quantity === undefined) return null;
    // An explicit seasoning line supplies the amount for a fixed component.
    const component = componentFor(ingredient, {
      ingredientId: ingredient.id,
      quantity,
      min: quantity,
      max: quantity,
      prep: seasoning.note ?? "Gia vị theo công thức",
      role: "FIXED",
    });
    if (!component) return null;
    components.set(ingredient.id, component);
  }
  return components.size > 0 ? [...components.values()] : null;
}

function componentFor(
  ingredient: Ingredient,
  part: RecipePart,
): Component | null {
  const measured = ingredient.unit === "g" || ingredient.unit === "ml";
  const massPerUnit = measured ? 1 : Number(ingredient.pack_size);
  const kcal = Number(ingredient.kcal_100);
  if (
    ingredient.data_status !== "KNOWN" ||
    ingredient.weight_basis === "UNCONFIRMED" ||
    (!measured && !["g", "ml"].includes(ingredient.pack_unit ?? "")) ||
    !(massPerUnit > 0) ||
    !Number.isFinite(kcal) ||
    kcal < 0 ||
    !(Number(ingredient.step) > 0) ||
    ![part.quantity, part.min, part.max].every(Number.isFinite) ||
    part.quantity <= 0 ||
    part.min < 0 ||
    part.min > part.quantity ||
    part.max < part.quantity
  )
    return null;
  return {
    ...part,
    ingredient,
    role: recipePartRole(part, ingredient),
    massPerUnit,
    kcalPerUnit: (kcal * massPerUnit) / 100,
  };
}

function totalEnergy(components: Component[]) {
  return components.reduce(
    (sum, part) => sum + part.quantity * part.kcalPerUnit,
    0,
  );
}

export function personalizedWeeklyMeal(
  recipe: Recipe,
  ingredients: Ingredient[],
  preferences: PlanPreferences,
  slot: Slot,
  target: number,
  portion?: number | ReadonlyMap<string, number>,
  prices?: PlannerPrices,
):
  | { meal: Meal; portionBounds: PortionBounds }
  | { reason: "DATA" | "FILTER" | "PORTION" } {
  const components = canonicalComponents(recipe, ingredients);
  if (!components) return { reason: "DATA" };
  if (!Number.isFinite(target) || target <= 0) return { reason: "PORTION" };
  if (![1, 2].includes(preferences.servings)) return { reason: "DATA" };
  const normalized = {
    ...recipe,
    data: { ...recipe.data, parts: components, seasonings: [] },
  };
  if (
    !recipeMatches(
      normalized,
      { ...preferences, cookingSkill: undefined },
      ingredients,
    )
  )
    return { reason: "FILTER" };
  const portions = preferences.servings;
  const baseKcal = totalEnergy(components);
  if (!(baseKcal > 0)) return { reason: "DATA" };
  const adjustable = components.filter((part) => part.min < part.max);
  // Bounds on flexible ingredients constrain the common multiplier. A fixed
  // amount (for example seasoning) is a quantity in the original ratio.
  const minFactor = Math.max(
    Math.ceil(target * (1 - calorieTolerance)) / baseKcal,
    ...adjustable.map((part) => part.min / part.quantity),
  );
  const maxFactor = Math.min(
    Math.floor(target * (1 + calorieTolerance)) / baseKcal,
    ...adjustable.map((part) => part.max / part.quantity),
  );
  const portionBounds = { baseKcal, minFactor, maxFactor };
  let portionFactor: number | undefined;
  if (typeof portion === "number" || portion === undefined) {
    if (minFactor > maxFactor + epsilon) return { reason: "PORTION" };
    portionFactor =
      portion ?? Math.min(maxFactor, Math.max(minFactor, target / baseKcal));
    if (
      !Number.isFinite(portionFactor) ||
      portionFactor <= 0 ||
      portionFactor < minFactor - epsilon ||
      portionFactor > maxFactor + epsilon
    )
      return { reason: "PORTION" };
    for (const part of components) {
      part.quantity = quantizeIngredient(part.ingredient, part.quantity * portionFactor * portions).quantity;
    }
  } else {
    // Existing plans stored individual quantities before proportional scaling.
    if (portion.size !== components.length) return { reason: "PORTION" };
    for (const part of components) {
      const quantity = portion.get(part.ingredientId);
      const measured = quantity === undefined ? undefined : quantizeIngredient(part.ingredient, quantity);
      const nativeTolerance = measured?.displayQuantity
        ? measured.quantity / measured.displayQuantity
        : 1;
      const minimum = measured?.displayUnit ? part.min * portions : Math.floor(part.min * portions);
      const maximum = measured?.displayUnit ? part.max * portions : Math.ceil(part.max * portions);
      if (
        quantity === undefined ||
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity < minimum - nativeTolerance ||
        quantity > maximum + nativeTolerance
      )
        return { reason: "PORTION" };
      part.quantity = quantizeIngredient(part.ingredient, quantity).quantity;
    }
  }
  const kcal = Math.round(totalEnergy(components) / portions);
  if (Math.abs(kcal - target) > target * calorieTolerance)
    return { reason: "PORTION" };
  const snapshot = calculateMeal(recipe, ingredients, portions, slot);
  const parts = components.map(({ ingredient, quantity, prep, packet }) => ({
    ...ingredient,
    ...quantizeIngredient(ingredient, quantity),
    prep,
    packet,
  }));
  const price = plannerMealPrice(recipe, portions, parts, portionFactor, prices);
  if (!Number.isSafeInteger(price) || price <= 0) return { reason: "DATA" };
  const pairPrice = portions === 1
    ? plannerMealPrice(recipe, 2, parts.map((part) => ({ id: part.id, quantity: part.quantity * 2 })), portionFactor, prices)
    : undefined;
  return {
    portionBounds,
    meal: {
      ...snapshot,
      portionFactor,
      directSale: true,
      menuState: "PREVIEW",
      orderable: false,
      stockDay: slot.day,
      stockWeek: recipe.data.menuSlot ? snapshot.stockWeek : undefined,
      kcal,
      parts,
      totalWeight: Math.round(
        components.reduce(
          (sum, part) =>
            sum +
            (part.ingredient.unit === "g" || part.ingredient.pack_unit === "g"
              ? part.quantity * part.massPerUnit
              : 0),
          0,
        ),
      ),
      seasonings: undefined,
      price,
      pairPrice,
    },
  };
}

export async function loadWeeklyPlanner(
  db: DB,
  packId: string,
  revision?: number,
) {
  const curated = await curationData(db, true);
  const pack = curated.packages.find((item) => item.id === packId);
  if (!pack || (revision !== undefined && pack.revision !== revision))
    throw new AppError(
      "Gói nền đã thay đổi hoặc ngừng phục vụ. Chọn lại gói để tiếp tục.",
      409,
    );
  if (!isOrderingWeekOpen(pack.week_start))
    throw new AppError(CLOSED_ORDER_WEEK_MESSAGE, 409);
  const [reviewed, open, ingredientsResult, prices] =
    await Promise.all([
      reviewedWeekMenu(db, pack.week_start),
      offeredRecipes(db),
      db.query("SELECT * FROM ingredients WHERE archived_at IS NULL"),
      loadPlannerPrices(db),
    ]);
  const ingredients = ingredientsResult.rows as Ingredient[];
  const openIds = new Set(
    open.map(
      (recipe) =>
        `${recipe.data.sourceRecipeId}|${recipe.version}|${recipe.data.menuSlot?.day}|${recipe.data.menuSlot?.meal}`,
    ),
  );
  const recipes = reviewed.map((recipe) => ({
    ...recipe,
    id: recipe.data.sourceRecipeId ?? recipe.id,
    data: {
      ...recipe.data,
      menuState: openIds.has(
        `${recipe.data.sourceRecipeId}|${recipe.version}|${recipe.data.menuSlot?.day}|${recipe.data.menuSlot?.meal}`,
      )
        ? "OPEN"
        : "PREVIEW",
    },
  }));
  return { pack, recipes, ingredients, prices };
}
type WeeklyContext = Awaited<ReturnType<typeof loadWeeklyPlanner>>;

function baseEntry(pack: CuratedPackage, slot: Slot) {
  return pack.entries.find(
    (entry) =>
      entry.meal === slot.meal &&
      addDays(pack.week_start, entry.dayIndex) === slot.day,
  );
}

function assertSlot(pack: CuratedPackage, slot: Slot) {
  if (!baseEntry(pack, slot))
    throw new AppError(
      `${dateLabel(slot.day)} · ${mealLabel(slot.meal)} không thuộc lịch đang phục vụ của gói.`,
      422,
    );
  if (!hasOpenWindowForMeal(slot.day, slot.meal))
    throw new AppError(
      `${dateLabel(slot.day)} · ${mealLabel(slot.meal)} đã hết khung giờ nhận. Hãy chọn bữa khác.`,
      422,
    );
}

function isBase(context: WeeklyContext, recipe: Recipe, slot: Slot) {
  const base = baseEntry(context.pack, slot);
  return base?.recipeId === recipe.id && base.version === recipe.version;
}

function styleScore(context: WeeklyContext, recipe: Recipe, slot: Slot) {
  const base = context.pack.recipes.find(
    (item) => item.id === baseEntry(context.pack, slot)?.recipeId,
  );
  const group = recipe.data.proteinGroup;
  const method = recipe.data.cookingMethod;
  return (
    (group && group === base?.data.proteinGroup ? 4 : 0) +
    (method && method === base?.data.cookingMethod ? 3 : 0) +
    Number(context.pack.recipes.some((item) => item.id === recipe.id)) * 2
  );
}

function slotOptions(
  context: WeeklyContext,
  slot: Slot,
  preferences: PlanPreferences,
  target: number,
  failEmpty: boolean,
  prices?: PlannerPrices,
) {
  assertSlot(context.pack, slot);
  const options: Candidate[] = [];
  const rejected = new Set<string>();
  for (const recipe of context.recipes) {
    const result = personalizedWeeklyMeal(
      recipe,
      context.ingredients,
      preferences,
      slot,
      target,
      undefined,
      prices,
    );
    if ("reason" in result) {
      rejected.add(result.reason);
      continue;
    }
    options.push({
      meal: result.meal,
      portionBounds: result.portionBounds,
      recipe,
      base: isBase(context, recipe, slot),
      style: styleScore(context, recipe, slot),
    });
  }
  if (failEmpty && !options.length) {
    const fastest = Math.min(...context.recipes.map((r) => r.data.minutes).filter((minutes) => Number.isFinite(minutes) && minutes > 0));
    const reason = fastest > preferences.minutes && Number.isFinite(fastest)
      ? `Bếp chưa có món có tổng thời gian chuẩn bị và nấu ${preferences.minutes === 14 ? "dưới 15 phút" : `tối đa ${preferences.minutes} phút`}. Món nhanh nhất cần ${fastest} phút. Hãy chọn khoảng thời gian khác.`
      : !context.recipes.length
        ? "Bếp chưa công bố danh sách món dùng để cá nhân hóa."
        : rejected.size === 1 && rejected.has("DATA")
          ? "Công thức chưa đủ dữ liệu định lượng hoặc quy đổi."
          : "Không có món đạt điều kiện về thành phần, thời gian nấu hoặc khẩu phần.";
    throw new AppError(
      `${dateLabel(slot.day)} · ${mealLabel(slot.meal)}. ${reason}`,
      422,
    );
  }
  return options;
}

function rank(candidate: Candidate, chosen: Candidate[], target: number) {
  return (
    Number(candidate.base) * 100 -
    Math.abs(candidate.meal.kcal - target) / 30 +
    candidate.style * 2 +
    Number(candidate.recipe.data.menuOrigin === "CHEF") * 2 -
    chosen.filter((item) => item.recipe.id === candidate.recipe.id).length *
      12 -
    chosen.filter(
      (item) =>
        candidate.recipe.data.proteinGroup &&
        item.recipe.data.proteinGroup === candidate.recipe.data.proteinGroup,
    ).length *
      2
  );
}

function arrange(
  slots: SlotOptions[],
  target: number,
  preferences: PlanPreferences,
) {
  const ordered = [...slots].sort(
    (a, b) => a.options.length - b.options.length,
  );
  let attempts = 0;
  function search(index: number, chosen: Candidate[]): Candidate[] | undefined {
    if (index === ordered.length) return chosen;
    // A lower bound prunes impossible budgets before exploring combinations.
    // Never alter the quoted price to make an otherwise unaffordable plan fit.
    const cheapest = ordered.slice(index).map(({ options }) =>
      options.reduce((best, item) => item.meal.price < best.meal.price ? item : best),
    );
    if (!planFitsBudget([...chosen, ...cheapest].map((item) => item.meal), preferences))
      return;
    const repeats = new Map<string, number>();
    for (const item of chosen)
      repeats.set(item.recipe.id, (repeats.get(item.recipe.id) ?? 0) + 1);
    const options = [...ordered[index].options].sort(
      (a, b) =>
        (repeats.get(a.recipe.id) ?? 0) - (repeats.get(b.recipe.id) ?? 0) ||
        rank(b, chosen, target) - rank(a, chosen, target),
    );
    for (const option of options) {
      if (++attempts > 25000)
        throw new AppError(
          "Chưa tìm được tổ hợp trong giới hạn tìm kiếm. Hãy thử ít bữa hơn hoặc đổi ngày.",
          422,
        );
      const next = [...chosen, option];
      if (!planFitsBudget(next.map((item) => item.meal), preferences)) continue;
      const result = search(index + 1, next);
      if (result) return result;
    }
  }
  const result = search(0, []);
  if (!result)
    throw new AppError(
      preferences.mealBudget !== undefined
        ? "Chưa có tổ hợp đáp ứng mức tiền mỗi bữa đã chọn. Hãy chọn mức tiền cao hơn hoặc đổi thời gian/lịch ăn."
        : "Chưa có tổ hợp đáp ứng ngân sách ngày và tuần. Hãy tăng ngân sách, giảm số bữa hoặc đổi điều kiện.",
      422,
    );
  return result.sort(
    (a, b) =>
      a.meal.day.localeCompare(b.meal.day) ||
      Number(a.meal.meal === "DINNER") - Number(b.meal.meal === "DINNER"),
  );
}

function aiRecipe(candidate: Candidate) {
  return {
    id: candidate.recipe.id,
    name: candidate.recipe.name,
    kcal: candidate.meal.kcal,
    price: candidate.meal.price,
    minutes: candidate.meal.minutes,
    protein: candidate.recipe.data.proteinGroup,
    method: candidate.recipe.data.cookingMethod,
    chefSuggested: candidate.recipe.data.menuOrigin === "CHEF",
    styleScore: candidate.style,
  };
}

export async function proposeWeeklyMeals(
  context: WeeklyContext,
  profile: Profile,
  choose = callAI,
) {
  const target = weeklyCalorieTarget(profile);
  const proteinBoost = profile.goal === "gain";
  const prices = context.prices.dishes.size ? context.prices : undefined;
  const slots = profile.slots.map((slot) => ({
    slot,
    options: slotOptions(
      context,
      slot,
      profile,
      target,
      true,
      prices,
    ),
  }));
  let choices = arrange(slots, target, profile);
  const holes = choices.filter((candidate) => !candidate.base);
  let status = holes.length
    ? "Đã thay món theo tiêu chí"
    : "Giữ món theo gói nền";
  const reasons = new Map<string, string>();
  const candidates = choices.map((fallback) => {
    const slot = slots.find(
      (item) =>
        item.slot.day === fallback.meal.day &&
        item.slot.meal === fallback.meal.meal,
    )!;
    const alternatives = fallback.base
      ? []
      : slot.options
          .filter((item) => item.recipe.id !== fallback.recipe.id)
          .sort((a, b) => rank(b, choices, target) - rank(a, choices, target))
          .slice(0, 3);
    return {
      slotId: fallback.meal.id,
      slot: slot.slot,
      recipes: [fallback, ...alternatives],
    };
  });
  if (
    candidates.some(
      ({ recipes }) =>
        recipes.length > 1 ||
        (recipes[0].portionBounds &&
          recipes[0].portionBounds.maxFactor >
            recipes[0].portionBounds.minFactor + epsilon),
    )
  ) {
    const result = await choose(
      "weekly_planner_portions",
      {
        pack: {
          name: context.pack.name,
          description: context.pack.description,
        },
        servings: profile.servings,
        targetKcalPerPortion: target,
        preferredFactorForGain: proteinBoost ? 1.2 : undefined,
        totalFoodBudget: profile.budget,
        dailyFoodBudget: profile.dailyBudget,
        foodBudgetPerMeal: profile.mealBudget,
        candidates: candidates.map(({ slotId, recipes }) => ({
          slotId,
          recipes: recipes.map((candidate) => ({
            ...aiRecipe(candidate),
            ...candidate.portionBounds,
            suggestedFactor: candidate.meal.portionFactor,
          })),
        })),
      },
      portionPlanOutputSchema,
    );
    status = result.status;
    const parsed = validSelections(
      result.value,
      candidates.map(({ slotId, recipes }) => ({
        slotId,
        recipes: recipes.map(aiRecipe),
      })),
    );
    if (parsed) {
      const proposal = candidates.map(({ slotId, slot, recipes }) => {
        const selection = parsed.find((item) => item.slotId === slotId)!;
        const chosen = recipes.find(
          (item) => item.recipe.id === selection.recipeVariantId,
        )!;
        if (selection.portionFactor === undefined) return chosen;
        const validated = personalizedWeeklyMeal(
          chosen.recipe,
          context.ingredients,
          profile,
          slot,
          target,
          selection.portionFactor,
          prices,
        );
        return "meal" in validated ? { ...chosen, meal: validated.meal } : null;
      });
      if (
        proposal.every((item) => item !== null) &&
        planFitsBudget(proposal.map((item) => item.meal), profile) &&
        new Set(proposal.map((item) => item.recipe.id)).size >=
          new Set(choices.map((item) => item.recipe.id)).size
      ) {
        choices = proposal;
        for (const selection of parsed)
          reasons.set(selection.slotId, selection.reason);
      }
    }
    if (result.value && !reasons.size)
      status = "Gợi ý theo tiêu chí · AI không hợp lệ";
  }
  const meals = choices.map(({ meal }) => ({
    ...meal,
    reason: reasons.get(meal.id) || "",
  }));
  return {
    meals,
    target,
    status,
    settings: {
      packId: context.pack.id,
      packName: context.pack.name,
      revision: context.pack.revision,
      proteinBoost,
      costed: !!prices,
      capBudget: false,
    },
  };
}

export function refreshWeeklyMeals(
  context: WeeklyContext,
  data: DraftData,
  forecast: boolean,
) {
  const prices = data.weeklyPlan?.costed ? context.prices : undefined;
  const meals = data.meals.map((previous) => {
    const slot = { day: previous.day, meal: previous.meal };
    assertSlot(context.pack, slot);
    const recipe = context.recipes.find(
      (item) => item.id === previous.recipeId,
    );
    if (!recipe || (!forecast && recipe.data.menuState !== "OPEN"))
      throw new AppError(
        `${previous.name} chưa mở bán hoặc đã rời danh sách tuần.`,
        409,
      );
    const savedQuantities =
      previous.version === recipe.version
        ? (previous.portionFactor ??
          new Map(previous.parts.map((part) => [part.id, part.quantity])))
        : undefined;
    let result = personalizedWeeklyMeal(
      recipe,
      context.ingredients,
      data.preferences!,
      slot,
      data.target!,
      savedQuantities,
      prices,
    );
    if (savedQuantities && "reason" in result && result.reason === "PORTION")
      result = personalizedWeeklyMeal(
        recipe,
        context.ingredients,
        data.preferences!,
        slot,
        data.target!,
        undefined,
        prices,
      );
    if (!("meal" in result))
      throw new AppError(
        `${previous.name} không còn đạt điều kiện đã chọn.`,
        409,
      );
    const meal = {
      ...result.meal,
      reason: previous.reason,
      shift: previous.shift,
      deliveryWindow: previous.deliveryWindow ?? result.meal.deliveryWindow,
      deliveryAddress: previous.deliveryAddress,
      originKind: previous.originKind ?? "PLAN",
      originLabel:
        previous.originLabel && previous.originLabel !== "Thực đơn cá nhân hóa"
          ? previous.originLabel
          : undefined,
    };
    return {
      ...meal,
      ...weeklyMealAvailability(context, meal),
    };
  });
  const quoted = meals;
  if (!planFitsBudget(quoted, data.preferences!))
    throw new AppError("Giá món hoặc tổng tiền vượt ngân sách đã chọn. Hãy tạo lại thực đơn hoặc điều chỉnh ngân sách.", 409);
  return quoted;
}

export function weeklyMealAvailability(
  context: WeeklyContext,
  meal: Meal,
  now = Date.now(),
) {
  if (!isOrderingWeekOpen(context.pack.week_start, now))
    return { orderable: false, menuState: "EXPIRED", availabilityReason: CLOSED_ORDER_WEEK_MESSAGE };
  if (meal.day < vietnamNowParts(now).day)
    return {
      orderable: false,
      menuState: "EXPIRED",
      availabilityReason: "Ngày ăn đã qua.",
    };
  if (!baseEntry(context.pack, meal))
    return {
      orderable: false,
      menuState: "NEEDS_REVIEW",
      availabilityReason: "Bữa này không còn nằm trong lịch của gói.",
    };
  const recipe = context.recipes.find(
    (item) => item.id === meal.recipeId && item.version === meal.version,
  );
  if (recipe?.data.menuState !== "OPEN")
    return {
      orderable: false,
      menuState: recipe ? "PREVIEW" : "NEEDS_REVIEW",
      availabilityReason: recipe
        ? "Bếp chưa mở bán bữa này."
        : "Công thức của món này đã thay đổi.",
    };
  if (meal.deliveryDay !== meal.day || !hasOpenWindowForMeal(meal.day, meal.meal, now))
    return {
      orderable: false,
      menuState: "EXPIRED",
      availabilityReason: "Bữa này đã hết khung giờ nhận trong ngày.",
    };
  return { orderable: true, menuState: "OPEN", availabilityReason: "" };
}

export function weeklyReplacementOptions(
  context: WeeklyContext,
  data: DraftData,
  slot: Meal,
) {
  const others = data.meals.filter((item) => item.id !== slot.id);
  const limit = remainingMealBudget(others, slot.day, data.preferences!);
  const fixed = others.flatMap((meal) => {
    const recipe = context.recipes.find((item) => item.id === meal.recipeId);
    return recipe ? [{ meal, recipe, base: false, style: 0 }] : [];
  });
  return slotOptions(
    context,
    slot,
    data.preferences!,
    data.target!,
    false,
    data.weeklyPlan?.costed ? context.prices : undefined,
  )
    .filter((item) => item.recipe.id !== slot.recipeId)
    .filter((item) => item.meal.price <= limit)
    .sort((a, b) => rank(b, fixed, data.target!) - rank(a, fixed, data.target!))
    .flatMap((item) => {
      const candidate = {
        ...item.meal,
        shift: slot.shift,
        deliveryWindow: slot.deliveryWindow,
        deliveryAddress: slot.deliveryAddress,
        reason: "Đổi từ danh sách món đã duyệt của tuần.",
      };
      const meal = {
        ...candidate,
        ...weeklyMealAvailability(context, candidate),
      };
      const combined = [...others, meal];
      const subtotal = combined.reduce((sum, choice) => sum + choice.price, 0);
      if (!planFitsBudget(combined, data.preferences!)) return [];
      return [{ meal, subtotal, delta: subtotal - data.subtotal }];
    });
}

export async function rankWeeklyReplacements(
  context: WeeklyContext,
  data: DraftData,
  slot: Meal,
) {
  const options = weeklyReplacementOptions(context, data, slot);
  let status = "Gợi ý theo tiêu chí";
  if (options.length > 1) {
    const variants = options.slice(0, 8).map(({ meal }) => {
      const recipe = context.recipes.find((item) => item.id === meal.recipeId)!;
      return aiRecipe({
        meal,
        recipe,
        style: styleScore(context, recipe, slot),
        base: isBase(context, recipe, slot),
      });
    });
    const candidates = [{ slotId: slot.id, recipes: variants }];
    const result = await callAI(
      "weekly_planner",
      {
        pack: {
          name: context.pack.name,
          description: context.pack.description,
        },
        targetKcalPerPortion: data.target,
        kept: data.meals
          .filter((meal) => meal.id !== slot.id)
          .map((meal) => ({ name: meal.name, slotId: meal.id })),
        candidates,
      },
      planOutputSchema,
    );
    status = result.status;
    const choice = validSelections(result.value, candidates)?.[0];
    if (choice) {
      options.sort(
        (a, b) =>
          Number(b.meal.recipeId === choice.recipeVariantId) -
          Number(a.meal.recipeId === choice.recipeVariantId),
      );
    } else if (result.value) status = "Gợi ý theo tiêu chí · AI không hợp lệ";
  }
  return { options: options.slice(0, 2), status };
}
