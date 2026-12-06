import {
  DELIVERY_FEE_PER_LEG,
  addressFingerprint,
  defaultWindowForMeal,
  defaultWindowForShift,
  findWindowSpec,
  groupDeliveryLegs,
  resolveWindow,
} from "./delivery-config";
import type {
  Recipe,
  Ingredient,
  Meal,
  Profile,
  DraftData,
  PlanPreferences,
  Part,
} from "./types";
import { recipePrice } from "./recipe-pricing";
import { findSeasoningIngredient, quantizeIngredient } from "./recipe-components";

const plannerTextCache = new Map<string, string>();
export function normalizePlannerText(value: string) {
  const cached = plannerTextCache.get(value);
  if (cached !== undefined) return cached;
  const normalized = value
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (plannerTextCache.size >= 2048) plannerTextCache.clear();
  plannerTextCache.set(value, normalized);
  return normalized;
}

const plannerWordsCache = new Map<string, string>();
function plannerWords(value: string) {
  const cached = plannerWordsCache.get(value);
  if (cached !== undefined) return cached;
  const normalized = value.toLocaleLowerCase("vi").normalize("NFC")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (plannerWordsCache.size >= 2048) plannerWordsCache.clear();
  plannerWordsCache.set(value, normalized);
  return normalized;
}
function includesPlannerTerm(text: string, term: string) {
  const key = plannerWords(term);
  if (!key) return false;
  const source =
    key === normalizePlannerText(key)
      ? normalizePlannerText(text)
      : plannerWords(text);
  return ` ${source} `.includes(` ${key} `);
}

const allergyGroups: Record<string, { classes?: string[]; names?: string[] }> =
  {
    "hai san": {
      classes: ["FISH", "SEAFOOD"],
      names: [
        "cá",
        "tôm",
        "cua",
        "ghẹ",
        "mực",
        "ốc",
        "sò",
        "nghêu",
        "hàu",
        "bạch tuộc",
        "nhuyễn thể",
        "giáp xác",
      ],
    },
    "cac loai hat": {
      names: [
        "đậu phộng",
        "lạc",
        "hạt điều",
        "hạnh nhân",
        "óc chó",
        "hạt dẻ",
        "mắc ca",
        "hạt phỉ",
        "hạt hồ trăn",
      ],
    },
    sua: { classes: ["DAIRY"], names: ["bơ sữa", "phô mai", "whey"] },
    trung: { classes: ["EGG"] },
    gluten: {
      names: ["lúa mì", "bột mì", "lúa mạch", "wheat", "barley", "rye"],
    },
    "dau nanh": {
      names: ["đậu tương", "đậu hũ", "đậu phụ", "xì dầu", "nước tương", "soy"],
    },
  };

function matchesRestriction(text: string, term: string, dietaryClass?: string) {
  const group = allergyGroups[normalizePlannerText(term)];
  return (
    includesPlannerTerm(text, term) ||
    !!group?.names?.some((name) => includesPlannerTerm(text, name)) ||
    !!(dietaryClass && group?.classes?.includes(dietaryClass))
  );
}

const dislikeAliases: Record<string, string[]> = {
  "ot cay": ["ớt tươi", "ớt hiểm", "ớt sừng", "bột ớt", "tương ớt", "sa tế"],
  "muop dang": ["khổ qua"],
  "ngo ri": ["rau mùi"],
  "noi tang": ["gan", "lòng", "tim", "cật", "dạ dày", "phèo"],
};
function matchesDislike(text: string, term: string) {
  return includesPlannerTerm(text, term) ||
    !!dislikeAliases[normalizePlannerText(term)]?.some((alias) => includesPlannerTerm(text, alias));
}

const ketoStarches =
  /\b(com|gao|bun|pho|mi|mien|bot|banh|duong|mat ong|yen mach|ngo|bap|khoai|lua mi)\b/;
