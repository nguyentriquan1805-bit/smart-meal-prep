import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import {
  inventoryAction,
  inventoryRows,
  inventoryAllocations,
  consumeDelivery,
  inventoryFailures,
} from "../src/lib/inventory";
import { inventoryBudget } from "../src/lib/inventory-budget";
import { today, addDays } from "../src/lib/domain";
import type { Session, Meal } from "../src/lib/types";
import { importStock, type ImportRow } from "../src/lib/stock-import";
const staff: Session = {
  hash: "inventory-test",
  user: {
    id: "demo-kitchen",
    name: "QA",
    email: "bep@mealprep.vn",
    role: "KITCHEN",
  },
};
test("Thực nhập lặp không cộng hai lần; xuất sơ chế trừ FIFO một lần; xóa có phạm vi và chặn tồn đã giữ", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    // Session-local tables shadow production. Clear tests never touch real stock.
    for (const name of [
      "inventory_receipts",
      "inventory_receipt_lines",
      "inventory_movements",
      "kitchen_order_issues",
      "kitchen_audit",
      "ingredients",
      "inventory_stock",
      "inventory_days",
      "inventory_allocations",
      "inventory_state",
      "inventory_events",
      "inventory_plan_weeks",
      "stock_imports",
      "kitchen_menu_days",
      "kitchen_menu_meals",
      "meal_kits",
      "delivery_shifts",
    ])
      await db.query(
        `CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`,
      );
    await db.query("SET LOCAL search_path=pg_temp,public");
    await db.query(
      "INSERT INTO ingredients SELECT * FROM public.ingredients WHERE id IN ('chicken','spice')",
    );
    await db.query(
      "UPDATE ingredients SET inventory_mode=CASE WHEN id='chicken' THEN 'DAILY' ELSE 'PANTRY' END",
    );
    await db.query("INSERT INTO inventory_state VALUES(1,1)");
    const day = today(),
      previous = addDays(day, -1);
    const { weekStart } = await import("../src/lib/domain");
    const week = weekStart(day);
    const plan = (d: string, q: number): ImportRow => ({
      row: 2,
      ingredientId: "chicken",
      name: "Thịt gà",
      day: d,
      unit: "g",
      quantity: q,
      originalUnit: "g",
      originalQuantity: q,
    });
    await importStock(
      [plan(week, 100), plan(addDays(week, 1), 200)],
      "hash-a",
      "qa.xlsx",
      "demo-kitchen",
      week,
      db,
    );
    assert.equal(
      (await inventoryRows(db)).find((r) => r.day === week)!.planned,
      "100",
    );
    assert.equal(
      (await inventoryRows(db)).find((r) => r.day === addDays(week, 1))!
        .planned,
      "200",
    );
    assert.ok((await inventoryRows(db)).every((r) => r.received === "0"));
    assert.equal(
      (
        await importStock(
          [plan(week, 100)],
          "hash-a",
          "qa.xlsx",
          "demo-kitchen",
          week,
          db,
        )
      ).alreadyImported,
      true,
    );
    await assert.rejects(
      importStock(
        [plan(addDays(week, 7), 100)],
        "hash-b",
        "qa.xlsx",
        "demo-kitchen",
        week,
        db,
      ),
      /trong tuần/,
    );
    const act = (path: string, body: unknown) =>
      inventoryAction("kitchen/inventory-" + path, body, staff, db);
    const payload = {
      day,
      requestId: crypto.randomUUID(),
      rows: [
        { ingredientId: "chicken", quantity: 500 },
        { ingredientId: "spice", quantity: 50 },
      ],
    };
    await act("receive", payload);
    await act("receive", payload);
    assert.equal(
      Number(
        (await inventoryRows(db)).find(
          (r) => r.ingredient_id === "chicken" && r.day === day,
        )!.received,
      ),
      500,
    );
    await assert.rejects(
      act("receive", {
        ...payload,
        day: addDays(day, 1),
        requestId: crypto.randomUUID(),
      }),
      /tương lai/,
    );
    await assert.rejects(
      act("receive", {
        ...payload,
        rows: [{ ingredientId: "chicken", quantity: 1 }],
      }),
      /dữ liệu khác/,
    );
    await act("receive", {
      day: previous,
      requestId: crypto.randomUUID(),
      rows: [{ ingredientId: "spice", quantity: 20 }],
    });
    await db.query(
      "INSERT INTO inventory_allocations VALUES('qa', $1,'LUNCH','chicken',200,'RESERVED'),('qa',$1,'LUNCH','spice',30,'RESERVED')",
      [day],
    );
    const preview = await act("clear-preview", {
      target: "ACTUAL",
      scope: "DAY",
      day,
    });
    assert.equal("blocked" in preview && preview.blocked, true);
    await assert.rejects(
      act("clear", {
        target: "ACTUAL",
        scope: "DAY",
        day,
        revision: "revision" in preview ? preview.revision : 0,
        confirmation: "XÓA",
      }),
      /chưa đóng gói/,
    );
    await consumeDelivery(db, "qa", day, "LUNCH");
    await consumeDelivery(db, "qa", day, "LUNCH");
    const rows = await inventoryRows(db);
    assert.equal(
      rows.find((r) => r.day === previous && r.ingredient_id === "spice")!
        .consumed,
      "20",
    );
    assert.equal(
      rows.find((r) => r.day === day && r.ingredient_id === "spice")!.consumed,
      "10",
    );
    assert.equal(
      inventoryBudget(rows, await inventoryAllocations(db), day).get("chicken"),
      300,
    );
    const fakeMeal = {
      deliveryDay: addDays(day, 1),
      name: "QA",
      parts: [{ id: "chicken", quantity: 1 }],
      day: addDays(day, 1),
    } as Meal;
    assert.ok((await inventoryFailures(db, [fakeMeal])).length);
    const fresh = await act("clear-preview", {
      target: "ACTUAL",
      scope: "DAY",
      day,
    });
    await act("clear", {
      target: "ACTUAL",
      scope: "DAY",
      day,
      revision: "revision" in fresh ? fresh.revision : 0,
      confirmation: "XÓA",
    });
    assert.equal(
      inventoryBudget(await inventoryRows(db), [], day).get("chicken"),
      0,
    );
    assert.equal(
      Number(
        (await db.query("SELECT count(*) FROM ingredients")).rows[0].count,
      ),
      2,
    );
    await assert.rejects(
      act("clear", {
        target: "PLANS",
        scope: "ALL",
        day,
        revision: 1,
        confirmation: "XÓA",
      }),
      /Kho đã thay đổi/,
    );
    const all = await act("clear-preview", {
      target: "CATALOG",
      scope: "ALL",
      day,
    });
    await act("clear", {
      target: "CATALOG",
      scope: "ALL",
      day,
      revision: "revision" in all ? all.revision : 0,
      confirmation: "XÓA",
    });
    assert.equal(
      (await db.query("SELECT * FROM ingredients WHERE archived_at IS NULL"))
        .rowCount,
      0,
    );
    assert.equal((await db.query("SELECT * FROM inventory_days")).rowCount, 0);
  } finally {
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
  }
});
