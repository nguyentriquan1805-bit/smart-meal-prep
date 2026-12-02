import { recipeImageData } from "./dish-images";
import ExcelJS from "exceljs";
import { createHash } from "node:crypto";
import { today, addDays } from "./domain";
import { AppError } from "./errors";
import { ingredientNamesMatch, normalizeFood } from "./ingredient-match";
import { findCategoryMeta, inferIngredientDefaults } from "./ingredient-meta";
import type { Ingredient, Recipe, RecipePart } from "./types";

export type RawDishRow = {
  code?: string;
  row: number;
  name: string;
  ingredientsText: string;
  minutes: number;
  price: number;
  stepsText: string;
  toolsText: string;
  difficulty: "EASY" | "MEDIUM" | "ADVANCED";
};

export type ParsedRecipeImportItem = {
  id: string;
  name: string;
  data: Recipe["data"];
  autoMatched: boolean;
  warning?: string;
};

export type EnrichedIngredientFromFile = {
  idHint: string;
  name: string;
  unit: string;
  category: string;
  dietaryClass: NonNullable<Ingredient["dietary_class"]>;
  inventoryMode: "DAILY" | "PANTRY";
  allergens: string[];
  kcal100: number;
  packSize?: number;
  packUnit?: string;
};

export type RecipeImportResult = {
  recipes: ParsedRecipeImportItem[];
  errors: { row: number; message: string }[];
  isThreeTabMenu?: boolean;
  defaultTargetKcal?: number;
  enrichedIngredients?: EnrichedIngredientFromFile[];
};

function roundToStep(raw: number, step: number): number {
  const s = step > 0 ? step : 1;
  const rounded = Math.round(raw / s) * s;
  return Math.max(s, Math.round(rounded * 1000) / 1000);
}

function slugifyRecipeId(name: string): string {
  const base = normalizeFood(name).replace(/\s+/g, "-").slice(0, 36);
  const hash = createHash("sha256")
    .update(name.trim())
    .digest("hex")
    .slice(0, 8);
  return base.length >= 2 ? `mon-${base}-${hash}` : `mon-${hash}`;
}

function defaultToolsForName(name: string, toolsText: string): string[] {
  const explicit = toolsText
    .split(/[,;]/)
    .map((x) => x.trim())
    .filter(Boolean);
  if (explicit.length) return explicit.slice(0, 6);
  const n = normalizeFood(name);
  if (/(xao|chien|ap chao|ram)/.test(n)) return ["Chảo"];
  if (/(canh|sup|hap|luoc|kho|om|ham|bun|pho|mien)/.test(n)) return ["Nồi"];
  if (/(nuong)/.test(n)) return ["Lò nướng / Nồi chiên không dầu"];
  return ["Chảo", "Nồi"];
}

function defaultStepsForDish(
  name: string,
  stepsText: string,
  parts: RecipePart[],
  ingredients: Ingredient[],
): string[] {
  const parsed = stepsText
    .split(/\r?\n|;\s*/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 5);
  if (parsed.length >= 3) return parsed.slice(0, 12);
  const names = parts
    .map((p) => ingredients.find((i) => i.id === p.ingredientId)?.name)
    .filter(Boolean)
    .slice(0, 5)
    .join(", ");
  return [
    ...parsed,
    `Sơ chế sạch ${names || "các nguyên liệu"}, cắt miếng vừa ăn theo định lượng.`,
    `Chế biến món ${name} chín đều trên lửa phù hợp và nêm vừa miệng.`,
    "Trình bày ra khay / hộp theo đúng định lượng 1 phần và kiểm tra trước khi giao.",
  ].slice(0, 12);
}

function findIngredientMatch(
  rawName: string,
  ingredients: Ingredient[],
): Ingredient | undefined {
  const trimmed = rawName.trim();
  if (!trimmed) return undefined;
  const norm = normalizeFood(trimmed);
  const rank = (list: Ingredient[]) =>
    list.sort(
      (a, b) =>
        Number(b.data_status === "KNOWN") - Number(a.data_status === "KNOWN") ||
        Number(b.kcal_100 || 0) - Number(a.kcal_100 || 0),
    )[0];
  const byId = ingredients.filter((i) => i.id === trimmed);
  if (byId.length) return rank(byId);
  const byExactNorm = ingredients.filter((i) => normalizeFood(i.name) === norm);
  if (byExactNorm.length) return rank(byExactNorm);
  const byMatchFn = ingredients.filter((i) =>
    ingredientNamesMatch(i.name, trimmed),
  );
  if (byMatchFn.length) return rank(byMatchFn);
  const bySub = ingredients.filter((i) => {
    const iNorm = normalizeFood(i.name);
    return iNorm.length >= 3 && (iNorm.includes(norm) || norm.includes(iNorm));
  });
  if (bySub.length) return rank(bySub);
  return undefined;
}

