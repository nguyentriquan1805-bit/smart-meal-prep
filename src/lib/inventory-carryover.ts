import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DB } from "./db";
import type { Session } from "./types";
import { AppError } from "./errors";
import { addDays, today } from "./domain";
import {
  canonical,
  invalidateStockSales,
  refreshShortageIssues,
  stockDay,
  stockRows,
} from "./stock-workflow";

const carryoverSchema = z.object({
  day: stockDay,
  requestId: z.uuid(),
  revision: z.number().int(),
  reason: z.string().trim().min(3).max(500).optional(),
  items: z
    .array(
      z.object({
        ingredientId: z.string().min(1),
        sourceDay: stockDay,
        action: z.enum(["KEEP", "DISCARD"]),
        quantity: z.number().positive().max(10000000),
      }),
    )
    .min(1)
    .max(200),
});

/**
 * Xử lý tồn kho từ ngày trước (`sourceDay < day`) chuyển sang ngày `day`:
 * - KEEP: trừ phần dư khỏi `sourceDay` (`adjustment`) và cộng vào `day` (`adjustment`), ghi movement CARRYOVER_OUT / CARRYOVER_IN.
 * - DISCARD: ghi nhận hủy (`disposed`) trên `sourceDay` bằng movement `WASTE`.
 */
export async function carryoverInventory(
  db: DB,
  raw: unknown,
  s: Session,
  revision: number,
) {
  const input = carryoverSchema.parse(raw);
  if (input.day > addDays(today(), 14) || input.day < addDays(today(), -30)) {
    throw new AppError("Chọn ngày trong khoảng 30 ngày qua đến 14 ngày tới.");
  }
  const previous = (
    await db.query("SELECT * FROM kitchen_audit WHERE request_id=$1", [
      input.requestId,
    ])
  ).rows[0];
  if (previous) {
    if (
      previous.kind !== "kitchen/inventory-carryover" ||
      JSON.stringify(canonical(previous.after_data.request)) !==
        JSON.stringify(canonical(input))
    ) {
      throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
    }
    return { ok: true, reused: true };
  }
  if (revision !== input.revision) {
    throw new AppError("Kho đã thay đổi; tải lại dữ liệu trước khi xử lý.", 409);
  }
  const before = await stockRows(db);
  for (const item of input.items) {
    if (item.sourceDay >= input.day || item.sourceDay < addDays(input.day, -7)) {
      throw new AppError(
        `Ngày nguồn (${item.sourceDay}) phải nằm trong vòng 7 ngày trước ngày ${input.day}.`,
      );
    }
    const ing = (
      await db.query(
        "SELECT id, name, unit, inventory_mode FROM ingredients WHERE id=$1 AND archived_at IS NULL",
        [item.ingredientId],
      )
    ).rows[0] as
      | { id: string; name: string; unit: string; inventory_mode: "DAILY" | "PANTRY" }
      | undefined;
    if (!ing) throw new AppError("Nguyên liệu không có trong danh mục.", 422);
    if (ing.inventory_mode === "PANTRY") {
      throw new AppError(
        `${ing.name} đang ở chế độ dùng dần, tự động cộng tồn qua các ngày.`,
        422,
      );
    }
    const row = (
      await db.query(
        "SELECT * FROM inventory_stock WHERE day=$1 AND ingredient_id=$2 FOR UPDATE",
        [item.sourceDay, item.ingredientId],
      )
    ).rows[0];
    if (!row) {
      throw new AppError(
        `${ing.name}: không có tồn kho ngày ${item.sourceDay} để xử lý.`,
        409,
      );
    }
    const reserved = Number(
      (
        await db.query(
          "SELECT COALESCE(SUM(quantity),0) quantity FROM inventory_allocations WHERE day=$1 AND ingredient_id=$2 AND status='RESERVED'",
          [item.sourceDay, item.ingredientId],
        )
      ).rows[0].quantity,
    );
    const freeOnSource =
      Number(row.received) +
      Number(row.adjustment ?? 0) -
      Number(row.consumed) -
      Number(row.blocked ?? 0) -
      Number(row.disposed ?? 0) -
      reserved;
    if (item.quantity > freeOnSource + 1e-8) {
      throw new AppError(
        `${ing.name}: lượng xử lý (${item.quantity} ${ing.unit}) vượt phần tồn còn lại ngày ${item.sourceDay} (${Math.max(0, freeOnSource)} ${ing.unit}).`,
        409,
      );
    }
    if (item.action === "KEEP") {
      await db.query(
        "UPDATE inventory_stock SET adjustment=adjustment-$3 WHERE day=$1 AND ingredient_id=$2",
        [item.sourceDay, item.ingredientId, item.quantity],
      );
      await db.query(
        "INSERT INTO inventory_stock(day,ingredient_id,adjustment) VALUES($1,$2,$3) ON CONFLICT(day,ingredient_id) DO UPDATE SET adjustment=inventory_stock.adjustment+EXCLUDED.adjustment",
        [input.day, item.ingredientId, item.quantity],
      );
      await db.query(
        "INSERT INTO delivery_shifts(day,shift,capacity,booked) VALUES($1,'LUNCH',40,0),($1,'EVENING',40,0) ON CONFLICT DO NOTHING",
        [input.day],
      );
      await db.query(
        "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,request_id) VALUES($1,$2,$3,'CARRYOVER_OUT',$4,$5,$6,$7)",
        [
          randomUUID(),
          item.sourceDay,
          item.ingredientId,
          item.quantity,
          `Chuyển tồn sang ngày ${input.day}${input.reason ? " · " + input.reason : ""}`,
          s.user!.id,
          input.requestId,
        ],
      );
      await db.query(
        "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,request_id) VALUES($1,$2,$3,'CARRYOVER_IN',$4,$5,$6,$7)",
        [
          randomUUID(),
          input.day,
          item.ingredientId,
          item.quantity,
          `Giữ từ ngày ${item.sourceDay}${input.reason ? " · " + input.reason : ""}`,
          s.user!.id,
          input.requestId,
        ],
      );
      await invalidateStockSales(db, item.sourceDay, false);
      await invalidateStockSales(db, input.day, false);
    } else {
      await db.query(
        "UPDATE inventory_stock SET disposed=disposed+$3 WHERE day=$1 AND ingredient_id=$2",
        [item.sourceDay, item.ingredientId, item.quantity],
      );
      await db.query(
        "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,request_id) VALUES($1,$2,$3,'WASTE',$4,$5,$6,$7)",
        [
          randomUUID(),
          item.sourceDay,
          item.ingredientId,
          item.quantity,
          input.reason ||
            `Loại bỏ tồn ngày ${item.sourceDay} không chuyển sang ${input.day}`,
          s.user!.id,
          input.requestId,
        ],
      );
      await invalidateStockSales(db, item.sourceDay, false);
    }
  }
  const shortages = await refreshShortageIssues(db, s.user!.id);
  await db.query(
    "INSERT INTO kitchen_audit(id,request_id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      randomUUID(),
      input.requestId,
      "kitchen/inventory-carryover",
      s.user!.id,
      input.day,
      JSON.stringify(before),
      { request: input, shortages },
      input.reason || `Xử lý tồn ngày trước sang ${input.day}`,
    ],
  );
  await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
  return { ok: true, count: input.items.length, shortages };
}