export function recipeMatches(
  r: Recipe,
  p: PlanPreferences,
  ingredients: Ingredient[],
) {
  if (!Number.isFinite(r.data.minutes) || r.data.minutes < 1 || r.data.minutes > p.minutes)
    return false;
  if (p.cookingSkill === "BEGINNER" && r.data.difficulty !== "EASY")
    return false;
  if (p.cookingSkill === "BASIC" && r.data.difficulty === "ADVANCED")
    return false;
  const recipeText = [r.name, ...r.data.tags].join(" ");
  if (p.dislikes.some((x) => matchesDislike(recipeText, x))) return false;
  const seasonings = r.data.seasonings ?? [];
  if (
    seasonings.some(
      (s) =>
        p.avoid.some((x) => matchesRestriction(s.name, x)) ||
        p.dislikes.some((x) => matchesDislike(s.name, x)) ||
        (p.diet === "KETO" && ketoStarches.test(normalizePlannerText(s.name))),
    )
  )
    return false;
  const diet = p.diet || "TRADITIONAL";
  const allowed =
    diet === "VEGAN"
      ? ["PLANT"]
      : diet === "VEGETARIAN"
        ? ["PLANT", "EGG", "DAIRY"]
        : ["PLANT", "FISH", "SEAFOOD", "EGG", "DAIRY"];
  const seasoningIngredients = seasonings.map((seasoning) => findSeasoningIngredient(seasoning, ingredients));
  if (seasoningIngredients.some((ingredient) => !ingredient)) return false;
  const componentIds = new Set([
    ...r.data.parts.map((part) => part.ingredientId),
    ...seasoningIngredients.map((ingredient) => ingredient!.id),
  ]);
  return [...componentIds].every((id) => {
    const i = ingredients.find((i) => i.id === id);
    const paleoExcluded = /gạo|bún|mì|đậu|sữa|lúa|ngô|bắp|yến mạch/i.test(
      [i?.name, ...(i?.constituents || [])].join(" "),
    );
    const ingredientText = [
      i?.name,
      i?.category,
      ...(i?.constituents || []),
    ].join(" ");
    const dietAllowed =
      diet === "TRADITIONAL" ||
      (diet === "KETO"
        ? !!i?.dietary_class &&
          i.dietary_class !== "UNKNOWN" &&
          !ketoStarches.test(normalizePlannerText(ingredientText))
        : diet === "PALEO"
          ? !!i?.dietary_class &&
            i.dietary_class !== "DAIRY" &&
            i.dietary_class !== "UNKNOWN" &&
            !paleoExcluded
          : diet === "MEDITERRANEAN"
            ? !!i?.dietary_class &&
              i.dietary_class !== "UNKNOWN" &&
              (i.dietary_class !== "MEAT" || i.id === "chicken")
            : allowed.includes(i?.dietary_class || "UNKNOWN"));
    return (
      i &&
      i.data_status === "KNOWN" &&
      dietAllowed &&
      !p.dislikes.some((a) => matchesDislike(ingredientText, a)) &&
      !p.avoid.some((a) =>
        matchesRestriction(
          [ingredientText, ...i.allergens].join(" "),
          a,
          i.dietary_class,
        ),
      )
    );
  });
}
export const currency = (n: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(
    n,
  );
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
});
const dayLabelFormatter = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh", weekday: "long", day: "2-digit", month: "2-digit",
});
export function today() {
  return dayFormatter.format(new Date());
}
export function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function weekStart(day: string) {
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  return addDays(day, -(weekday === 0 ? 6 : weekday - 1));
}
export function dateLabel(day: string) {
  return dayLabelFormatter.format(new Date(`${day}T12:00:00Z`));
}
export const shiftLabel = (s: string) => (s === "LUNCH" ? "Ca trưa" : "Ca tối");
export const mealLabel = (s: string) =>
  s === "LUNCH" ? "Bữa trưa" : "Bữa tối";
