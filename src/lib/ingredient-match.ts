import type { Ingredient, Recipe } from "./types";
export type SourceIngredient = {
  text: string;
  name: string;
  amount: number | null;
  unit: "g" | "ml" | null;
};
export function normalizeFood(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
export function parseSourceIngredient(text: string): SourceIngredient {
  const match = text.match(
    /^(.*?)\s+(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?)\s*(kg|g|gram|ml|l|lit)\s*$/i,
  );
  if (!match) {
    // Identify the food without guessing grams for a spoon, piece or packet.
    const count = text.match(
      /^(.+?)\s+\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?\s*(?:M|m|muỗng(?:\s+(?:canh|cafe))?|củ|cây|quả|trái|lá|gói|chén|thìa|tsp|tbsp)(?:\s.*)?$/i,
    );
    return { text, name: count?.[1].trim() ?? text, amount: null, unit: null };
  }
  const nums = match[2].replace(",", ".").split("/").map(Number),
    amount = nums.length === 2 ? nums[0] / nums[1] : nums[0],
    unit = match[3].toLowerCase();
  return {
    text,
    name: match[1].trim(),
    amount:
      Number.isFinite(amount) && amount > 0
        ? amount * (["kg", "l", "lit"].includes(unit) ? 1000 : 1)
        : null,
    unit: ["ml", "l", "lit"].includes(unit) ? "ml" : "g",
  };
}
const exactNameCache = new Map<string, string>();
function exactIngredientName(text: string) {
  const cached = exactNameCache.get(text);
  if (cached !== undefined) return cached;
  const normalized = text.normalize("NFC").toLocaleLowerCase("vi")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  // Cache text transformations, never mutable ingredient records or matches.
  if (exactNameCache.size >= 1024) exactNameCache.clear();
  exactNameCache.set(text, normalized);
  return normalized;
}
export function ingredientNamesMatch(
  sourceName: string,
  inventoryName: string,
) {
  // Search may fold accents; identity must keep bơ distinct from bò and cà from cá.
  const normalized = exactIngredientName(sourceName);
  return !!normalized && normalized === exactIngredientName(inventoryName);
}
export function sourceIngredientIssues(
  recipe: Recipe,
  ingredients: Ingredient[],
) {
  const source = recipe.data.source;
  if (!source) return [];
  if (!source.ingredients.length)
    return ["Nguồn thiếu danh sách nguyên liệu để đối chiếu."];
  const issues: string[] = [],
    required = new Set<string>();
  for (const line of source.ingredients) {
    const ingredient = ingredients.find(
      (i) => i.id === line.ingredientId && i.data_status === "KNOWN",
    );
    if (
      !ingredient ||
      !ingredientNamesMatch(
        parseSourceIngredient(line.text).name,
        ingredient.name,
      )
    )
      issues.push(`Nguyên liệu nguồn không khớp kho: ${line.text}.`);
    if (
      !Number.isFinite(line.batchQuantity) ||
      line.batchQuantity <= 0 ||
      ingredient?.unit !== line.unit
    )
      issues.push(`Định lượng hoặc đơn vị chưa hợp lệ: ${line.text}.`);
    required.add(line.ingredientId);
  }
  const actual = new Set(recipe.data.parts.map((p) => p.ingredientId));
  if (
    actual.size !== recipe.data.parts.length ||
    actual.size !== required.size ||
    [...required].some((id) => !actual.has(id))
  )
    issues.push(
      "Phải giữ đủ đúng các nguyên liệu của công thức nguồn, không bỏ hoặc thay bằng loại khác.",
    );
  return issues;
}