const rolloverSchema = z.object({
  day: stockDay,
  requestId: z.uuid(),
  revision: z.number().int(),
  note: z.string().trim().min(3).max(500).optional(),
});

/**
 * Kết sổ cuối ngày `day`: đẩy toàn bộ tồn khả dụng chưa giữ đơn của ngày `day`
 * sang ngày kế tiếp `day + 1`, đồng thời ghi nhận vào `kitchen_day_closures`.
 */
export async function rolloverDayInventory(
  db: DB,
  raw: unknown,
  s: Session,
  revision: number,
) {
  const input = rolloverSchema.parse(raw);
  if (input.day > addDays(today(), 14) || input.day < addDays(today(), -30)) {
    throw new AppError(
      "Chỉ kết sổ trong vòng 30 ngày qua đến 14 ngày tới.",
    );
  }
  const previous = (
    await db.query("SELECT * FROM kitchen_audit WHERE request_id=$1", [
      input.requestId,
    ])
  ).rows[0];
  if (previous) {
    if (
      previous.kind !== "kitchen/inventory-day-rollover" ||
      JSON.stringify(canonical(previous.after_data.request)) !==
        JSON.stringify(canonical(input))
    ) {
      throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
    }
    return { ok: true, reused: true };
  }
  if (revision !== input.revision) {
    throw new AppError("Kho đã thay đổi; tải lại trước khi kết sổ ngày.", 409);
  }

  const nextDay = addDays(input.day, 1);
  const before = await stockRows(db);
  const dayRows = (
    await db.query(
      "SELECT s.*, i.name, i.unit, i.inventory_mode FROM inventory_stock s JOIN ingredients i ON i.id=s.ingredient_id WHERE s.day=$1 AND i.archived_at IS NULL FOR UPDATE OF s",
      [input.day],
    )
  ).rows;
  const reservedRows = (
    await db.query(
      "SELECT ingredient_id, COALESCE(SUM(quantity),0) quantity FROM inventory_allocations WHERE day=$1 AND status='RESERVED' GROUP BY ingredient_id",
      [input.day],
    )
  ).rows as { ingredient_id: string; quantity: string }[];
  const reservedMap = new Map(
    reservedRows.map((r) => [r.ingredient_id, Number(r.quantity)]),
  );

  const moved: { ingredientId: string; name: string; unit: string; quantity: number }[] = [];
  for (const row of dayRows) {
    if (row.inventory_mode === "PANTRY") continue;
    const reserved = reservedMap.get(row.ingredient_id) ?? 0;
    const free =
      Math.round(
        (Number(row.received) +
          Number(row.adjustment ?? 0) -
          Number(row.consumed) -
          Number(row.blocked ?? 0) -
          Number(row.disposed ?? 0) -
          reserved) *
          1000,
      ) / 1000;
    if (free > 1e-6) {
      moved.push({
        ingredientId: row.ingredient_id,
        name: row.name,
        unit: row.unit,
        quantity: free,
      });
    }
  }

  const existingClosure = (
    await db.query("SELECT summary FROM kitchen_day_closures WHERE day=$1", [
      input.day,
    ])
  ).rows[0] as { summary?: { moved?: typeof moved } } | undefined;

  if (existingClosure && moved.length === 0) {
    throw new AppError(
      `Ngày ${input.day} đã kết sổ và không còn tồn mới để chuyển sang ${nextDay}.`,
      409,
    );
  }

  if (moved.length > 0) {
    const ids = moved.map((m) => m.ingredientId);
    const qtys = moved.map((m) => m.quantity);
    await db.query(
      "UPDATE inventory_stock SET adjustment=adjustment-t.q FROM unnest($2::text[],$3::numeric[]) AS t(i,q) WHERE inventory_stock.day=$1 AND inventory_stock.ingredient_id=t.i",
      [input.day, ids, qtys],
    );
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,adjustment) SELECT $1,i,q FROM unnest($2::text[],$3::numeric[]) AS t(i,q) ON CONFLICT(day,ingredient_id) DO UPDATE SET adjustment=inventory_stock.adjustment+EXCLUDED.adjustment",
      [nextDay, ids, qtys],
    );
    await db.query(
      "INSERT INTO delivery_shifts(day,shift,capacity,booked) VALUES($1,'LUNCH',40,0),($1,'EVENING',40,0) ON CONFLICT DO NOTHING",
      [nextDay],
    );
    await db.query(
      "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,request_id) SELECT gen_random_uuid()::text,$1,t.i,'CARRYOVER_OUT',t.q,$4,$5,$6 FROM unnest($2::text[],$3::numeric[]) AS t(i,q)",
      [
        input.day,
        ids,
        qtys,
        `Kết sổ ngày ${input.day} · đẩy tồn sang ${nextDay}`,
        s.user!.id,
        input.requestId,
      ],
    );
    await db.query(
      "INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,request_id) SELECT gen_random_uuid()::text,$1,t.i,'CARRYOVER_IN',t.q,$4,$5,$6 FROM unnest($2::text[],$3::numeric[]) AS t(i,q)",
      [
        nextDay,
        ids,
        qtys,
        `Nhận tồn kết sổ từ ngày ${input.day}`,
        s.user!.id,
        input.requestId,
      ],
    );
    await invalidateStockSales(db, input.day, false);
    await invalidateStockSales(db, nextDay, false);
  }

  const mergedMap = new Map<
    string,
    { ingredientId: string; name: string; unit: string; quantity: number }
  >();
  for (const prev of existingClosure?.summary?.moved ?? []) {
    mergedMap.set(prev.ingredientId, { ...prev, quantity: Number(prev.quantity) });
  }
  for (const cur of moved) {
    const prev = mergedMap.get(cur.ingredientId);
    mergedMap.set(cur.ingredientId, {
      ...cur,
      quantity: Math.round(((prev?.quantity ?? 0) + cur.quantity) * 1000) / 1000,
    });
  }
  const mergedMoved = [...mergedMap.values()];

  const note =
    input.note || `Kết sổ ngày ${input.day} · chuyển ${mergedMoved.length} món sang ${nextDay}`;
  await db.query(
    "INSERT INTO kitchen_day_closures(day,actor,note,summary) VALUES($1,$2,$3,$4) ON CONFLICT(day) DO UPDATE SET actor=$2,note=$3,summary=$4,created_at=now()",
    [
      input.day,
      s.user!.id,
      note,
      { nextDay, movedCount: mergedMoved.length, moved: mergedMoved },
    ],
  );
  const shortages = await refreshShortageIssues(db, s.user!.id);
  await db.query(
    "INSERT INTO kitchen_audit(id,request_id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
    [
      randomUUID(),
      input.requestId,
      "kitchen/inventory-day-rollover",
      s.user!.id,
      input.day,
      JSON.stringify(before),
      { request: input, moved, shortages },
      note,
    ],
  );
  await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
  return { ok: true, day: input.day, nextDay, movedCount: moved.length, shortages };
}