export function parseCsvRows(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function dayIndexFromViLabel(label: string): {
  dayIndex: number;
  dayLabel: string;
} {
  const n = normalizeFood(label);
  const map: [RegExp, number, string][] = [
    [/thu\s*2\b/, 0, "Thứ 2"],
    [/thu\s*3\b/, 1, "Thứ 3"],
    [/thu\s*4\b/, 2, "Thứ 4"],
    [/thu\s*5\b/, 3, "Thứ 5"],
    [/thu\s*6\b/, 4, "Thứ 6"],
    [/thu\s*7\b/, 5, "Thứ 7"],
    [/chu\s*nhat/, 6, "Chủ nhật"],
  ];
  for (const [re, idx, clean] of map) {
    if (re.test(n)) return { dayIndex: idx, dayLabel: clean };
  }
  return { dayIndex: 0, dayLabel: label.trim() || "Thứ 2" };
}

function parseThreeTabCardRows(
  rows: string[][],
  ingredients: Ingredient[],
  defaults: { price?: number; minutes?: number } = {},
  extraTargetKcal?: number,
): RecipeImportResult {
  const recipes: ParsedRecipeImportItem[] = [];
  const errors: { row: number; message: string }[] = [];
  const openDays = Array.from({ length: 7 }, (_, i) => addDays(today(), i));
  let defaultTargetKcal = extraTargetKcal;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const r = rows[rIdx] ?? [];
    const joined = r.join(" ");
    if (/MỤC TIÊU KCAL\s*\/\s*BỮA/i.test(joined)) {
      const kNum = r.map((c) => c.trim()).find((c) => /^\d{3,4}$/.test(c));
      if (kNum) defaultTargetKcal = Number(kNum);
    }

    const col0 = String(r[0] ?? "").trim();
    if (!col0 || !/^【#\d+/.test(col0)) continue;

    const lines = col0
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const headerLine = lines[0] ?? "";
    const dishName = (lines[1] ?? "").trim();
    if (!dishName || dishName.length < 2) {
      errors.push({
        row: rIdx + 1,
        message: "Thiếu tên món trong thẻ thực đơn.",
      });
      continue;
    }

    // Parse slot metadata: 【#01 | Thứ 2 (23/11) · Bữa Trưa · Lựa chọn 1】
    const slotMatch = headerLine.match(
      /【#\d+\s*\|\s*([^·|]+?)·\s*(Bữa Trưa|Bữa Tối)\s*·\s*Lựa chọn\s*(\d+)([^】]*)】/i,
    );
    const dayMeta = dayIndexFromViLabel(slotMatch?.[1] ?? "Thứ 2");
    const meal: "LUNCH" | "DINNER" = /tối/i.test(slotMatch?.[2] ?? "")
      ? "DINNER"
      : "LUNCH";
    const option = Number(slotMatch?.[3] ?? 1);
    const bonus = option > 3 || /bonus/i.test(slotMatch?.[4] ?? "");

    // Benchmark kcal: ≈ 414 kcal
    const kcalMatch = col0.match(/[≈~]\s*(\d+(?:[.,]\d+)?)\s*kcal/i);
    const baseKcal = kcalMatch
      ? Math.round(Number(kcalMatch[1].replace(",", ".")))
      : undefined;

    // Split sections: Nhóm nguyên liệu chính vs Nhóm gia vị & dầu ăn
    const parts: RecipePart[] = [];
    const seenPartIds = new Set<string>();
    const seasonings: NonNullable<Recipe["data"]["seasonings"]> = [];
    let section: "MAIN" | "SEASONING" | "NONE" = "NONE";

    for (const line of lines.slice(2)) {
      const normLine = normalizeFood(line);
      if (normLine.includes("nhom nguyen lieu chinh")) {
        section = "MAIN";
        continue;
      }
      if (normLine.includes("nhom gia vi")) {
        section = "SEASONING";
        continue;
      }
      if (!line.startsWith("-") && !line.startsWith("•")) continue;
      const body = line.replace(/^[\-•]\s*/, "").trim();

      if (section === "MAIN") {
        // e.g. "Đùi gà lọc xương bỏ da: 100 g (tỷ lệ 1.00x | 42.9%)"
        // or "Trứng gà: 0.67 quả (10.9% | ~34g)"
        const m = body.match(
          /^([^:]+):\s*(\d+(?:[.,]\d+)?)\s*(kg|g|gram|gr|ml|l|lit|quả|qua|củ|cu|gói|goi|miếng|mieng)?(.*)$/i,
        );
        if (!m) continue;
        const ingName = m[1].trim();
        const qty = Number(m[2].replace(",", "."));
        const unitRaw = normalizeFood(m[3] ?? "g");
        const extraNote = m[4] ?? "";
        const approxMatch = extraNote.match(/~(\d+(?:[.,]\d+)?)\s*g/i);
        const approxGrams = approxMatch
          ? Number(approxMatch[1].replace(",", "."))
          : undefined;
        const ing = findIngredientMatch(ingName, ingredients);

        if (ing) {
          let adjusted = qty;
          if (unitRaw === "kg" && ing.unit === "g") adjusted *= 1000;
          if ((unitRaw === "l" || unitRaw === "lit") && ing.unit === "ml")
            adjusted *= 1000;
          if (ing.unit === "g" && unitRaw === "qua" && approxGrams) {
            adjusted = approxGrams;
          }
          const step = Number(ing.step || 1);
          const rounded = roundToStep(adjusted, step);
          if (!seenPartIds.has(ing.id)) {
            seenPartIds.add(ing.id);
            parts.push({
              ingredientId: ing.id,
              quantity: rounded,
              min: roundToStep(adjusted * 0.45, step),
              max: roundToStep(adjusted * 2.8, step),
              prep: `Định mức gốc: ${qty} ${m[3] ?? ing.unit}`,
            });
          }
        }
        // Keep exact micro/fraction for proportional display (e.g., 0.67 quả trứng)
        if (qty % 1 !== 0 || !ing) {
          seasonings.push({
            name: ingName,
            quantity: qty,
            unit: m[3] ?? "g",
            ...(approxGrams ? { note: `~${approxGrams}g` } : {}),
          });
        }
      } else if (section === "SEASONING") {
        // e.g. "Gừng tươi 7g, Tỏi 5g, ..., Dầu ăn 7ml (+ nước lọc vừa đủ)"
        const cleaned = body.replace(/\(\+[^)]+\)/g, "").trim();
        const items = cleaned
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        for (const item of items) {
          const sm = item.match(
            /^(.*?)\s+(\d+(?:[.,]\d+)?)\s*(kg|g|ml|quả|qua)?$/i,
          );
          if (!sm) continue;
          const sName = sm[1].trim();
          const sQty = Number(sm[2].replace(",", "."));
          const sUnit = sm[3] || "g";
          if (!Number.isFinite(sQty) || sQty <= 0) continue;
          seasonings.push({
            name: sName,
            quantity: sQty,
            unit: sUnit,
          });
          // Only include in inventory `parts` when unit matches DB and qty >= step (prevents 0.3g pepper rounding to 5g or 1 bottle)
          const ing = findIngredientMatch(sName, ingredients);
          if (ing && !seenPartIds.has(ing.id)) {
            const step = Number(ing.step || 1);
            const sameUnit =
              normalizeFood(ing.unit) === normalizeFood(sUnit) ||
              (ing.unit === "g" && sUnit === "g") ||
              (ing.unit === "ml" && sUnit === "ml");
            if (sameUnit && sQty >= step * 0.6) {
              seenPartIds.add(ing.id);
              const rounded = roundToStep(sQty, step);
              parts.push({
                ingredientId: ing.id,
                quantity: rounded,
                min: roundToStep(sQty * 0.45, step),
                max: roundToStep(sQty * 2.8, step),
                prep: `Định mức gốc: ${sQty}${sUnit}`,
              });
            }
          }
        }
      }
    }

    if (parts.length < 2) {
      const auto = autoMatchIngredientsFromDishName(dishName, ingredients);
      for (const a of auto) {
        if (!seenPartIds.has(a.ingredientId)) {
          seenPartIds.add(a.ingredientId);
          parts.push(a);
        }
      }
    }
    if (parts.length < 2) {
      errors.push({
        row: rIdx + 1,
        message: `Món "${dishName}" chưa đủ 2 nguyên liệu khớp danh mục kho.`,
      });
      continue;
    }

    const col1 = String(r[1] ?? "").trim();
    const steps = col1
      .split(/\r?\n|(?=\b\d+\.\s)/)
      .map((s) => s.replace(/^\d+\.\s*/, "").trim())
      .filter((s) => s.length >= 5);

    const col2 = String(r[2] ?? "").trim();
    const chefTips = col2
      .split(/\r?\n/)
      .map((s) => s.replace(/^[•\-]\s*/, "").trim())
      .filter(Boolean);

    const col3 = String(r[3] ?? "").trim();
    const minMatch = col3.match(/(\d+)\s*phút/i);
    const minutes = minMatch
      ? Math.max(5, Math.min(120, Number(minMatch[1])))
      : (defaults.minutes ?? 25);

    const normDish = normalizeFood(dishName);
    const proteinGroup = normDish.includes("bo")
      ? "bò"
      : normDish.includes("ga")
        ? "gà"
        : normDish.includes("heo")
          ? "heo"
          : normDish.includes("ca ")
            ? "cá"
            : normDish.includes("tom")
              ? "tôm"
              : normDish.includes("dau hu") || normDish.includes("trung")
                ? "đậu hũ + trứng"
                : undefined;
    const cookingMethod =
      normDish.match(
        /\b(xao|kho|ap chao|rim|chao|chien|om|hap|luoc|nuong)\b/,
      )?.[1] ?? "";

    recipes.push({
      id: slugifyRecipeId(dishName),
      name: dishName,
      autoMatched: false,
      data: {
        menuOrigin: "CHEF",
        importedFromList: true,
        scaleMode: "PROPORTIONAL",
        ...(baseKcal ? { baseKcal } : {}),
        ...(proteinGroup ? { proteinGroup } : {}),
        ...(cookingMethod ? { cookingMethod } : {}),
        ...(chefTips.length ? { chefTips } : {}),
        ...(seasonings.length ? { seasonings } : {}),
        scheduledSlot: {
          dayIndex: dayMeta.dayIndex,
          dayLabel: dayMeta.dayLabel,
          meal,
          option,
          ...(bonus ? { bonus: true } : {}),
        },
        description: chefTips[0]
          ? `${dishName}. Mách nhỏ: ${chefTips[0]}`
          : `${dishName}. Công thức bếp chuẩn tỷ lệ theo Kcal.`,
        ...recipeImageData(dishName, headerLine.match(/【#(\d+)/)?.[1]),
        price: defaults.price ?? 75000,
        minutes,
        difficulty: minutes <= 20 ? "EASY" : "MEDIUM",
        tools: defaultToolsForName(dishName, ""),
        parts,
        steps:
          steps.length >= 3
            ? steps.slice(0, 12)
            : defaultStepsForDish(dishName, col1, parts, ingredients),
        tags: ["Bếp tự nhập", dayMeta.dayLabel],
        openDays,
      },
    });
  }

  return {
    recipes,
    errors,
    isThreeTabMenu: true,
    ...(defaultTargetKcal ? { defaultTargetKcal } : {}),
  };
}

function parseExplicitIngredientTokens(
  text: string,
  ingredients: Ingredient[],
): { parts: RecipePart[]; errors: string[] } {
  const tokens = text
    .split(/[\r\n;]+|,\s*(?=[A-Za-zÀ-ỹ])/)
    .map((t) => t.trim())
    .filter(Boolean);
  const parts: RecipePart[] = [];
  const seen = new Set<string>();
  const errors: string[] = [];

  for (const token of tokens) {
    const m = token.match(
      /^(.*?)(?:\s*[:\-]\s*|\s+)(\d+(?:[.,]\d+)?)\s*(kg|g|gram|gr|ml|l|lit|gói|goi|quả|qua|củ|cu|trái|trai|bó|bo|hộp|hop|chai|lon|túi|tui|miếng|mieng|ổ|o|xấp|xap)?\s*$/i,
    );
    const namePart = (m ? m[1] : token).trim();
    const ing = findIngredientMatch(namePart, ingredients);
    if (!ing) {
      errors.push(`Chưa có nguyên liệu "${namePart}" trong danh mục.`);
      continue;
    }
    if (seen.has(ing.id)) continue;
    seen.add(ing.id);

    let qty = m ? Number(m[2].replace(",", ".")) : NaN;
    const rawUnit = normalizeFood(m?.[3] ?? ing.unit);
    if (rawUnit === "kg" && ing.unit === "g") qty *= 1000;
    if ((rawUnit === "l" || rawUnit === "lit") && ing.unit === "ml")
      qty *= 1000;

    if (!Number.isFinite(qty) || qty <= 0) {
      qty = ing.inventory_mode === "PANTRY" ? 10 : ing.unit === "g" ? 120 : 1;
    }
    const step = Number(ing.step || 1);
    const rounded = roundToStep(qty, step);
    parts.push({
      ingredientId: ing.id,
      quantity: rounded,
      min: rounded,
      max: rounded,
      prep: "Sơ chế sạch",
    });
  }
  return { parts, errors };
}

function autoMatchIngredientsFromDishName(
  dishName: string,
  ingredients: Ingredient[],
): RecipePart[] {
  const normDish = normalizeFood(dishName);
  const dishWords = normDish.split(/\s+/).filter((w) => w.length >= 2);
  const scored = ingredients
    .filter((i) => i.data_status === "KNOWN" || Number(i.kcal_100) >= 0)
    .map((ing) => {
      const iNorm = normalizeFood(ing.name);
      const iWords = iNorm.split(/\s+/).filter((w) => w.length >= 2);
      let score = 0;
      if (normDish.includes(iNorm)) score += 60 + iNorm.length;
      for (const w of iWords) {
        if (dishWords.includes(w)) score += 18;
      }
      if (ing.data_status === "KNOWN") score += 10;
      if (ing.inventory_mode === "DAILY") score += 4;
      return { ing, score };
    })
    .filter((x) => x.score >= 28)
    .sort((a, b) => b.score - a.score);

  const picked: Ingredient[] = [];
  for (const item of scored) {
    if (picked.some((p) => p.id === item.ing.id)) continue;
    // Prefer distinct categories so "gà" picks one chicken cut rather than 3 chicken cuts
    if (
      picked.some(
        (p) =>
          p.category === item.ing.category &&
          ["Gia cầm", "Thịt", "Cá", "Hải sản"].includes(p.category ?? ""),
      )
    ) {
      continue;
    }
    picked.push(item.ing);
    if (picked.length >= 4) break;
  }

  // Ensure >= 2 ingredients by pairing a pantry oil/seasoning if needed
  if (picked.length === 1) {
    const pantry = ingredients.find(
      (i) =>
        i.data_status === "KNOWN" &&
        i.inventory_mode === "PANTRY" &&
        !picked.some((p) => p.id === i.id) &&
        /(dau an|nuoc mam|nuoc tuong|muoi|tieu|toi)/.test(
          normalizeFood(i.name),
        ),
    );
    if (pantry) picked.push(pantry);
  }

  return picked.map((ing) => {
    const step = Number(ing.step || 1);
    const baseQty =
      ing.inventory_mode === "PANTRY"
        ? 10
        : ["Gia cầm", "Thịt", "Cá", "Hải sản", "Đạm thực vật"].includes(
              ing.category ?? "",
            )
          ? 160
          : ing.unit === "g"
            ? 100
            : 1;
    const rounded = roundToStep(baseQty, step);
    return {
      ingredientId: ing.id,
      quantity: rounded,
      min: rounded,
      max: rounded,
      prep: "Sơ chế sạch",
    };
  });
}

function buildRecipesFromRows(
  rawRows: RawDishRow[],
  ingredients: Ingredient[],
): RecipeImportResult {
  const recipes: ParsedRecipeImportItem[] = [];
  const errors: { row: number; message: string }[] = [];
  const seenNames = new Set<string>();
  const openDays = Array.from({ length: 7 }, (_, i) => addDays(today(), i));

  for (const row of rawRows) {
    const cleanName = row.name.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      errors.push({ row: row.row, message: "Tên món cần dài 2–100 ký tự." });
      continue;
    }
    const nameKey = normalizeFood(cleanName);
    if (seenNames.has(nameKey)) continue;
    seenNames.add(nameKey);

    let parts: RecipePart[] = [];
    let autoMatched = false;

    if (row.ingredientsText.trim()) {
      const explicit = parseExplicitIngredientTokens(
        row.ingredientsText,
        ingredients,
      );
      if (explicit.errors.length) {
        errors.push({ row: row.row, message: explicit.errors.join(" ") });
        continue;
      }
      parts = explicit.parts;
    } else {
      parts = autoMatchIngredientsFromDishName(cleanName, ingredients);
      autoMatched = true;
    }

    if (parts.length < 2) {
      errors.push({
        row: row.row,
        message: `Món "${cleanName}" cần ít nhất 2 nguyên liệu khớp danh mục kho (gợi ý điền ở cột Nguyên liệu và định lượng).`,
      });
      continue;
    }

    const minutes =
      Number.isFinite(row.minutes) && row.minutes >= 5 && row.minutes <= 120
        ? Math.round(row.minutes)
        : 25;
    const price =
      Number.isFinite(row.price) && row.price >= 10000 && row.price <= 1000000
        ? Math.round(row.price)
        : 75000;

    recipes.push({
      id: slugifyRecipeId(cleanName),
      name: cleanName,
      autoMatched,
      data: {
        menuOrigin: "CHEF",
        importedFromList: true,
        description: autoMatched
          ? "Món bếp nhập từ danh sách (tự ghép nguyên liệu kho; vui lòng kiểm tra định lượng)."
          : "Món bếp nhập từ danh sách công thức.",
        ...recipeImageData(cleanName, row.code),
        price,
        minutes,
        difficulty: row.difficulty,
        tools: defaultToolsForName(cleanName, row.toolsText),
        parts,
        steps: defaultStepsForDish(
          cleanName,
          row.stepsText,
          parts,
          ingredients,
        ),
        tags: [],
        openDays,
      },
    });
  }

  if (!recipes.length && !errors.length) {
    throw new AppError("Chưa có dòng món ăn nào hợp lệ để nhập.");
  }

  return { recipes, errors };
}

function cellPlainText(cell: ExcelJS.Cell): string {
  const val = cell.value;
  if (val === null || val === undefined) return "";
  if (
    typeof val === "object" &&
    "richText" in val &&
    Array.isArray(val.richText)
  ) {
    return val.richText.map((x) => x.text ?? "").join("");
  }
  if (typeof val === "object" && "result" in val) {
    return String(val.result ?? "");
  }
  return cell.text || String(val);
}

function parseAllergensCell(raw: string): string[] {
  const clean = raw.trim();
  if (!clean || /^không$/i.test(clean)) return [];
  const known = [
    ["Cá", /\bcá\b|fish/i],
    ["Giáp xác", /giáp xác|crustaceans|tôm|cua/i],
    ["Nhuyễn thể", /nhuyễn thể|molluscs/i],
    ["Trứng", /trứng|eggs?/i],
    ["Sữa", /sữa|dairy|milk/i],
    ["Đậu nành", /đậu nành|soy/i],
    ["Đậu phộng", /đậu phộng|lạc|peanut/i],
    ["Lúa mì", /lúa mì|wheat|gluten/i],
    ["Mè", /\bmè\b|vừng|sesame/i],
  ] as const;
  return known.filter(([, re]) => re.test(clean)).map(([label]) => label);
}

function slugCandidate(name: string): string {
  const base = normalizeFood(name).replace(/\s+/g, "-").slice(0, 36);
  return (
    base || "nl-" + createHash("md5").update(name).digest("hex").slice(0, 6)
  );
}

function importPrice(raw: string, label: string, fallback?: number) {
  const value = raw.trim();
  if (!value) return fallback;
  let clean = value.replace(/(?:vnd|vnđ|đ|₫)/gi, "").replace(/\s+/g, "");
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(clean)) clean = clean.replace(/[.,]/g, "");
  else if (/^\d+[.,]0+$/.test(clean)) clean = clean.replace(",", ".");
  const price = /^\d+(?:\.0+)?$/.test(clean) ? Number(clean) : NaN;
  const max = label === "Gia_2P_VND" ? 2000000 : 1000000;
  if (!Number.isSafeInteger(price) || price < 10000 || price > max)
    throw new AppError(
      `${label}: giá “${value}” không hợp lệ. Nhập số tiền VND từ 10.000 đến ${max.toLocaleString("vi-VN")}đ.`,
    );
  return price;
}

