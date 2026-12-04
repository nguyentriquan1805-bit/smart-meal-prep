import { readFile } from "node:fs/promises";
import ExcelJS from "exceljs";
import nextEnv from "@next/env";
import type { PlannerCosting } from "../src/lib/planner-pricing";

const [file, mode] = process.argv.slice(2);
if (!file || (mode !== undefined && mode !== "--apply"))
  throw new Error(
    "Cách dùng: tsx scripts/import-planner-costing.ts <Cost & Pricing.xlsx> [--apply]",
  );

const workbook = new ExcelJS.Workbook();
await workbook.xlsx.load((await readFile(file)) as unknown as ExcelJS.Buffer);

function sheet(name: string) {
  const value = workbook.getWorksheet(name);
  if (!value) throw new Error(`Thiếu sheet ${name}.`);
  return value;
}
function number(value: unknown, label: string) {
  const result =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim()
        ? Number(value.replace(",", "."))
        : NaN;
  if (!Number.isFinite(result) || result < 0)
    throw new Error(`Giá trị không hợp lệ ở ${label}.`);
  return result;
}
function dishRows(name: string) {
  const result = new Map<string, ExcelJS.Row>();
  sheet(name).eachRow((row) => {
    const code = row.getCell(1).text.trim().toUpperCase();
    if (!/^M\d{2,}$/.test(code)) return;
    if (result.has(code)) throw new Error(`Trùng mã ${code} ở sheet ${name}.`);
    result.set(code, row);
  });
  return result;
}

const fees = sheet("Chi phí khác");
const feeRow = fees
  .getRows(1, fees.rowCount)
  ?.find((row) =>
    row.getCell(2).text.toLocaleLowerCase("vi").includes("phí thanh toán"),
  );
const fee = number(feeRow?.getCell(3).value, "Phí thanh toán");
const ingredients = dishRows("Nguyên liệu");
const one = dishRows("Vốn 1P");
const two = dishRows("Vốn 2P");
const rows: PlannerCosting[] = [];
for (const [code, pricing] of dishRows("Định giá")) {
  const ingredient = ingredients.get(code);
  const costOne = one.get(code);
  const costTwo = two.get(code);
  if (!ingredient || !costOne || !costTwo)
    throw new Error(`${code} thiếu chi phí nguyên liệu hoặc giá vốn.`);
  const ingredient1 = Math.round(
    number(ingredient.getCell(8).value, `${code} NL 1P`) * 1000,
  );
  const ingredient2 = Math.round(
    number(ingredient.getCell(9).value, `${code} NL 2P`) * 1000,
  );
  const fixed1 =
    Math.round(number(costOne.getCell(7).value, `${code} Vốn 1P`) * 1000) -
    ingredient1;
  const fixed2 =
    Math.round(number(costTwo.getCell(7).value, `${code} Vốn 2P`) * 1000) -
    ingredient2;
  const margin1 = number(pricing.getCell(5).value, `${code} Margin 1P`);
  const margin2 = number(pricing.getCell(8).value, `${code} Margin 2P`);
  if (fixed1 < 0 || fixed2 < 0 || margin1 + fee >= 1 || margin2 + fee >= 1)
    throw new Error(`${code} có giá vốn hoặc margin không hợp lệ.`);
  rows.push({
    dish_code: code,
    ingredient_cost_1: ingredient1,
    ingredient_cost_2: ingredient2,
    fixed_cost_1: fixed1,
    fixed_cost_2: fixed2,
    margin_1: margin1,
    margin_2: margin2,
    payment_fee: fee,
  });
}
if (
  !rows.length ||
  one.size !== rows.length ||
  two.size !== rows.length ||
  ingredients.size !== rows.length
)
  throw new Error("Số mã món trên các sheet chi phí và định giá khác nhau.");

if (mode === "--apply") {
  nextEnv.loadEnvConfig(process.cwd(), true);
  const { pool, transaction } = await import("../src/lib/db");
  try {
    await transaction(async (db) => {
      await db.query(
        `INSERT INTO planner_recipe_costing
         SELECT dish_code,ingredient_cost_1,ingredient_cost_2,fixed_cost_1,fixed_cost_2,margin_1,margin_2,payment_fee
         FROM jsonb_to_recordset($1::jsonb) AS c(dish_code text,ingredient_cost_1 numeric,ingredient_cost_2 numeric,
           fixed_cost_1 numeric,fixed_cost_2 numeric,margin_1 numeric,margin_2 numeric,payment_fee numeric)
         ON CONFLICT(dish_code) DO UPDATE SET ingredient_cost_1=EXCLUDED.ingredient_cost_1,
           ingredient_cost_2=EXCLUDED.ingredient_cost_2,fixed_cost_1=EXCLUDED.fixed_cost_1,
           fixed_cost_2=EXCLUDED.fixed_cost_2,margin_1=EXCLUDED.margin_1,margin_2=EXCLUDED.margin_2,payment_fee=EXCLUDED.payment_fee`,
        [JSON.stringify(rows)],
      );
    });
  } finally {
    await pool.end();
  }
}
console.log(
  `${mode === "--apply" ? "Đã lưu" : "Đã kiểm tra"} ${rows.length} mã món, từ ${rows[0].dish_code} đến ${rows[rows.length - 1].dish_code}.`,
);
