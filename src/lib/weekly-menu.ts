import { z } from "zod";
import { addDays, calculateMeal, recipeMatches } from "./domain";
import type { Ingredient, Recipe } from "./types";
import type { MenuEntry } from "./kitchen-menu";
import { sourceIngredientIssues } from "./ingredient-match";

export type WeeklyStock = {
  day?: string;
  inventory_mode?: "DAILY" | "PANTRY";
  week_start: string;
  ingredient_id: string;
  name?: string;
  unit?: string;
  expected: string;
  actual: string | null;
  reserved: string;
};
export const kitchenConstraintsSchema = z
  .object({
    maxMinutes: z.number().int().min(5).max(120).default(45),
    maxPrice: z.number().int().min(10000).max(1000000).default(100000),
    kcalMin: z.number().min(0).max(2000).default(0),
    kcalMax: z.number().min(100).max(3000).default(1500),
    avoid: z.array(z.string().min(1).max(40)).max(20).default([]),
    diet: z
      .enum([
        "TRADITIONAL",
        "VEGETARIAN",
        "VEGAN",
        "PESCATARIAN",
        "PALEO",
        "MEDITERRANEAN",
      ])
      .default("TRADITIONAL"),
  })
  .refine((c) => c.kcalMin <= c.kcalMax, {
    message: "Khoảng kcal không hợp lệ.",
  });
export type KitchenConstraints = z.infer<typeof kitchenConstraintsSchema>;
export const defaultKitchenConstraints: KitchenConstraints =
  kitchenConstraintsSchema.parse({});

