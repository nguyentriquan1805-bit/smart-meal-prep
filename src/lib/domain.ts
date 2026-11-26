import type {
  Recipe,
  Ingredient,
  Meal,
  Profile,
  DraftData,
  PlanPreferences,
} from "./types";
export function recipeMatches(
  r: Recipe,
  p: PlanPreferences,
  ingredients: Ingredient[],
) {
  if (r.data.minutes > p.minutes) return false;
  if (p.cookingSkill === "BEGINNER" && r.data.difficulty !== "EASY")
    return false;
  if (p.cookingSkill === "BASIC" && r.data.difficulty === "ADVANCED")
    return false;
  if (
    p.dislikes.some((x) =>
      (r.name + " " + r.data.tags.join(" "))
        .toLowerCase()
        .includes(x.toLowerCase()),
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
  return r.data.parts.every((part) => {
    const i = ingredients.find((i) => i.id === part.ingredientId);
    const paleoExcluded = /gạo|bún|mì|đậu|sữa|lúa|ngô|bắp|yến mạch/i.test(
      [i?.name, ...(i?.constituents || [])].join(" "),
    );
    const dietAllowed =
      diet === "TRADITIONAL" ||
      (diet === "PALEO"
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
      !p.avoid.some((a) =>
        [i.name, ...i.allergens, ...i.constituents].some((v) =>
          v.toLowerCase().includes(a.toLowerCase()),
        ),
      )
    );
  });
}
export const currency = (n: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(
    n,
  );
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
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
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${day}T12:00:00Z`));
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
    10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === "male" ? 5 : -161);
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
  const parts = recipe.data.parts.map((p) => {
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
  if (target) {
    const rice = parts.find((p) => p.id === "rice");
    const ref = recipe.data.parts.find((p) => p.ingredientId === "rice");
    if (rice && ref) {
      const rest = parts
        .filter((p) => p.id !== "rice")
        .reduce(
          (n, p) =>
            n +
            (p.quantity *
              (p.unit === "gói" ? Number(p.pack_size) : 1) *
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
  for (const p of parts)
    p.quantity = Math.round((p.quantity * servings) / p.step) * p.step;
  const weight = parts.reduce(
    (n, p) =>
      n +
      (p.unit === "g"
        ? p.quantity
        : p.unit === "gói" && p.pack_unit === "g"
          ? p.quantity * Number(p.pack_size)
          : 0),
    0,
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
    price: recipe.data.price * servings,
    kcal: Math.round(
      parts.reduce(
        (n, p) =>
          n +
          (p.quantity *
            (p.unit === "gói" ? Number(p.pack_size) : 1) *
            p.kcal_100) /
            100,
        0,
      ) / servings,
    ),
    totalWeight: weight,
    servings,
    day: slot.day,
    meal: slot.meal,
    deliveryDay: slot.day,
    shift: slot.meal === "LUNCH" ? "LUNCH" : "EVENING",
    parts,
    steps: recipe.data.steps,
    tools: recipe.data.tools,
    version: recipe.version,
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
  data.subtotal = data.meals.reduce((n, m) => n + m.price, 0);
  data.shipping =
    new Set(data.meals.map((m) => `${m.deliveryDay}|${m.shift}`)).size * 15000;
  data.total = data.subtotal + data.shipping;
  return data;
}
export function sameQuote(a: DraftData, b: DraftData) {
  return (
    JSON.stringify(
      a.meals.map((m) => [
        m.recipeId,
        m.price,
        m.parts.map((p) => [p.id, p.quantity]),
        m.version,
        m.deliveryDay,
        m.shift,
      ]),
    ) ===
      JSON.stringify(
        b.meals.map((m) => [
          m.recipeId,
          m.price,
          m.parts.map((p) => [p.id, p.quantity]),
          m.version,
          m.deliveryDay,
          m.shift,
        ]),
      ) && a.total === b.total
  );
}