function parseStructuredThreeTabRows(
  rows: string[][],
  ingredients: Ingredient[],
  defaults: { price?: number; minutes?: number } = {},
): RecipeImportResult {
  const enrichedIngredients: EnrichedIngredientFromFile[] = [];
  const enrichedByName = new Map<string, EnrichedIngredientFromFile>();
  const detailByDishCode = new Map<
    string,
    {
      name: string;
      role: string;
      unit: string;
      qty: number;
      kcalPerUnit: number;
    }[]
  >();
  const dishRows: {
    row: number;
    code: string;
    dayLabel: string;
    mealRaw: string;
    optionRaw: string;
    name: string;
    ingRatioText: string;
    stepsText: string;
    tipsText: string;
    minutes: number;
    priceRaw: string;
    price2Raw: string;
    baseKcal?: number;
  }[] = [];

  let mode: "NONE" | "MON_AN" | "CHI_TIET" | "NGUYEN_LIEU" | "QUY_DOI" = "NONE";
  let headers: string[] = [];
  let defaultTargetKcal: number | undefined;

  const normHeader = (s: string) =>
    normalizeFood(s).replace(/[_-]+/g, " ").trim();
  const colIdx = (key: string) =>
    headers.findIndex((h) => normHeader(h) === normHeader(key));

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const r = rows[rIdx] ?? [];
    const joined = r.join(" ");
    if (/MỤC TIÊU KCAL\s*\/\s*BỮA/i.test(joined)) {
      const kNum = r.map((c) => c.trim()).find((c) => /^\d{3,4}$/.test(c));
      if (kNum) defaultTargetKcal = Number(kNum);
    }
    const c0 = normHeader(r[0] ?? "");
    const c1 = normHeader(r[1] ?? "");

    if (
      c0 === "ma mon" &&
      r.some((x) => normHeader(x) === "ten mon") &&
      r.some((x) => normHeader(x) === "thuc hien")
    ) {
      mode = "MON_AN";
      headers = r.map((x) => x.trim());
      continue;
    }
    if (c0 === "ma mon" && r.some((x) => normHeader(x) === "ma nl")) {
      mode = "CHI_TIET";
      headers = r.map((x) => x.trim());
      continue;
    }
    if (c0 === "ma nl" && c1 === "ten nguyen lieu") {
      mode = "NGUYEN_LIEU";
      headers = r.map((x) => x.trim());
      continue;
    }
    if (c0 === "ma mon" && r.some((x) => normHeader(x) === "he so nhan")) {
      mode = "QUY_DOI";
      headers = r.map((x) => x.trim());
      continue;
    }
    if (c0.startsWith("thong ke") || c0.startsWith("tong /")) {
      mode = "NONE";
      continue;
    }

    if (mode === "NGUYEN_LIEU") {
      const iName = (r[colIdx("Ten_Nguyen_Lieu")] ?? "").trim();
      if (!iName) continue;
      const nhom = (r[colIdx("Nhom_23")] ?? "").trim();
      const catMeta = findCategoryMeta(nhom);
      const inferred = inferIngredientDefaults(iName);
      const kcalPerUnit = Number(
        (r[colIdx("Kcal_Tren_1_Don_Vi")] ?? "0").replace(",", "."),
      );
      const recipeUnit = (r[colIdx("Don_Vi_Cong_Thuc")] ?? "g").trim() || "g";
      const stockUnit =
        (r[colIdx("Don_Vi_Nhap_Kho")] ?? recipeUnit).trim() || recipeUnit;
      const storageRaw = normalizeFood(r[colIdx("Cach_Luu_Kho")] ?? "");
      const inventoryMode: "DAILY" | "PANTRY" = storageRaw.includes("dung dan")
        ? "PANTRY"
        : storageRaw.includes("dung dung ngay")
          ? "DAILY"
          : (catMeta?.defaultInventoryMode ?? inferred.inventoryMode);
      const allergens = parseAllergensCell(r[colIdx("Canh_Bao_Di_Ung")] ?? "");
      const isEggOrCount = !["g", "ml"].includes(recipeUnit.toLowerCase());
      const kcal100 = isEggOrCount
        ? Math.round((kcalPerUnit / 50) * 100 * 10) / 10
        : Math.round(kcalPerUnit * 100 * 10) / 10;
      const existing = findIngredientMatch(iName, ingredients);
      const item: EnrichedIngredientFromFile = {
        idHint: existing?.id ?? slugCandidate(iName),
        name: existing?.name ?? iName,
        unit: existing?.unit ?? stockUnit,
        category: catMeta?.name ?? (nhom || inferred.category),
        dietaryClass: catMeta?.defaultDietaryClass ?? inferred.dietaryClass,
        inventoryMode,
        allergens,
        kcal100: Number.isFinite(kcal100) ? kcal100 : 0,
        ...(isEggOrCount && (!existing || !existing.pack_size)
          ? { packSize: 50, packUnit: "g" }
          : {}),
      };
      enrichedIngredients.push(item);
      enrichedByName.set(normalizeFood(iName), item);
    } else if (mode === "CHI_TIET") {
      const code = (r[colIdx("Ma_Mon")] ?? "").trim();
      const iName = (r[colIdx("Ten_Nguyen_Lieu")] ?? "").trim();
      if (!code || !iName) continue;
      const qty = Number(
        (r[colIdx("Dinh_Luong_Chuan")] ?? "0").replace(",", "."),
      );
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const list = detailByDishCode.get(code) ?? [];
      list.push({
        name: iName,
        role: (r[colIdx("Vai_Tro")] ?? "").trim(),
        unit: (r[colIdx("Don_Vi")] ?? "g").trim() || "g",
        qty,
        kcalPerUnit: Number(
          (r[colIdx("Kcal_Tren_1_Don_Vi")] ?? "0").replace(",", "."),
        ),
      });
      detailByDishCode.set(code, list);
    } else if (mode === "MON_AN") {
      const code = (r[colIdx("Ma_Mon")] ?? "").trim();
      const name = (r[colIdx("Ten_Mon")] ?? "").trim();
      if (!name) continue;
      const kcalRaw = Number(
        (r[colIdx("Kcal_Chuan_100g_Dam")] ?? "").replace(",", "."),
      );
      const minRaw = Number(
        (r[colIdx("Tong_Thoi_Gian_Phut")] ?? "").replace(",", "."),
      );
      dishRows.push({
        row: rIdx + 1,
        code,
        dayLabel: (r[colIdx("Thu")] ?? "").trim(),
        mealRaw: (r[colIdx("Bua_An")] ?? "").trim(),
        optionRaw: (r[colIdx("Lua_Chon")] ?? "").trim(),
        name,
        ingRatioText: (r[colIdx("Nguyen_Lieu_Ty_Le")] ?? "").trim(),
        stepsText: (r[colIdx("Thuc_Hien")] ?? "").trim(),
        tipsText: (r[colIdx("Mach_Nho")] ?? "").trim(),
        priceRaw: (
          r[colIdx("Gia_1P_VND")] ??
          r[colIdx("Gia_Phan_VND")] ??
          r[colIdx("Gia")] ??
          ""
        ).trim(),
        price2Raw: (r[colIdx("Gia_2P_VND")] ?? "").trim(),
        minutes:
          Number.isFinite(minRaw) && minRaw >= 5
            ? Math.round(minRaw)
            : (defaults.minutes ?? 25),
        ...(Number.isFinite(kcalRaw) && kcalRaw > 0
          ? { baseKcal: Math.round(kcalRaw) }
          : {}),
      });
    }
  }

  // Build effective ingredient list merging DB + newly defined file ingredients
  const effectiveIngredients: Ingredient[] = [...ingredients];
  for (const e of enrichedIngredients) {
    if (!findIngredientMatch(e.name, effectiveIngredients)) {
      effectiveIngredients.push({
        id: e.idHint,
        name: e.name,
        unit: e.unit,
        kcal_100: e.kcal100,
        allergens: e.allergens,
        constituents: [],
        data_status: "KNOWN",
        source: "Thực đơn bếp nhập từ Excel",
        step: e.unit === "g" || e.unit === "ml" ? 5 : 1,
        dietary_class: e.dietaryClass,
        inventory_mode: e.inventoryMode,
        category: e.category,
        ...(e.packSize ? { pack_size: e.packSize, pack_unit: e.packUnit } : {}),
      });
    }
  }

  const recipes: ParsedRecipeImportItem[] = [];
  const errors: { row: number; message: string }[] = [];
  const openDays = Array.from({ length: 7 }, (_, i) => addDays(today(), i));

  for (const dish of dishRows) {
    let price: number;
    let price2: number | undefined;
    try {
      price = importPrice(
        dish.priceRaw,
        "Gia_1P_VND",
        defaults.price ?? 75000,
      )!;
      price2 = importPrice(dish.price2Raw, "Gia_2P_VND");
    } catch (error) {
      errors.push({
        row: dish.row,
        message:
          error instanceof Error ? error.message : "Giá món không hợp lệ.",
      });
      continue;
    }
    const parts: RecipePart[] = [];
    const seenPartIds = new Set<string>();
    const seasonings: NonNullable<Recipe["data"]["seasonings"]> = [];

    const details = dish.code ? detailByDishCode.get(dish.code) : undefined;
    if (details?.length) {
      for (const d of details) {
        const isMain = /(đạm|tinh bột|rau)/i.test(d.role);
        const ing = findIngredientMatch(d.name, effectiveIngredients);
        if (!isMain || d.qty % 1 !== 0 || !ing) {
          seasonings.push({ name: d.name, quantity: d.qty, unit: d.unit });
        }
        if (ing && !seenPartIds.has(ing.id)) {
          const step = Number(ing.step || 1);
          const sameUnit =
            normalizeFood(ing.unit) === normalizeFood(d.unit) ||
            (ing.unit === "g" && d.unit === "g") ||
            (ing.unit === "ml" && d.unit === "ml") ||
            (ing.unit === "quả" && d.unit === "quả");
          if (sameUnit && (isMain || d.qty >= step * 0.6)) {
            seenPartIds.add(ing.id);
            const rounded = roundToStep(d.qty, step);
            parts.push({
              ingredientId: ing.id,
              quantity: rounded,
              min: roundToStep(d.qty * 0.45, step),
              max: roundToStep(d.qty * 2.8, step),
              prep: `Định mức chuẩn: ${d.qty}${d.unit}`,
            });
          }
        }
      }
    } else if (dish.ingRatioText) {
      for (const line of dish.ingRatioText.split(/\r?\n/)) {
        const clean = line.replace(/^[•\-]\s*/, "").trim();
        const isMainLine = /^Chính\s*:/i.test(clean);
        const content = clean
          .replace(/^(Chính|Gia vị\s*&\s*Dầu)\s*:/i, "")
          .trim();
        const tokens = content
          .split(isMainLine ? /\|/ : /,/)
          .map((x) => x.trim())
          .filter(Boolean);
        for (const tok of tokens) {
          const m = tok.match(
            /^(.*?)\s*:\s*(\d+(?:[.,]\d+)?)\s*(kg|g|ml|quả|qua)?$/i,
          );
          if (!m) continue;
          const nName = m[1].trim();
          const nQty = Number(m[2].replace(",", "."));
          const nUnit = m[3] || "g";
          if (!nQty) continue;
          if (!isMainLine || nQty % 1 !== 0) {
            seasonings.push({ name: nName, quantity: nQty, unit: nUnit });
          }
          const ing = findIngredientMatch(nName, effectiveIngredients);
          if (ing && !seenPartIds.has(ing.id)) {
            const step = Number(ing.step || 1);
            const sameUnit =
              normalizeFood(ing.unit) === normalizeFood(nUnit) ||
              (ing.unit === "g" && nUnit === "g") ||
              (ing.unit === "ml" && nUnit === "ml") ||
              (ing.unit === "quả" && normalizeFood(nUnit) === "qua");
            if (sameUnit && (isMainLine || nQty >= step * 0.6)) {
              seenPartIds.add(ing.id);
              const rounded = roundToStep(nQty, step);
              parts.push({
                ingredientId: ing.id,
                quantity: rounded,
                min: roundToStep(nQty * 0.45, step),
                max: roundToStep(nQty * 2.8, step),
                prep: `Định mức chuẩn: ${nQty}${nUnit}`,
              });
            }
          }
        }
      }
    }

    if (parts.length < 2) {
      const auto = autoMatchIngredientsFromDishName(
        dish.name,
        effectiveIngredients,
      );
      for (const a of auto) {
        if (!seenPartIds.has(a.ingredientId)) {
          seenPartIds.add(a.ingredientId);
          parts.push(a);
        }
      }
    }
    if (parts.length < 2) {
      errors.push({
        row: dish.row,
        message: `Món "${dish.name}" chưa đủ 2 nguyên liệu khớp danh mục kho.`,
      });
      continue;
    }

    const dayMeta = dayIndexFromViLabel(dish.dayLabel);
    const meal: "LUNCH" | "DINNER" = /tối/i.test(dish.mealRaw)
      ? "DINNER"
      : "LUNCH";
    const optNum = Number(dish.optionRaw.match(/\d+/)?.[0] ?? 1);
    const bonus = optNum > 3 || /bonus/i.test(dish.optionRaw);

    const steps = dish.stepsText
      .split(/\r?\n|(?=\b\d+\.\s)/)
      .map((s) => s.replace(/^\d+\.\s*/, "").trim())
      .filter((s) => s.length >= 5);
    const chefTips = dish.tipsText
      .split(/\r?\n/)
      .map((s) => s.replace(/^[•\-]\s*/, "").trim())
      .filter(Boolean);

    const normDish = normalizeFood(dish.name);
    const proteinGroup = normDish.includes("bo")
      ? "bò"
      : normDish.includes("ga")
        ? "gà"
        : normDish.includes("heo")
          ? "heo"
          : normDish.includes("ca ")
            ? "cá"
            : normDish.includes("tom")
              ? "tôm"
              : normDish.includes("dau hu") || normDish.includes("trung")
                ? "đậu hũ + trứng"
                : undefined;
    const cookingMethod =
      normDish.match(
        /\b(xao|kho|ap chao|rim|chao|chien|om|hap|luoc|nuong)\b/,
      )?.[1] ?? "";

    recipes.push({
      id: slugifyRecipeId(dish.name),
      name: dish.name,
      autoMatched: false,
      data: {
        menuOrigin: "CHEF",
        importedFromList: true,
        scaleMode: "PROPORTIONAL",
        ...(dish.baseKcal ? { baseKcal: dish.baseKcal } : {}),
        ...(proteinGroup ? { proteinGroup } : {}),
        ...(cookingMethod ? { cookingMethod } : {}),
        ...(chefTips.length ? { chefTips } : {}),
        ...(seasonings.length ? { seasonings } : {}),
        scheduledSlot: {
          dayIndex: dayMeta.dayIndex,
          dayLabel: dayMeta.dayLabel,
          meal,
          option: optNum,
          ...(bonus ? { bonus: true } : {}),
        },
        description: chefTips[0]
          ? `${dish.name}. Mách nhỏ: ${chefTips[0]}`
          : `${dish.name}. Công thức bếp chuẩn tỷ lệ theo Kcal.`,
        ...recipeImageData(dish.name, dish.code),
        price,
        ...(price2 !== undefined ? { price2 } : {}),
        minutes: dish.minutes,
        difficulty: dish.minutes <= 20 ? "EASY" : "MEDIUM",
        tools: defaultToolsForName(dish.name, ""),
        parts,
        steps:
          steps.length >= 3
            ? steps.slice(0, 12)
            : defaultStepsForDish(
                dish.name,
                dish.stepsText,
                parts,
                effectiveIngredients,
              ),
        tags: ["Bếp tự nhập", dayMeta.dayLabel],
        openDays,
      },
    });
  }

  return {
    recipes,
    errors,
    isThreeTabMenu: true,
    ...(defaultTargetKcal ? { defaultTargetKcal } : {}),
    ...(enrichedIngredients.length ? { enrichedIngredients } : {}),
  };
}