export const statusLabels: Record<string, string> = {
  CANCELLED: "Đã hủy",
  CONFIRMED: "Đã xác nhận",
  PREPARING: "Đang chuẩn bị",
  PACKED: "Đã đóng gói",
  HANDED_OFF: "Đã bàn giao",
  DELIVERED: "Đã giao",
};
export function tdee(
  p: Pick<Profile, "age" | "sex" | "weight" | "height" | "activity" | "goal">,
) {
  return energyEstimate(p).goalCalories;
}
export function energyEstimate(
  p: Pick<Profile, "age" | "sex" | "weight" | "height" | "activity" | "goal">,
) {
  const bmr =
    10 * p.weight +
    6.25 * p.height -
    5 * p.age +
    (p.sex === "male" ? 5 : p.sex === "female" ? -161 : (5 - 161) / 2);
  const expenditure = bmr * p.activity;
  return {
    bmr: Math.round(bmr),
    tdee: Math.round(expenditure),
    goalCalories: Math.round(
      expenditure * (p.goal === "lose" ? 0.9 : p.goal === "gain" ? 1.1 : 1),
    ),
  };
}
export function calculateMeal(
  recipe: Recipe,
  ingredients: Ingredient[],
  servings: number,
  slot: { day: string; meal: "LUNCH" | "DINNER" },
  target?: number,
): Meal {
  const parts: Part[] = recipe.data.parts.map((p) => {
    const i = ingredients.find((i) => i.id === p.ingredientId);
    if (!i) throw new Error("Thiếu dữ liệu nguyên liệu");
    return {
      ...i,
      kcal_100: Number(i.kcal_100),
      step: Number(i.step),
      quantity: p.quantity,
      prep: p.prep,
      packet: p.packet,
    };
  });
  let factor = 1;
  const computedBaseKcal = parts.reduce(
    (n, p) =>
      n +
      (p.quantity *
        (p.unit !== "g" && p.unit !== "ml" ? Number(p.pack_size || 1) : 1) *
        p.kcal_100) /
        100,
    0,
  );
  const benchmarkKcal =
    recipe.data.baseKcal && recipe.data.baseKcal > 0
      ? recipe.data.baseKcal
      : computedBaseKcal;
  if (target) {
    if (recipe.data.scaleMode === "PROPORTIONAL" && benchmarkKcal > 0) {
      factor = Math.max(0.45, Math.min(2.8, target / benchmarkKcal));
      for (const p of parts) {
        const ref = recipe.data.parts.find((x) => x.ingredientId === p.id);
        const scaled = p.quantity * factor;
        p.quantity =
          ref && ref.max > ref.min
            ? Math.min(ref.max, Math.max(ref.min, scaled))
            : scaled;
      }
    } else {
      const rice = parts.find((p) => p.id === "rice");
      const ref = recipe.data.parts.find((p) => p.ingredientId === "rice");
      if (rice && ref) {
        const rest = parts
          .filter((p) => p.id !== "rice")
          .reduce(
            (n, p) =>
              n +
              (p.quantity *
                (p.unit !== "g" && p.unit !== "ml"
                  ? Number(p.pack_size || 1)
                  : 1) *
                p.kcal_100) /
                100,
            0,
          );
        rice.quantity = Math.min(
          ref.max,
          Math.max(ref.min, ((target - rest) * 100) / rice.kcal_100),
        );
      }
    }
  }
  for (const p of parts) {
    const raw = p.quantity * servings;
    const measured = quantizeIngredient(p, raw);
    if ("displayUnit" in measured) {
      Object.assign(p, measured);
      continue;
    }
    const rounded = Math.round(raw / p.step) * p.step;
    const safe = raw > 0 && rounded <= 0 ? p.step : rounded;
    p.quantity = safe > 0 ? Math.max(1, Math.round(safe)) : 0;
  }
  const scaledSeasonings = recipe.data.seasonings?.map((s) => ({
    ...s,
    quantity: Math.round(s.quantity * factor * servings * 10) / 10,
    allergens: findSeasoningIngredient(s, ingredients)?.allergens,
  }));
  const weight = parts.reduce(
    (n, p) =>
      n +
      (p.unit === "g"
        ? p.quantity
        : p.unit !== "ml" && p.pack_unit === "g"
          ? p.quantity * Number(p.pack_size || 0)
          : 0),
    0,
  );
  const partsKcal = Math.round(
    parts.reduce(
      (n, p) =>
        n +
        (p.quantity *
          (p.unit !== "g" && p.unit !== "ml" ? Number(p.pack_size || 1) : 1) *
          p.kcal_100) /
          100,
      0,
    ) / servings,
  );
  return {
    id: `${slot.day}-${slot.meal}`,
    menuOrigin: recipe.data.menuOrigin,
    menuState: recipe.data.menuState,
    orderable: recipe.data.menuState === "OPEN",
    ...(recipe.data.menuSlot
      ? {
          stockWeek: weekStart(recipe.data.menuSlot.day),
          stockDay: recipe.data.menuSlot.day,
        }
      : {}),
    recipeId: recipe.id,
    name: recipe.name,
    image: recipe.data.image,
    minutes: recipe.data.minutes,
    price: recipePrice(recipe, servings),
    directSale: !!recipe.data.directSale,
    kcal:
      recipe.data.scaleMode === "PROPORTIONAL" &&
      recipe.data.baseKcal &&
      recipe.data.baseKcal > 0
        ? Math.round(recipe.data.baseKcal * factor)
        : partsKcal,
    totalWeight: weight,
    servings,
    day: slot.day,
    meal: slot.meal,
    deliveryDay: slot.day,
    shift: slot.meal === "LUNCH" ? "LUNCH" : "EVENING",
    deliveryWindow: defaultWindowForMeal(slot.meal),
    parts,
    ...(scaledSeasonings?.length ? { seasonings: scaledSeasonings } : {}),
    steps: recipe.data.steps,
    tools: recipe.data.tools,
    version: recipe.version,
  };
}

