"use client";
import Link from "next/link";
import { useSyncExternalStore, useState } from "react";
import type { CuratedPackage } from "@/lib/curation-types";
import type { SlotStateView } from "@/lib/delivery-config";
import {
  DEMO_CONFIG,
  resolveBookableSlot,
} from "@/lib/delivery-config";
import { CLOSED_ORDER_WEEK_MESSAGE, isOrderingPackDayOpen, isOrderingWeekOpen } from "@/lib/ordering-week";
import type { Ingredient, Recipe } from "@/lib/types";
import type { ViewData } from "@/lib/view";
import {
  cartItemsSchema,
  cartRecipeAvailable,
  dishHref,
  weeklyPackCartListSchema,
  type CartItem,
  type WeeklyPackCartItem,
} from "@/lib/shopping-cart";
import {
  evaluateBundleProgress,
  evaluatePromoCode,
} from "@/lib/cart-promotions";
import { packWeekLabel } from "@/lib/weekly-packs";
import { portionSelectionPrice, recipePrice } from "@/lib/recipe-pricing";
import { formatAllergenSources, recipeAllergenSources } from "@/lib/recipe-components";
import {
  addDays,
  calculateMeal,
  currency,
  dateLabel,
  mealLabel,
  today,
  weekStart,
} from "@/lib/domain";
import DishImage from "./DishImage";
import { api, errorText, Notice } from "./ui";
import styles from "./DishCommerce.module.css";

const DISH_KEY = "mealprep:dish-cart:v1";
const PACK_KEY = "mealprep:weekly-pack-cart:v1";
const PROMO_KEY = "mealprep:cart-promo:v1";

type CartSnapshot = {
  items: CartItem[];
  weeklyPacks: WeeklyPackCartItem[];
};

const emptySnapshot: CartSnapshot = { items: [], weeklyPacks: [] };
let previousDishRaw: string | null | undefined;
let previousPackRaw: string | null | undefined;
let previousSnapshot: CartSnapshot = emptySnapshot;

function readSnapshot(): CartSnapshot {
  try {
    const rawDish = localStorage.getItem(DISH_KEY);
    const rawPack = localStorage.getItem(PACK_KEY);
    if (rawDish !== previousDishRaw || rawPack !== previousPackRaw) {
      previousDishRaw = rawDish;
      previousPackRaw = rawPack;
      const parsedDishes = cartItemsSchema.safeParse(
        rawDish ? JSON.parse(rawDish) : [],
      );
      const parsedPacks = weeklyPackCartListSchema.safeParse(
        rawPack ? JSON.parse(rawPack) : [],
      );
      previousSnapshot = {
        items: parsedDishes.success ? parsedDishes.data : [],
        weeklyPacks: parsedPacks.success ? parsedPacks.data : [],
      };
    }
    return previousSnapshot;
  } catch {
    return emptySnapshot;
  }
}

function writeSnapshot(next: CartSnapshot) {
  localStorage.setItem(DISH_KEY, JSON.stringify(next.items));
  localStorage.setItem(PACK_KEY, JSON.stringify(next.weeklyPacks));
  window.dispatchEvent(new Event("mealprep-cart"));
}

function subscribe(listener: () => void) {
  window.addEventListener("mealprep-cart", listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener("mealprep-cart", listener);
    window.removeEventListener("storage", listener);
  };
}

function itemKeyOf(item: Pick<CartItem, "id" | "recipeId">) {
  return item.id ?? item.recipeId;
}

