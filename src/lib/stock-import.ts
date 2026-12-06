import ExcelJS from "exceljs";
import { createHash, randomUUID } from "node:crypto";
import { pool, transaction, type DB } from "./db";
import { today, addDays, weekStart } from "./domain";
import { AppError } from "./errors";
import type { Ingredient } from "./types";
import { ingredientNamesMatch, normalizeFood } from "./ingredient-match";
import { lockInventory } from "./inventory";
import { findCategoryMeta, inferIngredientDefaults } from "./ingredient-meta";
import { normalizeIngredientPrices, saveIngredientPrices, type IngredientPrices } from "./ingredient-prices";
export type MissingFood = {
  name: string;
  unit: string;
  category: string;
  dietaryClass: NonNullable<Ingredient["dietary_class"]>;
  inventoryMode: "DAILY" | "PANTRY";
  allergens: string[];
  categoryFromFile?: boolean;
  kcal100?: number;
  preferredId?: string;
};
export function inferStockUnit(rawUnit: unknown): string {
  const raw = String(rawUnit ?? "").trim();
  const n = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
  if (!n || n === "g" || n === "kg" || n === "gam" || n === "gr") return "g";
  if (n === "ml" || n === "l" || n === "lit") return "ml";
  return raw.slice(0, 20) || "g";
}
export function slugifyIngredientId(name: string, taken: Set<string>): string {
  let base = normalizeFood(name).replace(/\s+/g, "-").slice(0, 34);
  if (base.length < 2) base = "ing-" + createHash("md5").update(name).digest("hex").slice(0, 6);
  let candidate = base;
  let i = 2;
  while (taken.has(candidate)) {
    candidate = `${base.slice(0, 34 - String(i).length - 1)}-${i}`;
    i++;
  }
  taken.add(candidate);
  return candidate;
}
export type PlanChange = {
  day: string;
  ingredientId: string;
  name: string;
  unit: string;
  before: number;
  after: number;
  delta: number;
  kind: "ADD" | "REMOVE" | "INCREASE" | "DECREASE" | "UNCHANGED";
};
export function stockPlanChanges(
  rows: ImportRow[],
  existing: {
    day: string;
    ingredient_id: string;
    name: string;
    unit: string;
    planned: string;
  }[],
): PlanChange[] {
  const changes = new Map<string, PlanChange>();
  for (const row of existing)
    if (Number(row.planned) > 0)
      changes.set(row.day + "|" + row.ingredient_id, {
        day: row.day,
        ingredientId: row.ingredient_id,
        name: row.name,
        unit: row.unit,
        before: Number(row.planned),
        after: 0,
        delta: 0,
        kind: "UNCHANGED",
      });
  for (const row of rows) {
    const key = row.day + "|" + row.ingredientId;
    const change = changes.get(key) ?? {
      day: row.day,
      ingredientId: row.ingredientId,
      name: row.name,
      unit: row.unit,
      before: 0,
      after: 0,
      delta: 0,
      kind: "UNCHANGED",
    };
    change.after += row.quantity;
    changes.set(key, change);
  }
  return [...changes.values()]
    .map(
      (r) =>
        ({
          ...r,
          delta: r.after - r.before,
          kind:
            r.before === r.after
              ? "UNCHANGED"
              : r.before === 0
                ? "ADD"
                : r.after === 0
                  ? "REMOVE"
                  : r.after > r.before
                    ? "INCREASE"
                    : "DECREASE",
        }) as PlanChange,
    )
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) || a.name.localeCompare(b.name, "vi"),
    );
}
export type ImportRow = {
  row: number;
  ingredientId: string;
  name: string;
  day: string;
  unit: string;
  quantity: number;
  originalUnit: string;
  originalQuantity: number;
  prices?: IngredientPrices;
};
export type ImportPriceRow = Pick<ImportRow, "row" | "ingredientId" | "name" | "unit"> & {
  prices: IngredientPrices;
};
const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
const stockUnits: Record<string, [string, number]> = {
  gam: ["g", 1],
  gr: ["g", 1],
  kg: ["g", 1000],
  l: ["ml", 1000],
  lit: ["ml", 1000],
};

