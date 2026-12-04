import {
  stockWorkflowAction,
  stockShortages,
  recordReceipt,
  invalidateStockSales,
  refreshShortageIssues,
} from "./stock-workflow";
import { requireKitchenPermission } from "./kitchen-permissions";
import {
  inventoryBudget,
  type InventoryRow,
  type Allocation,
} from "./inventory-budget";
export {
  inventoryBudget,
  type InventoryRow,
  type Allocation,
} from "./inventory-budget";
import { z } from "zod";
import { pool, transaction, type DB } from "./db";
import { addDays, today, weekStart, demands } from "./domain";
import { AppError } from "./errors";
import type { Meal, Session } from "./types";
import type { WeeklyStock } from "./weekly-menu";
import { reconcileInventory } from "./inventory-reconcile";
import { ingredientPriceSchema, sameIngredientPrices, saveIngredientPrices } from "./ingredient-prices";
import { carryoverInventory, rolloverDayInventory } from "./inventory-carryover";

export async function lockInventory(db: DB) {
  await db.query("SELECT id FROM inventory_state WHERE id=1 FOR UPDATE");
}
export async function inventoryRows(db: DB = pool) {
  return (
    await db.query(
      "SELECT s.*,i.name,i.unit,i.inventory_mode,(d.day IS NOT NULL) AS actual_confirmed FROM inventory_stock s JOIN ingredients i ON i.id=s.ingredient_id LEFT JOIN inventory_days d ON d.day=s.day WHERE i.archived_at IS NULL ORDER BY s.day,i.name",
    )
  ).rows as InventoryRow[];
}
export async function inventoryAllocations(db: DB = pool) {
  return (
    await db.query(
      "SELECT a.*,i.inventory_mode FROM inventory_allocations a JOIN ingredients i ON i.id=a.ingredient_id WHERE a.status='RESERVED'",
    )
  ).rows as Allocation[];
}
export async function inventorySnapshot() {
  // One SQL snapshot keeps the editable totals and revision consistent without
  // holding a transaction while the rest of the dashboard loads in parallel.
  return (
    await pool.query(`SELECT revision,
    (SELECT COALESCE(jsonb_agg(to_jsonb(s)||jsonb_build_object('planned',s.planned::text,'received',s.received::text,'consumed',s.consumed::text,'adjustment',s.adjustment::text,'blocked',s.blocked::text,'disposed',s.disposed::text,'name',i.name,'unit',i.unit,'inventory_mode',i.inventory_mode,'actual_confirmed',d.day IS NOT NULL) ORDER BY s.day,i.name),'[]') FROM inventory_stock s JOIN ingredients i ON i.id=s.ingredient_id LEFT JOIN inventory_days d ON d.day=s.day WHERE i.archived_at IS NULL) AS rows,
    (SELECT COALESCE(jsonb_agg(to_jsonb(a)||jsonb_build_object('quantity',a.quantity::text,'inventory_mode',i.inventory_mode)),'[]') FROM inventory_allocations a JOIN ingredients i ON i.id=a.ingredient_id WHERE a.status='RESERVED') AS allocations,
    (SELECT COALESCE(jsonb_agg(jsonb_build_object('day',d.day,'confirmed_at',d.confirmed_at) ORDER BY d.day),'[]') FROM inventory_days d) AS days
    FROM inventory_state WHERE id=1`)
  ).rows[0] as {
    revision: number;
    rows: InventoryRow[];
    allocations: Allocation[];
    days: { day: string; confirmed_at: string }[];
  };
}
export async function menuStock(
  db: DB,
  week: string,
  actualOnly = false,
): Promise<WeeklyStock[]> {
  const [rows, allocations] = await Promise.all([
    inventoryRows(db),
    inventoryAllocations(db),
  ]);
  const ids = [...new Set(rows.map((r) => r.ingredient_id))];
  return Array.from({ length: 7 }, (_, i) => addDays(week, i)).flatMap(
    (day) => {
      const forecast = inventoryBudget(rows, allocations, day, !actualOnly);
      return ids.map((id) => ({
        week_start: week,
        day,
        ingredient_id: id,
        inventory_mode: rows.find((r) => r.ingredient_id === id)!
          .inventory_mode,
        expected: String(Math.max(0, forecast.get(id) ?? 0)),
        actual: null,
        reserved: "0",
      }));
    },
  );
}
export function inventoryFailuresFromSnapshot(
  rows: InventoryRow[],
  allocations: Allocation[],
  meals: Meal[],
  budgetCache = new Map<string, Map<string, number>>(),
) {
  const failures: string[] = [];
  const usedPantry = new Map<string, number>();
  for (const d of demands(meals).sort((a, b) => a.day.localeCompare(b.day))) {
    const mode = rows.find(
      (r) => r.ingredient_id === d.ingredientId,
    )?.inventory_mode;
    const before =
      mode === "PANTRY" ? (usedPantry.get(d.ingredientId) ?? 0) : 0;
    let budget = budgetCache.get(d.day);
    if (!budget) {
      budget = inventoryBudget(rows, allocations, d.day);
      budgetCache.set(d.day, budget);
    }
    const available = budget.get(d.ingredientId) ?? 0;
    if (available - before + 1e-8 < d.quantity)
      failures.push(
        `${d.day}: thực nhập chưa đủ ${rows.find((r) => r.ingredient_id === d.ingredientId)?.name ?? d.ingredientId} cho ${d.names.join(", ")}.`,
      );
    if (mode === "PANTRY") usedPantry.set(d.ingredientId, before + d.quantity);
  }
  return failures;
}

