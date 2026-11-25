import { today } from "./domain";
export type InventoryRow = {
  actual_confirmed?: boolean;
  day: string;
  ingredient_id: string;
  planned: string;
  received: string;
  consumed: string;
  name: string;
  unit: string;
  inventory_mode: "DAILY" | "PANTRY";
};
export type Allocation = {
  day: string;
  ingredient_id: string;
  quantity: string;
  inventory_mode: "DAILY" | "PANTRY";
};
// Plans are only a drafting budget. Missing past receipts never become pantry stock.
export function inventoryBudget(
  rows: InventoryRow[],
  allocations: Allocation[],
  day: string,
  forecast = false,
) {
  const out = new Map<string, number>();
  for (const row of rows) {
    if (row.inventory_mode === "DAILY" ? row.day !== day : row.day > day)
      continue;
    const actual = Number(row.received) - Number(row.consumed);
    const pending =
      forecast &&
      !row.actual_confirmed &&
      (row.inventory_mode === "DAILY" || row.day >= today())
        ? Math.max(0, Number(row.planned) - Number(row.received))
        : 0;
    out.set(
      row.ingredient_id,
      (out.get(row.ingredient_id) ?? 0) + actual + pending,
    );
  }
  for (const a of allocations)
    if (a.inventory_mode === "PANTRY" || a.day === day)
      out.set(
        a.ingredient_id,
        (out.get(a.ingredient_id) ?? 0) - Number(a.quantity),
      );
  return out;
}
