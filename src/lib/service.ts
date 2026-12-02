import { curationData, reviewedWeekMenu } from "./curation-service";
import { recipePrice } from "./recipe-pricing";
import { cartItemsSchema } from "./shopping-cart";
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
  totals,
  tdee,
  sameQuote,
  dateLabel,
  recipeMatches,
  weekStart,
} from "./domain";
import {
  inventoryFailures,
  lockInventory,
  reserveInventory,
  inventorySnapshot,
  menuStock,
} from "./inventory";
import { menuCandidatesForSlot } from "./weekly-menu";
import { sourceIngredientIssues } from "./ingredient-match";
import { callAI, validSelections, planOutputSchema } from "./ai";
import { mealEnergyShare, quizPlanNotes } from "./quiz";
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
export async function availability(db: DB, meals: Meal[], lock = false) {
  if (lock) await lockInventory(db);
  const offers = await offeredRecipes(db);
  const limited = meals.filter(
    (meal) =>
      !offers.some(
        (recipe) =>
          recipe.id === meal.recipeId &&
          recipe.version === meal.version &&
          recipe.data.menuSlot?.day === meal.day &&
          recipe.data.menuSlot?.meal === meal.meal &&
          recipe.data.directSale,
      ),
  );
  const failures = [
    ...(limited.length ? await inventoryFailures(db, limited) : []),
    ...(limited.length ? await serviceFailures(db, limited, lock) : []),
  ];
  for (const meal of meals)
    if (
      !offers.some(
        (r) =>
          r.id === meal.recipeId &&
          r.version === meal.version &&
          r.data.menuSlot?.day === meal.day &&
          r.data.menuSlot?.meal === meal.meal,
      )
    )
      failures.push(
        meal.name + ": bữa chưa mở bán hoặc phiên bản món đã thay đổi.",
      );
  for (const meal of limited) {
    const scheduled = meal.stockDay;
    if (scheduled && scheduled !== meal.deliveryDay)
      failures.push(
        `${meal.name}: món chỉ dùng nguyên liệu của ngày ${scheduled}.`,
      );
  }
  for (const key of [
    ...new Set(limited.map((m) => m.deliveryDay + "|" + m.shift)),
  ].sort()) {
    const [day, shift] = key.split("|");
    const r = await db.query(
      `SELECT * FROM delivery_shifts WHERE day=$1 AND shift=$2 ${lock ? "FOR UPDATE" : ""}`,
      [day, shift],
    );
    if (day < today() || !r.rowCount || r.rows[0].booked >= r.rows[0].capacity)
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
    const meal = calculateMeal(r, c.ingredients, input.servings, {
      day,
      meal: k.data.schedule?.[i]?.meal ?? "DINNER",
    });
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
): Promise<DraftData> {
  const items = cartItemsSchema.parse(input);
  const c = await catalog(db, false, lock);
  const meals: Meal[] = [];
  for (const item of items) {
    const recipe = c.recipes.find(
      (recipe) =>
        recipe.id === item.recipeId && recipe.data.menuState === "OPEN",
    );
    if (!recipe?.data.menuSlot)
      throw new AppError(
        "Một món trong giỏ đã ngừng bán. Quay lại giỏ để xóa hoặc chọn món khác.",
        409,
      );
    for (let offset = 0; offset < item.quantity; offset += 2) {
      const servings = Math.min(2, item.quantity - offset);
      const meal = calculateMeal(
        recipe,
        c.ingredients,
        servings,
        recipe.data.menuSlot,
      );
      meal.id = `${meal.id}-${recipe.id}-${offset}`;
      meals.push(meal);
    }
  }
  return totals({
    source: "STANDARD",
    title: "Các món đã chọn",
    cartItems: items,
    servings: 1,
    meals,
    subtotal: 0,
    shipping: 0,
    total: 0,
  });
}
export async function publicCatalog(db: DB = pool) {
  const c = await catalog(db);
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
                const failures = k.data.directSale
                  ? []
                  : await availability(db, meals);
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
  const [planning, curated, previews] = await Promise.all([
    offeredRecipes(db, true),
    curationData(db, true),
    reviewedWeekMenu(db),
  ]);
  const offerKey = (recipe: Recipe) =>
    `${recipe.data.sourceRecipeId ?? recipe.id}|${recipe.data.menuSlot?.day}|${recipe.data.menuSlot?.meal}`;
  const menuRecipes = [...c.recipes];
  for (const recipe of previews) {
    if (
      !menuRecipes.some((offer) => offerKey(offer) === offerKey(recipe)) &&
      sourceIngredientIssues(recipe, c.ingredients).length === 0 &&
      recipe.data.parts.every((part) =>
        c.ingredients.some((ingredient) => ingredient.id === part.ingredientId),
      )
    )
      menuRecipes.push(recipe);
  }
  return {
    catalogDay: today(),
    recipes: c.recipes,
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
  const failures = await availability(pool, data.meals);
  if (failures.length)
    throw new AppError(failures.join(" "), 409, { failures });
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
  if (data.cartItems) {
    fresh = await cartQuote(data.cartItems, db, lock);
    fresh.meals = fresh.meals.map((meal) => {
      const previous = data.meals.find((item) => item.id === meal.id);
      return previous
        ? { ...meal, deliveryDay: previous.deliveryDay, shift: previous.shift }
        : meal;
    });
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
    fresh.meals = fresh.meals.map((m, i) => ({
      ...m,
      deliveryDay: data.meals[i].deliveryDay,
      shift: data.meals[i].shift,
    }));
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
        ...meal,
        deliveryDay: m.deliveryDay,
        shift: m.shift,
        reason: m.reason,
      };
    });
    fresh = totals({ ...data, meals });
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
  await db.query(
    "INSERT INTO plans(id,session_hash,user_id,data) VALUES($1,$2,$3,$4)",
    [id, s.hash, s.user?.id || null, data],
  );
  if (saveProfile && s.user)
    await db.query(
      "INSERT INTO saved_profiles VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET data=$2",
      [s.user.id, { ...data.preferences, slots: [] }],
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
export async function confirmOrder(s: Session, id: string, address: unknown) {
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
    await lockInventory(db);
    const fresh = await refreshQuote(data, db, true);
    const failures = await availability(db, fresh.meals, true);
    if (failures.length)
      throw new AppError(failures.join(" "), 409, { failures });
    if (!sameQuote(data, fresh))
      throw new AppError(
        "Giá hoặc định lượng đã thay đổi. Vui lòng kiểm tra và chấp nhận báo giá mới trước khi xác nhận.",
        409,
        { quote: fresh, changed: true },
      );
    const orderId = `MP-${randomUUID().slice(0, 8).toUpperCase()}`;
    const snapshot = { ...fresh };
    delete snapshot.profile;
    delete snapshot.preferences;
    await db.query(
      "INSERT INTO orders(id,user_id,draft_id,source,address,total,shipping,snapshot) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        orderId,
        s.user!.id,
        id,
        fresh.source,
        address,
        fresh.total,
        fresh.shipping,
        snapshot,
      ],
    );
    await ensureDirectDeliverySlots(
      db,
      fresh.meals
        .filter((meal) => meal.directSale)
        .map((meal) => ({ day: meal.deliveryDay, shift: meal.shift })),
    );
    await reserveInventory(db, orderId, fresh.meals);
    await adjustServiceCapacity(db, fresh.meals, 1);
    for (const key of [
      ...new Set(fresh.meals.map((m) => `${m.deliveryDay}|${m.shift}`)),
    ]) {
      const [day, shift] = key.split("|");
      await db.query(
        "INSERT INTO deliveries(id,order_id,day,shift) VALUES($1,$2,$3,$4)",
        [randomUUID(), orderId, day, shift],
      );
    }
    await createKitchenKits(db, orderId, fresh, address);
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
    `SELECT o.*,COALESCE((SELECT jsonb_agg(d ORDER BY d.day,CASE WHEN d.shift='LUNCH' THEN 0 ELSE 1 END) FROM deliveries d WHERE d.order_id=o.id),'[]') AS deliveries FROM orders o ${kitchen ? "WHERE NOT kitchen_archived" : "WHERE user_id=$1"} ORDER BY created_at DESC`,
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
    inventory: stock.rows,
    inventoryRevision: stock.revision,
    inventoryDays: stock.days,
    stock: [],
    inventoryAllocations: stock.allocations,
    inventoryEvents: inventoryEvents.rows,
    orders,
    shifts: shifts.rows,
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