export async function inventoryFailures(db: DB, meals: Meal[]) {
  const [rows, allocations] = await Promise.all([
    inventoryRows(db),
    inventoryAllocations(db),
  ]);
  return inventoryFailuresFromSnapshot(rows, allocations, meals);
}
export async function reserveInventory(db: DB, orderId: string, meals: Meal[]) {
  const entries = [
    ...new Set(meals.map((m) => m.deliveryDay + "|" + m.shift)),
  ].flatMap((key) => {
    const [day, shift] = key.split("|");
    return demands(
      meals.filter((m) => m.deliveryDay === day && m.shift === shift),
    ).map((d) => ({
      order_id: orderId,
      day,
      shift,
      ingredient_id: d.ingredientId,
      quantity: d.quantity,
    }));
  });
  if (entries.length) {
    await db.query(
      `INSERT INTO inventory_allocations(order_id,day,shift,ingredient_id,quantity)
       SELECT r->>'order_id', r->>'day', r->>'shift', r->>'ingredient_id', (r->>'quantity')::numeric
       FROM jsonb_array_elements($1::jsonb) r
       ON CONFLICT(order_id,day,shift,ingredient_id) DO UPDATE
       SET quantity=EXCLUDED.quantity,status='RESERVED'
       WHERE inventory_allocations.status='RELEASED'`,
      [JSON.stringify(entries)],
    );
  }
  await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
}
async function consume(
  db: DB,
  ingredientId: string,
  day: string,
  quantity: number,
) {
  const rows = (
    await db.query(
      "SELECT s.* FROM inventory_stock s JOIN ingredients i ON i.id=s.ingredient_id WHERE s.ingredient_id=$1 AND (s.day=$2 OR (i.inventory_mode='PANTRY' AND s.day<=$2)) AND received+adjustment>consumed+blocked+disposed ORDER BY day FOR UPDATE OF s",
      [ingredientId, day],
    )
  ).rows;
  let remaining = quantity;
  for (const r of rows) {
    const amount = Math.min(
      remaining,
      Number(r.received) +
        Number(r.adjustment ?? 0) -
        Number(r.consumed) -
        Number(r.blocked ?? 0) -
        Number(r.disposed ?? 0),
    );
    await db.query(
      "UPDATE inventory_stock SET consumed=consumed+$3 WHERE day=$1 AND ingredient_id=$2",
      [r.day, ingredientId, amount],
    );
    remaining -= amount;
    if (remaining < 1e-8) break;
  }
  if (remaining > 1e-8)
    throw new AppError(
      "Chưa đủ thực nhập để xuất dùng. Kiểm tra kho trước khi đóng gói.",
      409,
    );
}
export async function consumeDelivery(
  db: DB,
  orderId: string,
  day: string,
  shift: string,
) {
  const rows = (
    await db.query(
      "SELECT * FROM inventory_allocations WHERE order_id=$1 AND day=$2 AND shift=$3 AND status='RESERVED' ORDER BY ingredient_id FOR UPDATE",
      [orderId, day, shift],
    )
  ).rows;
  const shortages = await stockShortages(db);
  if (
    shortages.some(
      (s) =>
        s.orders.includes(orderId) &&
        (s.mode === "PANTRY" || s.day === day) &&
        rows.some((r) => r.ingredient_id === s.ingredientId),
    )
  )
    throw new AppError(
      "Có thiếu hụt cho đơn đã nhận. Bổ sung hoặc xử lý nghĩa vụ trước khi xuất sơ chế.",
      409,
      { shortages },
    );
  for (const r of rows) {
    await consume(db, r.ingredient_id, day, Number(r.quantity));
    await db.query(
      "UPDATE inventory_allocations SET status='CONSUMED' WHERE order_id=$1 AND day=$2 AND shift=$3 AND ingredient_id=$4",
      [orderId, day, shift, r.ingredient_id],
    );
  }
  if (rows.length)
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
}
const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) =>
      !Number.isNaN(Date.parse(d)) &&
      new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d,
  );
