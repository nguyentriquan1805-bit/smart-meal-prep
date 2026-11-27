import { refreshShortageIssues } from "../src/lib/stock-workflow";
import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import { kitchenOperation } from "../src/lib/kitchen-operations";
import { createKitchenKits } from "../src/lib/kitchen-kits";
import { kitChecks } from "../src/lib/kitchen-checks";
import { calculateMeal, today, addDays, totals } from "../src/lib/domain";
import type { Ingredient, Session, Recipe, DraftData } from "../src/lib/types";
const staff: Session = {
  hash: "qa",
  user: { id: "qa", name: "QA", role: "KITCHEN", email: "qa@local.test" },
};
test("Xuất sơ chế một lần, checklist lưu server, đóng không xuất lại, bàn giao theo lượt và hủy trước/sau xuất", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const table of [
      "users",
      "ingredients",
      "inventory_stock",
      "inventory_days",
      "inventory_allocations",
      "inventory_state",
      "inventory_movements",
      "kitchen_order_issues",
      "kitchen_audit",
      "deliveries",
      "orders",
      "kitchen_kits",
      "delivery_shifts",
      "order_revisions",
    ])
      await db.query(
        `CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`,
      );
    await db.query("SET LOCAL search_path=pg_temp,public");
    await db.query(
      "INSERT INTO users(id,name,email,password_hash,role,kitchen_permissions) VALUES('qa','QA','qa@local.test','test','KITCHEN',ARRAY['MANAGE'])",
    );
    await db.query(
      "INSERT INTO ingredients SELECT * FROM public.ingredients WHERE id IN ('chicken','rice')",
    );
    await db.query(
      "UPDATE ingredients SET weight_basis='RAW', inventory_mode='DAILY'",
    );
    await db.query("INSERT INTO inventory_state VALUES(1,1)");
    const day = today(),
      previous = addDays(day, -1);
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,received) VALUES($1,'chicken',1000),($1,'rice',1000)",
      [day],
    );
    await db.query(
      "INSERT INTO delivery_shifts(day,shift,capacity,capacity_servings,booked,booked_servings,prep_at) VALUES($1,'LUNCH',10,10,1,2,$2),($3,'EVENING',10,10,1,2,$2)",
      [day, day + "T00:00:00+07:00", previous],
    );
    const recipe: Recipe = {
      id: "recipe",
      version: 1,
      name: "Cơm gà thử",
      status: "APPROVED",
      data: {
        image: "/images/kit-open.png",
        description: "Thử cô lập",
        price: 75000,
        minutes: 25,
        tools: ["Nồi"],
        tags: [],
        openDays: [day],
        parts: [
          {
            ingredientId: "chicken",
            quantity: 100,
            min: 100,
            max: 100,
            prep: "Cắt miếng",
          },
          {
            ingredientId: "rice",
            quantity: 50,
            min: 50,
            max: 50,
            prep: "Vo gạo",
          },
        ],
        steps: [
          "Chuẩn bị nguyên liệu",
          "Nấu chín hoàn toàn",
          "Chia phần và kiểm tra",
        ],
      },
    };
    const ingredients = (await db.query("SELECT * FROM ingredients"))
      .rows as Ingredient[];
    const data: DraftData = totals({
      source: "PERSONALIZED",
      title: "Thử",
      servings: 2,
      meals: ["LUNCH", "DINNER"].map((meal) =>
        calculateMeal(recipe, ingredients, 2, {
          day: meal === "LUNCH" ? day : previous,
          meal: meal as "LUNCH" | "DINNER",
        }),
      ),
      subtotal: 0,
      shipping: 0,
      total: 0,
    });
    const recipient = {
      name: "Người thử",
      phone: "0000000000",
      address: "Địa chỉ kiểm thử",
      district: "Thử",
      note: "Không phải đơn thật",
    };
    await db.query(
      "INSERT INTO orders(id,user_id,draft_id,source,address,total,shipping,snapshot) VALUES('order','buyer','draft','PERSONALIZED',$1,$2,$3,$4)",
      [recipient, data.total, data.shipping, data],
    );
    await db.query(
      "INSERT INTO deliveries(id,order_id,day,shift) VALUES('lunch','order',$1,'LUNCH'),('dinner','order',$2,'EVENING')",
      [day, previous],
    );
    for (const shift of ["LUNCH", "EVENING"])
      for (const [id, q] of [
        ["chicken", 200],
        ["rice", 100],
      ])
        await db.query(
          "INSERT INTO inventory_allocations VALUES('order',$1,$2,$3,$4,'RESERVED')",
          [shift === "LUNCH" ? day : previous, shift, id, q],
        );
    await refreshShortageIssues(db, "qa");
    await createKitchenKits(db, "order", data, recipient);
    await createKitchenKits(db, "order", data, recipient);
    assert.equal(
      (await db.query("SELECT count(DISTINCT code) FROM kitchen_kits")).rows[0]
        .count,
      "2",
    );
    async function act(path: string, body: object) {
      await db.query("SAVEPOINT operation");
      try {
        const r = await kitchenOperation("kitchen/" + path, body, staff, db);
        await db.query("RELEASE SAVEPOINT operation");
        return r;
      } catch (e) {
        await db.query("ROLLBACK TO SAVEPOINT operation");
        throw e;
      }
    }
    const issue = {
      deliveryId: "lunch",
      version: 1,
      status: "PREPARING",
      confirmed: true,
      requestId: crypto.randomUUID(),
    };
    await act("delivery-status", issue);
    await act("delivery-status", issue);
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT SUM(consumed) consumed FROM inventory_stock WHERE ingredient_id='chicken'",
          )
        ).rows[0].consumed,
      ),
      200,
    );
    assert.equal(
      (await db.query("SELECT status FROM orders WHERE id='order'")).rows[0]
        .status,
      "CONFIRMED",
    );
    await assert.rejects(
      act("delivery-status", {
        deliveryId: "lunch",
        version: 2,
        status: "PACKED",
        requestId: crypto.randomUUID(),
      }),
      /chín mục/,
    );
    for (const check of Object.keys(kitChecks)) {
      const kit = (
        await db.query("SELECT * FROM kitchen_kits WHERE delivery_id='lunch'")
      ).rows[0];
      await act("kit-check", {
        kitId: kit.id,
        version: kit.version,
        check,
        checked: true,
        requestId: crypto.randomUUID(),
      });
    }
    const kit = (
      await db.query("SELECT * FROM kitchen_kits WHERE delivery_id='lunch'")
    ).rows[0];
    assert.equal(Object.values(kit.checklist).length, 9);
    assert.ok(kit.checklist.inspection.actor);
    assert.ok(kit.checklist.inspection.at);
    await assert.rejects(
      act("kit-check", {
        kitId: kit.id,
        version: 1,
        check: "dish",
        checked: false,
        requestId: crypto.randomUUID(),
      }),
      /đã thay đổi/,
    );
    await act("delivery-status", {
      deliveryId: "lunch",
      version: 2,
      status: "PACKED",
      requestId: crypto.randomUUID(),
    });
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT SUM(consumed) consumed FROM inventory_stock WHERE ingredient_id='chicken'",
          )
        ).rows[0].consumed,
      ),
      200,
    );
    await db.query("SAVEPOINT completed_leg");
    await act("delivery-status", {
      deliveryId: "lunch",
      version: 3,
      status: "HANDED_OFF",
      requestId: crypto.randomUUID(),
    });
    await act("delivery-status", {
      deliveryId: "lunch",
      version: 4,
      status: "DELIVERED",
      requestId: crypto.randomUUID(),
    });
    assert.equal(
      (await db.query("SELECT status FROM orders WHERE id='order'")).rows[0]
        .status,
      "CONFIRMED",
    );
    await db.query("ROLLBACK TO SAVEPOINT completed_leg");
    await db.query("RELEASE SAVEPOINT completed_leg");
    await act("delivery-status", {
      deliveryId: "dinner",
      version: 1,
      status: "CANCELLED",
      note: "Khách đã xác nhận hủy bữa tối",
      confirmed: true,
      requestId: crypto.randomUUID(),
    });
    assert.equal(
      (
        await db.query(
          "SELECT status FROM inventory_allocations WHERE shift='EVENING' LIMIT 1",
        )
      ).rows[0].status,
      "RELEASED",
    );
    assert.equal(
      (
        await db.query(
          "SELECT booked_servings FROM delivery_shifts WHERE shift='EVENING'",
        )
      ).rows[0].booked_servings,
      0,
    );
    assert.equal(
      (await db.query("SELECT status FROM orders WHERE id='order'")).rows[0]
        .status,
      "PACKED",
    );
    await act("delivery-status", {
      deliveryId: "lunch",
      version: 3,
      status: "CANCELLED",
      note: "Khách hủy sau khi đã xuất",
      confirmed: true,
      requestId: crypto.randomUUID(),
    });
    assert.equal(
      Number(
        (
          await db.query(
            "SELECT SUM(consumed) consumed FROM inventory_stock WHERE ingredient_id='chicken'",
          )
        ).rows[0].consumed,
      ),
      200,
    );
    assert.equal(
      (
        await db.query(
          "SELECT booked_servings FROM delivery_shifts WHERE shift='LUNCH'",
        )
      ).rows[0].booked_servings,
      2,
    );
    assert.equal(
      (await db.query("SELECT status FROM orders WHERE id='order'")).rows[0]
        .status,
      "CANCELLED",
    );
  } finally {
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
  }
});
