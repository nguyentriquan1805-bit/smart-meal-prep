import { z } from "zod";
import type { Recipe } from "./types";
import type { ViewData } from "./view";
import { weekStart } from "./domain";

export const cartItemsSchema = z
  .array(
    z.object({
      id: z.string().min(1).max(200).optional(),
      recipeId: z.string().min(1).max(200),
      quantity: z.number().int().min(1).max(20),
      servings: z.union([z.literal(1), z.literal(2)]).optional(),
      weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      cookDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      cookMeal: z.enum(["LUNCH", "DINNER"]).optional(),
      deliveryWindow: z
        .enum(["10:00-11:00", "11:00-12:00", "16:00-17:00", "17:00-18:00"])
        .optional(),
    }),
  )
  .max(42)
  .refine(
    (items) => {
      const keys = items.map((item) => item.id ?? item.recipeId);
      return new Set(keys).size === keys.length;
    },
    "Mỗi mục trong giỏ phải có mã định danh riêng.",
  );

export const weeklyPackCartItemSchema = z.object({
  id: z.string().min(1).max(120),
  packId: z.string().min(1).max(200),
  packName: z.string().max(200).optional(),
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dayIndices: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .transform((arr) => [...new Set(arr)].sort((a, b) => a - b)),
  servings: z.union([z.literal(1), z.literal(2)]),
  quantity: z.number().int().min(1).max(20).default(1),
  revision: z.number().int().min(0),
});

export const weeklyPackCartListSchema = z
  .array(weeklyPackCartItemSchema)
  .max(20);

export const unifiedCartRequestSchema = z
  .object({
    items: cartItemsSchema.default([]),
    weeklyPacks: weeklyPackCartListSchema.default([]),
    promoCode: z.string().trim().max(40).optional(),
  })
  .refine(
    (data) => data.items.length > 0 || data.weeklyPacks.length > 0,
    "Giỏ hàng đang trống. Chọn ít nhất một món hoặc một gói ăn.",
  );

export type CartItem = z.infer<typeof cartItemsSchema>[number];
export type WeeklyPackCartItem = z.infer<typeof weeklyPackCartItemSchema>;

export function cartRecipeAvailable(
  recipe: Recipe | undefined,
  cookDay: string,
  stock: ViewData["cartStockMap"],
) {
  if (!recipe) return false;
  const daily = stock?.[`${recipe.id}|${cookDay}`];
  const entry = daily ?? stock?.[recipe.id];
  return (
    recipe.data.menuState === "OPEN" &&
    entry?.capacityRemaining !== 0
  );
}

export const dishProductId = (recipe: Recipe) =>
  recipe.data.sourceRecipeId ?? recipe.id;
export const dishHref = (recipe: Recipe) =>
  `/dishes/${encodeURIComponent(dishProductId(recipe))}` +
  (recipe.data.menuSlot ? `?week=${weekStart(recipe.data.menuSlot.day)}` : "");
