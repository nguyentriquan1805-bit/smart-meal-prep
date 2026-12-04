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
  demands,
  energyEstimate,
  mealLabel,
  recipeMatches,
  today,
} from "./domain";
import { AppError } from "./errors";
import { inventoryAllocations, inventoryRows } from "./inventory";
import {
  inventoryBudget,
  type Allocation,
  type InventoryRow,
} from "./inventory-budget";
import { offeredRecipes } from "./menu-meals";
import { findSeasoningIngredient, recipePartRole, seasoningStockQuantity } from "./recipe-components";
import {
  capMealPrice,
  capPlanPrices,
  loadPlannerPrices,
  plannerMealPrice,
  remainingMealBudget,
  type PlannerPrices,
} from "./planner-pricing";
import { DEMO_CONFIG } from "./delivery-config";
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
      part.quantity = Math.max(1, Math.round(part.quantity * portionFactor * portions));
    }
  } else {
    // Existing plans stored individual quantities before proportional scaling.
    if (portion.size !== components.length) return { reason: "PORTION" };
    for (const part of components) {
      const quantity = portion.get(part.ingredientId);
      if (
        quantity === undefined ||
        !Number.isFinite(quantity) ||
        quantity <= 0 ||
        quantity < Math.floor(part.min * portions) - 1 ||
        quantity > Math.ceil(part.max * portions) + 1
      )
        return { reason: "PORTION" };
      part.quantity = Math.max(1, Math.round(quantity));
    }
  }
  const kcal = Math.round(totalEnergy(components) / portions);
  if (Math.abs(kcal - target) > target * calorieTolerance)
    return { reason: "PORTION" };
  const snapshot = calculateMeal(recipe, ingredients, portions, slot);
  const parts = components.map(({ ingredient, quantity, prep, packet }) => ({
    ...ingredient,
    quantity: Math.max(1, Math.round(quantity)),
    prep,
    packet,
  }));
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
      price: plannerMealPrice(recipe, portions, parts, portionFactor, prices),
    },
  };
}