export function validKitchenRecipe(
  r: Recipe,
  ingredients: Ingredient[],
  c: KitchenConstraints,
) {
  if (
    r.data.parts.length < 2 ||
    new Set(r.data.parts.map((p) => p.ingredientId)).size !==
      r.data.parts.length ||
    sourceIngredientIssues(r, ingredients).length > 0 ||
    r.data.steps.filter((s) => s.trim().length >= 5).length < 3 ||
    !r.data.tools.length ||
    r.data.price > c.maxPrice ||
    r.data.minutes > c.maxMinutes
  )
    return false;
  if (
    !r.data.parts.every((p) => {
      const i = ingredients.find((i) => i.id === p.ingredientId);
      return (
        i &&
        i.data_status === "KNOWN" &&
        p.quantity > 0 &&
        p.min <= p.quantity &&
        p.quantity <= p.max &&
        Math.abs(
          p.quantity / Number(i.step) - Math.round(p.quantity / Number(i.step)),
        ) < 0.001
      );
    })
  )
    return false;
  const kcal = calculateMeal(r, ingredients, 1, {
    day: "2099-01-01",
    meal: "LUNCH",
  }).kcal;
  return (
    kcal >= c.kcalMin &&
    kcal <= c.kcalMax &&
    recipeMatches(
      r,
      {
        servings: 1,
        likes: [],
        dislikes: [],
        avoid: c.avoid,
        minutes: c.maxMinutes,
        budget: c.maxPrice,
        diet: c.diet,
      },
      ingredients,
    )
  );
}
export function weeklyCapacity(
  stock: WeeklyStock[],
  week: string,
  day?: string,
) {
  const result = new Map<string, number>();
  for (const s of stock.filter(
    (s) => s.week_start === week && (!day || !s.day || s.day === day),
  ))
    result.set(
      s.ingredient_id,
      Math.max(
        result.get(s.ingredient_id) ?? 0,
        Number(s.actual ?? s.expected) - Number(s.reserved),
      ),
    );
  return result;
}
function datedCapacity(stock: WeeklyStock[], week: string) {
  return new Map(
    stock
      .filter((s) => s.week_start === week)
      .map((s) => [
        s.day ? s.day + "|" + s.ingredient_id : s.ingredient_id,
        Math.max(0, Number(s.actual ?? s.expected) - Number(s.reserved)),
      ]),
  );
}
export function recipeStockIssues(
  recipe: Recipe,
  stock: WeeklyStock[],
  week: string,
  portions = 1,
  day?: string,
) {
  const capacity = weeklyCapacity(stock, week, day);
  return recipe.data.parts
    .filter(
      (p) =>
        !Number.isFinite(p.quantity) ||
        p.quantity <= 0 ||
        !capacity.has(p.ingredientId) ||
        !Number.isFinite(capacity.get(p.ingredientId)) ||
        p.quantity * portions > (capacity.get(p.ingredientId) ?? 0),
    )
    .map((p) => p.ingredientId);
}
function slotDemand(recipes: Recipe[], portions: number) {
  const demand = new Map<string, number>();
  for (const r of recipes)
    for (const p of r.data.parts)
      demand.set(
        p.ingredientId,
        Math.max(demand.get(p.ingredientId) ?? 0, p.quantity * portions),
      );
  return demand;
}
// Options are alternatives for ONE meal. Reserve the maximum per ingredient,
// not three complete meals; then carry the remaining pool through all 14 slots.
export function arrangeWeeklyMenu(
  candidates: Recipe[],
  stock: WeeklyStock[],
  week: string,
  portions: number,
  optionsPerMeal = 3,
  chefSelections: {
    day: string;
    meal: "LUNCH" | "DINNER";
    recipeId: string;
  }[] = [],
) {
  const capacity = weeklyCapacity(stock, week);
  const dated = stock.some((s) => s.day);
  const key = (id: string, day: string) => (dated ? day + "|" + id : id);
  const pantry = new Set(
    stock
      .filter((s) => s.inventory_mode === "PANTRY")
      .map((s) => s.ingredient_id),
  );
  const names = new Set<string>();
  const pool = candidates
    .filter((r) => {
      const name = r.name.trim().toLocaleLowerCase("vi");
      if (names.has(name)) return false;
      names.add(name);
      return r.data.parts.every(
        (p) => p.quantity * portions <= (capacity.get(p.ingredientId) ?? 0),
      );
    })
    .sort(
      (a, b) =>
        Number(chefSelections.some((e) => e.recipeId === b.id)) -
        Number(chefSelections.some((e) => e.recipeId === a.id)),
    )
    .slice(0, 24);
  const groups: {
    recipes: Recipe[];
    demand: Map<string, number>;
    rank: number;
  }[] = [];
  function combinations(start: number, chosen: Recipe[]) {
    if (chosen.length === optionsPerMeal) {
      const demand = slotDemand(chosen, portions);
      if ([...demand].every(([id, n]) => n <= (capacity.get(id) ?? 0)))
        groups.push({
          recipes: chosen,
          demand,
          rank: chosen.reduce((n, r) => n + pool.indexOf(r), 0),
        });
      return;
    }
    for (let index = start; index < pool.length; index++)
      combinations(index + 1, [...chosen, pool[index]]);
  }
  combinations(0, []);
  const demandKeys = [...new Set(groups.flatMap((g) => [...g.demand.keys()]))];
  const minimumTotal = Math.min(
    ...groups.map((g) => [...g.demand.values()].reduce((a, b) => a + b, 0)),
  );
  type State = {
    remaining: Map<string, number>;
    use: Map<string, number>;
    proposed: Map<string, number>;
    entries: MenuEntry[];
    score: number;
    last: string;
    protein: string;
    method: string;
  };
  let beam: State[] = [
    {
      remaining: datedCapacity(stock, week),
      use: new Map(),
      proposed: new Map(),
      entries: [],
      score: 0,
      last: "",
      protein: "",
      method: "",
    },
  ];
  for (let slot = 0; slot < 14; slot++) {
    const slotDay = addDays(week, Math.floor(slot / 2));
    const pinned = chefSelections.find(
      (e) =>
        e.day === addDays(week, Math.floor(slot / 2)) &&
        e.meal === (slot % 2 ? "DINNER" : "LUNCH"),
    )?.recipeId;
    const next: State[] = [];
    for (const state of beam) {
      const choices = groups
        .filter(
          (g) =>
            (!pinned || g.recipes.some((r) => r.id === pinned)) &&
            [...g.demand].every(
              ([id, n]) => n <= (state.remaining.get(key(id, slotDay)) ?? 0),
            ),
        )
        .map((group) => {
          const defaultScore = (r: Recipe) =>
            (state.proposed.get(r.id) ?? 0) * 150 +
            (r.id === state.last ? 200 : 0) +
            (r.data.proteinGroup && r.data.proteinGroup === state.protein
              ? 60
              : 0) +
            (r.data.cookingMethod && r.data.cookingMethod === state.method
              ? 30
              : 0) +
            pool.indexOf(r) * 0.1;
          const recipes = [...group.recipes].sort((a, b) =>
            a.id === pinned
              ? -1
              : b.id === pinned
                ? 1
                : defaultScore(a) - defaultScore(b),
          );
          const repeat = recipes.reduce(
            (n, r) => n + (state.use.get(r.id) ?? 0),
            0,
          );
          const pressure = [...group.demand].reduce(
            (n, [id, q]) =>
              n + q / Math.max(1, state.remaining.get(key(id, slotDay)) ?? 0),
            0,
          );
          return {
            group,
            recipes,
            score:
              repeat * 10 +
              defaultScore(recipes[0]) +
              group.rank * 0.1 +
              pressure * 8,
          };
        })
        .sort((a, b) => a.score - b.score)
        .slice(0, 12);
      for (const choice of choices) {
        const remaining = new Map(state.remaining),
          use = new Map(state.use),
          proposed = new Map(state.proposed);
        proposed.set(
          choice.recipes[0].id,
          (proposed.get(choice.recipes[0].id) ?? 0) + 1,
        );
        for (const [id, n] of choice.group.demand) {
          const days =
            dated && pantry.has(id)
              ? Array.from({ length: 7 - Math.floor(slot / 2) }, (_, i) =>
                  addDays(slotDay, i),
                )
              : [slotDay];
          for (const day of days)
            remaining.set(key(id, day), (remaining.get(key(id, day)) ?? 0) - n);
        }
        // Keep a necessary stock bound for all remaining meals before
        // spending stock on the diversity score of this meal.
        if (
          !dated &&
          slot < 13 &&
          demandKeys.reduce((sum, id) => sum + (remaining.get(id) ?? 0), 0) +
            1e-8 <
            minimumTotal * (13 - slot)
        )
          continue;
        const entries = [...state.entries];
        choice.recipes.forEach((r, index) => {
          use.set(r.id, (use.get(r.id) ?? 0) + 1);
          entries.push({
            day: addDays(week, Math.floor(slot / 2)),
            meal: slot % 2 ? "DINNER" : "LUNCH",
            recipeId: r.id,
            portions,
            option: index + 1,
          });
        });
        next.push({
          remaining,
          use,
          proposed,
          entries,
          score: state.score + choice.score,
          last: choice.recipes[0].id,
          protein: choice.recipes[0].data.proteinGroup ?? "",
          method: choice.recipes[0].data.cookingMethod ?? "",
        });
      }
    }
    // Retain different resource allocations, not twelve permutations of one.
    const seen = new Set<string>();
    beam = next
      .sort((a, b) => a.score - b.score)
      .filter((state) => {
        const key =
          JSON.stringify([...state.remaining].sort()) +
          "|" +
          JSON.stringify([...state.use].sort()) +
          "|" +
          JSON.stringify([...state.proposed].sort()) +
          "|" +
          state.last;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12);
    if (!beam.length)
      return {
        entries: [] as MenuEntry[],
        error: `Chưa tìm được tổ hợp đủ kho và ràng buộc cho 14 bữa (vướng ngày ${Math.floor(slot / 2) + 1}). Thử giảm số phần, bổ sung nguyên liệu hoặc kéo thêm công thức; hệ thống không tự bỏ điều kiện.`,
      };
  }
  return { entries: beam[0].entries, error: "" };
}
export function weeklyMenuQuantities(
  entries: MenuEntry[],
  recipes: Recipe[],
  stock: WeeklyStock[],
  week: string,
) {
  const remaining = datedCapacity(stock, week),
    output = [];
  const dated = stock.some((s) => s.day);
  const key = (id: string, day: string) => (dated ? day + "|" + id : id);
  const pantry = new Set(
    stock
      .filter((s) => s.inventory_mode === "PANTRY")
      .map((s) => s.ingredient_id),
  );
  const slots = [...new Set(entries.map((e) => e.day + "|" + e.meal))].sort(
    (a, b) =>
      a
        .replace("LUNCH", "0")
        .replace("DINNER", "1")
        .localeCompare(b.replace("LUNCH", "0").replace("DINNER", "1")),
  );
  for (const slot of slots) {
    const group = entries.filter((e) => e.day + "|" + e.meal === slot);
    const day = group[0].day;
    const chosen = group
      .map((e) => recipes.find((r) => r.id === e.recipeId))
      .filter((r): r is Recipe => !!r);
    const portions = group[0]?.portions ?? 1,
      demand = slotDemand(chosen, portions);
    for (const entry of group) {
      const recipe = recipes.find((r) => r.id === entry.recipeId);
      const possible = recipe?.data.parts.length
        ? Math.max(
            0,
            Math.floor(
              Math.min(
                ...recipe.data.parts.map(
                  (p) =>
                    (remaining.get(key(p.ingredientId, day)) ?? 0) / p.quantity,
                ),
              ),
            ),
          )
        : 0;
      output.push({
        ...entry,
        suggestedPortions: Math.min(entry.portions, possible),
        parts: (recipe?.data.parts ?? []).map((p) => ({
          ...p,
          required: p.quantity * entry.portions,
          shortage: Math.max(
            0,
            p.quantity * entry.portions -
              (remaining.get(key(p.ingredientId, day)) ?? 0),
          ),
        })),
      });
    }
    for (const [id, n] of demand) {
      const days =
        dated && pantry.has(id)
          ? Array.from({ length: 7 }, (_, i) => addDays(week, i)).filter(
              (d) => d >= day,
            )
          : [day];
      for (const d of days)
        remaining.set(key(id, d), (remaining.get(key(id, d)) ?? 0) - n);
    }
  }
  return output;
}
export function menuCandidatesForSlot(
  recipes: Recipe[],
  day: string,
  meal: "LUNCH" | "DINNER",
  publishedSlots: string[] = [],
) {
  const scheduled = recipes.filter(
    (r) => r.data.menuSlot?.day === day && r.data.menuSlot.meal === meal,
  );
  return scheduled.length || publishedSlots.includes(day + "-" + meal)
    ? scheduled
    : recipes.filter((r) => !r.data.menuSlot && r.data.openDays.includes(day));
}