export async function parseRecipesImportFile(
  bytes: Buffer,
  ingredients: Ingredient[],
  defaults: { price?: number; minutes?: number } = {},
): Promise<RecipeImportResult> {
  if (bytes.length > 4 * 1024 * 1024) {
    throw new AppError("File tối đa 4 MB.", 413);
  }
  // Support CSV files directly (not starting with ZIP magic bytes "PK")
  if (bytes.length >= 2 && !(bytes[0] === 0x50 && bytes[1] === 0x4b)) {
    const csvText = bytes.toString("utf8");
    return parseRecipesImportText(csvText, ingredients, defaults);
  }
  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load(bytes as unknown as ExcelJS.Buffer, {
      ignoreNodes: ["mergeCells", "drawing", "picture", "dataValidations"],
    });
  } catch {
    throw new AppError("Không đọc được file Excel .xlsx hợp lệ.");
  }

  // Detect 3-tab Smart Meal-Prep workbook (new Ma_Mon/Ten_Mon/Nguyen_Lieu_Ty_Le OR card format 【#01 ...】)
  const allRows: string[][] = [];
  for (const ws of wb.worksheets) {
    for (let i = 1; i <= Math.min(ws.rowCount, 1200); i++) {
      const row = ws.getRow(i);
      const cols: string[] = [];
      const colLimit = Math.min(Math.max(row.cellCount, 4), 20);
      for (let c = 1; c <= colLimit; c++) {
        cols.push(cellPlainText(row.getCell(c)));
      }
      if (cols.some((x) => x.trim())) allRows.push(cols);
    }
  }
  if (
    allRows.some(
      (r) =>
        normalizeFood(r[0] ?? "").replace(/[_-]+/g, " ") === "ma mon" &&
        r.some((c) => normalizeFood(c).replace(/[_-]+/g, " ") === "ten mon"),
    )
  ) {
    const parsedStructured = parseStructuredThreeTabRows(
      allRows,
      ingredients,
      defaults,
    );
    if (parsedStructured.recipes.length || parsedStructured.errors.length) {
      return parsedStructured;
    }
  }
  if (allRows.some((r) => /^【#\d+/.test((r[0] ?? "").trim()))) {
    const parsedThreeTab = parseThreeTabCardRows(
      allRows,
      ingredients,
      defaults,
    );
    if (parsedThreeTab.recipes.length || parsedThreeTab.errors.length) {
      return parsedThreeTab;
    }
  }

  const sheet = wb.getWorksheet("Mon an") ?? wb.worksheets[0];
  if (!sheet || sheet.rowCount > 301) {
    throw new AppError("File cần sheet Mon an, tối đa 300 món.");
  }
  const h1 = normalizeFood(sheet.getRow(1).getCell(1).text);
  if (!h1.includes("ten mon") && h1 !== "mon" && h1 !== "mon an") {
    throw new AppError(
      "Cột đầu tiên cần có tiêu đề 'Tên món' hoặc thẻ '【#01 | ...】' (tải mẫu Excel để đúng định dạng).",
    );
  }
  const rows: RawDishRow[] = [];
  for (let i = 2; i <= sheet.rowCount; i++) {
    const vals = [1, 2, 3, 4, 5, 6, 7].map(
      (c) => sheet.getRow(i).getCell(c).value,
    );
    if (vals.every((v) => v === null || v === "")) continue;
    const name = String(vals[0] ?? "").trim();
    if (!name) continue;
    const diffRaw = String(vals[6] ?? "")
      .trim()
      .toUpperCase();
    const difficulty =
      diffRaw === "EASY" || diffRaw === "ADVANCED" ? diffRaw : "MEDIUM";
    rows.push({
      row: i,
      code: String(sheet.getRow(i).getCell(8).value ?? "").trim(),
      name,
      ingredientsText: String(vals[1] ?? "").trim(),
      minutes: Number(vals[2] ?? 25),
      price: Number(vals[3] ?? 75000),
      stepsText: String(vals[4] ?? "").trim(),
      toolsText: String(vals[5] ?? "").trim(),
      difficulty,
    });
  }
  return buildRecipesFromRows(rows, ingredients);
}

