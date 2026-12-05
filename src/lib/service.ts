import { curationData, reviewedWeekMenu } from "./curation-service";
import {
  evaluateBundleProgress,
  evaluatePromoCode,
} from "./cart-promotions";
import { recipePrice } from "./recipe-pricing";
import {
  cartItemsSchema,
  unifiedCartRequestSchema,
  type CartItem,
  type WeeklyPackCartItem,
} from "./shopping-cart";
import {
  DEMO_CONFIG,
  earliestBookableDayForMeal,
  groupDeliveryLegs,
  isWindowExpired,
  nextWeekdayOccurrence,
  resolveBookableSlot,
  resolveWindow,
} from "./delivery-config";
import {
  acquireDeliveryTimeSlots,
  assignDefaultWindows,
  getDeliverySlotStates,
  listCustomerAddresses,
  saveCustomerAddress,
} from "./delivery-service";
import { addressSchema } from "./validation";
import { ensureDirectDeliverySlots } from "./direct-menu-sales";
import { adjustServiceCapacity } from "./service-capacity";
import { createKitchenKits } from "./kitchen-kits";
import { offeredRecipes, menuMeals, serviceFailures } from "./menu-meals";
import { stockShortages } from "./stock-workflow";
import { kitchenPermissions } from "./kitchen-permissions";
import { randomUUID } from "node:crypto";
import { pool, transaction, type DB } from "./db";
import { AppError } from "./errors";
import { issueCode } from "./credits";
import {
  addDays,
  today,
  calculateMeal,
  demands,
  totals,
  tdee,
  sameQuote,
  dateLabel,
  recipeMatches,
  weekStart,
} from "./domain";
import {
  inventoryAllocations,
  inventoryBudget,
  inventoryFailures,
  inventoryFailuresFromSnapshot,
  inventoryRows,
  lockInventory,
  reserveInventory,
  inventorySnapshot,
  menuStock,
} from "./inventory";
import { menuCandidatesForSlot } from "./weekly-menu";
import { sourceIngredientIssues } from "./ingredient-match";
import { callAI, validSelections, planOutputSchema } from "./ai";
import { mealEnergyShare, quizPlanNotes } from "./quiz";
import {
  assertWeeklyCombination,
  loadWeeklyPlanner,
  proposeWeeklyMeals,
  rankWeeklyReplacements,
  refreshWeeklyMeals,
  weeklyMealAvailability,
  weeklyReplacementOptions,
} from "./weekly-planner";
import type {
  Ingredient,
  Recipe,
  Kit,
  Profile,
  PlanPreferences,
  Session,
  Meal,
  DraftData,
  Order,
} from "./types";
import type { ViewData } from "./view";

export async function catalog(
  db: DB = pool,
  all = false,
  lock = false,
  planning = false,
) {
  const library = (
    await db.query(
      `SELECT * FROM recipes WHERE archived_at IS NULL AND COALESCE(data->>'retiredMenu','false')!='true' ${all ? "" : "AND status='SELLING' AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND (NOT(data ? 'menuSlot') OR EXISTS (SELECT 1 FROM kitchen_menu_cycles c WHERE c.id=recipes.data->'menuSlot'->>'cycleId' AND EXISTS(SELECT 1 FROM kitchen_menu_days md WHERE md.cycle_id=c.id AND md.day=recipes.data->'menuSlot'->>'day')))"} ORDER BY id ${lock ? "FOR SHARE" : ""}`,
    )
  ).rows as Recipe[];
  const recipes = all ? library : await offeredRecipes(db, planning);
  const directIngredientIds = [
    ...new Set(
      recipes
        .filter((r) => r.data.directSale)
        .flatMap((r) => r.data.parts.map((p) => p.ingredientId)),
    ),
  ];
  const ingredients = (
    await db.query(
      "SELECT * FROM ingredients WHERE archived_at IS NULL OR id=ANY($1::text[]) ORDER BY id",
      [directIngredientIds],
    )
  ).rows.map((i) => ({
    ...i,
    kcal_100: Number(i.kcal_100),
    step: Number(i.step),
  })) as Ingredient[];
  const kits = (
    await db.query(
      `SELECT * FROM meal_kits ${all ? "" : "WHERE active=true"} ORDER BY id ${lock ? "FOR SHARE" : ""}`,
    )
  ).rows as Kit[];
  const publishedSlots = [
    ...new Set(
      recipes
        .filter((r) => r.data.menuSlot)
        .map((r) => r.data.menuSlot!.day + "-" + r.data.menuSlot!.meal),
    ),
  ];
  const visibleRecipes = all
    ? recipes
    : recipes.filter(
        (r) =>
          (r.data.directSale ||
            sourceIngredientIssues(r, ingredients).length === 0) &&
          r.data.parts.every((p) =>
            ingredients.some((i) => i.id === p.ingredientId),
          ),
      );
  const visibleIds = new Set(visibleRecipes.map((r) => r.id));
  const visibleKits = all
    ? kits
    : kits.flatMap((k) => {
        if (k.data.directSale) {
          const options = k.data.recipes.map((id, index) =>
            (k.data.recipeOptions?.[index] ?? [id]).filter((id) =>
              visibleIds.has(id),
            ),
          );
          if (options.some((group) => !group.length)) return [];
          const selected = options.map((group, index) =>
            group.includes(k.data.recipes[index])
              ? k.data.recipes[index]
              : group[0],
          );
          return [
            {
              ...k,
              data: {
                ...k.data,
                recipes: selected,
                recipeOptions: options,
                price1: selected.reduce(
                  (sum, id) =>
                    sum +
                    recipePrice(visibleRecipes.find((r) => r.id === id)!, 1),
                  0,
                ),
                price2: selected.reduce(
                  (sum, id) =>
                    sum +
                    recipePrice(visibleRecipes.find((r) => r.id === id)!, 2),
                  0,
                ),
              },
            },
          ];
        }
        return [
          ...k.data.recipes,
          ...(k.data.recipeOptions ?? []).flat(),
        ].every((id) => visibleIds.has(id))
          ? [k]
          : [];
      });
  return {
    recipes: visibleRecipes,
    ingredients,
    kits: visibleKits,
    publishedSlots,
  };
}
async function hasInventoryStockTable(db: DB) {
  try {
    const res = await db.query(
      "SELECT to_regclass('public.inventory_stock') AS tbl",
    );
    return Boolean(res.rows[0]?.tbl);
  } catch {
    return false;
  }
}

