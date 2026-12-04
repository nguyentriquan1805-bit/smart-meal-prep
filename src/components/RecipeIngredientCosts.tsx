import { currency } from "@/lib/domain";
import { priceUnitFor, type IngredientPriceRow } from "@/lib/ingredient-prices";
import { findSeasoningIngredient, recipePartRole, seasoningStockQuantity } from "@/lib/recipe-components";
import type { Ingredient, RecipeData } from "@/lib/types";

const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 });

export default function RecipeIngredientCosts({ data, ingredients, prices }: {
  data: RecipeData;
  ingredients: Ingredient[];
  prices: IngredientPriceRow[];
}) {
  const byId = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  const byPriceId = new Map(prices.map((price) => [price.ingredient_id, price]));
  type Line = { key: string; name: string; amount: string; ingredient?: Ingredient; quantity?: number };
  const lines = new Map<string, Line>();
  for (const part of data.parts) {
    const ingredient = byId.get(part.ingredientId);
    lines.set(part.ingredientId, {
      key: part.ingredientId,
      name: ingredient?.name ?? part.ingredientId,
      amount: `${number.format(part.quantity)} ${ingredient?.unit ?? ""}`,
      ingredient,
      quantity: part.quantity,
    });
  }
  for (const [index, seasoning] of (data.seasonings ?? []).entries()) {
    const ingredient = findSeasoningIngredient(seasoning, ingredients);
    const part = data.parts.find((item) => item.ingredientId === ingredient?.id);
    if (ingredient && part && recipePartRole(part, ingredient) !== "FIXED") continue;
    const key = ingredient?.id ?? `seasoning-${index}`;
    lines.set(key, {
      key,
      name: ingredient?.name ?? seasoning.name,
      amount: `${number.format(seasoning.quantity)} ${seasoning.unit}`,
      ingredient,
      quantity: ingredient && seasoningStockQuantity(seasoning, ingredient),
    });
  }
  if (!lines.size) return null;

  const rows = [...lines.values()].map((line) => {
    const price = byPriceId.get(line.key);
    const cost = price?.cost_per_unit == null ? undefined : Number(price.cost_per_unit);
    const sale = price?.sale_price_per_unit == null ? undefined : Number(price.sale_price_per_unit);
    const costPerServing = cost !== undefined && line.quantity !== undefined
      ? line.quantity * cost : undefined;
    return { ...line, cost, sale, costPerServing };
  });
  const priced = rows.filter((row) => row.costPerServing !== undefined);
  const total = priced.reduce((sum, row) => sum + (row.costPerServing ?? 0), 0);
  return (
    <div>
      <h4>Giá nguyên liệu theo công thức</h4>
      <div className="table-wrap">
        <table className="work-table" aria-label="Giá nguyên liệu theo công thức">
          <thead><tr>
            <th scope="col">Nguyên liệu</th>
            <th scope="col">Lượng mỗi phần</th>
            <th scope="col">Đơn giá vốn</th>
            <th scope="col">Đơn giá bán</th>
            <th scope="col">Giá vốn mỗi phần</th>
          </tr></thead>
          <tbody>{rows.map((row) => {
            const { unit, factor } = priceUnitFor(row.ingredient?.unit ?? "");
            const unitPrice = (price?: number) => price === undefined
              ? "Chưa nhập" : `${number.format(price * factor)} ₫/${unit}`;
            return <tr key={row.key}>
              <th scope="row">{row.name}</th>
              <td data-label="Lượng mỗi phần">{row.amount}</td>
              <td data-label="Đơn giá vốn">{unitPrice(row.cost)}</td>
              <td data-label="Đơn giá bán">{unitPrice(row.sale)}</td>
              <td data-label="Giá vốn mỗi phần">{row.costPerServing !== undefined ? currency(row.costPerServing)
                : !row.ingredient ? "Chưa khớp danh mục"
                  : row.quantity === undefined ? "Chưa quy đổi đơn vị" : "Chưa nhập"}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
      <p><strong>{priced.length === rows.length
        ? `Tổng giá vốn mỗi phần ${currency(total)}`
        : `Đã tính giá vốn cho ${priced.length}/${rows.length} thành phần${priced.length ? ` (${currency(total)})` : ""}`}
      </strong></p>
    </div>
  );
}