export function parseRecipesImportText(
  text: string,
  ingredients: Ingredient[],
  defaults: { price?: number; minutes?: number } = {},
): RecipeImportResult {
  if (text.includes("Ma_Mon") || text.includes("Nguyen_Lieu_Ty_Le")) {
    const csvRows = parseCsvRows(text);
    const structured = parseStructuredThreeTabRows(
      csvRows,
      ingredients,
      defaults,
    );
    if (structured.recipes.length || structured.errors.length) {
      return structured;
    }
  }
  if (
    text.includes("【#") ||
    text.includes("Mốc tỷ lệ chuẩn") ||
    text.includes("Nguyên Liệu (Tỷ lệ chuẩn theo Kcal)")
  ) {
    const csvRows = parseCsvRows(text);
    const threeTab = parseThreeTabCardRows(csvRows, ingredients, defaults);
    if (threeTab.recipes.length || threeTab.errors.length) {
      return threeTab;
    }
  }
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: RawDishRow[] = lines.map((line, idx) => {
    const cols = line.split("|").map((c) => c.trim());
    return {
      row: idx + 1,
      code: cols[7],
      name: cols[0] ?? "",
      ingredientsText: cols[1] ?? "",
      minutes: cols[2] ? Number(cols[2]) : (defaults.minutes ?? 25),
      price: cols[3] ? Number(cols[3]) : (defaults.price ?? 75000),
      stepsText: cols[4] ?? "",
      toolsText: cols[5] ?? "",
      difficulty: "MEDIUM",
    };
  });
  return buildRecipesFromRows(rows, ingredients);
}

