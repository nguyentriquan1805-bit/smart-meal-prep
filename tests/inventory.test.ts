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
test("Planner keeps using the forecast after confirmation and retains pantry carryover", () => {
  const yesterday = addDays(day, -1);
  const rows = [
    { ...row("meat", day, "DAILY", 500, 100, 20), actual_confirmed: true },
    row("veg", day, "DAILY", 0, 100),
    row("spice", yesterday, "PANTRY", 300, 50, 5),
    { ...row("spice", day, "PANTRY", 60, 5), actual_confirmed: true },
  ];
  const reservations = [{
    day,
    ingredient_id: "meat",
    inventory_mode: "DAILY" as const,
    quantity: "30",
  }];
  const planned = inventoryBudget(rows, reservations, day, "PLANNER");
  assert.equal(planned.get("meat"), 450);
  assert.equal(planned.get("veg"), 0);
  assert.equal(planned.get("spice"), 105);
  assert.equal(inventoryBudget(rows, reservations, day).get("meat"), 50);
  const lastDay = addDays(weekStart(day), 6);
  assert.equal(inventoryBudget(rows, [], lastDay, "PLANNER").get("meat"), 480);
  assert.equal(
    inventoryBudget(rows, [], addDays(lastDay, 1), "PLANNER").get("meat"),
    undefined,
  );
});
test("Weekly planned deliveries cover later days while respecting future arrival dates and reservations", () => {
  const monday = weekStart(day);
  const wednesday = addDays(monday, 2);
  const friday = addDays(monday, 4);
  const rows = [
    row("meat", monday, "DAILY", 100, 40),
    row("meat", friday, "DAILY", 80),
    row("veg", friday, "DAILY", 40),
  ];
  const reservation = {
    day: friday,
    ingredient_id: "meat",
    inventory_mode: "DAILY" as const,
    quantity: "90",
  };
  const weekly = inventoryBudget(rows, [reservation], wednesday, "PLANNER");
  assert.equal(weekly.get("meat"), 90);
  assert.equal(weekly.get("veg"), 0);
  assert.equal(inventoryBudget(rows, [], friday, "PLANNER").get("meat"), 180);
  assert.equal(inventoryBudget(rows, [], wednesday).get("meat"), undefined);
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


test("Hỗ trợ đơn vị đếm/đóng gói linh hoạt và tùy chọn đơn vị nhập kho", async () => {
  const { calculateMeal } = await import("../src/lib/domain");
  const { categoryOptions, receiptUnitOptions } = await import(
    "../src/lib/ingredient-meta"
  );
  const egg = {
    id: "egg",
    name: "Trứng gà",
    category: "Trứng",
    unit: "quả",
    pack_size: 55,
    pack_unit: "g",
    kcal_100: 143,
    allergens: ["Trứng"],
    constituents: [],
    data_status: "KNOWN",
    source: "USDA",
    step: 1,
    conversions: [{ unit: "vỉ", factor: 10, source: "Vỉ 10 quả" }],
  };
  const meal = calculateMeal(
    {
      id: "r-egg",
      name: "Trứng ốp la",
      status: "SELLING",
      version: 1,
      data: {
        parts: [{ ingredientId: "egg", quantity: 2, min: 1, max: 3, prep: "" }],
        steps: ["Chiên trứng."],
        tools: ["Chảo"],
        openDays: [],
        tags: [],
        description: "",
        price: 30000,
        minutes: 10,
        image: "/images/kit-open.png",
      },
    },
    [egg],
    1,
    { day, meal: "LUNCH" },
  );
  assert.equal(meal.totalWeight, 110);
  assert.equal(meal.kcal, Math.round((110 * 143) / 100));
  const opts = receiptUnitOptions(egg);
  assert.deepEqual(
    opts.map((o) => [o.unit, o.factor]),
    [
      ["quả", 1],
      ["vỉ", 10],
    ],
  );
  const cats = categoryOptions([{ category: "Đặc sản miền Tây" }]);
  assert.ok(cats.includes("Đặc sản miền Tây"));
  assert.ok(cats.includes("Thịt"));
  assert.ok(cats.includes("Gia vị lỏng và chất nêm"));
});

test("parseStockFile gom danh sách thực phẩm mới và sinh mã hợp lệ", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const { parseStockFile, slugifyIngredientId } = await import(
    "../src/lib/stock-import"
  );
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Nhap kho");
  ws.addRow(["Thực phẩm", "Ngày nhập", "Đơn vị", "Số lượng"]);
  ws.addRow(["Thịt ba rọi", day, "kg", 2]);
  ws.addRow(["Thịt ba rọi", addDays(day, 1), "g", 500]);
  ws.addRow(["Trứng vịt", day, "quả", 10]);
  ws.addRow(["Nước mắm nhĩ", day, "ml", 150]);
  ws.addRow(["Cải bó xôi", day, "g", 300]);
  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const parsed = await parseStockFile(bytes, []);
  assert.equal(parsed.errors.length, 5);
  assert.deepEqual(parsed.missingFoods, [
    {
      name: "Thịt ba rọi",
      unit: "g",
      category: "Thịt",
      dietaryClass: "MEAT",
      inventoryMode: "DAILY",
      allergens: [],
    },
    {
      name: "Trứng vịt",
      unit: "quả",
      category: "Trứng",
      dietaryClass: "EGG",
      inventoryMode: "DAILY",
      allergens: ["Trứng"],
    },
    {
      name: "Nước mắm nhĩ",
      unit: "ml",
      category: "Gia vị lỏng và chất nêm",
      dietaryClass: "FISH",
      inventoryMode: "PANTRY",
      allergens: ["Cá"],
    },
    {
      name: "Cải bó xôi",
      unit: "g",
      category: "Rau",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    },
  ]);
  const { inferIngredientDefaults, CATEGORY_TAXONOMY } = await import(
    "../src/lib/ingredient-meta"
  );
  assert.equal(CATEGORY_TAXONOMY.length, 23);
  assert.equal(inferIngredientDefaults("Bơ sáp").category, "Trái cây");
  assert.equal(inferIngredientDefaults("Ba chỉ bò Mỹ").category, "Thịt");
  assert.equal(inferIngredientDefaults("Bắp bò hoa").category, "Thịt");
  assert.equal(inferIngredientDefaults("Bắp cải trắng").category, "Rau");
  assert.equal(inferIngredientDefaults("Bầu sao").category, "Quả dùng nấu ăn");
  assert.equal(inferIngredientDefaults("Bí đỏ").category, "Quả dùng nấu ăn");
  assert.equal(inferIngredientDefaults("Bí xanh").category, "Quả dùng nấu ăn");
  assert.equal(inferIngredientDefaults("Cà chua").category, "Quả dùng nấu ăn");
  assert.equal(inferIngredientDefaults("Cá hồi").category, "Cá");
  const taken = new Set<string>(["thit-ba-roi"]);
  assert.equal(slugifyIngredientId("Thịt ba rọi", taken), "thit-ba-roi-2");
});

test("AI + HTTPS nutrition crawler chỉ gọi host cho phép và điền kcal xác thực từ nguồn web", async () => {
  const {
    NUTRITION_TRUSTED_ORIGINS,
    enrichIngredientsNutritionWithAI,
  } = await import("../src/lib/ingredient-nutrition");
  const fetchedUrls: string[] = [];
  const fakeFetch = (async (input: string | URL) => {
    const url = String(input);
    fetchedUrls.push(url);
    assert.ok(
      NUTRITION_TRUSTED_ORIGINS.some((origin) => url.startsWith(origin)),
      `Unexpected origin fetched: ${url}`,
    );
    if (url.startsWith("https://www.matvaretabellen.no")) {
      return new Response(
        JSON.stringify({
          foods: [
            {
              foodId: "03.001",
              foodName: "Duck, meat and skin, raw",
              calories: { quantity: 388, unit: "kcal" },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.startsWith("https://food-nutrition.canada.ca")) {
      if (url.includes("/food/")) {
        return new Response(
          JSON.stringify([
            {
              food_code: 2441,
              food_description: "Pumpkin, raw",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("id=2441")) {
        return new Response(
          JSON.stringify([
            {
              food_code: 2441,
              nutrient_name_id: 208,
              nutrient_web_name: "Energy (kcal)",
              nutrient_value: 26,
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.startsWith("https://api.nal.usda.gov")) {
      if (url.includes("calabash")) {
        return new Response(
          JSON.stringify({
            foods: [
              {
                fdcId: 169232,
                description: "Gourd, white-flowered (calabash), raw",
                foodNutrients: [
                  { nutrientNumber: "208", unitName: "KCAL", value: 14 },
                ],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ foods: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        hits: url.includes("duck%20egg")
          ? [
              {
                code: "99887766",
                product_name: "Fresh Duck Egg",
                nutriments: { "energy-kcal_100g": 185 },
              },
            ]
          : [],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as unknown as typeof fetch;

  const fakeAI = async (task: string, input: unknown) => {
    if (task === "ingredient_nutrition_query") {
      return {
        status: "Gợi ý bằng AI API",
        value: {
          items: [
            {
              key: "bau-sao",
              englishQuery: "bottle gourd calabash raw",
              altQuery: "calabash",
              category: "Quả dùng nấu ăn",
              dietaryClass: "PLANT",
              inventoryMode: "DAILY",
              weightBasis: "RAW",
              allergens: [],
              aiEstimateKcal: 15,
            },
            {
              key: "trung-vit",
              englishQuery: "duck egg raw",
              altQuery: "egg",
              category: "Trứng",
              dietaryClass: "EGG",
              inventoryMode: "DAILY",
              weightBasis: "RAW",
              allergens: ["Trứng"],
              aiEstimateKcal: 185,
            },
            {
              key: "bi-do",
              englishQuery: "pumpkin raw",
              altQuery: "squash",
              category: "Củ, rễ",
              dietaryClass: "PLANT",
              inventoryMode: "DAILY",
              weightBasis: "RAW",
              allergens: [],
              aiEstimateKcal: 26,
            },
            {
              key: "thit-vit",
              englishQuery: "duck meat raw",
              altQuery: "duck",
              category: "Gia cầm",
              dietaryClass: "MEAT",
              inventoryMode: "DAILY",
              weightBasis: "RAW",
              allergens: [],
              aiEstimateKcal: 380,
            },
            {
              key: "la-giang-hiem",
              englishQuery: "la giang sour leaf",
              altQuery: "sour leaf",
              category: "Rau",
              dietaryClass: "PLANT",
              inventoryMode: "DAILY",
              weightBasis: "RAW",
              allergens: [],
              aiEstimateKcal: 26,
            },
          ],
        },
      };
    }
    const items = (input as { ingredients: { key: string }[] }).ingredients.map(
      (x) => ({
        key: x.key,
        pickedCandidateIndex: 0,
        weightBasis: "RAW",
        fallbackKcal100: 0,
      }),
    );
    return { status: "Gợi ý bằng AI API", value: { items } };
  };

  const result = await enrichIngredientsNutritionWithAI(
    [
      { key: "bau-sao", name: "Bầu sao", unit: "g" },
      { key: "trung-vit", name: "Trứng vịt", unit: "quả" },
      { key: "bi-do", name: "Bí đỏ", unit: "g" },
      { key: "thit-vit", name: "Thịt vịt", unit: "g" },
      { key: "la-giang-hiem", name: "Lá giang hiếm", unit: "g" },
    ],
    { request: fakeFetch, aiFn: fakeAI },
  );

  assert.ok(fetchedUrls.length >= 6);
  const bau = result.items.find((x) => x.key === "bau-sao")!;
  assert.equal(bau.kcal100, 14);
  assert.equal(bau.webVerified, true);
  assert.equal(bau.suggestedDataStatus, "KNOWN");
  assert.ok(bau.source.includes("USDA FDC #169232"));

  const egg = result.items.find((x) => x.key === "trung-vit")!;
  assert.equal(egg.kcal100, 185);
  assert.equal(egg.webVerified, true);
  assert.equal(egg.suggestedDataStatus, "UNKNOWN"); // discrete unit still needs packSize measured
  assert.ok(egg.source.includes("Open Food Facts #99887766"));

  const biDo = result.items.find((x) => x.key === "bi-do")!;
  assert.equal(biDo.kcal100, 26);
  assert.equal(biDo.webVerified, true);
  assert.equal(biDo.suggestedDataStatus, "KNOWN");
  assert.ok(biDo.source.includes("Canada CNF #2441"));

  const vit = result.items.find((x) => x.key === "thit-vit")!;
  assert.equal(vit.kcal100, 388);
  assert.equal(vit.webVerified, true);
  assert.equal(vit.suggestedDataStatus, "KNOWN");
  assert.ok(vit.source.includes("Matvaretabellen NO #03.001"));

  const la = result.items.find((x) => x.key === "la-giang-hiem")!;
  assert.equal(la.kcal100, 26);
  assert.equal(la.webVerified, false);
  assert.equal(la.suggestedDataStatus, "UNKNOWN");
});

test("parseStockFile đọc cột Nhóm nguyên liệu, Cách lưu kho & Kcal / 100g trong mẫu Excel mới", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const { parseStockFile } = await import("../src/lib/stock-import");
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Nhap kho");
  ws.addRow([
    "Thực phẩm",
    "Ngày nhập",
    "Đơn vị",
    "Số lượng",
    "Nhóm nguyên liệu",
    "Cách lưu kho",
    "Kcal / 100g",
  ]);
  const day = today();
  ws.addRow([
    "Món tự phân loại A",
    day,
    "g",
    400,
    "Hải sản",
    "Dùng đúng ngày",
    95,
  ]);
  ws.addRow(["Gia vị tự phân loại B", day, "g", 150, "Gia vị khô", "Dùng dần"]);
  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const parsed = await parseStockFile(bytes, []);
  assert.deepEqual(parsed.missingFoods, [
    {
      name: "Món tự phân loại A",
      unit: "g",
      category: "Hải sản",
      dietaryClass: "SEAFOOD",
      inventoryMode: "DAILY",
      allergens: [],
      categoryFromFile: true,
      kcal100: 95,
    },
    {
      name: "Gia vị tự phân loại B",
      unit: "g",
      category: "Gia vị khô",
      dietaryClass: "PLANT",
      inventoryMode: "PANTRY",
      allergens: [],
      categoryFromFile: true,
    },
  ]);
});

test("Excel ingredient prices are converted from VNĐ per input unit to VNĐ per stock unit", async () => {
  const { default: ExcelJS } = await import("exceljs");
  const { parseStockFile } = await import("../src/lib/stock-import");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Nhap kho");
  sheet.addRow(["Thực phẩm", "Ngày nhập", "Đơn vị", "Số lượng", "Giá vốn / đơn vị", "Giá bán / đơn vị"]);
  sheet.addRow(["Cà rốt", day, "kg", 2, 24000, 36000]);
  sheet.addRow(["Cà rốt", day, "kg", 1, -1, 0]);
  const parsed = await parseStockFile(Buffer.from(await book.xlsx.writeBuffer()), [{
    id: "carrot", name: "Cà rốt", unit: "g", kcal_100: 41, allergens: [],
    constituents: [], data_status: "KNOWN", source: "fixture", step: 5,
  }]);
  assert.equal(parsed.rows.length, 1);
  assert.equal(parsed.rows[0].quantity, 2000);
  assert.deepEqual(parsed.rows[0].prices, { costPerUnit: 24, salePricePerUnit: 36 });
  assert.match(parsed.errors[0].message, /Giá vốn và giá bán/);
});

test("Excel chỉ cập nhật giá nhận đúng tên có dấu và giữ được giá bằng 0", async () => {
  const { default: ExcelJS } = await import("exceljs");
  const { parseStockFile } = await import("../src/lib/stock-import");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Nhap kho");
  sheet.addRow(["Thực phẩm", "Ngày nhập", "Đơn vị", "Số lượng", "Giá vốn / đơn vị", "Giá bán / đơn vị"]);
  sheet.addRow(["Bơ", null, "kg", null, 24000, 36000]);
  sheet.addRow(["thit-bo", null, "kg", null, null, 0]);
  sheet.addRow(["bo", null, "kg", null, 90000]);
  sheet.addRow(["Bò", null, "kg", 2, 180000]);
  const base = { unit: "g", kcal_100: 100, allergens: [], constituents: [], data_status: "KNOWN", source: "TEST", step: 5 };
  const result = await parseStockFile(Buffer.from(await book.xlsx.writeBuffer()), [
    { ...base, id: "qua-bo", name: "Bơ" },
    { ...base, id: "thit-bo", name: "Bò" },
  ]);
  assert.equal(result.rows.length, 0);
  assert.deepEqual(result.priceRows.map(({ ingredientId, prices }) => [ingredientId, prices]), [
    ["qua-bo", { costPerUnit: 24, salePricePerUnit: 36 }],
    ["thit-bo", { costPerUnit: undefined, salePricePerUnit: 0 }],
  ]);
  assert.deepEqual(result.errors.map((error) => error.row), [4, 5]);
  assert.deepEqual(result.missingFoods, []);
});

test("Mẫu Excel có sẵn danh mục chỉ nhập các dòng đã điền và kiểm tra mã nguyên liệu", async () => {
  const { default: ExcelJS } = await import("exceljs");
  const { parseStockFile } = await import("../src/lib/stock-import");
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Nhap kho");
  sheet.addRow([
    "Thực phẩm", "Ngày nhập", "Đơn vị", "Số lượng", "Nhóm nguyên liệu",
    "Cách lưu kho", "Kcal / 100g", "Giá vốn mới / đơn vị", "Giá bán mới / đơn vị",
    "Mã nguyên liệu", "Đơn giá vốn hiện tại", "Đơn giá bán hiện tại",
  ]);
  sheet.addRow(["Cà rốt", null, "kg", null, null, null, null, null, null, "carrot", 24000, 36000]);
  sheet.addRow(["Dầu ăn", null, "lít", null, null, null, null, null, 45000, "oil", 28000, 40000]);
  sheet.addRow(["Cà rốt", day, "kg", 2, null, null, null, null, null, "carrot", 24000, 36000]);
  sheet.addRow(["Dầu ăn", null, "kg", null, null, null, null, 36000, null, "carrot"]);
  const base = { kcal_100: 100, allergens: [], constituents: [], data_status: "KNOWN", source: "TEST", step: 5 };
  const result = await parseStockFile(Buffer.from(await wb.xlsx.writeBuffer()), [
    { ...base, id: "carrot", name: "Cà rốt", unit: "g" },
    { ...base, id: "oil", name: "Dầu ăn", unit: "ml" },
  ]);
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].quantity, 2000);
  assert.equal(result.rows[0].prices, undefined);
  assert.equal(result.priceRows.length, 1);
  assert.equal(result.priceRows[0].ingredientId, "oil");
  assert.deepEqual(result.priceRows[0].prices, { costPerUnit: undefined, salePricePerUnit: 45 });
  assert.deepEqual(result.errors.map((error) => error.row), [5]);
});

test("Lưu riêng giá Excel vào danh mục giữ nguyên dự kiến, thực nhập và giá để trống", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { importStock } = await import("../src/lib/stock-import");
  const pg = new PGlite();
  const db = pg as unknown as import("../src/lib/db").DB;
  const week = weekStart(day);
  try {
    await pg.exec(`CREATE TABLE inventory_state(id integer PRIMARY KEY, revision integer);
      CREATE TABLE inventory_plan_weeks(week_start text PRIMARY KEY, file_hash text);
      CREATE TABLE inventory_stock(day text, ingredient_id text, planned int, received int);
      CREATE TABLE stock_imports(id text PRIMARY KEY, file_hash text UNIQUE, filename text, imported_by text, rows jsonb, week_start text);
      CREATE TABLE ingredient_prices(ingredient_id text PRIMARY KEY, cost_per_unit numeric, sale_price_per_unit numeric, updated_at timestamptz DEFAULT now());
      INSERT INTO inventory_state VALUES (1, 2);
      INSERT INTO ingredient_prices(ingredient_id, cost_per_unit, sale_price_per_unit) VALUES ('carrot', 18, 36);`);
    await pg.query("INSERT INTO inventory_plan_weeks VALUES ($1, 'plan-a')", [week]);
    await pg.query("INSERT INTO inventory_stock VALUES ($1, 'carrot', 500, 200)", [week]);
    const result = await importStock([], "prices-only", "prices.xlsx", "chef", week, db, 2, [
      { row: 2, ingredientId: "carrot", name: "Cà rốt", unit: "g", prices: { costPerUnit: 24 } },
    ]);
    assert.equal(result.priceCount, 1);
    assert.deepEqual((await pg.query("SELECT planned, received FROM inventory_stock")).rows, [{ planned: 500, received: 200 }]);
    assert.deepEqual((await pg.query("SELECT file_hash FROM inventory_plan_weeks")).rows, [{ file_hash: "plan-a" }]);
    const [price] = (await pg.query<{ cost_per_unit: string; sale_price_per_unit: string }>(
      "SELECT cost_per_unit, sale_price_per_unit FROM ingredient_prices WHERE ingredient_id='carrot'",
    )).rows;
    assert.equal(Number(price.cost_per_unit), 24);
    assert.equal(Number(price.sale_price_per_unit), 36);
  } finally {
    await pg.close();
  }
});

test("parseRecipesImportText & parseRecipesImportFile nhập danh sách món ăn hợp lệ cho AI", async () => {
  const {
    generateRecipeTemplateBuffer,
    parseRecipesImportFile,
    parseRecipesImportText,
  } = await import("../src/lib/recipe-import");
  const { defaultKitchenConstraints, validKitchenRecipe } = await import(
    "../src/lib/weekly-menu"
  );
  const baseIng = (
    id: string,
    name: string,
    unit: string,
    step: number,
    kcal_100: number,
    dietary_class: "MEAT" | "FISH" | "PLANT",
    inventory_mode: "DAILY" | "PANTRY" = "DAILY",
  ) => ({
    id,
    name,
    unit,
    kcal_100,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "TEST",
    step,
    dietary_class,
    inventory_mode,
  });
  const ingredients = [
    baseIng("thit-ga", "Thịt gà ta", "g", 10, 165, "MEAT"),
    baseIng("nam-rom", "Nấm rơm", "g", 10, 22, "PLANT"),
    baseIng("ca-loc", "Cá lóc phi lê", "g", 10, 97, "FISH"),
    baseIng("ca-hoi", "Cá hồi phi lê", "g", 10, 208, "FISH"),
    baseIng("ca-thu", "Cá thu cắt lát", "g", 10, 205, "FISH"),
    baseIng("thit-bo", "Thịt bò thăn", "g", 10, 158, "MEAT"),
    baseIng("hanh-tay", "Hành tây", "g", 10, 40, "PLANT"),
    baseIng("nuoc-mam", "Nước mắm", "ml", 5, 45, "FISH", "PANTRY"),
    baseIng("nuoc-tuong", "Nước tương", "ml", 5, 53, "PLANT", "PANTRY"),
    baseIng("dau-an", "Dầu ăn thực vật", "ml", 5, 884, "PLANT", "PANTRY"),
    baseIng("duong-cat", "Đường cát", "g", 5, 387, "PLANT", "PANTRY"),
    baseIng("tieu-xay", "Tiêu xay", "g", 5, 251, "PLANT", "PANTRY"),
    baseIng("toi", "Tỏi băm", "g", 5, 149, "PLANT", "PANTRY"),
  ];

  const tpl = await generateRecipeTemplateBuffer(ingredients);
  const fromTpl = await parseRecipesImportFile(Buffer.from(tpl), ingredients);
  assert.equal(fromTpl.errors.length, 0);
  assert.equal(fromTpl.recipes.length, 2);

  const textResult = parseRecipesImportText(
    [
      "Gà xào nấm | Thịt gà ta: 180g; Nấm rơm: 100g | 25 | 82000",
      "Cá hồi áp chảo",
    ].join("\n"),
    ingredients,
  );
  assert.equal(textResult.errors.length, 0);
  assert.equal(textResult.recipes.length, 2);

  const explicit = textResult.recipes[0];
  assert.equal(explicit.name, "Gà xào nấm");
  assert.equal(explicit.autoMatched, false);
  assert.equal(explicit.data.menuOrigin, "CHEF");
  assert.equal(explicit.data.importedFromList, true);
  assert.deepEqual(
    explicit.data.parts.map((p) => [p.ingredientId, p.quantity]),
    [
      ["thit-ga", 180],
      ["nam-rom", 100],
    ],
  );

  const autoMatched = textResult.recipes[1];
  assert.equal(autoMatched.name, "Cá hồi áp chảo");
  assert.equal(autoMatched.autoMatched, true);
  assert.ok(autoMatched.data.parts.some((p) => p.ingredientId === "ca-hoi"));

  for (const item of [...fromTpl.recipes, ...textResult.recipes]) {
    const asRecipe: Recipe = {
      id: item.id,
      name: item.name,
      status: "APPROVED",
      version: 1,
      data: item.data,
    };
    assert.equal(
      validKitchenRecipe(asRecipe, ingredients, defaultKitchenConstraints),
      true,
    );
  }
});

test("parseRecipesImportText đọc file 3 tab Smart Meal-Prep và quy đổi nguyên liệu tỷ lệ theo Kcal", async () => {
  const { parseRecipesImportText } = await import("../src/lib/recipe-import");
  const { calculateMeal, scaleRecipeForCalories } = await import(
    "../src/lib/domain"
  );
  const { defaultKitchenConstraints, validKitchenRecipe } = await import(
    "../src/lib/weekly-menu"
  );
  const baseIng = (
    id: string,
    name: string,
    unit: string,
    step: number,
    kcal_100: number,
    dietary_class: "MEAT" | "PLANT",
    inventory_mode: "DAILY" | "PANTRY" = "DAILY",
  ) => ({
    id,
    name,
    unit,
    kcal_100,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "TEST",
    step,
    dietary_class,
    inventory_mode,
  });
  const ingredients = [
    baseIng("dui-ga", "Đùi gà lọc xương bỏ da", "g", 5, 165, "MEAT"),
    baseIng("gao", "Gạo", "g", 5, 360, "PLANT", "PANTRY"),
    baseIng("cai-thia", "Cải thìa", "g", 5, 13, "PLANT"),
    baseIng("gung", "Gừng tươi", "g", 5, 80, "PLANT", "PANTRY"),
    baseIng("dau-an", "Dầu ăn", "ml", 5, 884, "PLANT", "PANTRY"),
    baseIng("tieu-den", "Tiêu đen", "g", 5, 251, "PLANT", "PANTRY"),
  ];
  const threeTabCsv = [
    "Nguyên Liệu (Tỷ lệ chuẩn theo Kcal),Thực Hiện,Mách Nhỏ,Thời Gian Nấu",
    `"【#01 | Thứ 2 (23/11) · Bữa Trưa · Lựa chọn 1】
Cơm Đùi Gà Kho Gừng & Cải Thìa Luộc
▸ Mốc tỷ lệ chuẩn (theo 100g Đạm chính ≈ 414 kcal | Nhân hệ số = Kcal mục tiêu / 414):
• Nhóm nguyên liệu chính (% khối lượng chính | hệ số so với Đạm):
  - Đùi gà lọc xương bỏ da: 100 g (tỷ lệ 1.00x | 42.9%)
  - Gạo: 53 g (tỷ lệ 0.53x | 22.7%)
  - Cải thìa: 80 g (tỷ lệ 0.80x | 34.3%)
• Nhóm gia vị & dầu ăn (định mức theo 100g Đạm chính):
  - Gừng tươi 7g, Tiêu đen 0.3g, Dầu ăn 7ml (+ nước lọc vừa đủ)","1. Sơ chế: Đùi gà thấm khô, cắt miếng vừa ăn.
2. Thực hiện: Phi thơm gừng với dầu ăn, cho gà vào đảo săn lửa lớn.
3. Luộc rau: Chần cải thìa 2 phút cho chín giòn.","• Cho gừng làm 2 đợt để giữ hương gừng.",25 phút (Sơ chế 10p · Nấu 15p)`,
    "MỤC TIÊU KCAL / BỮA:,,550,kcal / suất",
  ].join("\n");

  const parsed = parseRecipesImportText(threeTabCsv, ingredients);
  assert.equal(parsed.isThreeTabMenu, true);
  assert.equal(parsed.defaultTargetKcal, 550);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.recipes.length, 1);

  const item = parsed.recipes[0];
  assert.equal(item.name, "Cơm Đùi Gà Kho Gừng & Cải Thìa Luộc");
  assert.equal(item.data.baseKcal, 414);
  assert.equal(item.data.scaleMode, "PROPORTIONAL");
  assert.deepEqual(item.data.scheduledSlot, {
    dayIndex: 0,
    dayLabel: "Thứ 2",
    meal: "LUNCH",
    option: 1,
  });
  assert.equal(item.data.minutes, 25);
  assert.ok(
    item.data.seasonings?.some(
      (s) => s.name === "Tiêu đen" && s.quantity === 0.3 && s.unit === "g",
    ),
  );

  const recipe: Recipe = {
    id: item.id,
    name: item.name,
    status: "APPROVED",
    version: 1,
    data: item.data,
  };
  assert.equal(
    validKitchenRecipe(recipe, ingredients, defaultKitchenConstraints),
    true,
  );

  // Target 621 kcal = 1.5x of 414 kcal
  const scaled = scaleRecipeForCalories(recipe, ingredients, 621, 1);
  assert.equal(scaled.factor, 1.5);
  assert.equal(scaled.actualKcal, 621);
  assert.equal(
    scaled.parts.find((p) => p.ingredientId === "dui-ga")?.quantity,
    150,
  );
  assert.equal(
    scaled.parts.find((p) => p.ingredientId === "cai-thia")?.quantity,
    120,
  );
  assert.equal(
    scaled.seasonings.find((s) => s.name === "Tiêu đen")?.quantity,
    0.5,
  );
  const asMeal = calculateMeal(
    recipe,
    ingredients,
    2,
    { day: "2026-11-23", meal: "LUNCH" },
    621,
  );
  assert.equal(
    asMeal.parts.find((p) => p.id === "dui-ga")?.quantity,
    300,
  );
});

test("parseRecipesImportText đọc bản 3 tab mới (Ma_Mon + Ma_NL) và quy đổi nguyên liệu từ mục tiêu Kcal khảo sát", async () => {
  const { parseRecipesImportText } = await import("../src/lib/recipe-import");
  const { calculateMeal } = await import("../src/lib/domain");
  const csv = [
    "Ma_Mon,Ngay,Thu,Bua_An,Lua_Chon,Ten_Mon,Dam_Chinh,Rau_Cu_Chinh,Nguyen_Lieu_Ty_Le,Thuc_Hien,Mach_Nho,So_Che_Phut,Nau_Phut,Tong_Thoi_Gian_Phut,So_Nguyen_Lieu,Kcal_Chuan_100g_Dam,Canh_Bao_Di_Ung",
    `M01,2026-11-23,Thứ 2,Bữa Trưa,Lựa chọn 1,Cơm Đùi Gà Kho Gừng & Cải Thìa Luộc,Đùi gà lọc xương bỏ da,Cải thìa,"• Chính: Đùi gà lọc xương bỏ da: 100g | Gạo: 53g | Cải thìa: 80g
• Gia vị & Dầu: Gừng tươi: 7g, Tiêu đen: 0.3g, Dầu ăn: 7ml","1. Sơ chế gà và gừng.
2. Kho gà với gừng trên lửa vừa.
3. Chần cải thìa dùng kèm cơm.","• Cho gừng 2 đợt để thơm ấm.",10,15,25,6,414,"Cá (Fish)"`,
    "Ma_Mon,Ngay,Bua_An,Ten_Mon,Ma_NL,Ten_Nguyen_Lieu,Nhom_23,Vai_Tro,Don_Vi,Dinh_Luong_Chuan,Ty_Le_So_Voi_100g_Dam,Kcal_Tren_1_Don_Vi,Kcal_Thanh_Phan,Ty_Trong_Kcal,Dinh_Luong_Theo_Kcal_Muc_Tieu",
    "M01,2026-11-23,Bữa Trưa,Cơm Đùi Gà Kho Gừng & Cải Thìa Luộc,NL03,Đùi gà lọc xương bỏ da,Gia cầm,Đạm chính,g,100,1,1.2,120,0.29,132.9",
    "M01,2026-11-23,Bữa Trưa,Cơm Đùi Gà Kho Gừng & Cải Thìa Luộc,NL18,Gạo,Ngũ cốc và tinh bột,Tinh bột,g,53,0.53,3.5,185.5,0.45,70.4",
    "M01,2026-11-23,Bữa Trưa,Cơm Đùi Gà Kho Gừng & Cải Thìa Luộc,NL10,Cải thìa,Rau,Rau củ,g,80,0.8,0.13,10.4,0.025,106.3",
    "Ma_NL,Ten_Nguyen_Lieu,English_Name,Nhom_23,Kcal_Tren_1_Don_Vi,Don_Vi_Cong_Thuc,Don_Vi_Nhap_Kho,Vai_Tro,Cach_Luu_Kho,Canh_Bao_Di_Ung,So_Mon_Su_Dung",
    "NL03,Đùi gà lọc xương bỏ da,Chicken thigh,Gia cầm,1.2,g,g,Đạm chính,Dùng đúng ngày,Không,6",
    "NL18,Gạo,Rice,Ngũ cốc và tinh bột,3.5,g,g,Tinh bột,Dùng dần,Không,43",
    "NL10,Cải thìa,Bok choy,Rau,0.13,g,g,Rau củ,Dùng đúng ngày,Không,12",
    "MỤC TIÊU KCAL / BỮA:,,550",
  ].join("\n");

  const parsed = parseRecipesImportText(csv, []);
  assert.equal(parsed.isThreeTabMenu, true);
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.recipes.length, 1);
  assert.equal(parsed.enrichedIngredients?.length, 3);
  assert.equal(parsed.enrichedIngredients?.[0].kcal100, 120);
  assert.equal(parsed.enrichedIngredients?.[1].kcal100, 350);

  const syntheticDb = parsed.enrichedIngredients!.map((e) => ({
    id: e.idHint,
    name: e.name,
    unit: e.unit,
    kcal_100: e.kcal100,
    allergens: e.allergens,
    constituents: [],
    data_status: "KNOWN",
    source: "TEST",
    step: 5,
    dietary_class: e.dietaryClass,
    inventory_mode: e.inventoryMode,
    category: e.category,
  }));
  const r: Recipe = {
    id: parsed.recipes[0].id,
    name: parsed.recipes[0].name,
    status: "APPROVED",
    version: 1,
    data: parsed.recipes[0].data,
  };
  const mealForCustomer = calculateMeal(
    r,
    syntheticDb,
    1,
    { day: "2026-11-23", meal: "LUNCH" },
    621,
  );
  assert.equal(mealForCustomer.kcal, 621);
  assert.equal(
    mealForCustomer.parts.find((p) => p.name === "Đùi gà lọc xương bỏ da")
      ?.quantity,
    150,
  );
});

test("parseStockFile gom nguyên liệu chưa có từ file xuất có sẵn Mã nguyên liệu và vẫn chặn lệch tên/mã đang tồn tại", async () => {
  const ExcelJS = (await import("exceljs")).default;
  const { parseStockFile } = await import("../src/lib/stock-import");
  const { addDays, today } = await import("../src/lib/domain");
  const targetDay = addDays(today(), 1);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Nhap kho");
  ws.addRow([
    "Thực phẩm",
    "Ngày nhập",
    "Đơn vị",
    "Số lượng",
    "Nhóm nguyên liệu",
    "Cách lưu kho",
    "Kcal / 100g",
    "Giá vốn mới / đơn vị",
    "Giá bán mới / đơn vị",
    "Mã nguyên liệu",
  ]);
  ws.addRow([
    "Bột bắp",
    targetDay,
    "kg",
    1.16,
    "Bột và nguyên liệu làm bánh",
    "Dùng đúng ngày",
    381,
    20293,
    "",
    "bot-bap",
  ]);
  ws.addRow([
    "Thịt gà",
    targetDay,
    "kg",
    2,
    "Thịt",
    "Dùng đúng ngày",
    200,
    "",
    "",
    "beef",
  ]);
  ws.addRow([
    "Thịt bò",
    targetDay,
    "kg",
    2,
    "Thịt",
    "Dùng đúng ngày",
    200,
    "",
    "",
    "wrong-beef-id",
  ]);

  const bytes = Buffer.from(await wb.xlsx.writeBuffer());
  const parsed = await parseStockFile(bytes, [
    {
      id: "beef",
      name: "Thịt bò",
      unit: "g",
      kcal_100: 200,
      allergens: [],
      constituents: [],
      data_status: "KNOWN",
      source: "test",
      step: 5,
    },
  ]);

  assert.equal(parsed.missingFoods.length, 1);
  assert.equal(parsed.missingFoods[0].name, "Bột bắp");
  assert.equal(parsed.missingFoods[0].preferredId, "bot-bap");
  assert.equal(parsed.missingFoods[0].kcal100, 381);
  assert.equal(parsed.errors.length, 3);
  assert.match(parsed.errors[0].message, /Bấm nút tự thêm nguyên liệu/);
  assert.match(parsed.errors[1].message, /không còn khớp danh mục/);
  assert.match(parsed.errors[2].message, /không còn khớp danh mục/);
});
