import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { inventoryAction, inventoryRows } from "../src/lib/inventory";
import { inventoryBudget } from "../src/lib/inventory-budget";
import { today, weekStart, addDays } from "../src/lib/domain";
import type { Session } from "../src/lib/types";
const staff: Session = {
  hash: "qa",
  user: {
    id: "demo-kitchen",
    role: "KITCHEN",
    name: "QA",
    email: "bep@mealprep.vn",
  },
};
test("Ghi đè thực nhập ngày thay cho dự kiến; thêm/bỏ/sửa, chống ghi đè cũ, không giảm dưới xuất/giữ đơn", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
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
      "kitchen_menu_days",
      "kitchen_menu_meals",
      "kitchen_menu_cycles",
      "meal_kits",
      "delivery_shifts",
    ])
      await db.query(
        `CREATE TEMP TABLE ${name} (LIKE public.${name} INCLUDING ALL) ON COMMIT DROP`,
      );
    await db.query("SET LOCAL search_path=pg_temp,public");
    await db.query(
      "INSERT INTO ingredients SELECT * FROM public.ingredients WHERE id IN ('chicken','rice','spice')",
    );
    await db.query(
      "UPDATE ingredients SET inventory_mode=CASE WHEN id='chicken' THEN 'DAILY' ELSE 'PANTRY' END",
    );
    await db.query("INSERT INTO inventory_state VALUES(1,1)");
    const day = today();
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,planned) VALUES($1,'chicken',500),($1,'rice',200),($1,'spice',50)",
      [day],
    );
    await db.query(
      "INSERT INTO kitchen_menu_cycles(id,start_day,status,data,created_by) VALUES('qa',$1,'PUBLISHED','{}','demo-kitchen')",
      [weekStart(day)],
    );
    await db.query(
      "INSERT INTO kitchen_menu_days(cycle_id,day,published_by) VALUES('qa',$1,'demo-kitchen')",
      [day],
    );
    await db.query(
      "INSERT INTO meal_kits(id,name,active,data) VALUES('qa-kit','QA',true,$1)",
      [{ inventoryDay: day }],
    );
    const revision = async () =>
      Number(
        (await db.query("SELECT revision FROM inventory_state WHERE id=1"))
          .rows[0].revision,
      );
    const act = (body: unknown) =>
      inventoryAction(
        "kitchen/inventory-reconcile",
        { reason: "Đối chiếu sửa sai phiếu", ...(body as object) },
        staff,
        db,
      );
    const payload = {
      day,
      requestId: crypto.randomUUID(),
      revision: await revision(),
      rows: [
        { ingredientId: "chicken", quantity: 300 },
        { ingredientId: "spice", quantity: 30 },
      ],
    };
    await act(payload);
    assert.deepEqual(await act(payload), { ok: true, reused: true });
    let rows = await inventoryRows(db);
    assert.equal(
      rows.find((r) => r.ingredient_id === "chicken")!.received,
      "300",
    );
    assert.equal(
      rows.find((r) => r.ingredient_id === "chicken")!.planned,
      "500",
    );
    assert.equal(inventoryBudget(rows, [], day, true).get("rice"), 0);
    assert.equal(inventoryBudget(rows, [], day, true).get("chicken"), 300);
    assert.equal(
      (await db.query("SELECT * FROM kitchen_menu_days")).rowCount,
      0,
    );
    assert.equal(
      (await db.query("SELECT active FROM meal_kits WHERE id='qa-kit'")).rows[0]
        .active,
      false,
    );
    await assert.rejects(
      act({ ...payload, requestId: crypto.randomUUID() }),
      /Kho đã thay đổi/,
    );
    await act({
      day,
      requestId: crypto.randomUUID(),
      revision: await revision(),
      rows: [
        { ingredientId: "chicken", quantity: 200 },
        { ingredientId: "rice", quantity: 20 },
      ],
    });
    rows = await inventoryRows(db);
    assert.equal(
      rows.find((r) => r.ingredient_id === "chicken")!.received,
      "200",
    );
    assert.equal(rows.find((r) => r.ingredient_id === "spice")!.received, "0");
    assert.equal(inventoryBudget(rows, [], day, true).get("rice"), 20);
    await db.query(
      "UPDATE inventory_stock SET consumed=50 WHERE ingredient_id='chicken'",
    );
    await assert.rejects(
      act({
        day,
        requestId: crypto.randomUUID(),
        revision: await revision(),
        rows: [{ ingredientId: "chicken", quantity: 20 }],
      }),
      /đã xuất/,
    );
    assert.equal(
      (await inventoryRows(db)).find((r) => r.ingredient_id === "chicken")!
        .received,
      "200",
    );
    await db.query(
      "UPDATE inventory_stock SET consumed=0 WHERE ingredient_id='chicken'",
    );
    await db.query(
      "INSERT INTO inventory_allocations VALUES('qa-order',$1,'LUNCH','chicken',150,'RESERVED')",
      [day],
    );
    await assert.rejects(
      act({
        day,
        requestId: crypto.randomUUID(),
        revision: await revision(),
        rows: [{ ingredientId: "chicken", quantity: 100 }],
      }),
      /đang giữ cho đơn/,
    );
    await act({
      day,
      requestId: crypto.randomUUID(),
      revision: await revision(),
      rows: [{ ingredientId: "chicken", quantity: 175 }],
    });
    await db.query("UPDATE inventory_allocations SET status='RELEASED'");
    await act({
      day,
      requestId: crypto.randomUUID(),
      revision: await revision(),
      rows: [],
    });
    assert.ok((await inventoryRows(db)).every((r) => Number(r.received) === 0));
    assert.equal(
      inventoryBudget(await inventoryRows(db), [], day, true).get("chicken"),
      0,
    );
    // Carryover stock also protects quantities already promised on a later day.
    const oldDay = addDays(day, -1);
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,received) VALUES($1,'spice',100)",
      [oldDay],
    );
    await db.query(
      "INSERT INTO inventory_allocations VALUES('qa-pantry-order',$1,'LUNCH','spice',80,'RESERVED')",
      [day],
    );
    await assert.rejects(
      act({
        day: oldDay,
        requestId: crypto.randomUUID(),
        revision: await revision(),
        rows: [{ ingredientId: "spice", quantity: 40 }],
      }),
      /đang giữ cho đơn/,
    );
    await assert.rejects(
      act({
        day,
        requestId: crypto.randomUUID(),
        revision: await revision(),
        rows: [
          { ingredientId: "chicken", quantity: 10 },
          { ingredientId: "chicken", quantity: 20 },
        ],
      }),
      /một dòng/,
    );
  } finally {
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
  }
});
