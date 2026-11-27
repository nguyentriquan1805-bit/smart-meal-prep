import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import {
  inventoryAction,
  inventoryRows,
  consumeDelivery,
} from "../src/lib/inventory";
import { stockShortages } from "../src/lib/stock-workflow";
import { updateIngredient } from "../src/lib/ingredient-service";
import { today, addDays } from "../src/lib/domain";
import type { Session } from "../src/lib/types";

const staff: Session = {
  hash: "qa",
  user: {
    id: "qa-manager",
    role: "KITCHEN",
    name: "QA",
    email: "qa@local.test",
  },
};
test("Phiếu nhận, bổ sung, sửa sai, hao hụt có nghĩa vụ thiếu; phiên bản nguyên liệu và chốt ngày", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const table of [
      "users",
      "ingredients",
      "recipes",
      "recipe_revisions",
      "inventory_stock",
      "inventory_days",
      "inventory_allocations",
      "inventory_state",
      "inventory_events",
      "inventory_receipts",
      "inventory_receipt_lines",
      "inventory_movements",
      "inventory_plan_weeks",
      "kitchen_menu_cycles",
      "kitchen_menu_days",
      "kitchen_menu_meals",
      "meal_kits",
      "delivery_shifts",
      "deliveries",
      "orders",
      "kitchen_order_issues",
      "kitchen_audit",
      "kitchen_day_closures",
    ])
      await db.query(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`,
      );
    await db.query("SET LOCAL search_path=pg_temp,public");
    await db.query(
      "INSERT INTO users(id,name,email,password_hash,role,kitchen_permissions) VALUES('qa-manager','QA','qa@local.test','disabled-test-password','KITCHEN',ARRAY['MANAGE']),('qa-receiver','QA','receive@local.test','disabled-test-password','KITCHEN',ARRAY['RECEIVE'])",
    );
    await db.query(
      "INSERT INTO ingredients SELECT * FROM public.ingredients WHERE id IN ('chicken','spice')",
    );
    await db.query(
      "UPDATE ingredients SET inventory_mode=CASE WHEN id='chicken' THEN 'DAILY' ELSE 'PANTRY' END",
    );
    await db.query("INSERT INTO inventory_state VALUES(1,1)");
    const day = today();
    const revision = async () =>
      Number(
        (await db.query("SELECT revision FROM inventory_state")).rows[0]
          .revision,
      );
    // Savepoints model the rollback of an HTTP transaction, including partial loops.
    const act = async (path: string, body: object, s = staff) => {
      await db.query("SAVEPOINT operation");
      try {
        const r = await inventoryAction(
          "kitchen/inventory-" + path,
          body,
          s,
          db,
        );
        await db.query("RELEASE SAVEPOINT operation");
        return r;
      } catch (e) {
        await db.query("ROLLBACK TO SAVEPOINT operation");
        throw e;
      }
    };
    const stock = async () =>
      (await inventoryRows(db)).find(
        (r) => r.day === day && r.ingredient_id === "chicken",
      )!;
    const received = async () => Number((await stock()).received);
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,planned) VALUES($1,'chicken',5000)",
      [day],
    );
    const initial = {
      day,
      requestId: crypto.randomUUID(),
      revision: await revision(),
      rows: [{ ingredientId: "chicken", quantity: 4000 }],
    };
    await act("reconcile", initial);
    await act("reconcile", initial);
    assert.equal(await received(), 4000);
    const extra = {
      day,
      requestId: crypto.randomUUID(),
      revision: await revision(),
      rows: [{ ingredientId: "chicken", quantity: 2000 }],
    };
    await act("receive", extra);
    await act("receive", extra);
    assert.equal(await received(), 6000);
    await assert.rejects(
      act("receive", { ...extra, requestId: crypto.randomUUID() }),
      /Kho đã thay đổi/,
    );
    await assert.rejects(
      act("reconcile", {
        day,
        revision: await revision(),
        requestId: crypto.randomUUID(),
        rows: [{ ingredientId: "chicken", quantity: 5500 }],
      }),
      /lý do/,
    );
    await act("reconcile", {
      day,
      revision: await revision(),
      requestId: crypto.randomUUID(),
      reason: "Đọc sai số cân ở phiếu đầu",
      rows: [{ ingredientId: "chicken", quantity: 5500 }],
    });
    assert.equal(await received(), 5500);
    const receipts = (
      await db.query(
        "SELECT r.kind,l.quantity,l.before_quantity,l.after_quantity FROM inventory_receipts r JOIN inventory_receipt_lines l ON l.receipt_id=r.id ORDER BY r.created_at,r.id",
      )
    ).rows;
    assert.equal(receipts.length, 3);
    assert.ok(
      receipts.some(
        (r) =>
          r.kind === "SUPPLEMENT" &&
          Number(r.quantity) === 2000 &&
          Number(r.after_quantity) === 6000,
      ),
    );
    assert.ok(
      receipts.some(
        (r) =>
          r.kind === "CORRECTION" &&
          Number(r.quantity) === -500 &&
          Number(r.before_quantity) === 6000,
      ),
    );
    await db.query(
      "INSERT INTO inventory_allocations VALUES('qa-order',$1,'LUNCH','chicken',3000,'RESERVED')",
      [day],
    );
    const loss = {
      day,
      revision: await revision(),
      requestId: crypto.randomUUID(),
      ingredientId: "chicken",
      quantity: 3500,
      kind: "WASTE",
      reason: "Hàng hỏng kiểm tra khi mở thùng",
    };
    await act("movement", loss);
    await act("movement", loss);
    assert.equal(Number((await stock()).disposed), 3500);
    assert.equal((await stockShortages(db))[0].shortage, 1000);
    assert.deepEqual((await stockShortages(db))[0].orders, ["qa-order"]);
    assert.equal(
      (
        await db.query(
          "SELECT count(*) FROM kitchen_order_issues WHERE status='OPEN'",
        )
      ).rows[0].count,
      "1",
    );
    await assert.rejects(
      consumeDelivery(db, "qa-order", day, "LUNCH"),
      /thiếu hụt/,
    );
    assert.equal(Number((await stock()).consumed), 0);
    await act("receive", {
      day,
      revision: await revision(),
      requestId: crypto.randomUUID(),
      rows: [{ ingredientId: "chicken", quantity: 1000 }],
    });
    assert.deepEqual(await stockShortages(db), []);
    assert.equal(
      (await db.query("SELECT status FROM kitchen_order_issues")).rows[0]
        .status,
      "RESOLVED",
    );
    await consumeDelivery(db, "qa-order", day, "LUNCH");
    await consumeDelivery(db, "qa-order", day, "LUNCH");
    assert.equal(Number((await stock()).consumed), 3000);
    await assert.rejects(
      act("movement", {
        ...loss,
        revision: await revision(),
        requestId: crypto.randomUUID(),
        quantity: 1,
      }),
      /vượt số vật lý/,
    );
    const lowStaff = { ...staff, user: { ...staff.user!, id: "qa-receiver" } };
    await assert.rejects(
      act("clear-preview", { day, target: "ACTUAL", scope: "DAY" }, lowStaff),
      /MANAGE/,
    );
    await assert.rejects(
      act("movement", {
        ...loss,
        day: addDays(day, 1),
        revision: await revision(),
        requestId: crypto.randomUUID(),
      }),
      /ngày thực tế/,
    );
    // Make the unknown ingredient complete without changing its stable ID.
    await db.query(
      "INSERT INTO recipes(id,name,status,data) VALUES('qa-recipe','QA','APPROVED',$1)",
      [{ parts: [{ ingredientId: "chicken", quantity: 100 }] }],
    );
    await db.query(
      "UPDATE ingredients SET data_status='UNKNOWN',weight_basis='UNCONFIRMED' WHERE id='chicken'",
    );
    const before = (
      await db.query("SELECT * FROM ingredients WHERE id='chicken'")
    ).rows[0];
    const ingredient = {
      id: "chicken",
      version: before.version,
      name: before.name,
      unit: before.unit,
      kcal: Number(before.kcal_100),
      step: Number(before.step),
      allergens: before.allergens,
      constituents: before.constituents,
      source: "Bếp xác nhận theo nhãn thực phẩm",
      dataStatus: "KNOWN",
      dietaryClass: "MEAT",
      inventoryMode: "DAILY",
      category: "Thịt gia cầm",
      weightBasis: "RAW",
      conversions: [{ unit: "khay", factor: 500, source: "Nhãn khay 500g" }],
      reason: "Hoàn thiện thông tin theo nhãn",
    };
    const changed = await updateIngredient(ingredient, staff, db);
    assert.deepEqual(changed.affectedRecipes, ["qa-recipe"]);
    const updated = (
      await db.query("SELECT * FROM ingredients WHERE id='chicken'")
    ).rows[0];
    assert.equal(updated.id, "chicken");
    assert.equal(updated.weight_basis, "RAW");
    assert.equal(updated.conversions[0].factor, 500);
    assert.equal(
      (await db.query("SELECT status FROM recipes WHERE id='qa-recipe'"))
        .rows[0].status,
      "DRAFT",
    );
    assert.equal(
      (
        await db.query(
          "SELECT status FROM recipe_revisions WHERE recipe_id='qa-recipe' AND version=1",
        )
      ).rows[0].status,
      "APPROVED",
    );
    await assert.rejects(
      updateIngredient(ingredient, staff, db),
      /đã thay đổi/,
    );
    await assert.rejects(
      updateIngredient(
        { ...ingredient, version: updated.version, unit: "ml" },
        staff,
        db,
      ),
      /lịch sử xuất/,
    );
    await act("receive", {
      day,
      revision: await revision(),
      requestId: crypto.randomUUID(),
      rows: [
        { ingredientId: "chicken", quantity: 100 },
        { ingredientId: "spice", quantity: 50 },
      ],
    });
    const closure = async (decisions: object[]) =>
      act("close", {
        day,
        revision: await revision(),
        requestId: crypto.randomUUID(),
        confirmed: true,
        decisions,
        reason: "Đối chiếu toàn bộ hàng cuối ngày",
      });
    await assert.rejects(closure([]), /toàn bộ tồn/);
    await assert.rejects(
      closure([
        { ingredientId: "chicken", quantity: 100, action: "KEEP" },
        { ingredientId: "spice", quantity: 50, action: "KEEP" },
      ]),
      /không tự chuyển tồn/,
    );
    await closure([
      { ingredientId: "chicken", quantity: 100, action: "OTHER_EXIT" },
      { ingredientId: "spice", quantity: 50, action: "KEEP" },
    ]);
    assert.equal(
      (await db.query("SELECT count(*) FROM kitchen_day_closures")).rows[0]
        .count,
      "1",
    );
    assert.equal(Number((await stock()).consumed), 3000);
  } finally {
    await db.query("ROLLBACK");
    db.release();
  }
});

test("Chuyển tồn ngày trước sang hôm nay (KEEP) cộng vào tổng có và trừ dần, DISCARD hủy tồn cũ", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const table of [
      "users",
      "ingredients",
      "recipes",
      "recipe_revisions",
      "inventory_stock",
      "inventory_days",
      "inventory_allocations",
      "inventory_state",
      "inventory_events",
      "inventory_receipts",
      "inventory_receipt_lines",
      "inventory_movements",
      "inventory_plan_weeks",
      "kitchen_menu_cycles",
      "kitchen_menu_days",
      "kitchen_menu_meals",
      "meal_kits",
      "delivery_shifts",
      "deliveries",
      "orders",
      "kitchen_order_issues",
      "kitchen_audit",
      "kitchen_day_closures",
    ])
      await db.query(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`,
      );
    await db.query("SET LOCAL search_path=pg_temp,public");
    await db.query(
      "INSERT INTO users(id,name,email,password_hash,role,kitchen_permissions) VALUES('qa-manager','QA','qa@local.test','disabled-test-password','KITCHEN',ARRAY['RECEIVE','PREP','MANAGE'])",
    );
    await db.query(
      "INSERT INTO ingredients SELECT * FROM public.ingredients WHERE id IN ('chicken','fish','spice')",
    );
    await db.query(
      "UPDATE ingredients SET inventory_mode=CASE WHEN id IN ('chicken','fish') THEN 'DAILY' ELSE 'PANTRY' END",
    );
    await db.query("INSERT INTO inventory_state VALUES(1,1)");
    const d1 = addDays(today(), -1);
    const d2 = today();
    const rev = async () =>
      Number((await db.query("SELECT revision FROM inventory_state")).rows[0].revision);

    await inventoryAction(
      "kitchen/inventory-receive",
      {
        day: d1,
        requestId: crypto.randomUUID(),
        revision: await rev(),
        rows: [
          { ingredientId: "chicken", quantity: 1000 },
          { ingredientId: "fish", quantity: 500 },
        ],
      },
      staff,
      db,
    );
    // Giữ chicken sang d2 (kết hợp với nhập đầu ngày d2) và bỏ fish
    await inventoryAction(
      "kitchen/inventory-carryover",
      {
        day: d2,
        requestId: crypto.randomUUID(),
        revision: await rev(),
        items: [
          { ingredientId: "chicken", sourceDay: d1, action: "KEEP", quantity: 1000 },
          { ingredientId: "fish", sourceDay: d1, action: "DISCARD", quantity: 500 },
        ],
      },
      staff,
      db,
    );
    await inventoryAction(
      "kitchen/inventory-receive",
      {
        day: d2,
        requestId: crypto.randomUUID(),
        revision: await rev(),
        rows: [{ ingredientId: "chicken", quantity: 500 }],
      },
      staff,
      db,
    );
    // Trừ dần 1200 từ tổng có 1500 (1000 giữ sang + 500 nhập đầu ngày)
    await inventoryAction(
      "kitchen/inventory-issue",
      {
        day: d2,
        requestId: crypto.randomUUID(),
        revision: await rev(),
        rows: [{ ingredientId: "chicken", quantity: 1200 }],
      },
      staff,
      db,
    );

    const rowsAfter = await inventoryRows(db);
    const chickenD1 = rowsAfter.find((r) => r.day === d1 && r.ingredient_id === "chicken")!;
    const chickenD2 = rowsAfter.find((r) => r.day === d2 && r.ingredient_id === "chicken")!;
    const fishD1 = rowsAfter.find((r) => r.day === d1 && r.ingredient_id === "fish")!;
    assert.equal(Number(chickenD1.received) + Number(chickenD1.adjustment), 0);
    assert.equal(Number(chickenD2.adjustment), 1000);
    assert.equal(Number(chickenD2.received), 500);
    assert.equal(Number(chickenD2.consumed), 1200);
    assert.equal(Number(fishD1.disposed), 500);

    // Kiểm tra kết sổ ngày: đẩy toàn bộ phần dư từ d2 sang d3
    const d3 = addDays(d2, 1);
    const rollover = await inventoryAction(
      "kitchen/inventory-day-rollover",
      {
        day: d2,
        requestId: crypto.randomUUID(),
        revision: await rev(),
      },
      staff,
      db,
    );
    assert.equal(
      "movedCount" in rollover ? rollover.movedCount : undefined,
      1,
    );
    const afterRollover = await inventoryRows(db);
    const chickenD2Closed = afterRollover.find(
      (r) => r.day === d2 && r.ingredient_id === "chicken",
    )!;
    const chickenD3Opened = afterRollover.find(
      (r) => r.day === d3 && r.ingredient_id === "chicken",
    )!;
    assert.equal(
      Number(chickenD2Closed.received) +
        Number(chickenD2Closed.adjustment) -
        Number(chickenD2Closed.consumed),
      0,
    );
    assert.equal(Number(chickenD3Opened.adjustment), 300);
  } finally {
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
  }
});
