import { dayReconciliation } from "./day-reconciliation";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import type { DB } from "./db";
import type { Session } from "./types";
import { AppError } from "./errors";
import { today, addDays } from "./domain";
import {
  inventoryBudget,
  inventorySummary,
  type InventoryRow,
  type Allocation,
} from "./inventory-budget";
import { requireKitchenPermission } from "./kitchen-permissions";
export const stockDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) =>
      !Number.isNaN(Date.parse(d)) &&
      new Date(d + "T12:00:00Z").toISOString().slice(0, 10) === d,
  );
export function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
export async function stockRows(db: DB) {
  return (
    await db.query(
      "SELECT s.*,i.name,i.unit,i.inventory_mode,(d.day IS NOT NULL) actual_confirmed FROM inventory_stock s JOIN ingredients i ON i.id=s.ingredient_id LEFT JOIN inventory_days d ON d.day=s.day WHERE i.archived_at IS NULL ORDER BY s.day",
    )
  ).rows as InventoryRow[];
}
export async function stockAllocations(db: DB) {
  return (
    await db.query(
      "SELECT a.*,i.name,i.unit,i.inventory_mode FROM inventory_allocations a JOIN ingredients i ON i.id=a.ingredient_id WHERE status='RESERVED'",
    )
  ).rows as (Allocation & { order_id: string; shift: string })[];
}
export async function stockShortages(db: DB) {
  const [rows, allocations] = await Promise.all([
    stockRows(db),
    stockAllocations(db),
  ]);
  const result: (ReturnType<typeof inventorySummary>[number] & {
    day: string;
    orders: string[];
  })[] = [];
  for (const day of [...new Set(allocations.map((a) => a.day))].sort())
    for (const shortage of inventorySummary(rows, allocations, day).filter(
      (r) => r.shortage > 0,
    )) {
      if (
        shortage.mode === "PANTRY" &&
        result.some((r) => r.ingredientId === shortage.ingredientId)
      )
        continue;
      result.push({
        ...shortage,
        day,
        orders: [
          ...new Set(
            allocations
              .filter(
                (a) =>
                  a.ingredient_id === shortage.ingredientId &&
                  (shortage.mode === "PANTRY" || a.day === day),
              )
              .map((a) => a.order_id),
          ),
        ],
      });
    }
  return result;
}
// Supply obligations track live shortages; frozen orders are never rewritten.
export async function refreshShortageIssues(db: DB, actor: string) {
  const shortages = await stockShortages(db);
  const existing = (
    await db.query(
      "SELECT * FROM kitchen_order_issues WHERE kind='SHORTAGE' AND status='OPEN' FOR UPDATE",
    )
  ).rows;
  for (const issue of existing) {
    const current = shortages.find(
      (r) =>
        r.ingredientId === issue.details.ingredientId &&
        r.orders.includes(issue.order_id),
    );
    if (current)
      await db.query("UPDATE kitchen_order_issues SET details=$2 WHERE id=$1", [
        issue.id,
        current,
      ]);
    else
      await db.query(
        "UPDATE kitchen_order_issues SET status='RESOLVED',resolved_at=now() WHERE id=$1",
        [issue.id],
      );
  }
  for (const shortage of shortages)
    for (const orderId of shortage.orders) {
      if (
        !existing.some(
          (r) =>
            r.order_id === orderId &&
            r.details.ingredientId === shortage.ingredientId,
        )
      )
        await db.query(
          "INSERT INTO kitchen_order_issues(id,order_id,day,kind,details,actor) VALUES($1,$2,$3,'SHORTAGE',$4,$5)",
          [randomUUID(), orderId, shortage.day, shortage, actor],
        );
    }
  return shortages;
}
export async function recordReceipt(
  db: DB,
  id: string,
  day: string,
  kind: "INITIAL" | "SUPPLEMENT" | "CORRECTION",
  actor: string,
  reason: string,
  before: { ingredientId: string; quantity: number }[],
  after: { ingredientId: string; quantity: number }[],
  repricedIds: string[] = [],
) {
  await db.query(
    "INSERT INTO inventory_receipts(id,day,kind,actor,reason) VALUES($1,$2,$3,$4,$5)",
    [id, day, kind, actor, reason],
  );
  const ingredientIds = [...new Set([...before, ...after].map((r) => r.ingredientId))];
  const prices = (await db.query(
    "SELECT ingredient_id,cost_per_unit,sale_price_per_unit FROM ingredient_prices WHERE ingredient_id=ANY($1::text[])",
    [ingredientIds],
  )).rows;
  for (const ingredientId of ingredientIds) {
    const old =
        before.find((r) => r.ingredientId === ingredientId)?.quantity ?? 0,
      next = after.find((r) => r.ingredientId === ingredientId)?.quantity ?? 0;
    if (old === next && !repricedIds.includes(ingredientId)) continue;
    const price = prices.find((row) => row.ingredient_id === ingredientId);
    await db.query(
      "INSERT INTO inventory_receipt_lines(receipt_id,ingredient_id,quantity,before_quantity,after_quantity,cost_per_unit,sale_price_per_unit) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [id, ingredientId, next - old, old, next, price?.cost_per_unit, price?.sale_price_per_unit],
    );
  }
}
export async function invalidateStockSales(
  db: DB,
  day: string,
  pantry: boolean,
) {
  await db.query(
    "UPDATE kitchen_menu_meals SET sale_status='WAITING_RECONCILIATION',version=version+1 WHERE direct_sale=false AND (day=$1 OR ($2 AND day>$1)) AND sale_status NOT IN ('CLOSED','WAITING_STOCK')",
    [day, pantry],
  );
  await db.query(
    "DELETE FROM kitchen_menu_days WHERE day=$1 OR ($2 AND day>$1)",
    [day, pantry],
  );
  await db.query(
    "UPDATE meal_kits SET active=false WHERE COALESCE(data->>'directSale','false')!='true' AND (data->>'inventoryDay'=$1 OR ($2 AND data->>'inventoryDay'>$1))",
    [day, pantry],
  );
}
export async function stockWorkflowAction(
  db: DB,
  path: string,
  raw: unknown,
  s: Session,
  revision: number,
) {
  await requireKitchenPermission(
    db,
    s,
    path === "kitchen/inventory-close" ? "MANAGE" : "RECEIVE",
  );
  const input = z
    .object({
      day: stockDay,
      requestId: z.uuid(),
      revision: z.number().int(),
      reason: z.string().trim().min(5).max(1000),
      confirmed: z.boolean().optional(),
      ingredientId: z.string().optional(),
      kind: z
        .enum([
          "BLOCK",
          "UNBLOCK",
          "WASTE",
          "RETURN_SUPPLIER",
          "COUNT_LOSS",
          "COUNT_GAIN",
          "RETURN_KIT",
          "OTHER_EXIT",
        ])
        .optional(),
      quantity: z.number().positive().max(10000000).optional(),
      orderId: z.string().optional(),
      decisions: z
        .array(
          z.object({
            ingredientId: z.string(),
            action: z.enum(["KEEP", "WASTE", "RETURN_SUPPLIER", "OTHER_EXIT"]),
            quantity: z.number().nonnegative(),
          }),
        )
        .max(200)
        .optional(),
    })
    .parse(raw);
  if (input.day > today() || input.day < addDays(today(), -30))
    throw new AppError("Chọn ngày thực tế trong 30 ngày gần đây.");
  const previous = (
    await db.query("SELECT * FROM kitchen_audit WHERE request_id=$1", [
      input.requestId,
    ])
  ).rows[0];
  if (previous) {
    if (
      previous.kind !== path ||
      JSON.stringify(canonical(previous.after_data.request)) !==
        JSON.stringify(canonical(input))
    )
      throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
    return { ok: true, reused: true };
  }
  if (revision !== input.revision)
    throw new AppError("Dữ liệu đã thay đổi; tải lại trước khi lưu.", 409);
  const before = await stockRows(db),
    allocations = await stockAllocations(db);
  async function move(
    ingredientId: string,
    kind: NonNullable<typeof input.kind>,
    quantity: number,
  ) {
    const i = (
      await db.query(
        "SELECT * FROM ingredients WHERE id=$1 AND archived_at IS NULL",
        [ingredientId],
      )
    ).rows[0];
    if (!i) throw new AppError("Nguyên liệu không có trong danh mục.", 422);
    if (kind === "OTHER_EXIT") await requireKitchenPermission(db, s, "MANAGE");
    if (kind === "RETURN_KIT") {
      await requireKitchenPermission(db, s, "MANAGE");
      if (!input.orderId)
        throw new AppError(
          "Hoàn trả cần mã đơn và xác nhận phần thực sự thu hồi.",
        );
      const issued = (
        await db.query(
          "SELECT COALESCE(SUM(quantity),0) quantity FROM inventory_allocations WHERE order_id=$1 AND ingredient_id=$2 AND day=$3 AND status='CONSUMED'",
          [input.orderId, ingredientId, input.day],
        )
      ).rows[0];
      const returned = (
        await db.query(
          "SELECT COALESCE(SUM(quantity),0) quantity FROM inventory_movements WHERE order_id=$1 AND ingredient_id=$2 AND day=$3 AND kind='RETURN_KIT'",
          [input.orderId, ingredientId, input.day],
        )
      ).rows[0];
      if (quantity > Number(issued.quantity) - Number(returned.quantity))
        throw new AppError(
          "Lượng hoàn vượt phần đã xuất chưa được hoàn của đơn.",
          409,
        );
    }
    const current = await stockRows(db);
    const eligible = current
      .filter(
        (r) =>
          r.ingredient_id === ingredientId &&
          (i.inventory_mode === "PANTRY"
            ? r.day <= input.day
            : r.day === input.day),
      )
      .sort((a, b) => a.day.localeCompare(b.day));
    const free =
      inventoryBudget(current, allocations, input.day).get(ingredientId) ?? 0;
    if (kind === "COUNT_GAIN" || kind === "RETURN_KIT")
      await db.query(
        "INSERT INTO inventory_stock(day,ingredient_id,adjustment) VALUES($1,$2,$3) ON CONFLICT(day,ingredient_id) DO UPDATE SET adjustment=inventory_stock.adjustment+EXCLUDED.adjustment",
        [input.day, ingredientId, quantity],
      );
    else {
      let left = quantity;
      for (const row of eligible) {
        const amount = Math.min(
          left,
          kind === "UNBLOCK"
            ? Number(row.blocked ?? 0)
            : Number(row.received) +
                Number(row.adjustment ?? 0) -
                Number(row.consumed) -
                Number(row.disposed ?? 0) -
                (kind === "BLOCK" ? Number(row.blocked ?? 0) : 0),
        );
        if (amount <= 0) continue;
        if (kind === "BLOCK")
          await db.query(
            "UPDATE inventory_stock SET blocked=blocked+$3 WHERE day=$1 AND ingredient_id=$2",
            [row.day, ingredientId, amount],
          );
        else if (kind === "UNBLOCK")
          await db.query(
            "UPDATE inventory_stock SET blocked=blocked-$3 WHERE day=$1 AND ingredient_id=$2",
            [row.day, ingredientId, amount],
          );
        else
          await db.query(
            "UPDATE inventory_stock SET disposed=disposed+$3,blocked=GREATEST(0,blocked-$3) WHERE day=$1 AND ingredient_id=$2",
            [row.day, ingredientId, amount],
          );
        left -= amount;
        if (left < 1e-8) break;
      }
      if (left > 1e-8)
        throw new AppError(
          "Lượng xử lý vượt số vật lý còn lại hoặc lượng đang chặn.",
          409,
        );
    }
    await db.query(
      "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,order_id,request_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        randomUUID(),
        input.day,
        ingredientId,
        kind,
        quantity,
        input.reason,
        s.user!.id,
        input.orderId ?? null,
        input.requestId,
      ],
    );
    await invalidateStockSales(db, input.day, i.inventory_mode === "PANTRY");
    return { ingredientId, freeBefore: free };
  }
  if (path === "kitchen/inventory-close") {
    if (!input.confirmed)
      throw new AppError(
        "Xác nhận đã đối chiếu toàn bộ tồn còn lại trước khi chốt.",
      );
    const report = await dayReconciliation(db, input.day);
    if (report.issues.length)
      throw new AppError(
        "Còn vấn đề đơn/hao hụt chưa xử lý, không thể chốt ngày.",
        409,
        { issues: report.issues },
      );
    const holds = allocations.filter((a) => a.day === input.day);
    const deliveries = (
      await db.query(
        "SELECT d.id,d.status FROM deliveries d JOIN orders o ON o.id=d.order_id WHERE d.day=$1 AND NOT o.kitchen_archived AND d.status NOT IN ('HANDED_OFF','DELIVERED','CANCELLED')",
        [input.day],
      )
    ).rows;
    if (holds.length || deliveries.length)
      throw new AppError(
        "Còn đơn giữ hàng hoặc lượt giao chưa bàn giao. Xử lý trước khi chốt ngày.",
        409,
        { holds, deliveries },
      );
    const summary = inventorySummary(before, allocations, input.day);
    for (const item of summary.filter((r) => r.physical > 0)) {
      const decision = input.decisions?.find(
        (d) => d.ingredientId === item.ingredientId,
      );
      if (!decision || Math.abs(decision.quantity - item.physical) > 1e-8)
        throw new AppError(
          "Chọn kết quả cho toàn bộ tồn còn lại: " + item.name,
          422,
        );
      if (decision.action === "KEEP" && item.mode !== "PANTRY")
        throw new AppError(
          "Thực phẩm dùng đúng ngày không tự chuyển tồn. Chọn trả nhà cung cấp hoặc loại bỏ.",
          422,
        );
      if (decision.action !== "KEEP")
        await move(item.ingredientId, decision.action, decision.quantity);
    }
    await db.query(
      "INSERT INTO kitchen_day_closures(day,actor,note,summary) VALUES($1,$2,$3,$4) ON CONFLICT(day) DO UPDATE SET actor=$2,note=$3,summary=$4,created_at=now()",
      [
        input.day,
        s.user!.id,
        input.reason,
        { report, before: summary, decisions: input.decisions },
      ],
    );
  } else {
    if (!input.ingredientId || !input.kind || !input.quantity)
      throw new AppError("Chọn nguyên liệu, nghiệp vụ và lượng xử lý.");
    await move(input.ingredientId, input.kind, input.quantity);
  }
  const shortages = await refreshShortageIssues(db, s.user!.id);
  await db.query(
    "INSERT INTO kitchen_audit(id,request_id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      randomUUID(),
      input.requestId,
      path,
      s.user!.id,
      input.day,
      JSON.stringify(before),
      { request: input, shortages },
      input.reason,
    ],
  );
  await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
  return { ok: true, shortages };
}
