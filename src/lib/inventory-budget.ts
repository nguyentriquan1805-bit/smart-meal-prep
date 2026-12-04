import { addDays, today, weekStart } from "./domain";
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
function addQuantity(balance: Map<string, number>, id: string, quantity: number) {
  const total = (balance.get(id) ?? 0) + quantity;
  balance.set(id, total);
  return total;
}

// The customer planner shares planned deliveries within the selected week.
// Missing past receipts never become pantry stock.
export function inventoryBudget(
  rows: InventoryRow[],
  allocations: Allocation[],
  day: string,
  forecast: boolean | "PLANNER" = false,
) {
  const out = new Map<string, number>();
  const firstDay = forecast === "PLANNER" ? weekStart(day) : day;
  const lastDay = forecast === "PLANNER" ? addDays(firstDay, 6) : day;
  const futureDailyChanges = new Map<string, Map<string, number>>();
  function recordDaily(date: string, id: string, quantity: number) {
    if (date <= day) {
      addQuantity(out, id, quantity);
      return;
    }
    let changes = futureDailyChanges.get(date);
    if (!changes) {
      changes = new Map();
      futureDailyChanges.set(date, changes);
    }
    addQuantity(changes, id, quantity);
  }
  for (const row of rows) {
    const daily = row.inventory_mode === "DAILY";
    if (daily ? row.day < firstDay || row.day > lastDay : row.day > day) continue;
    const received = Number(row.received) + Number(row.adjustment ?? 0);
    const planned = Number(row.planned);
    const canUseForecast =
      forecast &&
      (forecast === "PLANNER" || !row.actual_confirmed) &&
      (daily || row.day >= today());
    const intake =
      forecast === "PLANNER" && daily
        ? planned
        : canUseForecast
          ? Math.max(received, planned)
          : received;
    const available =
      intake -
      Number(row.consumed) -
      Number(row.blocked ?? 0) -
      Number(row.disposed ?? 0);
    if (daily) recordDaily(row.day, row.ingredient_id, available);
    else addQuantity(out, row.ingredient_id, available);
  }
  for (const a of allocations) {
    if (a.inventory_mode === "PANTRY")
      addQuantity(out, a.ingredient_id, -Number(a.quantity));
    else if (a.day >= firstDay && a.day <= lastDay)
      recordDaily(a.day, a.ingredient_id, -Number(a.quantity));
  }
  if (futureDailyChanges.size) {
    // A portion used today must leave enough for orders already reserved later
    // in the week. A later delivery cannot cover a meal before it arrives.
    const remaining = new Map(out);
    for (const date of [...futureDailyChanges.keys()].sort()) {
      for (const [id, change] of futureDailyChanges.get(date)!) {
        const balance = addQuantity(remaining, id, change);
        out.set(id, Math.min(out.get(id) ?? 0, balance));
      }
    }
  }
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