export async function generateRecipeTemplateBuffer(
  ingredients: Pick<Ingredient, "id" | "name" | "category" | "unit" | "step">[],
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Smart Meal-Prep";
  const sheet = wb.addWorksheet("Mon an");
  sheet.columns = [
    { header: "Tên món", key: "name", width: 32 },
    { header: "Nguyên liệu và định lượng", key: "ingredients", width: 52 },
    { header: "Thời gian (phút)", key: "minutes", width: 18 },
    { header: "Giá phần (VND)", key: "price", width: 18 },
    { header: "Cách nấu", key: "steps", width: 48 },
    { header: "Dụng cụ", key: "tools", width: 18 },
    { header: "Độ khó", key: "difficulty", width: 14 },
    { header: "Mã món (khớp ảnh)", key: "code", width: 18 },
  ];
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.addRow([
    "Gà xào nấm rơm",
    "Thịt gà ta: 180g; Nấm rơm: 100g; Dầu ăn thực vật: 10ml; Nước tương: 10ml",
    25,
    75000,
    "Sơ chế gà và nấm; Xào gà săn trên lửa lớn; Cho nấm vào đảo chín nêm vừa ăn",
    "Chảo",
    "EASY",
  ]);
  sheet.addRow([
    "Cá thu kho tộ",
    "Cá thu cắt lát: 180g; Nước mắm: 15ml; Đường cát: 10g; Tiêu xay: 5g",
    30,
    85000,
    "Ướp cá với nước mắm và đường; Kho lửa nhỏ cho thấm gia vị; Rắc tiêu và tắt bếp",
    "Nồi",
    "MEDIUM",
  ]);
  for (let r = 2; r <= 201; r++) {
    sheet.getCell(r, 3).numFmt = "#,##0";
    sheet.getCell(r, 4).numFmt = "#,##0";
    sheet.getCell(r, 7).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"EASY,MEDIUM,ADVANCED"'],
      showErrorMessage: false,
    };
  }

  const guide = wb.addWorksheet("Huong dan");
  guide.getColumn(1).width = 110;
  for (const line of [
    "MẪU NHẬP DANH SÁCH MÓN ĂN CỦA BẾP",
    "Điền sheet 'Mon an' tối đa 300 món (2 dòng đầu là ví dụ — bạn sửa hoặc xóa điền danh sách của mình).",
    "Cột bắt buộc: Tên món.",
    "Cột 'Nguyên liệu và định lượng': ghi dạng 'Tên nguyên liệu: số lượng đơn vị; ...' (ngăn cách bằng dấu chấm phẩy ;). Nếu để trống, hệ thống tự ghép theo từ khóa tên món.",
    "Thời gian (phút) mặc định 25; Giá phần (VND) mặc định 75000.",
    "Sau khi nhập xong, vào Menu tuần chọn 'Chỉ lấy từ danh sách món của bếp' để AI xếp thực đơn ưu tiên hoàn toàn từ danh sách này.",
  ]) {
    guide.addRow([line]);
  }

  const ref = wb.addWorksheet("Nguyen lieu kho");
  ref.columns = [
    { header: "Mã", key: "id", width: 28 },
    { header: "Tên nguyên liệu", key: "name", width: 34 },
    { header: "Nhóm", key: "category", width: 26 },
    { header: "Đơn vị", key: "unit", width: 12 },
    { header: "Bước cân", key: "step", width: 12 },
  ];
  for (const ing of ingredients) {
    ref.addRow([
      ing.id,
      ing.name,
      ing.category ?? "Chưa phân nhóm",
      ing.unit,
      Number(ing.step),
    ]);
  }

  for (const ws of wb.worksheets) {
    ws.getRow(1).font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
      name: "Calibri",
      size: 12,
    };
    ws.getRow(1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF2F482B" },
    };
    ws.getRow(1).height = 28;
  }

  return new Uint8Array(await wb.xlsx.writeBuffer());
}
