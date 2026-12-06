import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  parseRecipesImportFile,
  parseRecipesImportText,
} from "../src/lib/recipe-import";
import { recipePrice } from "../src/lib/recipe-pricing";
import { calculateMeal } from "../src/lib/domain";
import { curationPackageTotals } from "../src/lib/curation-types";
import type { Ingredient, Recipe } from "../src/lib/types";
import { assertRequestOrigin } from "../src/lib/request-origin";
import { configuredDatabaseUrl } from "../src/lib/db";

test("Image upload accepts the browser Host despite Next normalizing its internal URL", () => {
  const req = new Request("http://localhost:3000/api/kitchen/package-images", {
    headers: { host: "127.0.0.1:3000", origin: "http://127.0.0.1:3000" },
  });
  assert.doesNotThrow(() => assertRequestOrigin(req, ""));
  assert.throws(
    () =>
      assertRequestOrigin(
        new Request(req.url, {
          headers: {
            host: "127.0.0.1:3000",
            origin: "https://unexpected.example",
          },
        }),
        "",
      ),
    /Nguồn gửi/,
  );

  const netlifyProxied = new Request("http://localhost:3000/api/auth/login", {
    headers: {
      "x-forwarded-proto": "https",
      "x-forwarded-host": "apoint-demo.netlify.app",
      host: "internal.netlify.local",
      origin: "https://apoint-demo.netlify.app",
    },
  });
  assert.doesNotThrow(() => assertRequestOrigin(netlifyProxied, ""));
  assert.doesNotThrow(() =>
    assertRequestOrigin(netlifyProxied, "https://apoint-demo.netlify.app/"),
  );
  assert.throws(
    () =>
      assertRequestOrigin(
        new Request(netlifyProxied.url, {
          headers: {
            "x-forwarded-proto": "https",
            "x-forwarded-host": "apoint-demo.netlify.app",
            origin: "https://evil.example",
          },
        }),
        "",
      ),
    /Nguồn gửi/,
  );
});

test("Database URL resolution supports DATABASE_URL and NETLIFY_DB_URL", () => {
  const prevDb = process.env.DATABASE_URL;
  const prevNetlifyDb = process.env.NETLIFY_DB_URL;
  try {
    delete process.env.DATABASE_URL;
    process.env.NETLIFY_DB_URL = "postgresql://netlify:secret@db.example/app";
    assert.equal(
      configuredDatabaseUrl(),
      "postgresql://netlify:secret@db.example/app",
    );
    process.env.DATABASE_URL = "postgresql://custom:secret@db.example/custom";
    assert.equal(
      configuredDatabaseUrl(),
      "postgresql://custom:secret@db.example/custom",
    );
  } finally {
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevNetlifyDb === undefined) delete process.env.NETLIFY_DB_URL;
    else process.env.NETLIFY_DB_URL = prevNetlifyDb;
  }
});

const ingredients: Ingredient[] = [
  {
    id: "pork",
    name: "Thịt heo",
    unit: "g",
    kcal_100: 200,
    step: 1,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "test",
  },
  {
    id: "rice",
    name: "Gạo",
    unit: "g",
    kcal_100: 350,
    step: 1,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "test",
  },
];
const header = [
  "Ma_Mon",
  "Ten_Mon",
  "Nguyen_Lieu_Ty_Le",
  "Thuc_Hien",
  "Gia_1P_VND",
  "Gia_2P_VND",
];
const row = (code: string, name: string, price1: unknown, price2: unknown) => [
  code,
  name,
  "Thịt heo: 100g | Gạo: 80g",
  "Nấu thịt chín đều",
  price1,
  price2,
];
test("Structured XLSX honors numeric, VND text and cached formula prices instead of defaults", async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Mon_An");
  sheet.addRow(header);
  sheet.addRow(row("M01", "Món heo số một", 59000, 109000));
  sheet.addRow(row("M02", "Món heo số hai", "55.000 đ", "99,000 VND"));
  sheet.addRow(
    row(
      "M03",
      "Món heo số ba",
      { formula: "49000", result: 49000 },
      { formula: "89000", result: 89000 },
    ),
  );
  const parsed = await parseRecipesImportFile(
    Buffer.from(await book.xlsx.writeBuffer()),
    ingredients,
    { price: 999000 },
  );
  assert.deepEqual(parsed.errors, []);
  assert.deepEqual(
    parsed.recipes.map((recipe) => [recipe.data.price, recipe.data.price2]),
    [
      [59000, 109000],
      [55000, 99000],
      [49000, 89000],
    ],
  );
});
test("Structured CSV resolves prices by header name and rejects explicit invalid prices", () => {
  const csv = [
    "Ma_Mon,Gia_2P_VND,Ten_Mon,Gia_1P_VND,Nguyen_Lieu_Ty_Le,Thuc_Hien",
    "M01,109000,Heo xào,59000,Thịt heo: 100g | Gạo: 80g,Nấu thịt chín đều",
  ].join("\n");
  const parsed = parseRecipesImportText(csv, ingredients);
  assert.equal(parsed.recipes[0].data.price, 59000);
  assert.equal(parsed.recipes[0].data.price2, 109000);
  const invalid = parseRecipesImportText(
    csv.replace(",59000,", ",không hợp lệ,"),
    ingredients,
  );
  assert.equal(invalid.recipes.length, 0);
  assert.match(invalid.errors[0].message, /Gia_1P_VND/);
  const zero = parseRecipesImportText(
    csv.replace(",109000,", ",0,"),
    ingredients,
  );
  assert.equal(zero.recipes.length, 0);
  assert.match(zero.errors[0].message, /Gia_2P_VND/);
});
test("Files without price columns retain legacy fallback; imported pair prices reach meals and package totals", () => {
  const legacy = parseRecipesImportText(
    "Ma_Mon,Ten_Mon,Nguyen_Lieu_Ty_Le,Thuc_Hien\nM01,Heo xào,Thịt heo: 100g | Gạo: 80g,Nấu thịt chín đều",
    ingredients,
  );
  assert.equal(legacy.recipes[0].data.price, 75000);
  assert.equal(legacy.recipes[0].data.price2, undefined);
  const data = { ...legacy.recipes[0].data, price: 59000, price2: 109000 };
  const recipe: Recipe = {
    id: "r1",
    name: "Heo xào",
    status: "APPROVED",
    version: 1,
    data,
  };
  assert.equal(recipePrice(recipe, 1), 59000);
  assert.equal(recipePrice(recipe, 2), 109000);
  assert.equal(
    recipePrice({ data: { ...data, price2: undefined } }, 2),
    118000,
  );
  assert.equal(
    calculateMeal(recipe, ingredients, 2, { day: "2026-12-01", meal: "LUNCH" })
      .price,
    109000,
  );
  const totals = curationPackageTotals(
    [
      { recipeId: "r1", dayIndex: 0, meal: "LUNCH" },
      { recipeId: "r1", dayIndex: 0, meal: "DINNER" },
    ],
    [recipe],
  );
  assert.equal(totals.dailyPrices[0].price, 118000);
  assert.equal(totals.dailyPrices[0].price2, 218000);
});
