import test from "node:test";
import assert from "node:assert/strict";
import {
  arrangeWeeklyMenu,
  weeklyMenuQuantities,
  validKitchenRecipe,
  defaultKitchenConstraints,
  menuCandidatesForSlot,
  type WeeklyStock,
  recipeStockIssues,
} from "../src/lib/weekly-menu";
import { weekStart, addDays } from "../src/lib/domain";
import type { Recipe, Ingredient } from "../src/lib/types";
const week = "2026-11-30";
const ingredients: Ingredient[] = [
  {
    id: "rice",
    name: "Gạo",
    unit: "g",
    kcal_100: 360,
    step: 1,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "Test",
    dietary_class: "PLANT",
  },
  {
    id: "tofu",
    name: "Đậu hũ",
    unit: "g",
    kcal_100: 76,
    step: 1,
    allergens: ["Đậu nành"],
    constituents: [],
    data_status: "KNOWN",
    source: "Test",
    dietary_class: "PLANT",
  },
];
const recipes: Recipe[] = Array.from({ length: 3 }, (_, i) => ({
  id: "r" + i,
  name: "Món " + i,
  status: "DRAFT",
  version: 1,
  data: {
    image: "/images/kit-open.png",
    description: "Test",
    minutes: 20,
    price: 50000,
    tools: ["Nồi"],
    parts: ingredients.map((ing) => ({
      ingredientId: ing.id,
      quantity: 100,
      min: 100,
      max: 100,
      prep: "Chia phần",
    })),
    steps: [
      "Chuẩn bị nguyên liệu.",
      "Nấu chín nguyên liệu.",
      "Chia đúng số phần.",
    ],
    tags: [],
    openDays: [week],
  },
}));
const stock = (quantity: number): WeeklyStock[] =>
  ingredients.map((i) => ({
    week_start: week,
    ingredient_id: i.id,
    expected: String(quantity),
    actual: String(quantity),
    reserved: "0",
  }));