export function useShoppingCart() {
  const { items, weeklyPacks } = useSyncExternalStore(
    subscribe,
    readSnapshot,
    () => emptySnapshot,
  );

  function setQuantity(recipeId: string, quantity: number, applyWeek?: string) {
    const current = readSnapshot();
    const matchIndex = current.items.findIndex(
      (item) => item.recipeId === recipeId || item.id === recipeId,
    );
    const nextItems =
      quantity <= 0
        ? current.items.filter(
            (item) => item.recipeId !== recipeId && item.id !== recipeId,
          )
        : matchIndex >= 0
          ? current.items.map((item, idx) =>
              idx === matchIndex
                ? { ...item, quantity: Math.min(20, quantity) }
                : item,
            )
          : [
              ...current.items,
              {
                id: recipeId,
                recipeId,
                weekStart: applyWeek,
                quantity: Math.min(20, quantity),
              },
            ];
    if (nextItems.length > 42)
      throw Error("Giỏ có tối đa 42 món lẻ. Xóa bớt món để thêm món khác.");
    writeSnapshot({ ...current, items: nextItems });
  }

  function updateDishItem(
    key: string,
    patch: Partial<
      Pick<
        CartItem,
        "quantity" | "cookDay" | "cookMeal" | "deliveryWindow" | "recipeId"
      >
    >,
  ) {
    const current = readSnapshot();
    const nextItems = current.items
      .map((item) => {
        if (itemKeyOf(item) !== key) return item;
        const qty =
          patch.quantity !== undefined
            ? Math.max(0, Math.min(20, patch.quantity))
            : item.quantity;
        if (qty <= 0) return null;
        return {
          ...item,
          ...patch,
          id: item.id ?? item.recipeId,
          quantity: qty,
        };
      })
      .filter((x): x is CartItem => x !== null);
    writeSnapshot({ ...current, items: nextItems });
  }

  function removeDishItem(key: string) {
    const current = readSnapshot();
    writeSnapshot({
      ...current,
      items: current.items.filter((item) => itemKeyOf(item) !== key),
    });
  }

  function addWeeklyPack(
    input: Omit<WeeklyPackCartItem, "id" | "quantity"> & {
      id?: string;
      quantity?: number;
    },
  ) {
    const current = readSnapshot();
    const id = input.id ?? `${input.packId}:${input.weekStart}`;
    const sortedDays = [...new Set(input.dayIndices)].sort((a, b) => a - b);
    if (!sortedDays.length)
      throw Error("Chọn ít nhất một ngày ăn để thêm vào giỏ.");
    const quantity = Math.max(1, Math.min(20, Math.round(input.quantity ?? 1)));
    const entry: WeeklyPackCartItem = {
      id,
      packId: input.packId,
      packName: input.packName,
      weekStart: input.weekStart,
      dayIndices: sortedDays,
      servings: input.servings,
      quantity,
      revision: input.revision,
    };
    const exists = current.weeklyPacks.some((wp) => wp.id === id);
    const nextPacks = exists
      ? current.weeklyPacks.map((wp) => (wp.id === id ? entry : wp))
      : [...current.weeklyPacks, entry];
    writeSnapshot({ ...current, weeklyPacks: nextPacks });
    return entry;
  }

  function updateWeeklyPack(
    id: string,
    patch: Partial<
      Pick<
        WeeklyPackCartItem,
        "dayIndices" | "servings" | "quantity" | "revision" | "packName"
      >
    >,
  ) {
    const current = readSnapshot();
    const nextPacks = current.weeklyPacks
      .map((wp) => {
        if (wp.id !== id) return wp;
        const dayIndices = patch.dayIndices
          ? [...new Set(patch.dayIndices)].sort((a, b) => a - b)
          : wp.dayIndices;
        const quantity =
          patch.quantity !== undefined
            ? Math.max(0, Math.min(20, Math.round(patch.quantity)))
            : (wp.quantity ?? 1);
        return {
          ...wp,
          ...patch,
          dayIndices,
          quantity,
        };
      })
      .filter((wp) => wp.dayIndices.length > 0 && wp.quantity > 0);
    writeSnapshot({ ...current, weeklyPacks: nextPacks });
  }

  function removeWeeklyPack(id: string) {
    const current = readSnapshot();
    writeSnapshot({
      ...current,
      weeklyPacks: current.weeklyPacks.filter((wp) => wp.id !== id),
    });
  }

  const dishCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const packMealsCount = weeklyPacks.reduce(
    (sum, wp) => sum + wp.dayIndices.length * 2,
    0,
  );

  return {
    items,
    weeklyPacks,
    setQuantity,
    updateDishItem,
    removeDishItem,
    addWeeklyPack,
    updateWeeklyPack,
    removeWeeklyPack,
    count: dishCount + packMealsCount,
  };
}

export function removePurchasedCartItems(
  purchasedItems: CartItem[] = [],
  purchasedPacks: (Pick<WeeklyPackCartItem, "packId" | "weekStart"> & {
    id?: string;
  })[] = [],
) {
  try {
    const current = readSnapshot();
    const remainingItems = current.items
      .map((item) => {
        const key = itemKeyOf(item);
        const match = purchasedItems.find(
          (p) => (p.id && p.id === key) || p.recipeId === item.recipeId,
        );
        return {
          ...item,
          quantity: item.quantity - (match?.quantity ?? 0),
        };
      })
      .filter((item) => item.quantity > 0);
    const remainingPacks = current.weeklyPacks.filter(
      (wp) =>
        !purchasedPacks.some(
          (p) =>
            (p.id && p.id === wp.id) ||
            (p.packId === wp.packId && p.weekStart === wp.weekStart),
        ),
    );
    writeSnapshot({ items: remainingItems, weeklyPacks: remainingPacks });
  } catch {
    // Storage failure must not turn an already confirmed order into a failed checkout.
  }
}

export function CartCount() {
  const { count } = useShoppingCart();
  return count > 0 ? (
    <span className="ap-badge-num" aria-label={`${count} mục trong giỏ`}>
      {count}
    </span>
  ) : null;
}