class PlannerStock {
  private balances = new Map<string, Map<string, number>>();
  private modes: Map<string, string | undefined>;
  constructor(
    private rows: InventoryRow[],
    private allocations: Allocation[],
    ingredients: Ingredient[],
    private confirmedDays: Set<string>,
  ) {
    this.modes = new Map(
      ingredients.map((ingredient) => [
        ingredient.id,
        ingredient.inventory_mode,
      ]),
    );
  }
  private budget(day: string, forecast: boolean) {
    const key = day + String(forecast);
    let balance = this.balances.get(key);
    if (!balance) {
      balance = inventoryBudget(
        this.rows,
        this.allocations,
        day,
        forecast ? "PLANNER" : false,
      );
      this.balances.set(key, balance);
    }
    return balance;
  }
  failures(meals: Meal[], forecast: boolean) {
    const sharedUsed = new Map<string, number>();
    const missing: string[] = [];
    for (const need of demands(meals)) {
      const isPantry = this.modes.get(need.ingredientId) === "PANTRY";
      const usedKey =
        forecast || isPantry ? need.ingredientId : `${need.day}|${need.ingredientId}`;
      const balance = this.budget(need.day, forecast);
      const used = sharedUsed.get(usedKey) ?? 0;
      const remaining = (balance.get(need.ingredientId) ?? 0) - used;
      if (need.quantity > remaining + epsilon) {
        const name = meals
          .flatMap((meal) => meal.parts)
          .find((part) => part.id === need.ingredientId)?.name;
        const reason = forecast
          ? "dự kiến chưa đủ"
          : !balance.has(need.ingredientId) && !this.confirmedDays.has(need.day)
            ? "chưa có dữ liệu thực nhập cho"
            : "thực nhập chưa đủ";
        missing.push(
          `${dateLabel(need.day)} ${reason} ${name ?? "nguyên liệu"}.`,
        );
      }
      sharedUsed.set(usedKey, used + need.quantity);
    }
    return missing;
  }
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
  const [reviewed, open, ingredientsResult, rows, allocations, days, prices] =
    await Promise.all([
      reviewedWeekMenu(db, pack.week_start),
      offeredRecipes(db),
      db.query("SELECT * FROM ingredients WHERE archived_at IS NULL"),
      inventoryRows(db),
      inventoryAllocations(db),
      db.query("SELECT day FROM inventory_days WHERE day BETWEEN $1 AND $2", [
        pack.week_start,
        addDays(pack.week_start, 6),
      ]),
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
  const stock = new PlannerStock(
    rows,
    allocations,
    ingredients,
    new Set(days.rows.map((row) => row.day)),
  );
  return { pack, recipes, ingredients, stock, prices };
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
  if (slot.day < today() || !baseEntry(pack, slot))
    throw new AppError(
      `${dateLabel(slot.day)} · ${mealLabel(slot.meal)} không thuộc lịch đang phục vụ của gói.`,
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
  requireStock = true,
  useForecast = DEMO_CONFIG.bypassActualStockForPurchase,
) {
  assertSlot(context.pack, slot);
  const options: Candidate[] = [];
  const shortages = new Set<string>();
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
    const failures = context.stock.failures([result.meal], useForecast);
    if (requireStock && failures.length) {
      for (const failure of failures) shortages.add(failure);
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
  if (
    !options.length &&
    requireStock &&
    DEMO_CONFIG.bypassActualStockForPurchase
  ) {
    return slotOptions(
      context,
      slot,
      preferences,
      target,
      failEmpty,
      prices,
      false,
      useForecast,
    );
  }
  if (failEmpty && !options.length) {
    const reason = shortages.size
      ? [...shortages].slice(0, 2).join(" ")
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

function validCombination(
  context: WeeklyContext,
  choices: Candidate[],
  enforceStock = true,
  useForecast = DEMO_CONFIG.bypassActualStockForPurchase,
) {
  if (!enforceStock) return true;
  return !context.stock.failures(
    choices.map((item) => item.meal),
    useForecast,
  ).length;
}

function arrange(
  context: WeeklyContext,
  slots: SlotOptions[],
  target: number,
  enforceStock = true,
  useForecast = DEMO_CONFIG.bypassActualStockForPurchase,
) {
  const ordered = [...slots].sort(
    (a, b) => a.options.length - b.options.length,
  );
  let attempts = 0;
  function search(index: number, chosen: Candidate[]): Candidate[] | undefined {
    if (index === ordered.length) return chosen;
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
      if (!validCombination(context, next, enforceStock, useForecast)) continue;
      const result = search(index + 1, next);
      if (result) return result;
    }
  }
  const result = search(0, []);
  if (!result)
    throw new AppError(
      useForecast
        ? "Các bữa dùng chung nguyên liệu và chưa có tổ hợp đủ theo dự kiến. Thử đổi ngày hoặc giảm số bữa."
        : "Các bữa dùng chung nguyên liệu và chưa có tổ hợp đủ theo nguyên liệu thực nhập trong ngày. Thử đổi ngày hoặc giảm số bữa.",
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
  options?: { useForecast?: boolean },
) {
  const useForecast =
    options?.useForecast ?? DEMO_CONFIG.bypassActualStockForPurchase;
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
      true,
      useForecast,
    ),
  }));
  const enforceStock = useForecast
    ? !slots.some((s) =>
        s.options.every((opt) => context.stock.failures([opt.meal], true).length > 0),
      )
    : true;
  let choices = arrange(context, slots, target, enforceStock, useForecast);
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
        new Set(proposal.map((item) => item.recipe.id)).size >=
          new Set(choices.map((item) => item.recipe.id)).size &&
        validCombination(context, proposal, enforceStock, useForecast)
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
    meals: capPlanPrices(meals, profile),
    target,
    status,
    settings: {
      packId: context.pack.id,
      packName: context.pack.name,
      revision: context.pack.revision,
      proteinBoost,
      costed: !!prices,
      capBudget: true,
    },
  };
}

export function refreshWeeklyMeals(
  context: WeeklyContext,
  data: DraftData,
  forecast: boolean,
  options?: { bypassActualStock?: boolean },
) {
  const bypassActual =
    options?.bypassActualStock ?? DEMO_CONFIG.bypassActualStockForPurchase;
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
    const priced =
      data.weeklyPlan?.capBudget && previous.budgetPriceCap !== undefined
        ? capMealPrice(
            { ...result.meal, budgetPriceCap: previous.budgetPriceCap },
            previous.budgetPriceCap,
          )
        : result.meal;
    const meal = {
      ...priced,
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
      ...weeklyMealAvailability(context, meal, { bypassActualStock: bypassActual }),
    };
  });
  const quoted = data.weeklyPlan?.capBudget
    ? capPlanPrices(meals, data.preferences!)
    : meals;
  assertWeeklyCombination(
    context,
    quoted,
    data.preferences!.budget,
    forecast,
    { bypassActualStock: bypassActual },
  );
  return quoted;
}