export async function availability(
  db: DB,
  meals: Meal[],
  lock = false,
  weeklyPlan?: DraftData["weeklyPlan"],
) {
  if (lock) await lockInventory(db);
  if (weeklyPlan) {
    try {
      const context = await loadWeeklyPlanner(
        db,
        weeklyPlan.packId,
        weeklyPlan.revision,
      );
      const failures = meals.flatMap((meal) => {
        const { availabilityReason } = weeklyMealAvailability(context, meal);
        return availabilityReason ? [availabilityReason] : [];
      });
      if (failures.length) return failures;
      assertWeeklyCombination(context, meals, Infinity, false);
      return [];
    } catch (error) {
      if (error instanceof AppError) return [error.message];
      throw error;
    }
  }
  const curated = meals.some((m) => m.originKind === "WEEKLY_PACK")
    ? await curationData(db, true)
    : null;
  const offers = await offeredRecipes(db);
  const regularMeals = meals.filter((m) => m.originKind !== "WEEKLY_PACK");
  const packMeals = meals.filter((m) => m.originKind === "WEEKLY_PACK");
  const allPurchasable = [...regularMeals, ...packMeals];
  const checkRealStock =
    !DEMO_CONFIG.bypassActualStockForPurchase &&
    (await hasInventoryStockTable(db));
  const nonDirectMeals = !checkRealStock
    ? []
    : regularMeals.filter(
        (meal) =>
          !offers.some(
            (recipe) =>
              recipe.id === meal.recipeId &&
              recipe.version === meal.version &&
              recipe.data.directSale &&
              (meal.originKind === "DISH" ||
                (recipe.data.menuSlot?.day === meal.day &&
                  recipe.data.menuSlot?.meal === meal.meal)),
          ),
      );
  const failures = [
    ...(checkRealStock && allPurchasable.length
      ? await inventoryFailures(db, allPurchasable)
      : []),
    ...(nonDirectMeals.length ? await serviceFailures(db, nonDirectMeals, lock) : []),
  ];
  for (const meal of packMeals) {
    if (meal.day < today()) {
      failures.push(`${meal.name} (${dateLabel(meal.day)}): ngày ăn đã qua.`);
      continue;
    }
    const pack = curated?.packages.find((p) => p.id === meal.packId);
    const entry = pack?.entries.find(
      (e) =>
        (meal.dayIndex !== undefined
          ? e.dayIndex === meal.dayIndex
          : addDays(pack.week_start, e.dayIndex) === meal.day) &&
        e.meal === meal.meal,
    );
    const recipe = pack?.recipes.find(
      (r) => r.id === entry?.recipeId && r.version === meal.version,
    );
    if (!pack || !entry || !recipe || recipe.id !== meal.recipeId) {
      failures.push(
        `${meal.name} (${dateLabel(meal.day)}): món trong gói đã thay đổi hoặc ngừng phục vụ.`,
      );
    }
  }
  for (const meal of regularMeals) {
    if (meal.day < today()) {
      failures.push(`${meal.name} (${dateLabel(meal.day)}): ngày ăn đã qua.`);
      continue;
    }
    if (
      !offers.some(
        (r) =>
          r.id === meal.recipeId &&
          r.version === meal.version &&
          (meal.originKind === "DISH" ||
            (r.data.menuSlot?.day === meal.day &&
              r.data.menuSlot?.meal === meal.meal)),
      )
    )
      failures.push(
        `${meal.name} (${dateLabel(meal.day)}): bữa chưa mở bán hoặc phiên bản món đã thay đổi.`,
      );
  }
  for (const meal of nonDirectMeals) {
    const scheduled = meal.stockDay;
    if (scheduled && scheduled !== meal.deliveryDay)
      failures.push(
        `${meal.name}: món chỉ dùng nguyên liệu của ngày ${scheduled}.`,
      );
  }
  const shiftCheckMeals = checkRealStock ? allPurchasable : [];
  for (const key of [
    ...new Set(shiftCheckMeals.map((m) => m.deliveryDay + "|" + m.shift)),
  ].sort()) {
    const [day, shift] = key.split("|");
    const r = await db.query(
      `SELECT * FROM delivery_shifts WHERE day=$1 AND shift=$2 ${lock ? "FOR UPDATE" : ""}`,
      [day, shift],
    );
    if (day < today() || (r.rowCount && r.rows[0].booked >= r.rows[0].capacity))
      failures.push(`${dateLabel(day)}: ca giao đã hết chỗ.`);
  }
  return failures;
}
export async function standardQuote(
  input: {
    kitId: string;
    servings: number;
    startDay: string;
    selections?: string[];
  },
  db: DB = pool,
  lock = false,
) {
  const c = await catalog(db, false, lock);
  const k = c.kits.find((k) => k.id === input.kitId);
  if (!k) throw new AppError("Gói này đã ngừng mở bán.", 409);
  if (!k.data.openDays.includes(input.startDay))
    throw new AppError(
      "Ngày bắt đầu không nằm trong lịch mở bán của gói.",
      409,
    );
  const selected = input.selections ?? k.data.recipes;
  if (
    selected.length !== k.data.recipes.length ||
    selected.some(
      (id, i) =>
        !(k.data.recipeOptions?.[i] ?? [k.data.recipes[i]]).includes(id),
    )
  )
    throw new AppError(
      "Món đổi không thuộc các lựa chọn đã duyệt của đúng bữa.",
      422,
    );
  let price = input.servings === 1 ? k.data.price1 : k.data.price2;
  if (k.data.recipeOptions)
    price += selected.reduce((delta, id, i) => {
      const replacement = c.recipes.find((recipe) => recipe.id === id);
      const original = c.recipes.find(
        (recipe) => recipe.id === k.data.recipes[i],
      );
      return (
        delta +
        (replacement ? recipePrice(replacement, input.servings) : 0) -
        (original ? recipePrice(original, input.servings) : 0)
      );
    }, 0);
  const meals = selected.map((id, i) => {
    const day = addDays(input.startDay, k.data.schedule?.[i]?.dayOffset ?? i);
    const r = c.recipes.find(
      (r) => r.id === id && r.data.openDays.includes(day),
    );
    if (!r)
      throw new AppError(
        `Kit thứ ${i + 1} không còn mở bán vào ${dateLabel(day)}. Vui lòng chọn lịch khác.`,
        409,
      );
    const mealType = k.data.schedule?.[i]?.meal ?? "DINNER";
    const meal = calculateMeal(r, c.ingredients, input.servings, {
      day,
      meal: mealType,
    });
    const bookable = resolveBookableSlot(day, mealType, meal.deliveryWindow);
    meal.deliveryDay = bookable.day;
    meal.shift = bookable.shift;
    meal.deliveryWindow = bookable.deliveryWindow;
    meal.price =
      Math.floor(price / k.data.recipes.length) +
      (i === 0 ? price % k.data.recipes.length : 0);
    return meal;
  });
  return totals({
    source: "STANDARD",
    kitId: k.id,
    title: k.name,
    servings: input.servings,
    meals,
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
}
export async function cartQuote(
  input: unknown,
  db: DB = pool,
  lock = false,
  strictRevision = true,
  checkoutPreview = false,
): Promise<DraftData> {
  let items: CartItem[] = [];
  let weeklyPacks: WeeklyPackCartItem[] = [];
  let promoCode = "";
  if (Array.isArray(input)) {
    items = cartItemsSchema.refine((arr) => arr.length > 0, "Giỏ hàng trống.").parse(input);
  } else {
    const parsed = unifiedCartRequestSchema.parse(input);
    items = parsed.items;
    weeklyPacks = parsed.weeklyPacks;
    promoCode = parsed.promoCode?.trim().toUpperCase() ?? "";
  }
  const c = await catalog(db, false, lock, checkoutPreview);
  const curated = weeklyPacks.length ? await curationData(db, true) : null;
  const meals: Meal[] = [];
  let weeklyPackMealUnits = 0;
  let individualMealUnits = 0;
  let individualFoodSubtotal = 0;

  for (const wp of weeklyPacks) {
    const pack = curated?.packages.find((p) => p.id === wp.packId);
    if (!pack || pack.week_start !== wp.weekStart) {
      throw new AppError(
        `Gói "${wp.packName ?? wp.packId}" đã thay đổi hoặc ngừng phục vụ. Quay lại giỏ hàng để cập nhật.`,
        409,
      );
    }
    if (strictRevision && pack.revision !== wp.revision) {
      throw new AppError(
        `Gói "${pack.name}" vừa được bếp cập nhật giá hoặc món. Quay lại giỏ hàng để cập nhật trước khi thanh toán.`,
        409,
      );
    }
    for (const dayIndex of wp.dayIndices) {
      const rawDay = addDays(pack.week_start, dayIndex);
      if (rawDay < today() && !DEMO_CONFIG.allowPastMenuItemsInDemo) {
        throw new AppError(
          `Ngày ${dateLabel(rawDay)} của gói "${pack.name}" đã qua. Bỏ chọn ngày này trong giỏ hàng để tiếp tục.`,
          409,
        );
      }
      const day = DEMO_CONFIG.allowPastMenuItemsInDemo
        ? nextWeekdayOccurrence(rawDay)
        : earliestBookableDayForMeal(rawDay, "DINNER");
      const lunchEntry = pack.entries.find(
        (e) => e.dayIndex === dayIndex && e.meal === "LUNCH",
      );
      const dinnerEntry = pack.entries.find(
        (e) => e.dayIndex === dayIndex && e.meal === "DINNER",
      );
      const lunchRecipe = pack.recipes.find(
        (r) => r.id === lunchEntry?.recipeId,
      );
      const dinnerRecipe = pack.recipes.find(
        (r) => r.id === dinnerEntry?.recipeId,
      );
      if (!lunchEntry || !dinnerEntry || !lunchRecipe || !dinnerRecipe) {
        throw new AppError(
          `Thực đơn ngày ${dateLabel(day)} trong gói "${pack.name}" đã thay đổi. Quay lại giỏ để cập nhật.`,
          409,
        );
      }
      const dp = pack.dailyPrices.find((d) => d.dayIndex === dayIndex);
      const dayTotal = wp.servings === 2 ? (dp?.price2 ?? (dp?.price ?? 0) * 2) : (dp?.price ?? 0);
      const baseLunch = recipePrice(lunchRecipe, wp.servings);
      const baseDinner = recipePrice(dinnerRecipe, wp.servings);
      const baseSum = baseLunch + baseDinner;
      const lunchPrice =
        baseSum > 0
          ? Math.round((dayTotal * baseLunch) / baseSum)
          : Math.ceil(dayTotal / 2);
      const dinnerPrice = dayTotal - lunchPrice;

      for (const [slotMeal, recipe, price] of [
        ["LUNCH", lunchRecipe, lunchPrice],
        ["DINNER", dinnerRecipe, dinnerPrice],
      ] as const) {
        const slot = resolveBookableSlot(day, slotMeal);
        const computed = calculateMeal(recipe, c.ingredients, wp.servings, {
          day: slot.day,
          meal: slotMeal,
        });
        weeklyPackMealUnits += 1;
        meals.push({
          ...computed,
          id: `wp-${wp.id}-${slot.day}-${slotMeal}`,
          price,
          directSale: true,
          menuState: "OPEN",
          orderable: true,
          originKind: "WEEKLY_PACK",
          originLabel: `Gói ${pack.name}`,
          packId: pack.id,
          dayIndex,
          deliveryDay: slot.day,
          shift: slot.shift,
          deliveryWindow: slot.deliveryWindow,
        });
      }
    }
  }

  for (const item of items) {
    const recipe = c.recipes.find(
      (recipe) =>
        recipe.id === item.recipeId &&
        (checkoutPreview || recipe.data.menuState === "OPEN"),
    );
    if (!recipe?.data.menuSlot)
      throw new AppError(
        "Một món trong giỏ đã ngừng bán. Quay lại giỏ để xóa hoặc chọn món khác.",
        409,
      );
    const chosenMeal = item.cookMeal ?? recipe.data.menuSlot.meal;
    const rawDay =
      item.cookDay && item.cookDay >= today()
        ? item.cookDay
        : recipe.data.menuSlot.day;
    const slot = resolveBookableSlot(rawDay, chosenMeal, item.deliveryWindow);
    const chosenDay = slot.day;
    if (chosenDay < today()) {
      throw new AppError(
        `Món "${recipe.name}" (${dateLabel(chosenDay)}) đã qua ngày phục vụ. Xóa món hoặc đổi sang ngày khác trong giỏ để tiếp tục.`,
        409,
      );
    }
    if (item.servings !== undefined) {
      for (let i = 0; i < item.quantity; i++) {
        const meal = calculateMeal(recipe, c.ingredients, item.servings, {
          day: chosenDay,
          meal: chosenMeal,
        });
        meal.id = `${meal.id}-${item.id ?? recipe.id}-${i}`;
        meal.deliveryDay = slot.day;
        meal.shift = slot.shift;
        meal.deliveryWindow = slot.deliveryWindow;
        meal.originKind = "DISH";
        meal.originLabel = "Món lẻ thực đơn";
        individualMealUnits += 1;
        individualFoodSubtotal += meal.price;
        meals.push(meal);
      }
    } else {
      for (let offset = 0; offset < item.quantity; offset += 2) {
        const servings = Math.min(2, item.quantity - offset);
        const meal = calculateMeal(recipe, c.ingredients, servings, {
          day: chosenDay,
          meal: chosenMeal,
        });
        meal.id = `${meal.id}-${item.id ?? recipe.id}-${offset}`;
        meal.deliveryDay = slot.day;
        meal.shift = slot.shift;
        meal.deliveryWindow = slot.deliveryWindow;
        meal.originKind = "DISH";
        meal.originLabel = "Món lẻ thực đơn";
        individualMealUnits += servings;
        individualFoodSubtotal += meal.price;
        meals.push(meal);
      }
    }
  }

  const bundle = evaluateBundleProgress(
    individualFoodSubtotal,
    individualMealUnits,
    weeklyPackMealUnits,
  );
  const grossFoodSubtotal = meals.reduce((sum, m) => sum + m.price, 0);
  const estShipping = Math.max(
    15000,
    groupDeliveryLegs(meals).length * 15000,
  );
  const promo = promoCode
    ? evaluatePromoCode(
        promoCode,
        Math.max(0, grossFoodSubtotal - bundle.bundleDiscount),
        estShipping,
      )
    : { valid: false, code: "", discount: 0, label: "" };
  if (promoCode && !promo.valid) {
    throw new AppError(promo.error ?? "Mã giảm giá không hợp lệ.", 422);
  }

  const title =
    weeklyPacks.length === 1 && items.length === 0
      ? (curated?.packages.find((p) => p.id === weeklyPacks[0].packId)?.name ??
        "Gói ăn theo tuần")
      : weeklyPacks.length > 0
        ? "Giỏ hàng của bạn"
        : "Các món đã chọn";

  return totals({
    source: "STANDARD",
    title,
    cartItems: items,
    ...(checkoutPreview ? { checkoutPreview: true } : {}),
    weeklyPackItems: weeklyPacks.map((wp) => ({
      ...wp,
      packName:
        curated?.packages.find((p) => p.id === wp.packId)?.name ?? wp.packName,
    })),
    bundleDiscount: bundle.bundleDiscount,
    bundleLabel: bundle.bundleDiscount > 0 ? bundle.label : undefined,
    promoCode: promo.valid ? promo.code : undefined,
    promoDiscount: promo.valid ? promo.discount : undefined,
    promoLabel: promo.valid ? promo.label : undefined,
    servings: weeklyPacks.length === 1 && items.length === 0 ? weeklyPacks[0].servings : 1,
    meals,
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
}
export async function getCartAvailability(
  { recipes, ingredients, catalogDay }: Pick<
    Awaited<ReturnType<typeof publicCatalog>>,
    "recipes" | "ingredients" | "catalogDay"
  >,
  db: DB = pool,
): Promise<Required<Pick<ViewData, "cartStockMap" | "slotStates">>> {
  const cartRecipes = recipes.filter(
    ({ data }) =>
      (data.menuState === "OPEN" || data.menuState === "PENDING_STOCK") &&
      (DEMO_CONFIG.allowPastMenuItemsInDemo ||
        !data.menuSlot ||
        data.menuSlot.day >= catalogDay),
  );
  const days = new Set(
    Array.from({ length: 14 }, (_, i) => addDays(catalogDay, i)),
  );
  for (const { data } of cartRecipes) {
    if (!data.menuSlot) continue;
    const { day, meal } = data.menuSlot;
    const scheduledDay = day < catalogDay ? nextWeekdayOccurrence(day) : day;
    days.add(scheduledDay);
    days.add(resolveBookableSlot(scheduledDay, meal).day);
  }
  const checkRealStock =
    cartRecipes.length > 0 &&
    !DEMO_CONFIG.bypassActualStockForPurchase &&
    (await hasInventoryStockTable(db));
  const [slotStates, stockRows, allocations] = await Promise.all([
    getDeliverySlotStates(db, [...days]),
    checkRealStock ? inventoryRows(db) : [],
    checkRealStock ? inventoryAllocations(db) : [],
  ]);
  const capacityByDay = new Map<string, number>();
  for (const slot of slotStates) {
    if (!slot.available) continue;
    capacityByDay.set(
      slot.day,
      (capacityByDay.get(slot.day) ?? 0) + slot.remaining,
    );
  }
  const budgetCache = new Map<string, Map<string, number>>();
  const receiptDays = new Set(
    stockRows.filter((row) => row.actual_confirmed).map((row) => row.day),
  );
  const cartStockMap: NonNullable<ViewData["cartStockMap"]> = {};
  for (const recipe of cartRecipes) {
    for (const day of days) {
      const lowStock =
        checkRealStock &&
        inventoryFailuresFromSnapshot(
          stockRows,
          allocations,
          [
            calculateMeal(recipe, ingredients, 1, {
              day,
              meal: recipe.data.menuSlot?.meal ?? "DINNER",
            }),
          ],
          budgetCache,
        ).length > 0;
      const capacityRemaining = capacityByDay.get(day) ?? 0;
      cartStockMap[`${recipe.id}|${day}`] = {
        stockStatus: lowStock ? "LOW_OR_ZERO_DEMO" : "IN_STOCK",
        note: lowStock
          ? receiptDays.has(day)
            ? `Nguyên liệu thực nhập chưa đủ cho ngày ${dateLabel(day)}`
            : `Bếp chưa xác nhận thực nhập cho ngày ${dateLabel(day)}`
          : capacityRemaining === 0
            ? "Không còn khung giao khả dụng trong ngày"
            : checkRealStock
              ? "Đủ nguyên liệu tươi trong bếp"
              : "",
        capacityRemaining,
      };
    }
  }
  return { slotStates, cartStockMap };
}

export async function publicCatalog(db: DB = pool) {
  const c = await catalog(db);
  const checkRealStock =
    !DEMO_CONFIG.bypassActualStockForPurchase &&
    (await hasInventoryStockTable(db));
  const [planning, curated, previews, stockRows, allocations, shiftRows] =
    await Promise.all([
      offeredRecipes(db, true),
      curationData(db, true),
      reviewedWeekMenu(db),
      checkRealStock ? inventoryRows(db) : Promise.resolve([]),
      checkRealStock ? inventoryAllocations(db) : Promise.resolve([]),
      checkRealStock
        ? db.query(
            "SELECT day, shift, booked, capacity FROM delivery_shifts WHERE day >= $1",
            [today()],
          )
        : Promise.resolve({ rows: [] as { day: string; shift: string; booked: number; capacity: number }[] }),
    ]);
  const budgetCache = new Map<string, Map<string, number>>();
  const budgetForDay = (day: string) => {
    let b = budgetCache.get(day);
    if (!b) {
      b = inventoryBudget(stockRows, allocations, day, false);
      budgetCache.set(day, b);
    }
    return b;
  };
  const shiftMap = new Map(
    shiftRows.rows.map((s) => [`${s.day}|${s.shift}`, s]),
  );
  const kits = await Promise.all(
    c.kits.map(async (k) => ({
      ...k,
      availability: await Promise.all(
        [1, 2].map(async (servings) => ({
          servings,
          days: await Promise.all(
            k.data.openDays
              .filter((d) => d >= today())
              .map(async (day) => {
                const meals = k.data.recipes.map((id, i) =>
                  calculateMeal(
                    c.recipes.find((r) => r.id === id)!,
                    c.ingredients,
                    servings,
                    {
                      day: addDays(day, k.data.schedule?.[i]?.dayOffset ?? i),
                      meal: k.data.schedule?.[i]?.meal ?? "DINNER",
                    },
                  ),
                );
                let failures: string[] = [];
                if (!k.data.directSale) {
                  failures = await availability(db, meals);
                } else if (checkRealStock) {
                  failures = inventoryFailuresFromSnapshot(
                    stockRows,
                    allocations,
                    meals,
                    budgetCache,
                  );
                  for (const m of meals) {
                    const sh = shiftMap.get(`${m.deliveryDay}|${m.shift}`);
                    if (m.deliveryDay < today() || (sh && sh.booked >= sh.capacity)) {
                      failures.push(`${dateLabel(m.deliveryDay)}: ca giao đã hết chỗ.`);
                    }
                  }
                }
                return {
                  day,
                  available: !failures.length,
                  reason: failures.join(" "),
                };
              }),
          ),
        })),
      ),
    })),
  );
  const applyActualDailyStock = (list: Recipe[]) => {
    if (!checkRealStock) return list;
    return list.map((r) => {
      if (r.data.menuState !== "OPEN") return r;
      const rawDay = r.data.menuSlot?.day ?? r.data.openDays[0] ?? today();
      const checkDay =
        rawDay < today() && DEMO_CONFIG.allowPastMenuItemsInDemo
          ? nextWeekdayOccurrence(rawDay)
          : rawDay;
      if (checkDay < today()) return r;
      const meal = calculateMeal(r, c.ingredients, 1, {
        day: checkDay,
        meal: r.data.menuSlot?.meal ?? "DINNER",
      });
      const budget = budgetForDay(checkDay);
      const short = demands([meal]).some(
        (need) => (budget.get(need.ingredientId) ?? 0) + 1e-8 < need.quantity,
      );
      return short
        ? { ...r, data: { ...r.data, menuState: "PENDING_STOCK" } }
        : r;
    });
  };
  const offerKey = (recipe: Recipe) =>
    `${recipe.data.sourceRecipeId ?? recipe.id}|${recipe.data.menuSlot?.day}|${recipe.data.menuSlot?.meal}`;
  const rawMenuRecipes = [...c.recipes];
  for (const recipe of previews) {
    if (
      !rawMenuRecipes.some((offer) => offerKey(offer) === offerKey(recipe)) &&
      sourceIngredientIssues(recipe, c.ingredients).length === 0 &&
      recipe.data.parts.every((part) =>
        c.ingredients.some((ingredient) => ingredient.id === part.ingredientId),
      )
    )
      rawMenuRecipes.push(recipe);
  }
  const stockedRecipes = applyActualDailyStock(c.recipes);
  const menuRecipes = applyActualDailyStock(rawMenuRecipes);
  return {
    catalogDay: today(),
    recipes: stockedRecipes,
    menuRecipes,
    ingredients: c.ingredients,
    kits,
    weeklyPackages: curated.packages,
    planningDays: [...new Set(planning.map((r) => r.data.menuSlot!.day))]
      .filter((d) => d >= today())
      .sort(),
  };
}
function ownerWhere(s: Session) {
  return {
    sql: "(user_id=$2 OR (user_id IS NULL AND session_hash=$3))",
    args: [s.user?.id || "", s.hash],
  };
}
export async function getOwned(
  table: "plans" | "checkout_drafts" | "planner_inputs",
  id: string,
  s: Session,
  db: DB = pool,
  lock = false,
) {
  const o = ownerWhere(s);
  const r = await db.query(
    `SELECT * FROM ${table} WHERE id=$1 AND ${o.sql} AND expires_at>now() ${lock ? "FOR UPDATE" : ""}`,
    [id, ...o.args],
  );
  if (!r.rowCount)
    throw new AppError(
      "Bản nháp không tồn tại, đã hết hạn hoặc bạn không có quyền xem.",
      404,
    );
  const value = r.rows[0];
  if (table === "plans") {
    const data = value.data as DraftData;
    if (data.weeklyPlan) {
      try {
        const context = await loadWeeklyPlanner(
          db,
          data.weeklyPlan.packId,
          data.weeklyPlan.revision,
        );
        data.meals = data.meals.map((meal) => ({
          ...meal,
          ...weeklyMealAvailability(context, meal),
        }));
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        for (const meal of data.meals) {
          meal.orderable = false;
          meal.menuState = "NEEDS_REVIEW";
          meal.availabilityReason = error.message;
        }
      }
      return value;
    }
    const offers = await offeredRecipes(db, true);
    for (const meal of (value.data as DraftData).meals) {
      const recipe = offers.find(
        (r) => r.id === meal.recipeId && r.version === meal.version,
      );
      meal.menuState = recipe?.data.menuState ?? "NEEDS_REVIEW";
      const failures =
        recipe?.data.menuState === "OPEN"
          ? await availability(db, [meal])
          : ["Bữa đang chờ bếp mở bán."];
      meal.orderable = failures.length === 0;
      meal.availabilityReason = failures.join(" ");
    }
  }
  return value;
}
export async function createDraft(s: Session, data: DraftData) {
  if (!data.checkoutPreview) {
    const failures = await availability(pool, data.meals, false, data.weeklyPlan);
    if (failures.length)
      throw new AppError(failures.join(" "), 409, { failures });
  }
  data.meals = await assignDefaultWindows(pool, data.meals, Date.now(), {
    lunch: s.user?.preferred_lunch_window,
    evening: s.user?.preferred_evening_window,
  });
  if (!data.defaultAddress && s.user) {
    const saved = await listCustomerAddresses(pool, s.user.id);
    if (saved.length) {
      data.defaultAddress = saved.find((a) => a.is_default) ?? saved[0];
    }
  }
  totals(data);
  const id = randomUUID();
  await pool.query(
    "INSERT INTO checkout_drafts(id,session_hash,user_id,data) VALUES($1,$2,$3,$4)",
    [id, s.hash, s.user?.id || null, data],
  );
  return { id, data };
}
export async function refreshQuote(
  data: DraftData,
  db: DB = pool,
  lock = false,
) {
  let fresh: DraftData;
  const preserveChoices = (meal: Meal, previous?: Meal) => {
    if (!previous) {
      const slot = resolveBookableSlot(
        meal.deliveryDay || meal.day,
        meal.meal,
        meal.deliveryWindow,
      );
      return {
        ...meal,
        deliveryDay: slot.day,
        shift: slot.shift,
        deliveryWindow: slot.deliveryWindow,
      };
    }
    const prevDay = previous.deliveryDay || meal.deliveryDay || meal.day;
    const prevSpec = resolveWindow(previous.deliveryWindow, previous.shift);
    const slot = isWindowExpired(prevDay, prevSpec.id)
      ? resolveBookableSlot(prevDay, meal.meal, prevSpec.id)
      : { day: prevDay, deliveryWindow: prevSpec.id, shift: prevSpec.shift };
    const qty =
      previous.quantity && previous.quantity > 1 ? previous.quantity : meal.quantity;
    const baseUnitPrice = meal.unitPrice ?? meal.price;
    return {
      ...meal,
      ...(qty && qty > 1
        ? {
            unitPrice: baseUnitPrice,
            quantity: qty,
            price: baseUnitPrice * qty,
          }
        : {}),
      deliveryDay: slot.day,
      shift: slot.shift,
      deliveryWindow: slot.deliveryWindow,
      deliveryAddress: previous.deliveryAddress,
    };
  };

  if (data.weeklyPlan) {
    const context = await loadWeeklyPlanner(
      db,
      data.weeklyPlan.packId,
      data.weeklyPlan.revision,
    );
    fresh = totals({
      ...data,
      meals: refreshWeeklyMeals(context, data, false).map((meal) =>
        preserveChoices(
          meal,
          data.meals.find((item) => item.id === meal.id),
        ),
      ),
    });
  } else if (data.cartItems || data.weeklyPackItems) {
    fresh = await cartQuote(
      {
        items: data.cartItems ?? [],
        weeklyPacks: data.weeklyPackItems ?? [],
      },
      db,
      lock,
      false,
      data.checkoutPreview,
    );
    fresh.defaultAddress = data.defaultAddress;
    fresh.meals = fresh.meals.map((meal) =>
      preserveChoices(
        meal,
        data.meals.find((item) => item.id === meal.id),
      ),
    );
    totals(fresh);
  } else if (data.source === "STANDARD") {
    fresh = await standardQuote(
      {
        kitId: data.kitId!,
        servings: data.servings,
        startDay: data.meals[0].day,
        selections: data.meals.map((m) => m.recipeId),
      },
      db,
      lock,
    );
    fresh.defaultAddress = data.defaultAddress;
    fresh.meals = fresh.meals.map((m, i) =>
      preserveChoices(m, data.meals[i]),
    );
    totals(fresh);
  } else {
    const c = await catalog(db, false, lock);
    const meals = data.meals.map((m) => {
      const r = c.recipes.find(
        (r) => r.id === m.recipeId && r.data.openDays.includes(m.day),
      );
      if (!r)
        throw new AppError(
          `${m.name} ngày ${dateLabel(m.day)} đã ngừng bán. Quay lại thực đơn để đổi bữa này.`,
          409,
        );
      const meal = calculateMeal(
        r,
        c.ingredients,
        data.servings,
        { day: m.day, meal: m.meal },
        data.target,
      );
      return {
        ...preserveChoices(meal, m),
        originKind: m.originKind ?? "PLAN",
        originLabel:
          m.originLabel && m.originLabel !== "Thực đơn cá nhân hóa"
            ? m.originLabel
            : undefined,
        reason: m.reason,
      };
    });
    fresh = totals({ ...data, meals });
  }
  if (data.deliverySpeed) fresh.deliverySpeed = data.deliverySpeed;
  if (data.deliveryNote !== undefined) fresh.deliveryNote = data.deliveryNote;
  if (data.paymentMethod) fresh.paymentMethod = data.paymentMethod;
  totals(fresh);
  if (data.promoCode) {
    const promoEval = evaluatePromoCode(
      data.promoCode,
      Math.max(0, fresh.subtotal - (fresh.bundleDiscount ?? 0)),
      fresh.shipping || 15000,
    );
    if (promoEval.valid) {
      fresh.promoCode = promoEval.code;
      fresh.promoDiscount = promoEval.discount;
      fresh.promoLabel = promoEval.label;
    } else {
      delete fresh.promoCode;
      delete fresh.promoDiscount;
      delete fresh.promoLabel;
    }
    totals(fresh);
  }
  return fresh;
}
function fitsProfile(r: Recipe, p: PlanPreferences, ingredients: Ingredient[]) {
  return recipeMatches(r, p, ingredients);
}
function score(m: Meal, p: Profile, target: number) {
  const patterns: Record<string, RegExp> = {
    CHICKEN: /gà/i,
    SEAFOOD: /cá|tôm/i,
    TOFU: /đậu/i,
    RICE: /cơm/i,
    NOODLES: /bún|phở/i,
    SOUP: /canh|súp|bún/i,
    SALAD: /salad|rau/i,
  };
  const preferredTypes = (p.dishTypes || []).filter((v) =>
    patterns[v]?.test(m.name),
  ).length;
  return (
    -preferredTypes * 12 +
    Math.abs(m.kcal - target) / 15 +
    (p.workSchedule === "NIGHT" && m.minutes > 20 ? 10 : 0) -
    (p.mealStyles?.some((style) =>
      m.parts.some(
        (part) => part.id === (style === "RICE" ? "rice" : "noodle"),
      ),
    )
      ? 8
      : 0) +
    m.price / 10000 -
    p.likes.filter((x) =>
      (m.name + " " + m.parts.map((p) => p.name).join(" "))
        .toLowerCase()
        .includes(x.toLowerCase()),
    ).length *
      30
  );
}
export async function createPlan(
  s: Session,
  p: Profile,
  db: DB = pool,
  prepareOnly = false,
) {
  if (p.weeklyPackId) {
    const context = await loadWeeklyPlanner(db, p.weeklyPackId);
    const result = await proposeWeeklyMeals(context, p);
    const id = randomUUID();
    const data = totals({
      source: "PERSONALIZED",
      title: "Thực đơn của bạn",
      servings: p.servings,
      meals: result.meals,
      weeklyPlan: result.settings,
      target: result.target,
      aiStatus: result.status,
      preferences: {
        servings: p.servings,
        likes: p.likes,
        dislikes: p.dislikes,
        avoid: p.avoid,
        minutes: p.minutes,
        budget: p.budget,
        dailyBudget: p.dailyBudget,
        diet: p.diet,
      },
      ...(p.save ? { profile: p } : {}),
      planId: id,
      subtotal: 0,
      shipping: 0,
      total: 0,
    });
    const prepared = { id, data, revision: 1 };
    return prepareOnly ? prepared : savePreparedPlan(s, prepared, db, p.save);
  }
  const c = await catalog(db, false, false, true);
  const target = Math.round(tdee(p) * mealEnergyShare(p));
  const slots = [...p.slots].sort((a, b) =>
    `${a.day}${a.meal === "LUNCH" ? 0 : 1}`.localeCompare(
      `${b.day}${b.meal === "LUNCH" ? 0 : 1}`,
    ),
  );
  const candidates: { slotId: string; recipes: Meal[] }[] = [];
  for (const slot of slots) {
    const possible = menuCandidatesForSlot(
      c.recipes,
      slot.day,
      slot.meal,
      c.publishedSlots,
    )
      .filter(
        (r) =>
          fitsProfile(r, p, c.ingredients) &&
          r.data.openDays.includes(slot.day),
      )
      .map((r) => calculateMeal(r, c.ingredients, p.servings, slot, target));
    const valid: Meal[] = [];
    valid.push(...possible);
    valid.sort(
      (a, b) =>
        Number(b.menuOrigin === "CHEF") - Number(a.menuOrigin === "CHEF") ||
        score(a, p, target) - score(b, p, target),
    );
    if (!valid.length)
      throw new AppError(
        `${dateLabel(slot.day)} không còn món phù hợp khẩu vị, thành phần tránh, thời gian nấu hoặc ca giao. Hãy sửa điều kiện hoặc lịch.`,
        422,
      );
    candidates.push({ slotId: `${slot.day}-${slot.meal}`, recipes: valid });
  }
  const ai = await callAI(
    "meal_plan",
    {
      targetKcalPerPortion: target,
      servings: p.servings,
      budget: p.budget,
      likes: p.likes,
      diet: p.diet,
      cookingSkill: p.cookingSkill,
      workSchedule: p.workSchedule,
      mealStyles: p.mealStyles,
      cuisines: p.cuisines,
      dishTypes: p.dishTypes,
      candidates: candidates.map((c) => ({
        slotId: c.slotId,
        recipes: c.recipes.map((m) => ({
          id: m.recipeId,
          name: m.name,
          kcal: m.kcal,
          price: m.price,
          minutes: m.minutes,
          menuOrigin: m.menuOrigin,
        })),
      })),
    },
    planOutputSchema,
  );
  const validated = validSelections(
    ai.value,
    candidates.map((c) => ({
      slotId: c.slotId,
      recipes: c.recipes.map((m) => ({ id: m.recipeId })),
    })),
  );
  let meals: Meal[] | null =
    validated?.map((v) => {
      const choices = candidates.find((c) => c.slotId === v.slotId)!.recipes;
      const chef = choices.find((m) => m.menuOrigin === "CHEF");
      return {
        ...(chef ?? choices.find((m) => m.recipeId === v.recipeVariantId)!),
        reason: chef ? "Món bếp đề xuất, đáp ứng điều kiện của bạn." : v.reason,
      };
    }) || null;
  let aiStatus = ai.status;
  if (meals && meals.reduce((n, m) => n + m.price, 0) > p.budget) meals = null;
  if (!meals) {
    if (ai.value) aiStatus = "Gợi ý theo tiêu chí · kết quả AI không hợp lệ";
    let attempts = 0;
    const search = (i: number, chosen: Meal[], cost: number): Meal[] | null => {
      if (++attempts > 20000) return null;
      if (i === candidates.length) return chosen;
      const options = [...candidates[i].recipes].sort(
        (a, b) =>
          score(a, p, target) +
          chosen.filter((m) => m.recipeId === a.recipeId).length * 35 -
          score(b, p, target) -
          chosen.filter((m) => m.recipeId === b.recipeId).length * 35,
      );
      for (const m of options) {
        if (cost + m.price > p.budget) continue;
        const next = [
          ...chosen,
          { ...m, reason: "Phù hợp lịch, khẩu vị và ngân sách đã chọn." },
        ];
        const found = search(i + 1, next, cost + m.price);
        if (found) return found;
      }
      return null;
    };
    meals = search(0, [], 0);
  }
  if (!meals)
    throw new AppError(
      "Không tìm được tổ hợp đủ nguyên liệu trong ngân sách tiền kit. Hãy tăng ngân sách, giảm số bữa hoặc chọn ngày khác.",
      422,
    );
  const id = randomUUID();
  const data = totals({
    source: "PERSONALIZED",
    title: "Thực đơn của bạn",
    servings: p.servings,
    meals,
    subtotal: 0,
    shipping: 0,
    total: 0,
    preferences: {
      servings: p.servings,
      likes: p.likes,
      diet: p.diet,
      cookingSkill: p.cookingSkill,
      workSchedule: p.workSchedule,
      mealStyles: p.mealStyles,
      dislikes: p.dislikes,
      cuisines: p.cuisines,
      dishTypes: p.dishTypes,
      avoid: p.avoid,
      minutes: p.minutes,
      budget: p.budget,
    },
    planNotes: quizPlanNotes(p),
    target,
    aiStatus,
    planId: id,
  });
  if (prepareOnly) return { id, data, revision: 1 };
  return savePreparedPlan(s, { id, data, revision: 1 }, db, p.save);
}
export async function savePreparedPlan(
  s: Session,
  prepared: { id: string; data: DraftData; revision: number },
  db: DB,
  saveProfile = false,
) {
  const { id, data } = prepared;
  if (data.weeklyPlan) {
    const context = await loadWeeklyPlanner(
      db,
      data.weeklyPlan.packId,
      data.weeklyPlan.revision,
    );
    const refreshed = totals({
      ...data,
      meals: refreshWeeklyMeals(context, data, true),
    });
    if (!sameQuote(data, refreshed))
      throw new AppError(
        "Công thức hoặc giá vừa thay đổi. Hãy tạo lại thực đơn.",
        409,
      );
  } else {
    const current = await catalog(db, false, false, true);
    if (
      data.meals.some(
        (m) =>
          !current.recipes.some(
            (r) => r.id === m.recipeId && r.version === m.version,
          ),
      )
    )
      throw new AppError(
        "Nội dung menu vừa thay đổi; tạo lại kế hoạch với các món đã duyệt mới.",
        409,
      );
  }
  await db.query(
    "INSERT INTO plans(id,session_hash,user_id,data) VALUES($1,$2,$3,$4)",
    [id, s.hash, s.user?.id || null, data],
  );
  if (saveProfile && s.user)
    await db.query(
      "INSERT INTO saved_profiles VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=$2",
      [s.user.id, { ...(data.profile ?? data.preferences), slots: [] }],
    );
  return { id, data, revision: 1 };
}
export async function replacementOptions(
  s: Session,
  id: string,
  slotId: string,
) {
  const plan = await getOwned("plans", id, s);
  const data = plan.data as DraftData;
  const slot = data.meals.find((m) => m.id === slotId);
  if (!slot) throw new AppError("Không tìm thấy ô bữa ăn.");
  if (data.weeklyPlan) {
    const context = await loadWeeklyPlanner(
      pool,
      data.weeklyPlan.packId,
      data.weeklyPlan.revision,
    );
    const current = {
      ...data,
      meals: refreshWeeklyMeals(
        context,
        { ...data, meals: data.meals.filter((meal) => meal.id !== slotId) },
        true,
      ),
    };
    return {
      ...(await rankWeeklyReplacements(context, current, slot)),
      revision: plan.revision,
    };
  }
  const c = await catalog(pool, false, false, true);
  const p = data.preferences || data.profile;
  const options = [];
  for (const r of menuCandidatesForSlot(
    c.recipes,
    slot.day,
    slot.meal,
    c.publishedSlots,
  )) {
    if (
      r.id === slot.recipeId ||
      !r.data.openDays.includes(slot.day) ||
      (p && !fitsProfile(r, p, c.ingredients))
    )
      continue;
    const m = {
      ...calculateMeal(
        r,
        c.ingredients,
        data.servings,
        { day: slot.day, meal: slot.meal },
        data.target,
      ),
      deliveryDay: slot.deliveryDay,
      shift: slot.shift,
    };
    const meals = data.meals.map((x) => (x.id === slotId ? m : x));
    const total = meals.reduce((n, m) => n + m.price, 0);
    if (p && total > p.budget) continue;
    options.push({ meal: m, subtotal: total, delta: total - data.subtotal });
  }
  options.sort(
    (a, b) =>
      Math.abs(a.meal.kcal - (data.target || 600)) -
      Math.abs(b.meal.kcal - (data.target || 600)),
  );
  let status = "Gợi ý theo tiêu chí";
  if (options.length) {
    const ai = await callAI(
      "replacement",
      {
        candidates: [
          {
            slotId,
            recipes: options.map((o) => ({
              id: o.meal.recipeId,
              name: o.meal.name,
              kcal: o.meal.kcal,
              price: o.meal.price,
            })),
          },
        ],
      },
      planOutputSchema,
    );
    status = ai.status;
    const selected = validSelections(ai.value, [
      { slotId, recipes: options.map((o) => ({ id: o.meal.recipeId })) },
    ]);
    if (selected)
      options.sort(
        (a, b) =>
          Number(b.meal.recipeId === selected[0].recipeVariantId) -
          Number(a.meal.recipeId === selected[0].recipeVariantId),
      );
  }
  return { options: options.slice(0, 2), revision: plan.revision, status };
}
export async function replaceMeal(
  s: Session,
  id: string,
  slotId: string,
  recipeId: string,
  revision: number,
  providedDb?: DB,
) {
  const execute = async (db: DB) => {
    const plan = await getOwned("plans", id, s, db, true);
    if (plan.revision !== revision)
      throw new AppError(
        "Thực đơn đã thay đổi ở phiên khác. Tải lại để tiếp tục.",
        409,
      );
    const data = plan.data as DraftData;
    const slot = data.meals.find((m) => m.id === slotId);
    if (!slot) throw new AppError("Không tìm thấy bữa ăn.");
    if (data.weeklyPlan) {
      await lockInventory(db);
      const context = await loadWeeklyPlanner(
        db,
        data.weeklyPlan.packId,
        data.weeklyPlan.revision,
      );
      const current = {
        ...data,
        meals: refreshWeeklyMeals(
          context,
          { ...data, meals: data.meals.filter((meal) => meal.id !== slotId) },
          true,
        ),
      };
      const option = weeklyReplacementOptions(context, current, slot).find(
        (item) => item.meal.recipeId === recipeId,
      );
      if (!option)
        throw new AppError(
          "Món thay thế không còn đủ điều kiện. Hãy mở lại lựa chọn.",
          409,
        );
      const updated = totals({
        ...current,
        meals: data.meals.map((meal) =>
          meal.id === slotId
            ? option.meal
            : current.meals.find((item) => item.id === meal.id)!,
        ),
      });
      await db.query(
        "UPDATE plans SET data=$1,revision=revision+1 WHERE id=$2",
        [updated, id],
      );
      return {
        data: updated,
        revision: plan.revision + 1,
        message: `${slot.meal === "DINNER" ? "Bữa tối" : "Bữa trưa"} ${dateLabel(slot.day)} đã được cập nhật.`,
      };
    }
    const c = await catalog(db, false, false, true);
    const r = c.recipes.find(
      (r) =>
        r.id === recipeId &&
        menuCandidatesForSlot(
          c.recipes,
          slot.day,
          slot.meal,
          c.publishedSlots,
        ).some((candidate) => candidate.id === r.id),
    );
    const preferences = data.preferences || data.profile;
    if (!r || (preferences && !fitsProfile(r, preferences, c.ingredients)))
      throw new AppError("Món thay thế không còn hợp lệ.", 409);
    const replacement = {
      ...calculateMeal(
        r,
        c.ingredients,
        data.servings,
        { day: slot.day, meal: slot.meal },
        data.target,
      ),
      deliveryDay: slot.deliveryDay,
      shift: slot.shift,
    };
    data.meals = data.meals.map((m) => (m.id === slotId ? replacement : m));
    totals(data);
    if (preferences && data.subtotal > preferences.budget)
      throw new AppError("Giá mới vượt ngân sách tiền kit.", 409);
    await db.query("UPDATE plans SET data=$1,revision=revision+1 WHERE id=$2", [
      data,
      id,
    ]);
    return {
      data,
      revision: plan.revision + 1,
      message: `${slot.meal === "DINNER" ? "Bữa tối" : "Bữa trưa"} ${dateLabel(slot.day)} đã được cập nhật.`,
    };
  };
  return providedDb ? execute(providedDb) : transaction(execute);
}
export async function confirmOrder(s: Session, id: string, rawAddress: unknown) {
  if (!s.user) throw new AppError("Vui lòng đăng nhập.", 401);
  return transaction(async (db) => {
    const existing = await db.query(
      "SELECT id FROM orders WHERE draft_id=$1 AND user_id=$2",
      [id, s.user!.id],
    );
    if (existing.rowCount) return { id: existing.rows[0].id, reused: true };
    const draft = await getOwned("checkout_drafts", id, s, db, true);
    const again = await db.query(
      "SELECT id FROM orders WHERE draft_id=$1 AND user_id=$2",
      [id, s.user!.id],
    );
    if (again.rowCount) return { id: again.rows[0].id, reused: true };
    const data = draft.data as DraftData;
    if (data.checkoutPreview)
      throw new AppError("Bản xem thử thanh toán không thể tạo đơn hàng.", 409);
    const rawPrimary =
      rawAddress &&
      typeof rawAddress === "object" &&
      "defaultAddress" in rawAddress
        ? (rawAddress as { defaultAddress: unknown }).defaultAddress
        : rawAddress;
    const defaultAddr = rawPrimary
      ? addressSchema.parse(rawPrimary)
      : data.defaultAddress
        ? addressSchema.parse(data.defaultAddress)
        : addressSchema.parse(rawPrimary);

    await lockInventory(db);
    const fresh = await refreshQuote(data, db, true);
    const failures = await availability(
      db,
      fresh.meals,
      true,
      fresh.weeklyPlan,
    );
    if (failures.length)
      throw new AppError(failures.join(" "), 409, { failures });
    if (!sameQuote(data, fresh))
      throw new AppError(
        "Giá, món ăn hoặc lịch nhận vừa thay đổi. Vui lòng kiểm tra và chấp nhận báo giá mới trước khi xác nhận.",
        409,
        { quote: fresh, changed: true },
      );
    if (!fresh.defaultAddress) fresh.defaultAddress = defaultAddr;
    if (
      rawAddress &&
      typeof rawAddress === "object" &&
      "deliveryNote" in rawAddress &&
      typeof (rawAddress as { deliveryNote?: unknown }).deliveryNote === "string"
    ) {
      fresh.deliveryNote = String(
        (rawAddress as { deliveryNote: string }).deliveryNote,
      )
        .trim()
        .slice(0, 200);
    }
    if (
      rawAddress &&
      typeof rawAddress === "object" &&
      "paymentMethod" in rawAddress &&
      (rawAddress as { paymentMethod?: unknown }).paymentMethod &&
      typeof (rawAddress as { paymentMethod?: unknown }).paymentMethod === "object"
    ) {
      fresh.paymentMethod = (rawAddress as { paymentMethod: DraftData["paymentMethod"] })
        .paymentMethod;
    }

    for (const m of fresh.meals) {
      m.deliveryAddress = addressSchema.parse(m.deliveryAddress ?? defaultAddr);
      const spec = resolveWindow(m.deliveryWindow, m.shift);
      m.deliveryWindow = spec.id;
      m.shift = spec.shift;
    }
    totals(fresh);
    const legs = groupDeliveryLegs(fresh.meals, defaultAddr);

    await acquireDeliveryTimeSlots(
      db,
      legs.map((l) => ({ day: l.day, deliveryWindow: l.deliveryWindow })),
    );

    const orderId = `MP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const deliveryEntries = legs.map((leg) => {
      const deliveryId = randomUUID();
      const legAddress = leg.address ?? defaultAddr;
      for (const m of leg.meals) {
        m.deliveryId = deliveryId;
        m.deliveryAddress = legAddress;
      }
      return { deliveryId, leg, legAddress };
    });

    const primaryOrderAddress = deliveryEntries[0]?.legAddress ?? defaultAddr;
    const isDemoOrder = DEMO_CONFIG.demoOrdersWithoutStockHold;
    const snapshot = { ...fresh, demoMode: isDemoOrder };
    delete snapshot.profile;
    delete snapshot.preferences;

    await db.query(
      "INSERT INTO orders(id,user_id,draft_id,source,address,total,shipping,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        orderId,
        s.user!.id,
        id,
        fresh.source,
        primaryOrderAddress,
        fresh.total,
        fresh.shipping,
        snapshot,
      ],
    );
    await ensureDirectDeliverySlots(
      db,
      legs.map((leg) => ({ day: leg.day, shift: leg.shift })),
    );
    if (!isDemoOrder) {
      await reserveInventory(db, orderId, fresh.meals);
    }
    await adjustServiceCapacity(db, fresh.meals, 1);
    for (const { deliveryId, leg, legAddress } of deliveryEntries) {
      await db.query(
        "INSERT INTO deliveries(id,order_id,day,shift,delivery_window,address,address_key) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          deliveryId,
          orderId,
          leg.day,
          leg.shift,
          leg.deliveryWindow,
          legAddress,
          leg.addressKey,
        ],
      );
    }
    await createKitchenKits(db, orderId, fresh, primaryOrderAddress);
    if (defaultAddr.saveToBook) {
      await saveCustomerAddress(db, s.user!.id, defaultAddr);
    }
    if (data.profile?.save)
      await db.query(
        "INSERT INTO saved_profiles VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=$2",
        [s.user!.id, { ...data.profile, slots: [] }],
      );
    const bonusCode = await issueCode(
      db,
      s.user!.id,
      "MEAL_KIT",
      orderId,
      1,
      fresh.meals.length,
    );
    return { id: orderId, bonusCode };
  });
}
export async function getOrders(s: Session, kitchen = false) {
  const r = await pool.query(
    `SELECT o.*,COALESCE((SELECT jsonb_agg(d ORDER BY d.day,COALESCE(d.delivery_window,CASE WHEN d.shift='LUNCH' THEN '11:00-12:00' ELSE '17:00-18:00' END)) FROM deliveries d WHERE d.order_id=o.id),'[]') AS deliveries FROM orders o ${kitchen ? "WHERE NOT kitchen_archived" : "WHERE user_id=$1"} ORDER BY created_at DESC`,
    kitchen ? [] : [s.user?.id || ""],
  );
  return r.rows as Order[];
}
export async function kitchenData(s: Session) {
  if (s.user?.role !== "KITCHEN")
    throw new AppError("Bạn không có quyền truy cập khu bếp.", 403);
  const [
    c,
    stock,
    orders,
    shifts,
    menus,
    imports,
    weeklyStock,
    inventoryEvents,
    stockOperations,
  ] = await Promise.all([
    catalog(pool, true),
    inventorySnapshot(),
    getOrders(s, true),
    pool.query(
      "SELECT * FROM delivery_shifts WHERE day>=$1 ORDER BY day,shift",
      [today()],
    ),
    pool.query(
      "SELECT c.*,(SELECT COALESCE(jsonb_agg(md.day),'[]') FROM kitchen_menu_days md WHERE md.cycle_id=c.id) AS published_days FROM kitchen_menu_cycles c WHERE status!='ARCHIVED' AND data->>'version'='2' ORDER BY created_at DESC LIMIT 10",
    ),
    pool.query(
      "SELECT id,filename,week_start,created_at,jsonb_array_length(rows) AS count FROM stock_imports ORDER BY created_at DESC LIMIT 8",
    ),
    Promise.all(
      Array.from({ length: 9 }, (_, i) =>
        menuStock(pool, addDays(weekStart(today()), i * 7)),
      ),
    ).then((rows) => rows.flat()),
    pool.query(
      "SELECT e.*,u.name AS actor_name FROM inventory_events e JOIN users u ON u.id=e.actor ORDER BY created_at DESC LIMIT 20",
    ),
    Promise.all([
      kitchenPermissions(pool, s),
      stockShortages(pool),
      pool.query(
        "SELECT r.*,u.name actor_name,COALESCE((SELECT jsonb_agg(to_jsonb(l)||jsonb_build_object('name',i.name,'unit',i.unit)) FROM inventory_receipt_lines l JOIN ingredients i ON i.id=l.ingredient_id WHERE l.receipt_id=r.id),'[]') lines FROM inventory_receipts r LEFT JOIN users u ON u.id=r.actor ORDER BY r.created_at DESC LIMIT 80",
      ),
      pool.query(
        "SELECT m.*,i.name,i.unit,u.name actor_name FROM inventory_movements m JOIN ingredients i ON i.id=m.ingredient_id JOIN users u ON u.id=m.actor ORDER BY m.created_at DESC LIMIT 400",
      ),
      pool.query(
        "SELECT * FROM kitchen_day_closures ORDER BY day DESC LIMIT 30",
      ),
      pool.query("SELECT ingredient_id,cost_per_unit,sale_price_per_unit FROM ingredient_prices"),
    ]),
  ]);
  return {
    ...c,
    curation: await curationData(pool),
    permissions: stockOperations[0],
    inventoryShortages: stockOperations[1],
    inventoryReceipts: stockOperations[2].rows,
    inventoryMovements: stockOperations[3].rows,
    inventoryClosures: stockOperations[4].rows,
    ingredientPrices: stockOperations[5].rows,
    inventory: stock.rows,
    inventoryRevision: stock.revision,
    inventoryDays: stock.days,
    stock: [],
    inventoryAllocations: stock.allocations,
    inventoryEvents: inventoryEvents.rows,
    orders,
    shifts: shifts.rows,
    slotStates: await getDeliverySlotStates(
      pool,
      [
        ...new Set([
          ...Array.from({ length: 14 }, (_, i) => addDays(today(), i)),
          ...orders.flatMap((o) => o.deliveries.map((d) => d.day)),
        ]),
      ],
    ),
    menus: menus.rows,
    imports: imports.rows,
    weeklyStock,
    menuMeals: await menuMeals(pool),
    menuOffers: await offeredRecipes(pool, true),
    kitchenKits: (
      await pool.query(
        "SELECT k.* FROM kitchen_kits k JOIN orders o ON o.id=k.order_id WHERE NOT o.kitchen_archived ORDER BY k.created_at",
      )
    ).rows,
    kitchenIssues: (
      await pool.query(
        "SELECT i.* FROM kitchen_order_issues i JOIN orders o ON o.id=i.order_id WHERE NOT o.kitchen_archived AND i.status='OPEN' ORDER BY i.created_at",
      )
    ).rows,
  };
}
