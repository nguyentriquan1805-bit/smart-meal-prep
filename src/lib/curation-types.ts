import type { Recipe } from "./types";
export type CurationEntry = {
  recipeId: string;
  dayIndex: number;
  meal: "LUNCH" | "DINNER";
};
export type CurationWeek = {
  week_start: string;
  entries: CurationEntry[];
  revision: number;
};
export type CuratedPackage = {
  id: string;
  week_start: string;
  name: string;
  description: string;
  active: boolean;
  revision: number;
  entries: (CurationEntry & { version: number })[];
  dailyPrices: { dayIndex: number; price: number }[];
  price: number;
  images: string[];
  recipes: Recipe[];
  needsReview: boolean;
};
export function curationPackageTotals(
  entries: CurationEntry[],
  recipes: Recipe[],
) {
  const dailyPrices = Array.from({ length: 7 }, (_, dayIndex) => ({
    dayIndex,
    price: entries
      .filter((e) => e.dayIndex === dayIndex)
      .reduce(
        (sum, e) =>
          sum + (recipes.find((r) => r.id === e.recipeId)?.data.price ?? 0),
        0,
      ),
  }));
  return {
    dailyPrices,
    price: dailyPrices.reduce((n, d) => n + d.price, 0),
    images: [
      ...new Set(
        entries
          .map((e) => recipes.find((r) => r.id === e.recipeId)?.data.image)
          .filter((v): v is string => !!v),
      ),
    ].slice(0, 4),
  };
}
