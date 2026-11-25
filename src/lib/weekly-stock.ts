import type { DB } from "./db";
import type { Meal } from "./types";
import { demands, weekStart } from "./domain";
import type { WeeklyStock } from "./weekly-menu";
export async function weeklyStockForMeals(db: DB, meals: Meal[], lock = false) {
  const weeks = [...new Set(meals.map((m) => weekStart(m.deliveryDay)))].sort();
  return (
    await db.query(
      `SELECT * FROM weekly_ingredient_stock WHERE week_start=ANY($1::text[]) ORDER BY week_start,ingredient_id ${lock ? "FOR UPDATE" : ""}`,
      [weeks],
    )
  ).rows as WeeklyStock[];
}
export function weeklyDemandTotals(meals: Meal[]) {
  const result = new Map<
    string,
    { week: string; ingredientId: string; quantity: number; names: string[] }
  >();
  for (const d of demands(meals)) {
    const week = weekStart(d.day),
      key = week + "|" + d.ingredientId,
      old = result.get(key);
    result.set(key, {
      week,
      ingredientId: d.ingredientId,
      quantity: d.quantity + (old?.quantity ?? 0),
      names: [...new Set([...(old?.names ?? []), ...d.names])],
    });
  }
  return [...result.values()].sort((a, b) =>
    (a.week + a.ingredientId).localeCompare(b.week + b.ingredientId),
  );
}
