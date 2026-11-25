import test from "node:test";
import assert from "node:assert/strict";
import {
  inventoryBudget,
  type InventoryRow,
} from "../src/lib/inventory-budget";
import { today, addDays, weekStart } from "../src/lib/domain";
import {
  arrangeWeeklyMenu,
  weeklyMenuQuantities,
  type WeeklyStock,
} from "../src/lib/weekly-menu";
import type { Recipe } from "../src/lib/types";
const day = today();
const row = (
  id: string,
  d: string,
  mode: "DAILY" | "PANTRY",
  planned: number,
  received = 0,
  consumed = 0,
): InventoryRow => ({
  day: d,
  ingredient_id: id,
  name: id,
  unit: "g",
  inventory_mode: mode,
  planned: String(planned),
  received: String(received),
  consumed: String(consumed),
});
test("Dự kiến không bán được; nguyên liệu tươi chỉ dùng đúng ngày, gia vị chuyển tồn và trừ giữ cho đơn", () => {
  const rows = [
    row("meat", day, "DAILY", 1000, 300, 50),
    row("spice", day, "PANTRY", 100, 50, 10),
  ];
  assert.equal(inventoryBudget(rows, [], day).get("meat"), 250);
  assert.equal(inventoryBudget(rows, [], day, true).get("meat"), 950);
  assert.equal(
    inventoryBudget(rows, [], addDays(day, 1)).get("meat"),
    undefined,
  );
  assert.equal(inventoryBudget(rows, [], addDays(day, 1)).get("spice"), 40);
  assert.equal(
    inventoryBudget(
      rows,
      [
        {
          day,
          ingredient_id: "spice",
          quantity: "15",
          inventory_mode: "PANTRY",
        },
      ],
      addDays(day, 1),
    ).get("spice"),
    25,
  );
  assert.equal(
    inventoryBudget(
      [row("spice", addDays(day, 1), "PANTRY", 100, 50)],
      [],
      day,
    ).get("spice"),
    undefined,
  );
  assert.equal(
    inventoryBudget(
      [row("spice", addDays(day, -1), "PANTRY", 100)],
      [],
      day,
      true,
    ).get("spice"),
    0,
  );
});
test("Thực nhập đã chốt thay thế dự kiến, kể cả nguyên liệu không nhận và ngày không nhận hàng", () => {
  const rows = [
    { ...row("meat", day, "DAILY", 500, 120), actual_confirmed: true },
    { ...row("rice", day, "DAILY", 300, 0), actual_confirmed: true },
    { ...row("spice", day, "PANTRY", 100, 10), actual_confirmed: true },
  ];
  assert.equal(inventoryBudget(rows, [], day, true).get("meat"), 120);
  assert.equal(inventoryBudget(rows, [], day, true).get("rice"), 0);
  assert.equal(
    inventoryBudget(rows, [], addDays(day, 1), true).get("spice"),
    10,
  );
});
test("Xếp menu tôn trọng ngân sách từng ngày và không nhân ba lượng cho ba phương án", () => {
  const week = weekStart(addDays(day, 7));
  const recipes = Array.from(
    { length: 3 },
    (_, i) =>
      ({
        id: "r" + i,
        name: "Món " + i,
        status: "DRAFT",
        version: 1,
        data: {
          parts: [
            { ingredientId: "meat", quantity: 10, min: 10, max: 10, prep: "" },
            { ingredientId: "spice", quantity: 1, min: 1, max: 1, prep: "" },
          ],
          steps: [],
          tools: [],
          openDays: [],
          tags: [],
          description: "",
          price: 10000,
          minutes: 10,
          image: "",
        },
      }) as Recipe,
  );
  const stock: WeeklyStock[] = Array.from({ length: 7 }, (_, i) => [
    {
      week_start: week,
      day: addDays(week, i),
      ingredient_id: "meat",
      inventory_mode: "DAILY" as const,
      expected: "20",
      actual: null,
      reserved: "0",
    },
    {
      week_start: week,
      day: addDays(week, i),
      ingredient_id: "spice",
      inventory_mode: "PANTRY" as const,
      expected: "14",
      actual: null,
      reserved: "0",
    },
  ]).flat();
  const result = arrangeWeeklyMenu(recipes, stock, week, 1);
  assert.equal(result.entries.length, 42);
  assert.equal(result.error, "");
  assert.ok(
    weeklyMenuQuantities(result.entries, recipes, stock, week).every(
      (e) => e.suggestedPortions === 1,
    ),
  );
  const missingDay = stock.map((s) =>
    s.day === addDays(week, 2) && s.ingredient_id === "meat"
      ? { ...s, expected: "0" }
      : s,
  );
  assert.equal(
    arrangeWeeklyMenu(recipes, missingDay, week, 1).entries.length,
    0,
  );
  const insufficientPantry = stock.map((s) =>
    s.ingredient_id === "spice" ? { ...s, expected: "13" } : s,
  );
  assert.equal(
    arrangeWeeklyMenu(recipes, insufficientPantry, week, 1).entries.length,
    0,
  );
});