export function stockUnitFactor(unit: string, ingredient: Pick<Ingredient, "unit" | "conversions">) {
  const input = normalize(unit);
  if (input === normalize(ingredient.unit)) return 1;
  const custom = ingredient.conversions?.find((item) => normalize(item.unit) === input);
  if (custom) return custom.factor;
  const standard = stockUnits[input];
  return standard?.[0] === ingredient.unit ? standard[1] : undefined;
}
function dateValue(value: unknown) {
  let day = "";
  if (value instanceof Date) day = value.toISOString().slice(0, 10);
  else if (typeof value === "number")
    day = new Date(Date.UTC(1899, 11, 30) + value * 86400000)
      .toISOString()
      .slice(0, 10);
  else if (typeof value === "string") {
    day = value.trim();
    const local = day.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (local)
      day =
        local[3] +
        "-" +
        local[2].padStart(2, "0") +
        "-" +
        local[1].padStart(2, "0");
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    Number.isNaN(Date.parse(day)) ||
    new Date(day + "T12:00:00Z").toISOString().slice(0, 10) !== day
  )
    throw new Error(
      "Ngày nhập phải là ngày Excel, dd/mm/yyyy hoặc yyyy-mm-dd.",
    );
  if (day < addDays(today(), -30) || day > addDays(today(), 60))
    throw new Error(
      "Ngày nhập nằm ngoài khoảng 30 ngày trước đến 60 ngày sau hôm nay.",
    );
  return day;
}
function checkZip(bytes: Buffer) {
  let total = 0,
    count = 0;
  for (let p = 0; p + 46 <= bytes.length; p++)
    if (bytes.readUInt32LE(p) === 0x02014b50) {
      total += bytes.readUInt32LE(p + 24);
      count++;
      if (total > 8 * 1024 * 1024 || count > 150)
        throw new AppError(
          "File Excel quá lớn sau giải nén. Dùng mẫu tối đa 500 dòng.",
          413,
        );
      p +=
        45 +
        bytes.readUInt16LE(p + 28) +
        bytes.readUInt16LE(p + 30) +
        bytes.readUInt16LE(p + 32);
    }
  if (!count) throw new AppError("File không phải định dạng .xlsx hợp lệ.");
}
export async function parseStockFile(bytes: Buffer, ingredients: Ingredient[]) {
  if (bytes.length > 2 * 1024 * 1024)
    throw new AppError("File tối đa 2 MB.", 413);
  checkZip(bytes);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer, {
      ignoreNodes: [
        "mergeCells",
        "drawing",
        "picture",
        "conditionalFormatting",
        "dataValidations",
      ],
    });
  } catch {
    throw new AppError(
      "Không đọc được file. Lưu lại dưới dạng .xlsx và tải lên.",
    );
  }
  const sheet = workbook.getWorksheet("Nhap kho") ?? workbook.worksheets[0];
  if (!sheet || sheet.rowCount > 501)
    throw new AppError("File cần sheet Nhap kho, tối đa 500 dòng dữ liệu.");
  const expected = ["thuc pham", "ngay nhap", "don vi", "so luong"];
  if (
    expected.some(
      (header, index) =>
        normalize(sheet.getRow(1).getCell(index + 1).text) !== header,
    )
  )
    throw new AppError(
      "Bốn cột đầu cần đúng thứ tự: Thực phẩm, Ngày nhập, Đơn vị, Số lượng.",
    );
  const h5 = normalize(sheet.getRow(1).getCell(5).text);
  const h6 = normalize(sheet.getRow(1).getCell(6).text);
  const h7 = normalize(sheet.getRow(1).getCell(7).text);
  const hasCategoryCol = !h5 || h5.includes("nhom");
  const hasModeCol = !h6 || h6.includes("luu kho");
  const hasKcalCol = !h7 || h7.includes("kcal") || h7.includes("calo");
  const headers = Array.from({ length: sheet.getRow(1).cellCount }, (_, i) =>
    normalize(sheet.getRow(1).getCell(i + 1).text),
  );
  const costColumn = headers.findIndex((h) => /^(gia von|gia nhap|cost)\b/.test(h)) + 1;
  const saleColumn = headers.findIndex((h) => /^gia ban\b/.test(h)) + 1;
  const ingredientIdColumn = headers.indexOf("ma nguyen lieu") + 1;
  const rows: ImportRow[] = [],
    priceRows: ImportPriceRow[] = [],
    errors: { row: number; message: string }[] = [],
    missingMap = new Map<string, MissingFood>();
  const byId = new Map(ingredients.map((i) => [i.id, i]));
  for (let index = 2; index <= sheet.rowCount; index++) {
    const coreValues = [1, 2, 3, 4].map(
      (col) => sheet.getRow(index).getCell(col).value,
    );
    try {
      const catCell = hasCategoryCol ? sheet.getRow(index).getCell(5).value : null;
      const modeCell = hasModeCol ? sheet.getRow(index).getCell(6).value : null;
      const kcalCell = hasKcalCol ? sheet.getRow(index).getCell(7).value : null;
      const costCell = costColumn ? sheet.getRow(index).getCell(costColumn).value : null;
      const saleCell = saleColumn ? sheet.getRow(index).getCell(saleColumn).value : null;
      const idCell = ingredientIdColumn ? sheet.getRow(index).getCell(ingredientIdColumn).value : null;
      const hasPrice = [costCell, saleCell].some((v) => v != null && v !== "");
      const [food, date, unit, quantity] = coreValues;
      const hasStock = [date, quantity].some((v) => v != null && v !== "");
      if (!hasPrice && !hasStock && (idCell || coreValues.every((v) => v == null || v === ""))) continue;
      if (
        [...coreValues, catCell, modeCell, kcalCell, costCell, saleCell, idCell].some(
          (v) => v && typeof v === "object" && !(v instanceof Date),
        )
      )
        throw new Error(
          "Chỉ nhập giá trị; không dùng công thức hoặc liên kết.",
        );
      for (const price of [costCell, saleCell])
        if (price != null && price !== "" && (typeof price !== "number" || !Number.isFinite(price) || price < 0 || price > 1_000_000_000))
          throw new Error("Giá vốn và giá bán phải là số từ 0 đến 1 tỷ đồng trên đơn vị của dòng.");
      const foodText = String(food ?? "").trim();
      const ingredientId = String(idCell ?? "").trim();
      if ((!foodText && !ingredientId) || !String(unit ?? "").trim())
        throw new Error("Điền tên hoặc mã thực phẩm và đơn vị.");
      const pricesOnly = hasPrice && !hasStock;
      const day = pricesOnly ? undefined : dateValue(date);
      if (!pricesOnly && (typeof quantity !== "number" || !Number.isFinite(quantity) || quantity <= 0))
        throw new Error("Số lượng phải là số dương. Nếu chỉ cập nhật giá, để trống cả ngày và số lượng.");
      const rawCat = String(catCell ?? "").trim().slice(0, 80);
      const rawMode = normalize(String(modeCell ?? ""));
      const rawKcalNum =
        kcalCell !== null && kcalCell !== "" ? Number(kcalCell) : NaN;
      const fileKcal =
        Number.isFinite(rawKcalNum) && rawKcalNum >= 0 && rawKcalNum <= 10000
          ? Math.round(rawKcalNum * 10) / 10
          : undefined;
      const explicitMode: "DAILY" | "PANTRY" | undefined =
        rawMode === "dung dan" || rawMode === "pantry"
          ? "PANTRY"
          : rawMode === "dung dung ngay" || rawMode === "daily"
            ? "DAILY"
            : undefined;
      const textKey = normalizeFood(foodText);
      const exact = ingredients.filter((i) => ingredientNamesMatch(i.name, foodText));
      const folded = exact.length === 0 && textKey
        ? ingredients.filter((i) => normalizeFood(i.name) === textKey)
        : [];
      const inputHasAccents = /[\u0300-\u036fđ]/i.test(foodText.normalize("NFD"));
      const legacyMatch = !hasPrice && !inputHasAccents && folded.length === 1;
      const ingredient = ingredientId ? byId.get(ingredientId)
        : byId.get(foodText) ?? (exact.length === 1 ? exact[0] : undefined)
          ?? (legacyMatch ? folded[0] : undefined);
      const unknownExportedFood =
        !!ingredientId &&
        !ingredient &&
        foodText.length >= 2 &&
        exact.length === 0 &&
        folded.length === 0;
      if (
        ingredientId &&
        !unknownExportedFood &&
        (!ingredient ||
          (foodText &&
            foodText !== ingredientId &&
            !ingredientNamesMatch(foodText, ingredient.name)))
      )
        throw new Error(
          "Tên và mã nguyên liệu không còn khớp danh mục. Tải mẫu mới hoặc nhập nguyên liệu mới trên dòng trống.",
        );
      if (!ingredient) {
        if (exact.length > 1 || (!inputHasAccents && folded.length > 0))
          throw new Error("Dùng mã nguyên liệu hoặc tên tiếng Việt có dấu đúng như trong danh mục để xác định nguyên liệu.");
        const key = foodText
          .normalize("NFC")
          .toLocaleLowerCase("vi")
          .replace(/[^\p{L}\p{N}]+/gu, " ")
          .trim();
        if (foodText.length >= 2 && key && !missingMap.has(key)) {
          const inferred = inferIngredientDefaults(foodText);
          const catMeta = rawCat ? findCategoryMeta(rawCat) : undefined;
          const missing: MissingFood = {
            name: foodText.slice(0, 100),
            unit: inferStockUnit(unit),
            category: catMeta?.name ?? (rawCat || inferred.category),
            dietaryClass:
              catMeta?.defaultDietaryClass ?? inferred.dietaryClass,
            inventoryMode:
              explicitMode ??
              catMeta?.defaultInventoryMode ??
              inferred.inventoryMode,
            allergens: inferred.allergens,
          };
          if (rawCat) missing.categoryFromFile = true;
          if (fileKcal !== undefined) missing.kcal100 = fileKcal;
          if (unknownExportedFood && /^[a-z0-9][a-z0-9-]{1,39}$/.test(ingredientId)) {
            missing.preferredId = ingredientId;
          }
          missingMap.set(key, missing);
        }
        throw new Error(
          "Thực phẩm chưa có trong danh mục. Bấm nút tự thêm nguyên liệu bên dưới hoặc dùng đúng tên/mã trong mẫu.",
        );
      }
      const factor = stockUnitFactor(String(unit), ingredient);
      if (!factor || !Number.isFinite(factor) || factor <= 0)
        throw new Error(
          "Đơn vị không khớp. " +
            ingredient.name +
            " dùng " +
            ingredient.unit +
            "; kg đổi sang g, l đổi sang ml.",
        );
      const prices = normalizeIngredientPrices(costCell as number | null, saleCell as number | null, factor);
      if (prices && pricesOnly) {
        priceRows.push({ row: index, ingredientId: ingredient.id, name: ingredient.name, unit: ingredient.unit, prices });
        continue;
      }
      if (
        typeof quantity !== "number" ||
        !day ||
        quantity * factor > 10000000
      )
        throw new Error(
          "Số lượng phải là số dương, không vượt 10.000.000 đơn vị chuẩn.",
        );
      rows.push({
        row: index,
        ingredientId: ingredient.id,
        name: ingredient.name,
        day,
        unit: ingredient.unit,
        quantity: Math.round(quantity * factor * 1000) / 1000,
        originalUnit: String(unit),
        originalQuantity: quantity,
        prices,
      });
    } catch (error) {
      errors.push({ row: index, message: (error as Error).message });
    }
  }
  if (!rows.length && !priceRows.length && !errors.length)
    throw new AppError(
      "File chưa có dòng thực phẩm. Điền dữ liệu rồi tải lên.",
    );
  return {
    rows,
    priceRows,
    errors,
    missingFoods: [...missingMap.values()],
    fileHash: createHash("sha256").update(bytes).digest("hex"),
  };
}
export async function importStock(
  rows: ImportRow[],
  fileHash: string,
  filename: string,
  userId: string,
  week: string,
  testDb?: DB,
  expectedRevision?: number,
  priceRows: ImportPriceRow[] = [],
) {
  if (
    week !== weekStart(week) ||
    week < weekStart(today()) ||
    week > addDays(weekStart(today()), 56)
  )
    throw new AppError(
      "Chọn tuần sử dụng bắt đầu vào thứ Hai, trong 8 tuần tới.",
    );
  if (rows.some((r) => r.day < week || r.day > addDays(week, 6)))
    throw new AppError("Ngày nhập của mọi dòng phải nằm trong tuần đã chọn.");
  if (!rows.length && !priceRows.length) throw new AppError("File chưa có dòng để lưu.");
  const execute = async (db: DB) => {
    await lockInventory(db);
    const previous = rows.length && (
      await db.query(
        "SELECT file_hash FROM inventory_plan_weeks WHERE week_start=$1",
        [week],
      )
    ).rows[0];
    if (previous && previous.file_hash === fileHash)
      return { alreadyImported: true, count: 0 };
    const revision = (
      await db.query("SELECT revision FROM inventory_state WHERE id=1")
    ).rows[0].revision;
    if (expectedRevision !== undefined && Number(revision) !== expectedRevision)
      throw new AppError(
        "Kho đã thay đổi từ lúc xem trước; xem lại chênh lệch rồi lưu.",
        409,
      );
    const inserted = await db.query(
      "INSERT INTO stock_imports(id,file_hash,filename,imported_by,rows,week_start) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(file_hash) DO NOTHING RETURNING id",
      [
        randomUUID(),
        fileHash + ":" + week + ":" + revision,
        filename.slice(0, 150),
        userId,
        JSON.stringify([...rows, ...priceRows]),
        rows.length ? week : null,
      ],
    );
    if (!inserted.rowCount) return { alreadyImported: true, count: 0 };
    if (!rows.length) {
      await saveIngredientPrices(db, priceRows);
      await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
      return { alreadyImported: false, count: 0, priceCount: priceRows.length };
    }
    await db.query(
      "UPDATE inventory_stock SET planned=0 WHERE day BETWEEN $1 AND $2",
      [week, addDays(week, 6)],
    );
    const grouped = new Map<string, ImportRow>();
    for (const row of rows) {
      const key = row.day + "|" + row.ingredientId,
        old = grouped.get(key);
      grouped.set(key, {
        ...row,
        quantity: row.quantity + (old?.quantity ?? 0),
      });
    }
    const sorted = [...grouped.values()].sort((a, b) =>
      (a.day + a.ingredientId).localeCompare(b.day + b.ingredientId),
    );
    if (sorted.length > 0) {
      await db.query(
        "INSERT INTO inventory_stock(day,ingredient_id,planned) SELECT d,i,q FROM unnest($1::text[],$2::text[],$3::numeric[]) AS t(d,i,q) ON CONFLICT(day,ingredient_id) DO UPDATE SET planned=EXCLUDED.planned",
        [
          sorted.map((r) => r.day),
          sorted.map((r) => r.ingredientId),
          sorted.map((r) => r.quantity),
        ],
      );
    }
    const receiptPrices = [...rows].sort((a, b) => a.day.localeCompare(b.day));
    await saveIngredientPrices(db, [...receiptPrices, ...priceRows]);
    await db.query(
      "INSERT INTO inventory_plan_weeks VALUES($1,$2) ON CONFLICT(week_start) DO UPDATE SET file_hash=$2",
      [week, fileHash],
    );
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
    return {
      alreadyImported: false,
      count: rows.length,
      priceCount: rows.filter((row) => row.prices).length + priceRows.length,
    };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
export async function stockImportHistory() {
  return (
    await pool.query(
      "SELECT id,filename,created_at,jsonb_array_length(rows) AS count FROM stock_imports ORDER BY created_at DESC LIMIT 8",
    )
  ).rows;
}
