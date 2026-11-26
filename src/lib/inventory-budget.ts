import { today } from "./domain";
export type InventoryRow = {
  adjustment?: string;
  blocked?: string;
  disposed?: string;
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
  name?: string;
  unit?: string;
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
    const actual =
      Number(row.received) +
      Number(row.adjustment ?? 0) -
      Number(row.consumed) -
      Number(row.blocked ?? 0) -
      Number(row.disposed ?? 0);
    const pending =
      forecast &&
      !row.actual_confirmed &&
      (row.inventory_mode === "DAILY" || row.day >= today())
        ? Math.max(
            0,
            Number(row.planned) -
              Number(row.received) -
              Number(row.adjustment ?? 0),
          )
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
export function inventorySummary(
  rows: InventoryRow[],
  allocations: Allocation[],
  day: string,
) {
  const ids = [
    ...new Set([
      ...rows
        .filter((r) =>
          r.inventory_mode === "PANTRY" ? r.day <= day : r.day === day,
        )
        .map((r) => r.ingredient_id),
      ...allocations
        .filter((a) => a.inventory_mode === "PANTRY" || a.day === day)
        .map((a) => a.ingredient_id),
    ]),
  ];
  return ids.map((id) => {
    const eligible = rows.filter(
      (r) =>
        r.ingredient_id === id &&
        (r.inventory_mode === "PANTRY" ? r.day <= day : r.day === day),
    );
    const i =
        eligible[0] ??
        rows.find((r) => r.ingredient_id === id) ??
        (() => {
          const a = allocations.find((a) => a.ingredient_id === id)!;
          return {
            name: a.name ?? id,
            unit: a.unit ?? "",
            inventory_mode: a.inventory_mode,
          };
        })(),
      physical = eligible.reduce(
        (n, r) =>
          n +
          Number(r.received) +
          Number(r.adjustment ?? 0) -
          Number(r.consumed) -
          Number(r.disposed ?? 0),
        0,
      ),
      blocked = eligible.reduce((n, r) => n + Number(r.blocked ?? 0), 0);
    const reserved = allocations
      .filter(
        (a) =>
          a.ingredient_id === id &&
          (i.inventory_mode === "PANTRY" || a.day === day),
      )
      .reduce((n, a) => n + Number(a.quantity), 0);
    return {
      ingredientId: id,
      name: i.name,
      unit: i.unit,
      mode: i.inventory_mode,
      physical,
      blocked,
      usable: physical - blocked,
      reserved,
      available: physical - blocked - reserved,
      shortage: Math.max(0, reserved - (physical - blocked)),
    };
  });
}