const clearSchema = z.object({
  target: z.enum(["PLANS", "ACTUAL", "BOTH", "CATALOG"]),
  scope: z.enum(["DAY", "WEEK", "ALL"]),
  day: daySchema,
});
export async function inventoryAction(
  path: string,
  raw: unknown,
  s: Session,
  testDb?: DB,
) {
  if (s.user?.role !== "KITCHEN")
    throw new AppError("Chỉ nhân viên bếp được quản lý kho.", 403);
  const execute = async (db: DB) => {
    await lockInventory(db);
    const revision = Number(
      (await db.query("SELECT revision FROM inventory_state WHERE id=1"))
        .rows[0].revision,
    );
    await requireKitchenPermission(db, s, "RECEIVE");
    if (
      path === "kitchen/inventory-movement" ||
      path === "kitchen/inventory-close"
    )
      return stockWorkflowAction(db, path, raw, s, revision);
    if (path === "kitchen/inventory-issue")
      await requireKitchenPermission(db, s, "PREP");
    if (path === "kitchen/inventory-reconcile")
      return reconcileInventory(db, raw, s.user!.id, revision);
    if (path === "kitchen/inventory-carryover")
      return carryoverInventory(db, raw, s, revision);
    if (path === "kitchen/inventory-day-rollover")
      return rolloverDayInventory(db, raw, s, revision);
    if (
      path === "kitchen/inventory-clear-preview" ||
      path === "kitchen/inventory-clear"
    ) {
      const input = clearSchema.parse(raw);
      if (input.target !== "PLANS" || input.scope === "ALL")
        await requireKitchenPermission(db, s, "MANAGE");
      if (input.target === "CATALOG" && input.scope !== "ALL")
        throw new AppError("Xóa danh mục áp dụng cho toàn bộ dữ liệu kho.");
      const from = input.scope === "WEEK" ? weekStart(input.day) : input.day;
      const to = input.scope === "WEEK" ? addDays(from, 6) : from;
      const affected = (
        await db.query(
          "SELECT count(*) AS rows,COALESCE(SUM(planned),0) AS planned,COALESCE(SUM(received+adjustment-consumed-disposed),0) AS remaining,COALESCE(SUM(consumed),0) AS issued,COALESCE(SUM(blocked),0) AS blocked_quantity FROM inventory_stock WHERE ($1='ALL' OR day BETWEEN $2 AND $3)",
          [input.scope, from, to],
        )
      ).rows[0];
      const catalogCount = Number(
        (
          await db.query(
            "SELECT count(*) FROM ingredients WHERE archived_at IS NULL",
          )
        ).rows[0].count,
      );
      const reserved = Number(
        (
          await db.query(
            "SELECT count(*) FROM inventory_allocations a JOIN ingredients i ON i.id=a.ingredient_id WHERE a.status='RESERVED' AND ($1='ALL' OR a.day BETWEEN $2 AND $3 OR (i.inventory_mode='PANTRY' AND EXISTS(SELECT 1 FROM inventory_stock k WHERE k.ingredient_id=i.id AND k.day BETWEEN $2 AND $3)))",
            [input.scope, from, to],
          )
        ).rows[0].count,
      );
      const issues = Number(
        (
          await db.query(
            "SELECT count(*) FROM kitchen_order_issues WHERE status='OPEN' AND ($1='ALL' OR day IS NULL OR day BETWEEN $2 AND $3)",
            [input.scope, from, to],
          )
        ).rows[0].count,
      );
      const blocked = input.target !== "PLANS" && (reserved > 0 || issues > 0);
      const preview = {
        revision,
        rows: Number(affected.rows),
        catalogCount,
        physical: Number(affected.remaining),
        issued: Number(affected.issued),
        blockedQuantity: Number(affected.blocked_quantity),
        blocked,
        reservations: reserved,
        unresolvedIssues: issues,
      };
      if (path.endsWith("-preview")) return preview;
      const confirmed = z
        .object({ revision: z.number().int(), confirmation: z.literal("XÓA") })
        .parse(raw);
      if (confirmed.revision !== revision)
        throw new AppError(
          "Kho đã thay đổi. Xem lại phạm vi trước khi xác nhận.",
          409,
        );
      if (blocked)
        throw new AppError(
          "Có nguyên liệu đã giữ cho đơn chưa đóng gói. Hoàn tất đơn trước khi xóa tồn.",
          409,
        );
      if (
        input.target === "PLANS" ||
        input.target === "BOTH" ||
        input.target === "CATALOG"
      ) {
        await db.query(
          "UPDATE inventory_stock SET planned=0 WHERE ($1='ALL' OR day BETWEEN $2 AND $3)",
          [input.scope, from, to],
        );
        await db.query(
          "DELETE FROM inventory_plan_weeks WHERE $1='ALL' OR week_start BETWEEN $2 AND $3",
          [input.scope, weekStart(from), weekStart(to)],
        );
      }
      if (input.target !== "PLANS") {
        await invalidateStockSales(
          db,
          input.scope === "ALL" ? "0000-01-01" : from,
          true,
        );
        const losses = (await inventoryRows(db)).filter(
          (r) =>
            (input.scope === "ALL" || (r.day >= from && r.day <= to)) &&
            Number(r.received) +
              Number(r.adjustment ?? 0) -
              Number(r.consumed) -
              Number(r.disposed ?? 0) >
              0,
        );
        for (const r of losses)
          await db.query(
            "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,request_id) VALUES($1,$2,$3,'RESET',$4,'Xóa tồn theo phạm vi đã xác nhận',$5,$6)",
            [
              crypto.randomUUID(),
              r.day,
              r.ingredient_id,
              Number(r.received) +
                Number(r.adjustment ?? 0) -
                Number(r.consumed) -
                Number(r.disposed ?? 0),
              s.user!.id,
              crypto.randomUUID(),
            ],
          );
        await db.query(
          "UPDATE inventory_stock SET disposed=received+adjustment-consumed,blocked=0 WHERE ($1='ALL' OR day BETWEEN $2 AND $3)",
          [input.scope, from, to],
        );
        // Pantry changes can affect later days. Withdraw publications conservatively.
        await db.query("DELETE FROM kitchen_menu_days WHERE day>=$1", [
          input.scope === "ALL" ? "0000-01-01" : from,
        ]);
        await db.query(
          "UPDATE meal_kits SET active=false WHERE COALESCE(data->>'directSale','false')!='true' AND data ? 'inventoryDay' AND data->>'inventoryDay'>=$1",
          [input.scope === "ALL" ? "0000-01-01" : from],
        );
      }
      if (input.target !== "PLANS")
        await db.query(
          "DELETE FROM inventory_days WHERE $1='ALL' OR day BETWEEN $2 AND $3",
          [input.scope, from, to],
        );
      if (input.target === "CATALOG")
        await db.query(
          "UPDATE ingredients SET archived_at=now() WHERE archived_at IS NULL",
        );
      await db.query(
        "INSERT INTO inventory_events(id,kind,actor,payload) VALUES($1,'CLEAR',$2,$3)",
        [crypto.randomUUID(), s.user!.id, { ...input, preview }],
      );
      await db.query(
        "UPDATE inventory_state SET revision=revision+1 WHERE id=1",
      );
      return { ok: true };
    }
    if (path === "kitchen/inventory-mode")
      throw new AppError(
        "Sửa cách lưu kho trong Danh mục để kiểm tra phiên bản và các món phụ thuộc.",
        410,
      );
    const v = z
      .object({
        day: daySchema,
        requestId: z.uuid(),
        revision: z.number().int().optional(),
        rows: z
          .array(
            z.object({
              ingredientId: z.string(),
              quantity: z.number().positive().max(10000000),
              prices: ingredientPriceSchema.optional(),
            }),
          )
          .min(1)
          .max(100),
      })
      .parse(raw);
    if (v.day > today() || v.day < addDays(today(), -30))
      throw new AppError(
        "Thực nhập / xuất dùng phải trong 30 ngày gần đây, không ở tương lai.",
      );
    const previous = (
      await db.query("SELECT kind,payload FROM inventory_events WHERE id=$1", [
        v.requestId,
      ])
    ).rows[0];
    if (previous) {
      if (
        previous.kind !== path ||
        previous.payload.day !== v.day ||
        previous.payload.rows.length !== v.rows.length ||
        v.rows.some(
          (r, index) =>
            r.ingredientId !== previous.payload.rows[index].ingredientId ||
            r.quantity !== previous.payload.rows[index].quantity ||
            !sameIngredientPrices(r.prices, previous.payload.rows[index].prices),
        )
      )
        throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
      return { ok: true, reused: true };
    }
    if (v.revision !== undefined && v.revision !== revision)
      throw new AppError(
        "Kho đã thay đổi; tải lại phiếu trước khi nhận thêm.",
        409,
      );
    if (new Set(v.rows.map((r) => r.ingredientId)).size !== v.rows.length)
      throw new AppError("Mỗi nguyên liệu chỉ nhập một dòng.");
    const receiptBefore =
      path === "kitchen/inventory-receive"
        ? (await inventoryRows(db))
            .filter((r) => r.day === v.day)
            .map((r) => ({
              ingredientId: r.ingredient_id,
              quantity: Number(r.received),
            }))
        : [];
    const alreadyReceived =
      path === "kitchen/inventory-receive" &&
      !!(await db.query("SELECT 1 FROM inventory_days WHERE day=$1", [v.day]))
        .rowCount;
    for (const row of v.rows) {
      const i = (
        await db.query(
          "SELECT * FROM ingredients WHERE id=$1 AND archived_at IS NULL",
          [row.ingredientId],
        )
      ).rows[0];
      if (!i) throw new AppError("Nguyên liệu không còn trong danh mục.", 422);
      if (path === "kitchen/inventory-receive") {
        await db.query(
          "INSERT INTO inventory_stock(day,ingredient_id,received) VALUES($1,$2,$3) ON CONFLICT(day,ingredient_id) DO UPDATE SET received=inventory_stock.received+EXCLUDED.received",
          [v.day, row.ingredientId, row.quantity],
        );
        await db.query(
          "INSERT INTO delivery_shifts(day,shift,capacity,booked) VALUES($1,'LUNCH',40,0),($1,'EVENING',40,0) ON CONFLICT DO NOTHING",
          [v.day],
        );
      } else if (path === "kitchen/inventory-issue") {
        const free =
          inventoryBudget(
            await inventoryRows(db),
            await inventoryAllocations(db),
            v.day,
          ).get(row.ingredientId) ?? 0;
        if (row.quantity > free + 1e-8)
          throw new AppError(
            "Lượng xuất vượt thực nhập còn khả dụng sau khi giữ cho đơn.",
            409,
          );
        await consume(db, row.ingredientId, v.day, row.quantity);
      } else throw new AppError("Không tìm thấy thao tác kho.", 404);
    }
    if (path === "kitchen/inventory-receive")
      await db.query(
        "INSERT INTO inventory_days(day,confirmed_by) VALUES($1,$2) ON CONFLICT(day) DO UPDATE SET confirmed_by=$2,confirmed_at=now()",
        [v.day, s.user!.id],
      );
    if (path === "kitchen/inventory-receive") {
      await saveIngredientPrices(db, v.rows);
      const after = (await inventoryRows(db))
        .filter((r) => r.day === v.day)
        .map((r) => ({
          ingredientId: r.ingredient_id,
          quantity: Number(r.received),
        }));
      await recordReceipt(
        db,
        v.requestId,
        v.day,
        alreadyReceived ? "SUPPLEMENT" : "INITIAL",
        s.user!.id,
        "Nhận hàng thực tế theo phiếu",
        receiptBefore,
        after,
      );
    }
    await refreshShortageIssues(db, s.user!.id);
    await db.query(
      "INSERT INTO inventory_events(id,kind,actor,payload) VALUES($1,$2,$3,$4)",
      [v.requestId, path, s.user!.id, v],
    );
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
    return { ok: true };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
