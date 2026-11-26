import { importSourceRecipe } from "../src/lib/source-import";
import { sealSourcePreview } from "../src/lib/source-preview";
import test from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/lib/db";
import {
  menuMealAction,
  offeredRecipes,
  configureService,
  serviceFailures,
} from "../src/lib/menu-meals";
import { saveRecipeVersion } from "../src/lib/recipe-versions";
import { today, weekStart, addDays } from "../src/lib/domain";
import { defaultKitchenConstraints } from "../src/lib/weekly-menu";
import type { Recipe, Session } from "../src/lib/types";
const staff: Session = {
  hash: "qa",
  user: { id: "qa", name: "QA", role: "KITCHEN", email: "qa@local.test" },
};
test("Duyệt nội dung từng bữa, thực nhập và cấu hình ca trước bán; dùng lại phiên bản và sửa riêng một ô", async () => {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    for (const table of [
      "users",
      "recipes",
      "recipe_revisions",
      "ingredients",
      "kitchen_menu_cycles",
      "kitchen_menu_meals",
      "inventory_state",
      "inventory_stock",
      "inventory_days",
      "inventory_allocations",
      "meal_kits",
      "delivery_shifts",
      "kitchen_audit",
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
    await db.query("UPDATE ingredients SET weight_basis='RAW'");
    await db.query("INSERT INTO inventory_state VALUES(1,1)");
    const day = today(),
      week = weekStart(day);
    const data: Recipe["data"] = {
      image: "/images/kit-open.png",
      description: "Công thức thử cô lập",
      price: 75000,
      minutes: 25,
      tools: ["Nồi"],
      tags: ["Món Việt"],
      openDays: [],
      menuOrigin: "CHEF",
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
        "Nấu nguyên liệu chín",
        "Chia phần và kiểm tra",
      ],
    };
    for (let i = 1; i <= 4; i++)
      await db.query(
        "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,'APPROVED',$3,'qa',now())",
        ["r" + i, "Món thử " + i, data],
      );
    const entries = ["LUNCH", "DINNER"].flatMap((meal) =>
      [1, 2, 3].map((option) => ({
        day,
        meal,
        option,
        recipeId: "r" + option,
        portions: 2,
      })),
    );
    await db.query(
      "INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES('cycle',$1,$2,'qa')",
      [
        week,
        {
          version: 2,
          entries,
          optionsPerMeal: 3,
          constraints: defaultKitchenConstraints,
        },
      ],
    );
    const sourceIngredients = (
      await db.query("SELECT * FROM ingredients ORDER BY id")
    ).rows;
    const source = {
      id: crypto.randomUUID(),
      hash: "a".repeat(64),
      url: "https://monngonmoingay.com/qa-source-draft/",
      provider: "Món Ngon Mỗi Ngày · Ajinomoto Việt Nam" as const,
      name: "Món nguồn QA không có tồn",
      servings: 1,
      minutes: 25,
      fetchedAt: new Date().toISOString(),
      instructionsComplete: true,
      ingredients: sourceIngredients.map((i) => ({
        text: i.name + " 100g",
        name: i.name,
        amount: 100,
        unit: "g" as const,
      })),
      steps: data.steps,
    };
    const imported = await importSourceRecipe(
      {
        previewToken: sealSourcePreview(source, "qa"),
        servings: 1,
        day,
        price: 75000,
        minutes: 25,
        tools: ["Nồi"],
        steps: data.steps,
        confirmed: true,
        mappings: sourceIngredients.map((i) => ({
          ingredientId: i.id,
          batchQuantity: 100,
        })),
      },
      "qa",
      sourceIngredients,
      db,
    );
    assert.equal(imported.recipe.status, "DRAFT");
    assert.equal(
      (await db.query("SELECT count(*) FROM inventory_stock")).rows[0].count,
      "0",
    );
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,planned) VALUES($1,'chicken',1000),($1,'rice',1000)",
      [day],
    );
    async function act(meal: string, action: string, extra: object = {}) {
      const version =
        (
          await db.query(
            "SELECT version FROM kitchen_menu_meals WHERE cycle_id=$1 AND day=$2 AND meal=$3",
            ["cycle", day, meal],
          )
        ).rows[0]?.version ?? 1;
      await db.query("SAVEPOINT action");
      try {
        const r = await menuMealAction(
          "kitchen/menu-meal",
          {
            id: "cycle",
            day,
            meal,
            action,
            version,
            requestId: crypto.randomUUID(),
            confirmed: true,
            ...extra,
          },
          staff,
          db,
        );
        await db.query("RELEASE SAVEPOINT action");
        return r;
      } catch (e) {
        await db.query("ROLLBACK TO SAVEPOINT action");
        throw e;
      }
    }
    await act("LUNCH", "APPROVE");
    assert.equal((await offeredRecipes(db, true)).length, 3);
    assert.equal((await offeredRecipes(db)).length, 0);
    await assert.rejects(act("LUNCH", "OPEN"), /Thực nhập/);
    await db.query("UPDATE inventory_stock SET received=planned");
    await db.query(
      "INSERT INTO inventory_days(day,confirmed_by) VALUES($1,'qa')",
      [day],
    );
    await assert.rejects(act("LUNCH", "OPEN"), /cấu hình/);
    const config = {
      day,
      shift: "LUNCH",
      version: 1,
      capacity: 10,
      capacityServings: 10,
      opens: addDays(day, -1) + "T00:00:00+07:00",
      cutoff: day + "T23:58:00+07:00",
      prep: day + "T23:58:30+07:00",
      handoff: day + "T23:59:00+07:00",
      handoffEnd: day + "T23:59:59+07:00",
    };
    await configureService(config, staff, db);
    await act("LUNCH", "OPEN");
    const offers = await offeredRecipes(db);
    assert.equal(offers.length, 3);
    assert.ok(offers.every((r) => r.data.menuSlot!.meal === "LUNCH"));
    assert.equal(
      (await db.query("SELECT count(*) FROM recipes")).rows[0].count,
      "5",
    ); // no slot clones
    await assert.rejects(
      act("LUNCH", "REPLACE", { option: 1, recipeId: "r4" }),
      /Tạm dừng/,
    );
    await act("DINNER", "APPROVE");
    await act("LUNCH", "PAUSE");
    await act("LUNCH", "REPLACE", { option: 1, recipeId: "r4" });
    assert.equal(
      (
        await db.query(
          "SELECT content_status FROM kitchen_menu_meals WHERE meal='DINNER'",
        )
      ).rows[0].content_status,
      "APPROVED",
    );
    const cycle = (
      await db.query("SELECT data FROM kitchen_menu_cycles WHERE id='cycle'")
    ).rows[0].data;
    assert.equal(
      cycle.entries.find(
        (e: { meal: string; option: number }) =>
          e.meal === "LUNCH" && e.option === 1,
      ).recipeId,
      "r4",
    );
    assert.equal(
      cycle.entries.find(
        (e: { meal: string; option: number }) =>
          e.meal === "DINNER" && e.option === 1,
      ).recipeId,
      "r1",
    );
    const old = (await db.query("SELECT * FROM recipes WHERE id='r2'"))
      .rows[0] as Recipe;
    await saveRecipeVersion(
      { ...old, data: { ...old.data, minutes: 30 } },
      old.version,
      staff,
      db,
    );
    assert.equal(
      (await db.query("SELECT status FROM recipes WHERE id='r2'")).rows[0]
        .status,
      "DRAFT",
    );
    assert.equal(
      (
        await db.query(
          "SELECT content_status FROM kitchen_menu_meals WHERE meal='DINNER'",
        )
      ).rows[0].content_status,
      "NEEDS_REVIEW",
    );
    assert.equal(
      (
        await db.query(
          "SELECT status FROM recipe_revisions WHERE recipe_id='r2' AND version=1",
        )
      ).rows[0].status,
      "APPROVED",
    );
    await db.query(
      "UPDATE delivery_shifts SET booked_servings=9 WHERE shift='LUNCH'",
    );
    const failures = await serviceFailures(db, [
      {
        day,
        deliveryDay: day,
        shift: "LUNCH",
        servings: 2,
        name: "Kit hai người",
      },
    ]);
    assert.ok(failures.some((f) => f.includes("chia phần")));
  } finally {
    await db.query("ROLLBACK");
    db.release();
    await pool.end();
  }
});
