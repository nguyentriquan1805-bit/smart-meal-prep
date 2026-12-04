"use client";
import { useState } from "react";
import {
  normalizeIngredientPrices,
  priceUnitFor,
  type IngredientPriceRow,
} from "@/lib/ingredient-prices";
import { Field } from "./ui";

export type PriceDraft = { cost: string; sale: string };
export const emptyPriceDraft: PriceDraft = { cost: "", sale: "" };

export function ingredientPricesForUnit(value: PriceDraft, unit: string) {
  return normalizeIngredientPrices(
    value.cost,
    value.sale,
    priceUnitFor(unit).factor,
  );
}

export function useReceiptPrices(reference: IngredientPriceRow[] = []) {
  const [drafts, setDrafts] = useState<Record<string, PriceDraft>>({});
  return {
    reset: () => setDrafts({}),
    set: (id: string, draft: PriceDraft) =>
      setDrafts((current) => ({ ...current, [id]: draft })),
    display: (id: string, unit: string): PriceDraft => {
      if (drafts[id]) return drafts[id];
      const stored = reference.find((row) => row.ingredient_id === id);
      const { factor } = priceUnitFor(unit);
      const formatted = (price?: string | null) =>
        price == null
          ? ""
          : String(Number((Number(price) * factor).toFixed(6)));
      return {
        cost: formatted(stored?.cost_per_unit),
        sale: formatted(stored?.sale_price_per_unit),
      };
    },
    changes: (id: string, unit: string) =>
      drafts[id] ? ingredientPricesForUnit(drafts[id], unit) : undefined,
  };
}

export default function IngredientPriceFields({
  unit,
  value,
  onChange,
  disabled,
  required,
}: {
  unit: string;
  value: PriceDraft;
  onChange: (value: PriceDraft) => void;
  disabled?: boolean;
  required?: boolean;
}) {
  const basis = priceUnitFor(unit).unit;
  return (
    <div className="form-grid">
      <Field label={`Giá vốn (₫/${basis})`}>
        <input
          type="number"
          min="0"
          max="1000000000"
          step="any"
          disabled={disabled}
          required={required}
          value={value.cost}
          onChange={(event) => onChange({ ...value, cost: event.target.value })}
        />
      </Field>
      <Field label={`Giá bán (₫/${basis})`}>
        <input
          type="number"
          min="0"
          max="1000000000"
          step="any"
          disabled={disabled}
          required={required}
          value={value.sale}
          onChange={(event) => onChange({ ...value, sale: event.target.value })}
        />
      </Field>
    </div>
  );
}