export function DishQuantity({
  recipe,
  catalogDay = today(),
}: {
  recipe: Recipe;
  catalogDay?: string;
}) {
  const { items, setQuantity } = useShoppingCart();
  const quantity = items
    .filter((item) => item.recipeId === recipe.id)
    .reduce((sum, item) => sum + item.quantity, 0);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const slot = recipe.data.menuSlot;
  const week = slot && weekStart(slot.day);
  async function change(value: number) {
    if (checking) return;
    setChecking(true);
    try {
      if (value > quantity) {
        if (!slot || !week || !isOrderingWeekOpen(week)) {
          setError(CLOSED_ORDER_WEEK_MESSAGE);
          return;
        }
        await api("cart/validate-add", { items: [{ recipeId: recipe.id, quantity: value }] });
      }
      setQuantity(recipe.id, value, week);
      setError("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setChecking(false);
    }
  }
  const isExpired =
    !DEMO_CONFIG.allowPastMenuItemsInDemo &&
    Boolean(
      (recipe.data.menuSlot?.day && recipe.data.menuSlot.day < catalogDay) ||
        (recipe.data.openDays.length > 0 &&
          recipe.data.openDays.every((day) => day < catalogDay)),
    );
  if (isExpired)
    return <p className={styles.closed}>Đã qua ngày phục vụ</p>;
  if (recipe.data.menuState !== "OPEN")
    return <p className={styles.closed}>Chưa mở bán</p>;
  if (week && !isOrderingWeekOpen(week))
    return <p className={styles.closed}>Tuần này hiện chưa nhận đặt hàng</p>;
  return (
    <div className={styles.quantityWrap}>
      {quantity === 0 ? (
        <button
          type="button"
          className={styles.selectButton}
          disabled={checking}
          onClick={() => change(1)}
        >
          Chọn món
        </button>
      ) : (
        <div className={styles.stepper} aria-label={`Số lượng ${recipe.name}`}>
          <button
            type="button"
            aria-label={`Giảm số lượng ${recipe.name}`}
            onClick={() => change(quantity - 1)}
          >
            −
          </button>
          <output aria-live="polite">{quantity} phần</output>
          <button
            type="button"
            aria-label={`Tăng số lượng ${recipe.name}`}
            disabled={checking || quantity >= 20}
            onClick={() => change(quantity + 1)}
          >
            +
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className={styles.inlineError}>
          {error}
        </p>
      )}
    </div>
  );
}

function packPriceForSelection(
  pack: CuratedPackage,
  dayIndices: number[],
  servings: 1 | 2,
) {
  return pack.dailyPrices
    .filter((d) => dayIndices.includes(d.dayIndex))
    .reduce(
      (sum, d) => sum + (servings === 2 ? (d.price2 ?? d.price * 2) : d.price),
      0,
    );
}

function recipeKcalPerPortion(
  recipe: Recipe,
  ingredients: Ingredient[],
  cookDay: string,
  cookMeal: "LUNCH" | "DINNER",
): number | null {
  if (typeof recipe.data.baseKcal === "number" && recipe.data.baseKcal > 0) {
    return Math.round(recipe.data.baseKcal);
  }
  if (!ingredients.length) return null;
  try {
    return calculateMeal(recipe, ingredients, 1, {
      day: cookDay,
      meal: cookMeal,
    }).kcal;
  } catch {
    return null;
  }
}

export default function ShoppingCart({
  recipes,
  menuRecipes = recipes,
  ingredients = [],
  weeklyPackages = [],
  catalogDay = today(),
  cartStockMap,
  checkoutPreviewAvailable = false,
}: {
  recipes: Recipe[];
  menuRecipes?: Recipe[];
  ingredients?: Ingredient[];
  weeklyPackages?: CuratedPackage[];
  catalogDay?: string;
  cartStockMap?: NonNullable<ViewData["cartStockMap"]>;
  checkoutPreviewAvailable?: boolean;
  slotStates?: SlotStateView[];
}) {
  const {
    items,
    weeklyPacks,
    updateDishItem,
    removeDishItem,
    updateWeeklyPack,
    removeWeeklyPack,
  } = useShoppingCart();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkoutWeek, setCheckoutWeek] = useState<string>();
  const [promoInput, setPromoInput] = useState(() => {
    try {
      return localStorage.getItem(PROMO_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [appliedPromoCode, setAppliedPromoCode] = useState(() => {
    try {
      return localStorage.getItem(PROMO_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [promoMessage, setPromoMessage] = useState("");
  const [editingSlotKey, setEditingSlotKey] = useState<string | null>(null);
  const [draftCookDay, setDraftCookDay] = useState("");
  const [draftCookMeal, setDraftCookMeal] = useState<"LUNCH" | "DINNER">("DINNER");
  const [swappingKey, setSwappingKey] = useState<string | null>(null);


  const publishedRecipes = recipes.filter(
    (recipe) =>
      recipe.data.menuState === "OPEN" &&
      (DEMO_CONFIG.allowPastMenuItemsInDemo ||
        !recipe.data.menuSlot?.day ||
        recipe.data.menuSlot.day >= catalogDay),
  );

  const allDishRows = items.map((item) => {
    const key = itemKeyOf(item);
    const live = publishedRecipes.find((recipe) => recipe.id === item.recipeId);
    const known = menuRecipes.find((r) => r.id === item.recipeId);
    const displayRecipe = live ?? known;
    const rawMeal = item.cookMeal ?? live?.data.menuSlot?.meal ?? "DINNER";
    const requestedDay = item.cookDay ?? displayRecipe?.data.menuSlot?.day ?? catalogDay;
    const applyWeek = item.weekStart ?? weekStart(displayRecipe?.data.menuSlot?.day ?? requestedDay);
    const resolvedSlot = resolveBookableSlot(
      requestedDay,
      rawMeal,
      item.deliveryWindow,
    );
    const wrongWeek = weekStart(requestedDay) !== applyWeek || weekStart(resolvedSlot.day) !== applyWeek;
    const closedWeek = !isOrderingWeekOpen(applyWeek);
    const cookDay = wrongWeek || closedWeek ? requestedDay : resolvedSlot.day;
    const deliveryWindow = resolvedSlot.deliveryWindow;
    const cookMeal: "LUNCH" | "DINNER" =
      resolvedSlot.shift === "LUNCH" ? "LUNCH" : "DINNER";

    const stockEntry =
      cartStockMap?.[`${item.recipeId}|${cookDay}`] ??
      cartStockMap?.[item.recipeId];
    const confirmedOutOfStock = closedWeek || wrongWeek || !cartRecipeAvailable(live, cookDay, cartStockMap);

    const kcal = displayRecipe
      ? recipeKcalPerPortion(displayRecipe, ingredients, cookDay, cookMeal)
      : null;
    const allergens = displayRecipe
      ? recipeAllergenSources(displayRecipe, ingredients)
      : [];
    const unitPrice = displayRecipe ? recipePrice(displayRecipe, 1) : 0;
    const pairPrice = displayRecipe ? recipePrice(displayRecipe, 2) : 0;
    const linePrice = portionSelectionPrice(unitPrice, pairPrice, item.quantity);

    return {
      key,
      item,
      recipe: live,
      displayRecipe,
      cookDay,
      applyWeek,
      closedWeek,
      cookMeal,
      deliveryWindow,
      kcal,
      allergens,
      unitPrice,
      pairPrice,
      linePrice,
      confirmedOutOfStock,
      stockNote: closedWeek ? CLOSED_ORDER_WEEK_MESSAGE : wrongWeek
        ? "Món không còn lịch nhận trong tuần áp dụng."
        : live ? stockEntry?.note : "Món này không còn mở bán. Bạn có thể đổi hoặc xóa món.",
    };
  });

  const packCheckTime = Date.now();
  const allPackRows = weeklyPacks.map((wp) => {
    const pack = weeklyPackages.find(
      (p) => p.id === wp.packId && p.week_start === wp.weekStart,
    );
    const expiredIndices = wp.dayIndices.filter(
      (idx) => !isOrderingPackDayOpen(addDays(wp.weekStart, idx), packCheckTime),
    );
    const revisionChanged = !!pack && pack.revision !== wp.revision;
    const subtotal = pack
      ? packPriceForSelection(pack, wp.dayIndices, wp.servings) * (wp.quantity ?? 1)
      : 0;
    return {
      wp,
      pack,
      expiredIndices,
      revisionChanged,
      subtotal,
    };
  });

  const cartWeeks = [...new Set([
    ...allDishRows.map((row) => row.applyWeek),
    ...allPackRows.map((row) => row.wp.weekStart),
  ])].sort();
  const activeWeek = checkoutWeek && cartWeeks.includes(checkoutWeek)
    ? checkoutWeek : cartWeeks.find((week) => isOrderingWeekOpen(week)) ?? cartWeeks[0];
  const dishRows = allDishRows.filter((row) => row.applyWeek === activeWeek);
  const packRows = allPackRows.filter((row) => row.wp.weekStart === activeWeek);

  // Đếm số dòng món trùng ngày + buổi Trưa/Tối (tăng số phần trên 1 dòng không tạo xung đột)
  const slotCollisionCounts = new Map<string, number>();
  for (const row of dishRows) {
    if (!row.displayRecipe) continue;
    const slotKey = `${row.cookDay}|${row.cookMeal}`;
    slotCollisionCounts.set(slotKey, (slotCollisionCounts.get(slotKey) ?? 0) + 1);
  }
  for (const pr of packRows) {
    if (!pr.pack) continue;
    for (const dayIdx of pr.wp.dayIndices) {
      const iso = addDays(pr.pack.week_start, dayIdx);
      if (pr.expiredIndices.includes(dayIdx)) continue;
      for (const m of ["LUNCH", "DINNER"] as const) {
        const slotKey = `${iso}|${m}`;
        slotCollisionCounts.set(
          slotKey,
          (slotCollisionCounts.get(slotKey) ?? 0) + 1,
        );
      }
    }
  }

  const totalPortions = dishRows.reduce((sum, r) => sum + r.item.quantity, 0);
  const rowsWithKcal = dishRows.filter((r) => typeof r.kcal === "number");
  const totalKcal = rowsWithKcal.reduce(
    (sum, r) => sum + (r.kcal ?? 0) * r.item.quantity,
    0,
  );
  const hasAnyKcal = rowsWithKcal.length > 0;
  const kcalComplete =
    dishRows.length > 0 && rowsWithKcal.length === dishRows.length;

  const dishSubtotal = dishRows.reduce((sum, row) => sum + row.linePrice, 0);
  const packSubtotal = packRows.reduce((sum, row) => sum + row.subtotal, 0);
  const grossSubtotal = dishSubtotal + packSubtotal;

  const individualMealUnits = dishRows.reduce(
    (sum, r) => sum + (r.recipe ? r.item.quantity : 0),
    0,
  );
  const weeklyPackMealUnits = packRows.reduce(
    (sum, pr) =>
      sum + (pr.pack ? pr.wp.dayIndices.length * 2 * (pr.wp.quantity ?? 1) : 0),
    0,
  );
  const bundle = evaluateBundleProgress(
    dishSubtotal,
    individualMealUnits,
    weeklyPackMealUnits,
  );
  const estShipping = 15000;
  const promoEval = evaluatePromoCode(
    appliedPromoCode,
    Math.max(0, grossSubtotal - bundle.bundleDiscount),
    estShipping,
  );
  const promoDiscount =
    promoEval.valid && promoEval.code !== "FREESHIP15" ? promoEval.discount : 0;
  const totalAfterDiscount = Math.max(
    0,
    grossSubtotal - bundle.bundleDiscount - promoDiscount,
  );

  const unavailableCount = dishRows.filter((r) => r.confirmedOutOfStock).length;
  const hasUnavailable = unavailableCount > 0;
  const hasPackIssues = packRows.some(
    (row) => !row.pack || row.expiredIndices.length > 0 || row.revisionChanged,
  );
  const hasIssues = hasUnavailable || hasPackIssues;
  const previewCheckout = hasUnavailable && !hasPackIssues && checkoutPreviewAvailable &&
    dishRows.every((row) => !row.closedWeek);
  const isEmpty = !dishRows.length && !packRows.length;

  function openSlotEditor(row: (typeof dishRows)[number]) {
    if (editingSlotKey === row.key) {
      setEditingSlotKey(null);
      return;
    }
    setSwappingKey(null);
    setEditingSlotKey(row.key);
    setDraftCookDay(row.cookDay);
    setDraftCookMeal(row.cookMeal);
  }

  function saveSlotEditor(row: (typeof dishRows)[number]) {
    const nextDay = draftCookDay || row.cookDay;
    const nextMeal = draftCookMeal;
    const nextSlot = resolveBookableSlot(nextDay, nextMeal, row.deliveryWindow);
    if (!isOrderingWeekOpen(row.applyWeek) || weekStart(nextSlot.day) !== row.applyWeek) {
      setError(CLOSED_ORDER_WEEK_MESSAGE);
      return;
    }
    updateDishItem(row.key, {
      cookDay: nextSlot.day,
      cookMeal: nextSlot.shift === "LUNCH" ? "LUNCH" : "DINNER",
      deliveryWindow: nextSlot.deliveryWindow,
    });
    setEditingSlotKey(null);
  }

  function applyPromo(raw: string) {
    const clean = raw.trim().toUpperCase();
    setPromoInput(clean);
    if (!clean) {
      setAppliedPromoCode("");
      setPromoMessage("");
      try {
        localStorage.removeItem(PROMO_KEY);
      } catch {}
      return;
    }
    const res = evaluatePromoCode(
      clean,
      Math.max(0, grossSubtotal - bundle.bundleDiscount),
      estShipping,
    );
    if (!res.valid) {
      setAppliedPromoCode("");
      setPromoMessage(res.error ?? "Mã chưa hợp lệ.");
      try {
        localStorage.removeItem(PROMO_KEY);
      } catch {}
      return;
    }
    setAppliedPromoCode(res.code);
    setPromoMessage(
      res.code === "FREESHIP15"
        ? `Đã lưu mã ${res.label} — sẽ tự trừ vào phí vận chuyển sau khi chọn địa chỉ.`
        : `Đã áp dụng ${res.label} (-${currency(res.discount)}).`,
    );
    try {
      localStorage.setItem(PROMO_KEY, res.code);
    } catch {}
  }

  async function checkout() {
    if (hasIssues && !previewCheckout) return;
    setBusy(true);
    setError("");
    try {
      const payloadItems = dishRows.map(({ item, applyWeek }) => ({
        ...item,
        weekStart: applyWeek,
        id: itemKeyOf(item),
        servings: undefined,
      }));
      const draft = await api(previewCheckout ? "drafts/cart-preview" : "drafts/cart", {
        items: payloadItems,
        weeklyPacks: packRows.map(({ wp }) => wp),
        ...(promoEval.valid ? { promoCode: promoEval.code } : {}),
      });
      window.location.assign(`/checkout/${draft.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <section className={`ap-wrap ap-section ${styles.cart}`}>
      <header className={styles.cartPageHead}>
        <Link href="/meal-kits" className={styles.cartTopLink}>
          Xem thêm thực đơn
        </Link>
        <h1 className="ap-title">Giỏ hàng của bạn</h1>
        {cartWeeks.length > 1 && (
          <label>
            Tuần thanh toán{" "}
            <select value={activeWeek} onChange={(event) => setCheckoutWeek(event.target.value)}>
              {cartWeeks.map((week) => <option key={week} value={week}>{packWeekLabel(week)}</option>)}
            </select>
          </label>
        )}
        {!isEmpty && (
          <p className={styles.cartSubtitle}>
            {dishRows.length} món · {totalPortions} phần
            {hasUnavailable
              ? ` · Có ${unavailableCount} món hết hàng cho ngày đã chọn.${previewCheckout ? "" : " Vui lòng đổi món thay thế hoặc xóa món trước khi tiếp tục."}`
              : " · Kiểm tra số phần và lịch nấu trước khi tiếp tục."}
          </p>
        )}
      </header>

      {isEmpty ? (
        <div className={styles.emptyBox}>
          <p>Bạn chưa chọn món hoặc gói ăn nào.</p>
          <div className={styles.emptyActions}>
            <Link href="/meal-kits" className="btn">
              Xem thực đơn
            </Link>
            <Link href="/planner" className="btn secondary">
              Mở À Point gợi ý
            </Link>
          </div>
        </div>
      ) : (
        <div className={styles.cartLayout}>
          {/* CỘT TRÁI: DANH SÁCH MÓN & GÓI TUẦN */}
          <div className={styles.cartMainCol}>
            {dishRows.length > 0 && (
              <div className={styles.cartList}>
                {dishRows.map((row) => {
                  const slotKey = `${row.cookDay}|${row.cookMeal}`;
                  const slotCount = slotCollisionCounts.get(slotKey) ?? 0;
                  const hasDuplicateSlot = slotCount > 1;
                  const isEditingSlot = editingSlotKey === row.key;
                  const isSwapping = swappingKey === row.key;
                  const slotEditorId = `cart-schedule-${encodeURIComponent(row.key)}`;
                  const swapPanelId = `cart-swap-${encodeURIComponent(row.key)}`;
                  const swapCandidates = publishedRecipes
                    .filter((recipe) => recipe.data.menuSlot &&
                      weekStart(recipe.data.menuSlot.day) === row.applyWeek)
                    .filter(
                      (cand) =>
                        cand.id !== row.item.recipeId &&
                        cartRecipeAvailable(cand, row.cookDay, cartStockMap),
                    )
                    .sort((a, b) => {
                      const aMeal = a.data.menuSlot?.meal === row.cookMeal ? 0 : 1;
                      const bMeal = b.data.menuSlot?.meal === row.cookMeal ? 0 : 1;
                      return aMeal - bMeal;
                    })
                    .slice(0, 6);

                  return (
                    <article key={row.key} className={styles.cartRow}>
                      <div className={styles.cartRowMain}>
                        <div className={styles.cartRowInfo}>
                          {row.displayRecipe ? (
                            <Link
                              href={dishHref(row.displayRecipe)}
                              className={styles.cartThumb}
                            >
                              <DishImage
                                candidates={[row.displayRecipe.data.image]}
                                alt={row.displayRecipe.name}
                              />
                            </Link>
                          ) : (
                            <div className={styles.cartThumb}>
                              <DishImage
                                candidates={["/images/recipe-placeholder.svg"]}
                                alt="Món ăn"
                              />
                            </div>
                          )}

                          <div className={styles.cartRowCopy}>
                            <div className={styles.cartTitleRow}>
                              <h2 className={styles.cartItemTitle}>
                                {row.displayRecipe ? (
                                  <Link href={dishHref(row.displayRecipe)}>
                                    {row.displayRecipe.name}
                                  </Link>
                                ) : (
                                  "Món không còn trong thực đơn"
                                )}
                              </h2>
                              {row.confirmedOutOfStock && (
                                <span className={styles.outOfStockBadge}>
                                  Chưa đặt được ngày này
                                </span>
                              )}
                            </div>

                            {row.displayRecipe && (
                              <p className={styles.cartItemMeta}>
                                {row.kcal !== null ? `${row.kcal} kcal / phần · ` : ""}
                                {row.displayRecipe.data.minutes} phút
                                {" · Tuần "}{packWeekLabel(row.applyWeek)}
                              </p>
                            )}

                            {row.allergens.length > 0 && (
                              <div className={styles.allergenRow}>
                                <span className={styles.allergenLabel}>Dị ứng:</span>
                                {row.allergens.map(({ label, names }) => (
                                  <span key={label} className={styles.allergenChip}>
                                    {label} (từ {names.join(", ")})
                                  </span>
                                ))}
                              </div>
                            )}

                            <button
                              type="button"
                              className={`${styles.cartControl} ${styles.scheduleLineBtn}`}
                              aria-expanded={isEditingSlot}
                              aria-controls={isEditingSlot ? slotEditorId : undefined}
                              onClick={() => openSlotEditor(row)}
                            >
                              Dự kiến nấu · <strong>{dateLabel(row.cookDay)}</strong> ·{" "}
                              <strong>{mealLabel(row.cookMeal)}</strong>
                            </button>

                            {hasDuplicateSlot && (
                              <p className={styles.duplicateSlotAlert} role="status">
                                Bạn đã chọn {slotCount} món cho{" "}
                                {mealLabel(row.cookMeal).toLowerCase()}{" "}
                                {dateLabel(row.cookDay)}.
                              </p>
                            )}

                            {row.confirmedOutOfStock && (
                              <p className={styles.outOfStockAlert} role="alert">
                                {row.stockNote ||
                                  `Món này chưa đặt được ngày ${dateLabel(row.cookDay)}. Chọn ngày nhận khác hoặc đổi món để tiếp tục.`}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className={styles.cartRowRight}>
                          <div className={styles.cartPriceBlock}>
                            <span className={styles.cartLinePrice}>
                              {currency(row.linePrice)}
                            </span>
                            {row.item.quantity > 1 && row.unitPrice > 0 && (
                              <span className={styles.cartUnitPrice}>
                                {row.pairPrice === 2 * row.unitPrice
                                  ? `${currency(row.unitPrice)} / phần`
                                  : `${currency(row.pairPrice)} / 2 phần`}
                              </span>
                            )}
                          </div>

                          <div
                            className={styles.portionStepper}
                            aria-label={`Số phần ${row.displayRecipe?.name ?? "món"}`}
                          >
                            <button
                              type="button"
                              aria-label={`Giảm số phần ${row.displayRecipe?.name ?? "món"}`}
                              onClick={() =>
                                updateDishItem(row.key, {
                                  quantity: row.item.quantity - 1,
                                })
                              }
                            >
                              −
                            </button>
                            <output aria-live="polite">
                              {row.item.quantity} phần
                            </output>
                            <button
                              type="button"
                              aria-label={`Tăng số phần ${row.displayRecipe?.name ?? "món"}`}
                              disabled={row.item.quantity >= 20}
                              onClick={() =>
                                updateDishItem(row.key, {
                                  quantity: row.item.quantity + 1,
                                })
                              }
                            >
                              +
                            </button>
                          </div>

                          <div className={styles.cartRowActions}>
                            <button
                              type="button"
                              className={styles.cartControl}
                              aria-expanded={isEditingSlot}
                              aria-controls={isEditingSlot ? slotEditorId : undefined}
                              onClick={() => openSlotEditor(row)}
                            >
                              Đổi lịch nấu
                            </button>
                            <button
                              type="button"
                              className={styles.cartControl}
                              aria-expanded={isSwapping}
                              aria-controls={isSwapping ? swapPanelId : undefined}
                              onClick={() => {
                                setEditingSlotKey(null);
                                setSwappingKey(isSwapping ? null : row.key);
                              }}
                            >
                              {isSwapping ? "Đóng đổi món" : "Đổi món"}
                            </button>
                            <button
                              type="button"
                              className={`${styles.cartControl} ${styles.cartControlDanger}`}
                              onClick={() => removeDishItem(row.key)}
                            >
                              Xóa
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* 5b: KHUNG ĐỔI LỊCH NẤU INLINE */}
                      {isEditingSlot && (
                        <div className={styles.slotEditorBox} id={slotEditorId}>
                          <fieldset className={styles.slotEditorField}>
                            <legend>Ngày nấu</legend>
                            <div className={styles.dateChoices}>
                              {Array.from({ length: 7 }, (_, i) => addDays(row.applyWeek, i))
                                .filter((day) => day >= catalogDay).map((day) => (
                                <label key={day} className={styles.slotChoice}>
                                  <input
                                    type="radio"
                                    name={`${slotEditorId}-day`}
                                    checked={draftCookDay === day}
                                    onChange={() => setDraftCookDay(day)}
                                  />
                                  <span>{dateLabel(day)}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                          <fieldset className={styles.slotEditorField}>
                            <legend>Bữa</legend>
                            <div className={styles.mealChoices}>
                              {(["LUNCH", "DINNER"] as const).map((meal) => (
                                <label key={meal} className={styles.slotChoice}>
                                  <input
                                    type="radio"
                                    name={`${slotEditorId}-meal`}
                                    checked={draftCookMeal === meal}
                                    onChange={() => setDraftCookMeal(meal)}
                                  />
                                  <span>{mealLabel(meal)}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                          <div className={styles.slotEditorActions}>
                            <button
                              type="button"
                              className={`${styles.cartControl} ${styles.cartControlPrimary}`}
                              onClick={() => saveSlotEditor(row)}
                            >
                              Lưu
                            </button>
                            <button
                              type="button"
                              className={styles.cartControl}
                              onClick={() => setEditingSlotKey(null)}
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      )}

                      {/* 5c: KHUNG ĐỔI MÓN TRONG GIỎ */}
                      {isSwapping && (
                        <div className={styles.swapPanel} id={swapPanelId}>
                          <div className={styles.swapPanelHead}>
                            <span>
                              Đổi món trong thực đơn tuần ({row.item.quantity} phần ·{" "}
                              {dateLabel(row.cookDay)})
                            </span>
                            <button
                              type="button"
                              className={styles.cartControl}
                              onClick={() => setSwappingKey(null)}
                            >
                              Đóng
                            </button>
                          </div>
                          {!swapCandidates.length ? (
                            <p className={styles.swapEmpty}>
                              Hiện chưa có thêm món mở bán nào khác trong tuần để
                              đổi.
                            </p>
                          ) : (
                            <div className={styles.swapGrid}>
                              {swapCandidates.map((cand) => {
                                const candTotal = portionSelectionPrice(
                                  recipePrice(cand, 1), recipePrice(cand, 2), row.item.quantity,
                                );
                                const candAllergens = formatAllergenSources(
                                  recipeAllergenSources(cand, ingredients),
                                );
                                return (
                                  <div key={cand.id} className={styles.swapCard}>
                                    <div className={styles.swapCardTop}>
                                      <DishImage
                                        candidates={[cand.data.image]}
                                        alt={cand.name}
                                        className={styles.swapCardImg}
                                      />
                                      <div className={styles.swapCardInfo}>
                                        <p className={styles.swapCardName}>
                                          {cand.name}
                                        </p>
                                        <p className={styles.swapCardPrice}>
                                          {currency(candTotal)}
                                        </p>
                                      </div>
                                    </div>
                                    <p className={styles.swapCardMeta}>
                                      {cand.data.minutes} phút
                                      {candAllergens
                                        ? ` · Dị ứng: ${candAllergens}`
                                        : ""}
                                    </p>
                                    <button
                                      type="button"
                                      className={`${styles.cartControl} ${styles.cartControlPrimary}`}
                                      onClick={() => {
                                        updateDishItem(row.key, {
                                          recipeId: cand.id,
                                          cookDay: row.cookDay,
                                          cookMeal: row.cookMeal,
                                          quantity: row.item.quantity,
                                        });
                                        setSwappingKey(null);
                                      }}
                                    >
                                      Xác nhận đổi
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}

            {/* GÓI ĂN THEO TUẦN (GIỮ TƯƠNG THÍCH NẾU KHÁCH ĐÃ THÊM TỪ /weekly-packs) */}
            {packRows.length > 0 && (
              <div className={styles.cartGroup}>
                <h2 className={styles.cartGroupHeading}>Gói ăn theo tuần</h2>
                <ul className={styles.cartRows}>
                  {packRows.map(
                    ({ wp, pack, expiredIndices, revisionChanged, subtotal }) => (
                      <li key={wp.id} className={styles.cartPackItem}>
                        {pack ? (
                          <>
                            <Link
                              href={`/weekly-packs/${pack.id}`}
                              className={styles.cartImage}
                            >
                              <DishImage
                                candidates={[
                                  pack.packageImages?.[0] ??
                                    pack.images[0] ??
                                    "/images/recipe-placeholder.svg",
                                ]}
                                alt={pack.name}
                              />
                            </Link>
                            <div className={styles.cartCopy}>
                              <span className={styles.originTag}>
                                Gói ăn theo tuần · Tuần {packWeekLabel(pack.week_start)}
                              </span>
                              <Link href={`/weekly-packs/${pack.id}`}>
                                <h3>{pack.name}</h3>
                              </Link>
                              <p>
                                {wp.dayIndices.length} ngày (
                                {wp.dayIndices.length * 2} bữa trưa &amp; tối) ·{" "}
                                {wp.servings} người
                              </p>
                              {expiredIndices.length > 0 && (
                                <div className={styles.inlineWarning} role="alert">
                                  <p>
                                    Ngày đã qua hoặc hết giờ đặt:{" "}
                                    {expiredIndices
                                      .map((i) =>
                                        dateLabel(addDays(pack.week_start, i)),
                                      )
                                      .join(", ")}
                                    .
                                  </p>
                                  <button
                                    type="button"
                                    className={styles.cartControl}
                                    onClick={() => {
                                      const valid = wp.dayIndices.filter(
                                        (i) => !expiredIndices.includes(i),
                                      );
                                      if (!valid.length) removeWeeklyPack(wp.id);
                                      else
                                        updateWeeklyPack(wp.id, {
                                          dayIndices: valid,
                                        });
                                    }}
                                  >
                                    Bỏ các ngày hết hạn
                                  </button>
                                </div>
                              )}
                              {revisionChanged && (
                                <div className={styles.inlineWarning} role="alert">
                                  <p>
                                    Bếp vừa cập nhật món hoặc giá của gói “
                                    {pack.name}”.
                                  </p>
                                  <button
                                    type="button"
                                    className="text-button"
                                    onClick={() =>
                                      updateWeeklyPack(wp.id, {
                                        revision: pack.revision,
                                        packName: pack.name,
                                      })
                                    }
                                  >
                                    Cập nhật theo thực đơn mới
                                  </button>
                                </div>
                              )}
                            </div>
                            <div className={styles.cartSideAction}>
                              <strong className={styles.packPriceValue}>
                                {currency(subtotal)}
                              </strong>
                              <div className={styles.quantityWrap}>
                                <button
                                  type="button"
                                  className={styles.qtyBtn}
                                  aria-label={`Giảm số lượng gói ${pack.name}`}
                                  onClick={() =>
                                    updateWeeklyPack(wp.id, {
                                      quantity: (wp.quantity ?? 1) - 1,
                                    })
                                  }
                                >
                                  −
                                </button>
                                <output aria-live="polite">
                                  {wp.quantity ?? 1} gói
                                </output>
                                <button
                                  type="button"
                                  className={styles.qtyBtn}
                                  aria-label={`Tăng số lượng gói ${pack.name}`}
                                  disabled={(wp.quantity ?? 1) >= 20}
                                  onClick={() =>
                                    updateWeeklyPack(wp.id, {
                                      quantity: (wp.quantity ?? 1) + 1,
                                    })
                                  }
                                >
                                  +
                                </button>
                              </div>
                              <button
                                type="button"
                                className={`${styles.cartControl} ${styles.cartControlDanger}`}
                                onClick={() => removeWeeklyPack(wp.id)}
                              >
                                Xóa
                              </button>
                            </div>
                          </>
                        ) : (
                          <div className={styles.cartCopy}>
                            <h3>
                              {wp.packName ?? "Gói ăn"} không còn mở bán trong
                              tuần hiện tại
                            </h3>
                            <button
                              type="button"
                              className={`${styles.cartControl} ${styles.cartControlDanger}`}
                              onClick={() => removeWeeklyPack(wp.id)}
                            >
                              Xóa
                            </button>
                          </div>
                        )}
                      </li>
                    ),
                  )}
                </ul>
              </div>
            )}
          </div>

          {/* CỘT PHẢI: TÓM TẮT ĐƠN HÀNG */}
          <aside className={styles.summaryAside} aria-label="Tóm tắt đơn hàng">
            <h2 className={styles.summaryHeading}>Tóm tắt đơn hàng</h2>

            <div className={styles.summaryGroup}>
              <div className={styles.summaryRow}>
                <span>Tổng số phần ăn</span>
                <strong>{totalPortions} phần</strong>
              </div>
              {hasAnyKcal && (
                <div className={styles.summaryRow}>
                  <span>
                    {kcalComplete
                      ? "Tổng kcal các phần đã chọn"
                      : `Tổng kcal (${rowsWithKcal.length}/${dishRows.length} món có dữ liệu)`}
                  </span>
                  <strong>{totalKcal.toLocaleString("vi-VN")} kcal</strong>
                </div>
              )}
            </div>

            <div className={styles.summaryGroup}>
              <div className={styles.summaryRow}>
                <span>Tiền món</span>
                <strong>{currency(grossSubtotal)}</strong>
              </div>
              {bundle.bundleDiscount > 0 && (
                <div className={`${styles.summaryRow} ${styles.summaryDiscount}`}>
                  <span>{bundle.label}</span>
                  <span>-{currency(bundle.bundleDiscount)}</span>
                </div>
              )}
              {promoDiscount > 0 && (
                <div className={`${styles.summaryRow} ${styles.summaryDiscount}`}>
                  <span>Mã ưu đãi ({promoEval.code})</span>
                  <span>-{currency(promoDiscount)}</span>
                </div>
              )}
              <div className={styles.summaryRow}>
                <span>Phí vận chuyển</span>
                <span className={styles.summaryMuted}>
                  Tính ở bước thanh toán
                </span>
              </div>
            </div>

            <div className={styles.summaryTotalRow}>
              <span>Tạm tính</span>
              <strong>{currency(totalAfterDiscount)}</strong>
            </div>

            <div className={styles.summaryPromoBox}>
              <label htmlFor="cart-promo-input">Mã ưu đãi</label>
              <div className={styles.summaryPromoRow}>
                <input
                  id="cart-promo-input"
                  type="text"
                  placeholder="Nhập mã ưu đãi"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => applyPromo(promoInput)}
                >
                  Áp dụng
                </button>
              </div>
              {promoMessage && (
                <p
                  className={
                    promoEval.valid ? styles.promoSuccess : styles.promoError
                  }
                  role="status"
                >
                  {promoMessage}
                </p>
              )}
            </div>

            {hasIssues && (
              <div className={styles.checkoutBlocker} role="alert">
                Có món chưa có lịch nhận phù hợp hoặc cần cập nhật.
                {previewCheckout
                  ? " Bạn vẫn có thể mở bản xem thử thanh toán trên local."
                  : " Vui lòng đổi món hoặc xóa món đó trước khi tiếp tục."}
              </div>
            )}

            <button
              type="button"
              className={styles.checkoutBtn}
              disabled={busy || (hasIssues && !previewCheckout)}
              onClick={() => void checkout()}
            >
              {busy ? "Đang chuẩn bị…" : previewCheckout ? "Xem thử thanh toán" : "Tiếp tục thanh toán"}
            </button>

            <Link href="/meal-kits" className={styles.summaryBackLink}>
              Xem thực đơn
            </Link>
          </aside>
        </div>
      )}
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}
