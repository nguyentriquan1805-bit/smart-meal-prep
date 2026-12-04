import { z } from "zod";
import type { DB } from "./db";

const amount = z.number().min(0).max(1_000_000_000);
export const ingredientPriceSchema = z.object({
  costPerUnit: amount.optional(),
  salePricePerUnit: amount.optional(),
});
export type IngredientPrices = z.infer<typeof ingredientPriceSchema>;
export type IngredientPriceRow = {
  ingredient_id: string;
  cost_per_unit: string | null;
  sale_price_per_unit: string | null;
};
export type PricedIngredient = {
  ingredientId: string;
  prices?: IngredientPrices;
};

export function sameIngredientPrices(
  a?: IngredientPrices,
  b?: IngredientPrices,
) {
  return (
    a?.costPerUnit === b?.costPerUnit &&
    a?.salePricePerUnit === b?.salePricePerUnit
  );
}

export function priceUnitFor(unit: string) {
  if (unit === "g") return { unit: "kg", factor: 1000 };
  if (unit === "ml") return { unit: "lít", factor: 1000 };
  return { unit: unit || "đơn vị", factor: 1 };
}

export function normalizeIngredientPrices(
  cost: string | number | null | undefined,
  sale: string | number | null | undefined,
  factor: number,
): IngredientPrices | undefined {
  const parse = (input: typeof cost) => {
    if (input === null || input === undefined || input === "") return undefined;
    return amount.parse(Number(input)) / factor;
  };
  const costPerUnit = parse(cost);
  const salePricePerUnit = parse(sale);
  if (costPerUnit === undefined && salePricePerUnit === undefined)
    return undefined;
  return ingredientPriceSchema.parse({ costPerUnit, salePricePerUnit });
}

export async function saveIngredientPrices(db: DB, rows: PricedIngredient[]) {
  const entries = new Map<string, IngredientPrices>();
  for (const { ingredientId, prices } of rows) {
    if (
      prices?.costPerUnit === undefined &&
      prices?.salePricePerUnit === undefined
    )
      continue;
    const previous = entries.get(ingredientId);
    entries.set(ingredientId, {
      costPerUnit: prices.costPerUnit ?? previous?.costPerUnit,
      salePricePerUnit: prices.salePricePerUnit ?? previous?.salePricePerUnit,
    });
  }
  if (!entries.size) return;
  await db.query(
    `INSERT INTO ingredient_prices(ingredient_id,cost_per_unit,sale_price_per_unit)
     SELECT id,cost,sale FROM unnest($1::text[],$2::numeric[],$3::numeric[]) AS p(id,cost,sale)
     ON CONFLICT(ingredient_id) DO UPDATE
       SET cost_per_unit=COALESCE(EXCLUDED.cost_per_unit,ingredient_prices.cost_per_unit),
           sale_price_per_unit=COALESCE(EXCLUDED.sale_price_per_unit,ingredient_prices.sale_price_per_unit),
           updated_at=now()`,
    [
      [...entries.keys()],
      [...entries.values()].map((p) => p.costPerUnit ?? null),
      [...entries.values()].map((p) => p.salePricePerUnit ?? null),
    ],
  );
}
