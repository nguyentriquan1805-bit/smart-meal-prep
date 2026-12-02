import type { Recipe } from "./types";
import { recipePrice } from "./recipe-pricing";
export type CurationEntry = {
  recipeId: string;
  dayIndex: number;
  meal: "LUNCH" | "DINNER";
};
export function addRecipesToWeek(
  entries: CurationEntry[],
  recipes: Recipe[],
): CurationEntry[] {
  const next = [...entries];
  const selected = new Set(next.map((entry) => entry.recipeId));
  const slots = Array.from({ length: 14 }, (_, index) => ({
    dayIndex: Math.floor(index / 2),
    meal: index % 2 ? ("DINNER" as const) : ("LUNCH" as const),
  }));
  for (const recipe of recipes) {
    if (next.length >= 42) break;
    if (selected.has(recipe.id)) continue;
    const available = slots.filter(
      (slot) =>
        next.filter(
          (entry) =>
            entry.dayIndex === slot.dayIndex && entry.meal === slot.meal,
        ).length < 3,
    );
    const slot =
      available.find(
        (slot) =>
          slot.dayIndex === recipe.data.scheduledSlot?.dayIndex &&
          slot.meal === recipe.data.scheduledSlot?.meal,
      ) ?? available[0];
    if (!slot) break;
    next.push({ recipeId: recipe.id, ...slot });
    selected.add(recipe.id);
  }
  return next;
}
export type CurationWeek = {
  week_start: string;
  entries: CurationEntry[];
  revision: number;
  direct_sale?: boolean;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  reviewed_recipes?: { recipeId: string; version: number }[];
  needsReview?: boolean;
};
export function isCurationWeekReviewed(week: CurationWeek, recipes: Recipe[]) {
  if (
    !week.reviewed_at ||
    !week.reviewed_by ||
    (!week.direct_sale && week.entries.length !== 42) ||
    week.entries.length === 0 ||
    new Set(week.entries.map((entry) => entry.recipeId)).size !==
      week.entries.length
  )
    return false;
  for (let dayIndex = 0; dayIndex < 7; dayIndex++)
    for (const meal of ["LUNCH", "DINNER"]) {
      if (
        week.entries.filter(
          (entry) => entry.dayIndex === dayIndex && entry.meal === meal,
        ).length > 3 ||
        (!week.direct_sale &&
          week.entries.filter(
            (entry) => entry.dayIndex === dayIndex && entry.meal === meal,
          ).length !== 3)
      )
        return false;
    }
  return week.entries.every((entry) => {
    const recipe = recipes.find((recipe) => recipe.id === entry.recipeId);
    return (
      !!recipe &&
      ["APPROVED", "SELLING"].includes(recipe.status) &&
      !!recipe.reviewed_at &&
      !!recipe.reviewed_by &&
      week.reviewed_recipes?.some(
        (ref) => ref.recipeId === recipe.id && ref.version === recipe.version,
      )
    );
  });
}
export type CuratedPackage = {
  id: string;
  week_start: string;
  name: string;
  description: string;
  active: boolean;
  revision: number;
  entries: (CurationEntry & { version: number })[];
  dailyPrices: { dayIndex: number; price: number; price2?: number }[];
  price: number;
  images: string[];
  packageImages?: string[];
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
    price2: entries
      .filter((entry) => entry.dayIndex === dayIndex)
      .reduce((sum, entry) => {
        const recipe = recipes.find((recipe) => recipe.id === entry.recipeId);
        return sum + (recipe ? recipePrice(recipe, 2) : 0);
      }, 0),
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
    ],
  };
}

function searchKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}
export function searchCurationRecipes(recipes: Recipe[], query: string) {
  const words = searchKey(query).split(/\s+/).filter(Boolean);
  return recipes
    .filter((recipe) => {
      const text = searchKey(
        `${recipe.data.dishCode ?? ""} ${recipe.name} ${recipe.id}`,
      );
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => {
      const exact = (recipe: Recipe) =>
        searchKey(recipe.data.dishCode ?? "") === searchKey(query);
      return Number(exact(b)) - Number(exact(a));
    });
}
export function curationPackageGallery(pack: CuratedPackage) {
  const ownImages = (pack.packageImages ?? []).map((src, index) => ({
    src,
    alt: `Ảnh ${index + 1} của gói ${pack.name}`,
  }));
  const meals = [...pack.entries]
    .sort(
      (a, b) =>
        a.dayIndex - b.dayIndex ||
        (a.meal === b.meal ? 0 : a.meal === "LUNCH" ? -1 : 1),
    )
    .map((entry) => {
      const recipe = pack.recipes.find(
        (recipe) => recipe.id === entry.recipeId,
      );
      const day =
        entry.dayIndex === 6 ? "Chủ nhật" : `Thứ ${entry.dayIndex + 2}`;
      return {
        src: recipe?.data.image || "/images/recipe-placeholder.svg",
        alt: `${day} · ${entry.meal === "LUNCH" ? "Trưa" : "Tối"} — ${recipe?.name ?? "Món trong gói"}`,
      };
    });
  return [
    ...ownImages,
    ...meals,
    ...(meals.length
      ? []
      : pack.images
          .filter((src) => !pack.packageImages?.includes(src))
          .map((src) => ({ src, alt: `Món trong gói ${pack.name}` }))),
  ];
}