test("Tuần chuẩn bắt đầu thứ Hai, bao gồm đủ thứ Hai đến Chủ nhật", () => {
  assert.equal(weekStart("2026-12-06"), week);
  assert.equal(weekStart("2026-12-07"), "2026-12-07");
  assert.equal(addDays(week, 6), "2026-12-06");
});
test("14 bữa x 3 món dự phòng vẫn chỉ dùng một quỹ 14 suất, không nhân ba tồn kho", () => {
  const planned = arrangeWeeklyMenu(recipes, stock(1400), week, 1);
  assert.equal(planned.error, "");
  assert.equal(planned.entries.length, 42);
  assert.equal(new Set(planned.entries.map((e) => e.day)).size, 7);
  for (let slot = 0; slot < 14; slot++) {
    const group = planned.entries.slice(slot * 3, slot * 3 + 3);
    assert.equal(new Set(group.map((e) => e.recipeId)).size, 3);
    assert.deepEqual(
      group.map((e) => e.option),
      [1, 2, 3],
    );
  }
  assert(
    weeklyMenuQuantities(planned.entries, recipes, stock(1400), week).every(
      (e) => e.suggestedPortions === 1,
    ),
  );
  const notEnough = arrangeWeeklyMenu(recipes, stock(1300), week, 1);
  assert.equal(notEnough.entries.length, 0);
  assert.match(notEnough.error, /kho/);
});
test("Kho đã dành cho đơn và tổng các ngày cùng tuần đều làm giảm lựa chọn khả dụng", () => {
  const unavailable = stock(1400).map((s) => ({ ...s, reserved: "100" }));
  assert(arrangeWeeklyMenu(recipes, unavailable, week, 1).error);
  assert(arrangeWeeklyMenu(recipes.slice(0, 2), stock(5000), week, 1).error);
});
test("Thiếu một nguyên liệu phụ hoặc kho nguyên liệu đó bằng 0 thì món bị loại dù đủ đạm chính", () => {
  const missing = stock(5000).filter((s) => s.ingredient_id !== "tofu");
  assert.deepEqual(recipeStockIssues(recipes[0], missing, week, 1), ["tofu"]);
  assert(arrangeWeeklyMenu(recipes, missing, week, 1).error);
  const zero = stock(5000).map((s) =>
    s.ingredient_id === "tofu" ? { ...s, actual: "0" } : s,
  );
  assert.deepEqual(recipeStockIssues(recipes[0], zero, week, 1), ["tofu"]);
  assert.equal(recipeStockIssues(recipes[0], stock(5000), week, 1).length, 0);
});
test("Món đề xuất luân phiên qua đủ lựa chọn, không chỉ đổi qua lại hai món", () => {
  const result = arrangeWeeklyMenu(recipes, stock(10000), week, 1);
  assert.equal(result.error, "");
  const proposals = result.entries
    .filter((e) => e.option === 1)
    .map((e) => e.recipeId);
  assert.equal(new Set(proposals).size, 3);
  assert(proposals.every((id, index) => !index || id !== proposals[index - 1]));
});
test("Món bếp chỉ định đứng đầu đúng ô; bỏ trống giữ luồng mặc định; không bỏ kiểm tra kho", () => {
  const chosen = arrangeWeeklyMenu(recipes, stock(10000), week, 1, 3, [
    { day: week, meal: "LUNCH", recipeId: "r2" },
  ]);
  assert.equal(chosen.error, "");
  assert.equal(chosen.entries[0].recipeId, "r2");
  assert.equal(chosen.entries[0].option, 1);
  assert.equal(
    new Set(chosen.entries.slice(0, 3).map((e) => e.recipeId)).size,
    3,
  );
  assert(
    arrangeWeeklyMenu(recipes, stock(1300), week, 1, 3, [
      { day: week, meal: "LUNCH", recipeId: "r2" },
    ]).error,
  );
});
test("Thử các tổ hợp tuần khác khi tổ hợp đa dạng đầu tiên dùng cạn nguyên liệu khan hiếm", () => {
  const r = (id: string, part: string): Recipe => ({
    ...recipes[0],
    id,
    name: id,
    data: {
      ...recipes[0].data,
      parts: [
        { ingredientId: part, quantity: 100, min: 100, max: 100, prep: "QA" },
      ],
    },
  });
  const candidates = [r("A", "x"), r("B", "x"), r("C", "y"), r("D", "z")];
  const rows = [
    ["x", 1400],
    ["y", 400],
    ["z", 1000],
  ].map(([id, n]) => ({
    week_start: week,
    ingredient_id: String(id),
    expected: String(n),
    actual: null,
    reserved: "0",
  }));
  const result = arrangeWeeklyMenu(candidates, rows, week, 1);
  assert.equal(result.error, "");
  assert.equal(result.entries.length, 42);
  assert(
    weeklyMenuQuantities(result.entries, candidates, rows, week).every(
      (e) => e.suggestedPortions >= 1,
    ),
  );
});
test("Ràng buộc giá, thời gian, kcal, dị ứng và nguyên liệu chưa xác định đều được lọc cứng", () => {
  const r = recipes[0],
    c = defaultKitchenConstraints;
  assert(validKitchenRecipe(r, ingredients, c));
  assert(!validKitchenRecipe(r, ingredients, { ...c, maxPrice: 40000 }));
  assert(!validKitchenRecipe(r, ingredients, { ...c, maxMinutes: 10 }));
  assert(!validKitchenRecipe(r, ingredients, { ...c, kcalMax: 300 }));
  assert(!validKitchenRecipe(r, ingredients, { ...c, avoid: ["Đậu nành"] }));
  assert(
    !validKitchenRecipe(
      r,
      ingredients.map((i) => ({ ...i, data_status: "UNKNOWN" })),
      c,
    ),
  );
});
test("Món của bữa trưa không lẫn sang tối; menu đã công bố giới hạn đúng nhóm ba món", () => {
  const scheduled = recipes.map((r, i) => ({
    ...r,
    data: {
      ...r.data,
      menuSlot: {
        cycleId: "c",
        day: week,
        meal: "LUNCH" as const,
        option: i + 1,
      },
    },
  }));
  const old = { ...recipes[0], id: "legacy" };
  assert.deepEqual(
    menuCandidatesForSlot([...scheduled, old], week, "LUNCH").map((r) => r.id),
    scheduled.map((r) => r.id),
  );
  assert.deepEqual(
    menuCandidatesForSlot([...scheduled, old], week, "DINNER").map((r) => r.id),
    ["legacy"],
  );
  assert.deepEqual(
    menuCandidatesForSlot([old], week, "DINNER", [week + "-DINNER"]),
    [],
  );
});