export function scaleRecipeForCalories(
  recipe: Recipe,
  ingredients: Ingredient[],
  targetKcal: number,
  servings = 1,
) {
  const safeServings = Math.max(1, Math.min(500, Math.round(servings)));
  const safeTarget = Math.max(200, Math.min(2500, Math.round(targetKcal)));
  const meal = calculateMeal(
    {
      ...recipe,
      data: {
        ...recipe.data,
        scaleMode: recipe.data.scaleMode ?? "PROPORTIONAL",
      },
    },
    ingredients,
    safeServings,
    { day: today(), meal: "LUNCH" },
    safeTarget,
  );
  const baseKcal =
    recipe.data.baseKcal && recipe.data.baseKcal > 0
      ? recipe.data.baseKcal
      : meal.kcal;
  const factor =
    baseKcal > 0 ? Math.round((safeTarget / baseKcal) * 100) / 100 : 1;
  return {
    recipeId: recipe.id,
    name: recipe.name,
    baseKcal,
    targetKcal: safeTarget,
    actualKcal: meal.kcal,
    factor,
    servings: safeServings,
    minutes: recipe.data.minutes,
    scheduledSlot: recipe.data.scheduledSlot,
    chefTips: recipe.data.chefTips ?? [],
    parts: meal.parts.map((p) => ({
      ingredientId: p.id,
      name: p.name,
      quantity: p.quantity,
      unit: p.unit,
      prep: p.prep,
    })),
    seasonings: meal.seasonings ?? [],
    steps: meal.steps,
  };
}
export function demands(meals: Meal[]) {
  const map = new Map<
    string,
    { day: string; ingredientId: string; quantity: number; names: string[] }
  >();
  for (const m of meals)
    for (const p of m.parts) {
      const key = `${m.deliveryDay}|${p.id}`;
      const d = map.get(key) || {
        day: m.deliveryDay,
        ingredientId: p.id,
        quantity: 0,
        names: [],
      };
      d.quantity += p.quantity;
      if (!d.names.includes(m.name)) d.names.push(m.name);
      map.set(key, d);
    }
  return [...map.values()].sort((a, b) =>
    `${a.day}${a.ingredientId}`.localeCompare(`${b.day}${b.ingredientId}`),
  );
}
export function totals(data: DraftData) {
  for (const m of data.meals) {
    m.appliedWeek = weekStart(m.day);
    const existing = findWindowSpec(m.deliveryWindow);
    const spec =
      existing && existing.shift === m.shift
        ? existing
        : resolveWindow(defaultWindowForShift(m.shift), m.shift);
    m.deliveryWindow = spec.id;
    m.shift = spec.shift;
  }
  const feePerLeg =
    data.deliverySpeed === "PRIORITY"
      ? 25000
      : data.deliverySpeed === "SAVER"
        ? 10000
        : DELIVERY_FEE_PER_LEG;
  data.subtotal = data.meals.reduce((n, m) => n + m.price, 0);
  data.shipping =
    groupDeliveryLegs(data.meals, data.defaultAddress).length * feePerLeg;
  const bundleDisc = Math.max(
    0,
    Math.min(data.subtotal, data.bundleDiscount ?? 0),
  );
  const rawPromo = data.promoDiscount ?? 0;
  const maxPromo =
    data.promoCode === "FREESHIP15" || data.promoCode === "FREESHIP"
      ? data.shipping
      : Math.max(0, data.subtotal - bundleDisc);
  const promoDisc = Math.max(0, Math.min(maxPromo, rawPromo));
  const totalDiscount = bundleDisc + promoDisc;
  if (totalDiscount > 0) data.discount = totalDiscount;
  else delete data.discount;
  data.total = Math.max(0, data.subtotal + data.shipping - totalDiscount);
  return data;
}
export function sameQuote(a: DraftData, b: DraftData) {
  return (
    JSON.stringify(
      a.meals.map((m) => [
        m.recipeId,
        m.price,
        ...(a.weeklyPlan ? [m.kcal] : []),
        m.parts.map((p) => [p.id, p.quantity]),
        m.version,
        m.deliveryDay,
        m.shift,
        resolveWindow(m.deliveryWindow, m.shift).id,
        addressFingerprint(m.deliveryAddress ?? a.defaultAddress),
      ]),
    ) ===
      JSON.stringify(
        b.meals.map((m) => [
          m.recipeId,
          m.price,
          ...(b.weeklyPlan ? [m.kcal] : []),
          m.parts.map((p) => [p.id, p.quantity]),
          m.version,
          m.deliveryDay,
          m.shift,
          resolveWindow(m.deliveryWindow, m.shift).id,
          addressFingerprint(m.deliveryAddress ?? b.defaultAddress),
        ]),
      ) &&
    a.shipping === b.shipping &&
    a.total === b.total
  );
}