export function assertWeeklyCombination(
  context: WeeklyContext,
  meals: Meal[],
  budget: number,
  forecast: boolean,
  options?: { bypassActualStock?: boolean },
) {
  if (meals.reduce((sum, meal) => sum + meal.price, 0) > budget)
    throw new AppError("Tổng tiền món vượt ngân sách đã chọn.", 409);
  const bypassActual =
    options?.bypassActualStock ?? DEMO_CONFIG.bypassActualStockForPurchase;
  if (!forecast && bypassActual) return;
  const failures = context.stock.failures(meals, forecast);
  if (failures.length) throw new AppError(failures.slice(0, 3).join(" "), 409);
}

export function weeklyMealAvailability(
  context: WeeklyContext,
  meal: Meal,
  options?: { bypassActualStock?: boolean },
) {
  if (meal.day < today())
    return {
      orderable: false,
      menuState: "EXPIRED",
      availabilityReason: "Ngày ăn đã qua.",
    };
  const bypassActual =
    options?.bypassActualStock ?? DEMO_CONFIG.bypassActualStockForPurchase;
  const deliveryAllowed =
    meal.day === meal.deliveryDay ||
    (bypassActual && meal.deliveryDay >= meal.day);
  if (!deliveryAllowed || !baseEntry(context.pack, meal))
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
  if (bypassActual) {
    return {
      orderable: true,
      menuState: "OPEN",
      availabilityReason: "",
    };
  }
  const actual = context.stock.failures([meal], false);
  return {
    orderable: !actual.length,
    menuState: actual.length ? "PENDING_STOCK" : "OPEN",
    availabilityReason: actual.length
      ? "Bếp chưa thực nhập đủ cho phần này."
      : "",
  };
}

export function weeklyReplacementOptions(
  context: WeeklyContext,
  data: DraftData,
  slot: Meal,
) {
  const others = data.meals.filter((item) => item.id !== slot.id);
  const limit = data.weeklyPlan?.capBudget
    ? remainingMealBudget(others, slot.day, data.preferences!)
    : Infinity;
  const fixed = others.flatMap((meal) => {
    const recipe = context.recipes.find((item) => item.id === meal.recipeId);
    return recipe ? [{ meal, recipe, base: false, style: 0 }] : [];
  });
  const useForecast = DEMO_CONFIG.bypassActualStockForPurchase;
  return slotOptions(
    context,
    slot,
    data.preferences!,
    data.target!,
    false,
    data.weeklyPlan?.costed ? context.prices : undefined,
    !useForecast,
    useForecast,
  )
    .filter((item) => item.recipe.id !== slot.recipeId)
    .sort((a, b) => rank(b, fixed, data.target!) - rank(a, fixed, data.target!))
    .flatMap((item) => {
      const candidate = {
        ...capMealPrice(item.meal, limit),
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
      if (
        subtotal > data.preferences!.budget ||
        (!useForecast &&
          (!meal.orderable || context.stock.failures(combined, false).length > 0))
      )
        return [];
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
