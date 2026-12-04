import {
  recordReceipt,
  refreshShortageIssues,
  invalidateStockSales,
} from "./stock-workflow";
import { z } from "zod";
import type { DB } from "./db";
import { today, addDays } from "./domain";
import { AppError } from "./errors";
import { ingredientPriceSchema, sameIngredientPrices, saveIngredientPrices, type PricedIngredient } from "./ingredient-prices";
import {
  inventoryBudget,
  type InventoryRow,
  type Allocation,
} from "./inventory-budget";

// Caller holds inventory_state's write lock for this entire transaction.
export async function reconcileInventory(
  db: DB,
  raw: unknown,
  actor: string,
  revision: number,
) {
  const input = z
    .object({
      day: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .refine(
          (d) =>
            !Number.isNaN(Date.parse(d)) &&
            new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d,
        ),
      requestId: z.uuid(),
      reason: z.string().trim().min(5).max(1000).optional(),
      revision: z.number().int().nonnegative(),
      rows: z
        .array(
          z.object({
            ingredientId: z.string().min(1),
            quantity: z.number().nonnegative().max(10000000),
            prices: ingredientPriceSchema.optional(),
          }),
        )
        .max(300),
    })
    .parse(raw);
  if (input.day > addDays(today(), 60) || input.day < addDays(today(), -30))
    throw new AppError(
      "Chỉ chốt thực nhập trong khoảng 30 ngày qua đến 60 ngày tới.",
    );
  if (new Set(input.rows.map((r) => r.ingredientId)).size !== input.rows.length)
    throw new AppError(
      "Mỗi nguyên liệu chỉ nhập một dòng trong danh sách thực nhập.",
    );
  input.rows.sort((a, b) => a.ingredientId.localeCompare(b.ingredientId));
  const path = "kitchen/inventory-reconcile";
  const previous = (
    await db.query("SELECT kind,payload FROM inventory_events WHERE id=$1", [
      input.requestId,
    ])
  ).rows[0];
  if (previous) {
    if (
      previous.kind !== path ||
      previous.payload.reason !== input.reason ||
      previous.payload.day !== input.day ||
      previous.payload.rows.length !== input.rows.length ||
      previous.payload.rows.some(
        (r: PricedIngredient & { quantity: number }, index: number) =>
          r.ingredientId !== input.rows[index].ingredientId ||
          r.quantity !== input.rows[index].quantity ||
          !sameIngredientPrices(r.prices, input.rows[index].prices),
      )
    )
      throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
    return { ok: true, reused: true };
  }
  if (input.revision !== revision)
    throw new AppError(
      "Kho đã thay đổi từ lúc mở phiếu. Đóng phiếu, tải lại dữ liệu rồi sửa thực nhập để tránh ghi đè thay đổi của nhân viên khác.",
      409,
    );
  const ingredients = (
    await db.query(
      "SELECT id,name,unit,inventory_mode FROM ingredients WHERE archived_at IS NULL",
    )
  ).rows;
  for (const row of input.rows)
    if (!ingredients.some((i) => i.id === row.ingredientId))
      throw new AppError("Nguyên liệu không còn trong danh mục.", 422);
  const stock = (
    await db.query(
      "SELECT s.*,i.name,i.unit,i.inventory_mode FROM inventory_stock s JOIN ingredients i ON i.id=s.ingredient_id WHERE i.archived_at IS NULL ORDER BY s.day",
    )
  ).rows as InventoryRow[];
  const oldDay = stock.filter((r) => r.day === input.day),
    quantities = new Map(input.rows.map((r) => [r.ingredientId, r.quantity]));
  const changedIds = new Set<string>();
  for (const row of oldDay) {
    const quantity = quantities.get(row.ingredient_id) ?? 0;
    if (
      quantity + Number(row.adjustment ?? 0) + 1e-8 <
      Number(row.consumed) +
        Number(row.blocked ?? 0) +
        Number(row.disposed ?? 0)
    )
      throw new AppError(
        `${row.name}: đã xuất ${row.consumed} ${row.unit}; tổng thực nhập mới không được thấp hơn lượng đã xuất.`,
        409,
      );
    if (quantity !== Number(row.received)) changedIds.add(row.ingredient_id);
  }
  for (const row of input.rows)
    if (
      !oldDay.some((r) => r.ingredient_id === row.ingredientId) &&
      row.quantity > 0
    )
      changedIds.add(row.ingredientId);
  const candidate: InventoryRow[] = stock.map((r) =>
    r.day === input.day
      ? {
          ...r,
          received: String(quantities.get(r.ingredient_id) ?? 0),
          actual_confirmed: true,
        }
      : r,
  );
  for (const row of input.rows)
    if (!oldDay.some((r) => r.ingredient_id === row.ingredientId)) {
      const i = ingredients.find((i) => i.id === row.ingredientId)!;
      candidate.push({
        day: input.day,
        ingredient_id: i.id,
        name: i.name,
        unit: i.unit,
        inventory_mode: i.inventory_mode,
        planned: "0",
        received: String(row.quantity),
        consumed: "0",
        actual_confirmed: true,
      });
    }
  const allocations = (
    await db.query(
      "SELECT a.*,i.inventory_mode FROM inventory_allocations a JOIN ingredients i ON i.id=a.ingredient_id WHERE a.status='RESERVED'",
    )
  ).rows as Allocation[];
  for (const allocation of allocations.filter((a) =>
    changedIds.has(a.ingredient_id),
  )) {
    const available =
      inventoryBudget(candidate, allocations, allocation.day).get(
        allocation.ingredient_id,
      ) ?? 0;
    if (available < -1e-8)
      throw new AppError(
        `${ingredients.find((i) => i.id === allocation.ingredient_id)?.name ?? allocation.ingredient_id}: thực nhập mới không đủ lượng đang giữ cho đơn. Bổ sung hàng hoặc xử lý đơn trước khi giảm.`,
        409,
      );
  }
  const wasConfirmed = !!(
    await db.query("SELECT 1 FROM inventory_days WHERE day=$1", [input.day])
  ).rowCount;
  if (wasConfirmed && !input.reason)
    throw new AppError(
      "Sửa sai tổng thực nhập cần lý do; nếu có chuyến hàng mới hãy dùng Nhập bổ sung.",
      422,
    );
  const finalRows = new Map<string, number>();
  for (const row of oldDay)
    finalRows.set(row.ingredient_id, quantities.get(row.ingredient_id) ?? 0);
  for (const row of input.rows)
    finalRows.set(row.ingredientId, row.quantity);
  if (finalRows.size > 0) {
    const entries = [...finalRows.entries()];
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,received) SELECT $1,i,q FROM unnest($2::text[],$3::numeric[]) AS t(i,q) ON CONFLICT(day,ingredient_id) DO UPDATE SET received=EXCLUDED.received",
      [
        input.day,
        entries.map(([id]) => id),
        entries.map(([, q]) => q),
      ],
    );
  }
  await db.query(
    "INSERT INTO inventory_days(day,confirmed_by) VALUES($1,$2) ON CONFLICT(day) DO UPDATE SET confirmed_by=$2,confirmed_at=now()",
    [input.day, actor],
  );
  await db.query(
    "INSERT INTO delivery_shifts(day,shift,capacity,booked) VALUES($1,'LUNCH',40,0),($1,'EVENING',40,0) ON CONFLICT DO NOTHING",
    [input.day],
  );
  const changed = changedIds.size > 0 || !wasConfirmed;
  const pricedRows = input.rows.filter((row) => row.prices);
  await saveIngredientPrices(db, pricedRows);
  if (changed) {
    const pantry = ingredients.some(
      (i) => changedIds.has(i.id) && i.inventory_mode === "PANTRY",
    );
    await invalidateStockSales(db, input.day, pantry);
    await db.query(
      "DELETE FROM kitchen_menu_days WHERE day=$1 OR ($2 AND day>$1)",
      [input.day, pantry],
    );
    await db.query(
      "UPDATE meal_kits SET active=false WHERE COALESCE(data->>'directSale','false')!='true' AND (data->>'inventoryDay'=$1 OR ($2 AND data->>'inventoryDay'>$1))",
      [input.day, pantry],
    );
    await db.query(
      "UPDATE kitchen_menu_cycles c SET status=CASE WHEN (SELECT count(*) FROM kitchen_menu_days d WHERE d.cycle_id=c.id)=7 THEN 'PUBLISHED' ELSE 'DRAFT' END WHERE status!='ARCHIVED'",
    );
  }
  if (changed || pricedRows.length)
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
  await refreshShortageIssues(db, actor);
  await recordReceipt(
    db,
    input.requestId,
    input.day,
    wasConfirmed ? "CORRECTION" : "INITIAL",
    actor,
    input.reason ?? "Chốt nhận hàng ban đầu",
    oldDay.map((r) => ({
      ingredientId: r.ingredient_id,
      quantity: Number(r.received),
    })),
    input.rows,
    pricedRows.map((row) => row.ingredientId),
  );
  await db.query(
    "INSERT INTO inventory_events(id,kind,actor,payload) VALUES($1,$2,$3,$4)",
    [
      input.requestId,
      path,
      actor,
      {
        ...input,
        before: oldDay.map((r) => ({
          ingredientId: r.ingredient_id,
          quantity: Number(r.received),
        })),
        changed,
      },
    ],
  );
  return { ok: true, changed };
}
