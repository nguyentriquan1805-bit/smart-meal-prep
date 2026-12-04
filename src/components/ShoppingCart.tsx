"use client";
import Link from "next/link";
import { useSyncExternalStore, useState } from "react";
import type { CuratedPackage } from "@/lib/curation-types";
import {
  DEMO_CONFIG,
  DEMO_DELIVERY_WINDOWS,
  isWindowExpired,
  nextWeekdayOccurrence,
  resolveBookableSlot,
  type DeliveryWindowId,
  type SlotStateView,
} from "@/lib/delivery-config";
import type { Ingredient, Recipe } from "@/lib/types";
import type { ViewData } from "@/lib/view";
import {
  cartItemsSchema,
  dishHref,
  weeklyPackCartListSchema,
  type CartItem,
  type WeeklyPackCartItem,
} from "@/lib/shopping-cart";
import {
  buildCartDeliveryBatches,
  evaluateBundleProgress,
  evaluatePromoCode,
  type CartDeliveryBatchItem,
} from "@/lib/cart-promotions";
import { PACK_DAYS, packDateLabel } from "@/lib/weekly-packs";
import { recipePrice } from "@/lib/recipe-pricing";
import {
  addDays,
  currency,
  dateLabel,
  mealLabel,
  today,
} from "@/lib/domain";
import DishImage from "./DishImage";
import { api, Drawer, errorText, Notice } from "./ui";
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

  function setQuantity(recipeId: string, quantity: number) {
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
                quantity: Math.min(20, quantity),
                servings: 1 as const,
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
        "quantity" | "servings" | "cookDay" | "cookMeal" | "deliveryWindow" | "recipeId"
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
    input: Omit<WeeklyPackCartItem, "id"> & { id?: string },
  ) {
    const current = readSnapshot();
    const id = input.id ?? `${input.packId}:${input.weekStart}`;
    const sortedDays = [...new Set(input.dayIndices)].sort((a, b) => a - b);
    if (!sortedDays.length)
      throw Error("Chọn ít nhất một ngày ăn để thêm vào giỏ.");
    const entry: WeeklyPackCartItem = {
      id,
      packId: input.packId,
      packName: input.packName,
      weekStart: input.weekStart,
      dayIndices: sortedDays,
      servings: input.servings,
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
      Pick<WeeklyPackCartItem, "dayIndices" | "servings" | "revision" | "packName">
    >,
  ) {
    const current = readSnapshot();
    const nextPacks = current.weeklyPacks
      .map((wp) => {
        if (wp.id !== id) return wp;
        const dayIndices = patch.dayIndices
          ? [...new Set(patch.dayIndices)].sort((a, b) => a - b)
          : wp.dayIndices;
        return {
          ...wp,
          ...patch,
          dayIndices,
        };
      })
      .filter((wp) => wp.dayIndices.length > 0);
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
  function change(value: number) {
    try {
      setQuantity(recipe.id, value);
      setError("");
    } catch {
      setError(
        "Không lưu được lựa chọn. Cho phép lưu dữ liệu trình duyệt rồi thử lại.",
      );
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
    return (
      <p className={styles.closed}>
        {recipe.data.menuState === "PENDING_STOCK"
          ? "Chưa đủ nguyên liệu"
          : "Chưa mở bán"}
      </p>
    );
  return (
    <div className={styles.quantityWrap}>
      {quantity === 0 ? (
        <button
          type="button"
          className={styles.selectButton}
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
            disabled={quantity >= 20}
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

export default function ShoppingCart({
  recipes,
  menuRecipes = recipes,
  weeklyPackages = [],
  catalogDay = today(),
}: {
  recipes: Recipe[];
  menuRecipes?: Recipe[];
  ingredients?: Ingredient[];
  weeklyPackages?: CuratedPackage[];
  catalogDay?: string;
  cartStockMap?: NonNullable<ViewData["cartStockMap"]>;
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
  const [swappingKey, setSwappingKey] = useState<string | null>(null);

  const openRecipes = recipes.filter(
    (recipe) =>
      recipe.data.menuState === "OPEN" &&
      (DEMO_CONFIG.allowPastMenuItemsInDemo ||
        !recipe.data.menuSlot?.day ||
        recipe.data.menuSlot.day >= catalogDay),
  );

  const dayChoices = [
    ...new Set([
      ...Array.from({ length: 10 }, (_, i) => addDays(catalogDay, i)),
      ...openRecipes
        .map((r) =>
          r.data.menuSlot?.day
            ? DEMO_CONFIG.allowPastMenuItemsInDemo &&
              r.data.menuSlot.day < catalogDay
              ? nextWeekdayOccurrence(r.data.menuSlot.day)
              : r.data.menuSlot.day
            : undefined,
        )
        .filter((d): d is string => Boolean(d && d >= catalogDay)),
    ]),
  ].sort();

  const dishRows = items.map((item) => {
    const key = itemKeyOf(item);
    const live = openRecipes.find((recipe) => recipe.id === item.recipeId);
    const known = menuRecipes.find((r) => r.id === item.recipeId);
    const servings = (item.servings ?? 1) as 1 | 2;
    const rawMeal = item.cookMeal ?? live?.data.menuSlot?.meal ?? "DINNER";
    const menuSlotDay = live?.data.menuSlot?.day;
    const baseCookDay =
      menuSlotDay &&
      menuSlotDay < catalogDay &&
      DEMO_CONFIG.allowPastMenuItemsInDemo
        ? nextWeekdayOccurrence(menuSlotDay)
        : (menuSlotDay ?? catalogDay);
    const requestedDay =
      item.cookDay && item.cookDay >= catalogDay ? item.cookDay : baseCookDay;
    const resolvedSlot = resolveBookableSlot(
      requestedDay,
      rawMeal,
      item.deliveryWindow,
    );
    const cookDay = resolvedSlot.day;
    const deliveryWindow = resolvedSlot.deliveryWindow;
    const cookMeal: "LUNCH" | "DINNER" =
      resolvedSlot.shift === "LUNCH" ? "LUNCH" : "DINNER";
    const computedMeal =
      live
        ? {
            kcal: Math.round((live.data.baseKcal ?? 550)),
            totalWeight: 400,
          }
        : null;
    const allergens: string[] = [];
    const unitPrice = live ? recipePrice(live, servings) : 0;
    const linePrice =
      live && item.servings === undefined
        ? Math.floor(item.quantity / 2) * recipePrice(live, 2) +
          (item.quantity % 2) * recipePrice(live, 1)
        : unitPrice * item.quantity;
    return {
      key,
      item,
      recipe: live,
      known,
      servings,
      cookDay,
      cookMeal,
      deliveryWindow,
      kcal: computedMeal?.kcal ?? 550,
      totalWeight: computedMeal?.totalWeight ?? 400,
      allergens,
      unitPrice,
      linePrice,
    };
  });

  const packRows = weeklyPacks.map((wp) => {
    const pack = weeklyPackages.find(
      (p) => p.id === wp.packId && p.week_start === wp.weekStart,
    );
    const expiredIndices = DEMO_CONFIG.allowPastMenuItemsInDemo
      ? []
      : wp.dayIndices.filter(
          (idx) => addDays(wp.weekStart, idx) < catalogDay,
        );
    const revisionChanged = !!pack && pack.revision !== wp.revision;
    const subtotal = pack
      ? packPriceForSelection(pack, wp.dayIndices, wp.servings)
      : 0;
    return {
      wp,
      pack,
      expiredIndices,
      revisionChanged,
      subtotal,
    };
  });

  // Đếm món trùng buổi ăn (ngày + buổi Trưa/Tối) trên toàn bộ giỏ hàng
  const slotCollisionCounts = new Map<string, number>();
  for (const row of dishRows) {
    if (!row.recipe) continue;
    const slotKey = `${row.cookDay}|${row.cookMeal}`;
    slotCollisionCounts.set(slotKey, (slotCollisionCounts.get(slotKey) ?? 0) + 1);
  }
  for (const pr of packRows) {
    if (!pr.pack) continue;
    for (const dayIdx of pr.wp.dayIndices) {
      const iso = addDays(pr.pack.week_start, dayIdx);
      const effectiveIso = DEMO_CONFIG.allowPastMenuItemsInDemo
        ? nextWeekdayOccurrence(iso)
        : iso;
      if (effectiveIso < catalogDay) continue;
      for (const m of ["LUNCH", "DINNER"] as const) {
        const slotKey = `${effectiveIso}|${m}`;
        slotCollisionCounts.set(
          slotKey,
          (slotCollisionCounts.get(slotKey) ?? 0) + 1,
        );
      }
    }
  }
  const collisions = [...slotCollisionCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([slotKey, count]) => {
      const [day, meal] = slotKey.split("|");
      return {
        slotKey,
        count,
        label: `${mealLabel(meal)} ${dateLabel(day)}`,
      };
    });

  const batchInputs: CartDeliveryBatchItem[] = [];
  for (const row of dishRows) {
    if (!row.recipe) continue;
    batchInputs.push({
      id: row.key,
      name: row.recipe.name,
      cookDay: row.cookDay,
      cookMeal: row.cookMeal,
      deliveryWindow: row.deliveryWindow,
      servings: row.servings,
      quantity: row.item.quantity,
      origin: "Món lẻ",
      hasFreshIngredients: true,
    });
  }
  for (const pr of packRows) {
    if (!pr.pack) continue;
    for (const dayIdx of pr.wp.dayIndices) {
      const iso = addDays(pr.pack.week_start, dayIdx);
      const effectiveIso = DEMO_CONFIG.allowPastMenuItemsInDemo
        ? nextWeekdayOccurrence(iso)
        : iso;
      if (effectiveIso < catalogDay) continue;
      for (const mealType of ["LUNCH", "DINNER"] as const) {
        const ref = pr.pack.entries.find(
          (e) => e.dayIndex === dayIdx && e.meal === mealType,
        );
        const rec = pr.pack.recipes.find((r) => r.id === ref?.recipeId);
        batchInputs.push({
          id: `${pr.wp.id}-${effectiveIso}-${mealType}`,
          name: rec?.name ?? "Món trong gói",
          cookDay: effectiveIso,
          cookMeal: mealType,
          servings: pr.wp.servings,
          quantity: 1,
          origin: pr.pack.name,
          hasFreshIngredients: true,
        });
      }
    }
  }
  const deliveryBatches = buildCartDeliveryBatches(batchInputs);

  const dishSubtotal = dishRows.reduce((sum, row) => sum + row.linePrice, 0);
  const packSubtotal = packRows.reduce((sum, row) => sum + row.subtotal, 0);
  const grossSubtotal = dishSubtotal + packSubtotal;

  const individualMealUnits = dishRows.reduce(
    (sum, r) => sum + (r.recipe ? r.item.quantity : 0),
    0,
  );
  const weeklyPackMealUnits = packRows.reduce(
    (sum, pr) => sum + (pr.pack ? pr.wp.dayIndices.length * 2 : 0),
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
  // Trên giỏ hàng chưa có địa chỉ nên chưa tính phí ship vào tổng tiền món
  const promoDiscount =
    promoEval.valid && promoEval.code !== "FREESHIP15" ? promoEval.discount : 0;
  const totalAfterDiscount = Math.max(
    0,
    grossSubtotal - bundle.bundleDiscount - promoDiscount,
  );

  const hasIssues =
    dishRows.some((row) => !row.recipe) ||
    packRows.some(
      (row) => !row.pack || row.expiredIndices.length > 0 || row.revisionChanged,
    );
  const isEmpty = !dishRows.length && !packRows.length;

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
    setBusy(true);
    setError("");
    try {
      const payloadItems = items.map((item) => ({
        ...item,
        id: itemKeyOf(item),
        servings: (item.servings ?? 1) as 1 | 2,
      }));
      const draft = await api("drafts/cart", {
        items: payloadItems,
        weeklyPacks,
        ...(promoEval.valid ? { promoCode: promoEval.code } : {}),
      });
      window.location.assign(`/checkout/${draft.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const swappingRow = swappingKey
    ? dishRows.find((r) => r.key === swappingKey) ?? null
    : null;
  const swapCandidates = swappingRow
    ? openRecipes
        .filter((r) => r.id !== swappingRow.recipe?.id)
        .sort((a, b) => {
          const aMeal = a.data.menuSlot?.meal === swappingRow.cookMeal ? 0 : 1;
          const bMeal = b.data.menuSlot?.meal === swappingRow.cookMeal ? 0 : 1;
          return aMeal - bMeal;
        })
    : [];

  return (
    <section className={`ap-wrap ap-section ${styles.cart}`}>
      <h1 className="ap-title">Giỏ hàng của bạn</h1>
      {isEmpty ? (
        <div className={styles.empty}>
          <p>Bạn chưa chọn món hoặc gói ăn nào.</p>
          <div className={styles.emptyActions}>
            <Link href="/weekly-packs" className="btn">
              Xem gói ăn theo tuần
            </Link>
            <Link href="/meal-kits" className="btn secondary">
              Chọn món lẻ trên thực đơn
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* 1. THANH TRẠNG THÁI GÓI TUẦN (BUNDLE TRACKER) */}
          <div className={styles.bundleBanner} aria-live="polite">
            <div className={styles.bundleHead}>
              <span className={styles.bundleTierBadge}>{bundle.label}</span>
              <span className={styles.bundleCount}>
                {bundle.totalMealUnits} bữa trong giỏ
              </span>
            </div>
            <p className={styles.bundleMessage}>{bundle.message}</p>
            <div
              className={styles.bundleTrack}
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={5}
              aria-valuenow={Math.min(5, bundle.totalMealUnits)}
              aria-label="Tiến độ ưu đãi gói tuần"
            >
              <span
                className={styles.bundleFill}
                style={{ width: `${bundle.progressPercent}%` }}
              />
            </div>
            <div className={styles.bundleMilestones}>
              <span>Mua lẻ (1–2 bữa)</span>
              <span>Gói 3 bữa (-5%)</span>
              <span>Gói 5+ bữa (-10%)</span>
            </div>
          </div>

          {collisions.length > 0 && (
            <div className={styles.collisionAlert} role="status">
              <strong>Lưu ý trùng buổi nấu:</strong> Đang có{" "}
              {collisions
                .map((c) => `${c.count} món vào ${c.label}`)
                .join("; ")}
              . Bạn có thể bấm chỉnh ngày hoặc đổi Trưa / Tối ngay trên từng
              món nếu muốn phân bổ lại.
            </div>
          )}

          {/* 2. GÓI ĂN THEO TUẦN */}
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
                              Gói ăn theo tuần · Tuần{" "}
                              {packDateLabel(pack.week_start)} –{" "}
                              {packDateLabel(addDays(pack.week_start, 6))}
                            </span>
                            <Link href={`/weekly-packs/${pack.id}`}>
                              <h3>{pack.name}</h3>
                            </Link>
                            <p>
                              {wp.dayIndices.length} ngày (
                              {wp.dayIndices.length * 2} bữa trưa &amp; tối) ·{" "}
                              {wp.servings} người
                            </p>

                            <div className={styles.packInlineControls}>
                              <fieldset className={styles.inlineDayField}>
                                <legend>Chỉnh ngày giao ăn</legend>
                                <div className={styles.inlineDayGrid}>
                                  {PACK_DAYS.map((dayLabel, dayIdx) => {
                                    const iso = addDays(pack.week_start, dayIdx);
                                    const past =
                                      !DEMO_CONFIG.allowPastMenuItemsInDemo &&
                                      iso < catalogDay;
                                    const displayIso =
                                      DEMO_CONFIG.allowPastMenuItemsInDemo &&
                                      iso < catalogDay
                                        ? nextWeekdayOccurrence(iso)
                                        : iso;
                                    const checked = wp.dayIndices.includes(dayIdx);
                                    return (
                                      <label
                                        key={dayLabel}
                                        className={`${styles.inlineDayPill} ${checked ? styles.inlineDayChecked : ""} ${past ? styles.inlineDayPast : ""}`}
                                      >
                                        <input
                                          type="checkbox"
                                          disabled={past && !checked}
                                          checked={checked}
                                          onChange={() => {
                                            const nextDays = checked
                                              ? wp.dayIndices.filter(
                                                  (d) => d !== dayIdx,
                                                )
                                              : [...wp.dayIndices, dayIdx];
                                            if (!nextDays.length) return;
                                            updateWeeklyPack(wp.id, {
                                              dayIndices: nextDays,
                                            });
                                          }}
                                        />
                                        <span>
                                          {dayLabel} ({packDateLabel(displayIso)})
                                        </span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </fieldset>

                              <fieldset className={styles.inlineServingField}>
                                <legend>Số người</legend>
                                <div className={styles.inlineServingRow}>
                                  {([1, 2] as const).map((n) => (
                                    <button
                                      key={n}
                                      type="button"
                                      aria-pressed={wp.servings === n}
                                      className={`${styles.inlineServingBtn} ${wp.servings === n ? styles.inlineServingBtnActive : ""}`}
                                      onClick={() =>
                                        updateWeeklyPack(wp.id, { servings: n })
                                      }
                                    >
                                      {n} người
                                    </button>
                                  ))}
                                </div>
                              </fieldset>
                            </div>

                            <details className={styles.packMealsPreview}>
                              <summary>
                                Xem {wp.dayIndices.length * 2} bữa đã xếp trong gói
                              </summary>
                              <ul>
                                {wp.dayIndices.map((dayIdx) => {
                                  const iso = addDays(pack.week_start, dayIdx);
                                  const displayIso =
                                    DEMO_CONFIG.allowPastMenuItemsInDemo &&
                                    iso < catalogDay
                                      ? nextWeekdayOccurrence(iso)
                                      : iso;
                                  const lunchRef = pack.entries.find(
                                    (e) =>
                                      e.dayIndex === dayIdx && e.meal === "LUNCH",
                                  );
                                  const dinnerRef = pack.entries.find(
                                    (e) =>
                                      e.dayIndex === dayIdx && e.meal === "DINNER",
                                  );
                                  const lunchName =
                                    pack.recipes.find(
                                      (r) => r.id === lunchRef?.recipeId,
                                    )?.name ?? "Món trưa";
                                  const dinnerName =
                                    pack.recipes.find(
                                      (r) => r.id === dinnerRef?.recipeId,
                                    )?.name ?? "Món tối";
                                  return (
                                    <li key={dayIdx}>
                                      <strong>{dateLabel(displayIso)}</strong>: Trưa{" "}
                                      {lunchName} · Tối {dinnerName}
                                    </li>
                                  );
                                })}
                              </ul>
                            </details>

                            {expiredIndices.length > 0 && (
                              <div className={styles.inlineWarning} role="alert">
                                <p>
                                  Đã qua ngày phục vụ:{" "}
                                  {expiredIndices
                                    .map((i) =>
                                      dateLabel(addDays(pack.week_start, i)),
                                    )
                                    .join(", ")}
                                  .
                                </p>
                                <button
                                  type="button"
                                  className="text-button"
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
                                  {wp.dayIndices.length === expiredIndices.length
                                    ? "Xóa gói đã hết hạn"
                                    : "Bỏ các ngày đã qua"}
                                </button>
                              </div>
                            )}

                            {revisionChanged && (
                              <div className={styles.inlineWarning} role="alert">
                                <p>
                                  Bếp vừa cập nhật món hoặc giá của gói “
                                  {pack.name}”. Xác nhận dùng phiên bản mới để
                                  tiếp tục.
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
                            <button
                              type="button"
                              className="text-button"
                              onClick={() => removeWeeklyPack(wp.id)}
                            >
                              Xóa gói
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className={styles.cartCopy}>
                          <span className={styles.originTag}>Gói ăn theo tuần</span>
                          <h3>
                            {wp.packName ?? "Gói ăn"} không còn mở bán trong tuần
                            hiện tại
                          </h3>
                          <p>Xóa gói này khỏi giỏ để tiếp tục thanh toán.</p>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => removeWeeklyPack(wp.id)}
                          >
                            Xóa gói khỏi giỏ
                          </button>
                        </div>
                      )}
                    </li>
                  ),
                )}
              </ul>
            </div>
          )}

          {/* 3. MÓN LẺ TỪ THỰC ĐƠN (KIỂM SOÁT CHI TIẾT TỪNG MÓN) */}
          {dishRows.length > 0 && (
            <div className={styles.cartGroup}>
              <h2 className={styles.cartGroupHeading}>Món lẻ từ thực đơn</h2>
              <ul className={styles.cartRows}>
                {dishRows.map((row) => {
                  const slotCollision =
                    (slotCollisionCounts.get(`${row.cookDay}|${row.cookMeal}`) ??
                      0) > 1;

                  return (
                    <li key={row.key} className={styles.cartDishCard}>
                      {row.recipe ? (
                        <>
                          <Link
                            href={dishHref(row.recipe)}
                            className={styles.cartImage}
                          >
                            <DishImage
                              candidates={[row.recipe.data.image]}
                              alt={row.recipe.name}
                            />
                          </Link>
                          <div className={styles.cartCopy}>
                            <div className={styles.tagCluster}>
                              <span className={styles.originTag}>
                                Món lẻ thực đơn
                              </span>
                            </div>

                            <Link href={dishHref(row.recipe)}>
                              <h3>{row.recipe.name}</h3>
                            </Link>

                            {/* Kcal & Thời gian nấu */}
                            <p className={styles.dishMetaText}>
                              <strong>{row.kcal} kcal/phần</strong> ·{" "}
                              {row.recipe.data.minutes} phút nấu ·{" "}
                              {row.totalWeight} g/kit
                            </p>

                            {/* Chỉnh nhanh Khẩu phần (1/2 người) + Ngày & Thời gian giao */}
                            <div className={styles.itemControlGrid}>
                              <div className={styles.controlGroup}>
                                <span className={styles.controlLabel}>
                                  Khẩu phần
                                </span>
                                <div
                                  className={styles.inlineServingRow}
                                  role="group"
                                  aria-label={`Khẩu phần ${row.recipe.name}`}
                                >
                                  {([1, 2] as const).map((n) => (
                                    <button
                                      key={n}
                                      type="button"
                                      aria-pressed={row.servings === n}
                                      className={`${styles.inlineServingBtn} ${
                                        row.servings === n
                                          ? styles.inlineServingBtnActive
                                          : ""
                                      }`}
                                      onClick={() =>
                                        updateDishItem(row.key, { servings: n })
                                      }
                                    >
                                      {n} người
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className={styles.controlGroup}>
                                <label
                                  className={styles.controlLabel}
                                  htmlFor={`cook-day-${row.key}`}
                                >
                                  Ngày muốn giao
                                </label>
                                <select
                                  id={`cook-day-${row.key}`}
                                  className={styles.cookDaySelect}
                                  value={row.cookDay}
                                  onChange={(e) => {
                                    const nextDay = e.target.value;
                                    const nextSlot = resolveBookableSlot(
                                      nextDay,
                                      row.cookMeal,
                                      row.deliveryWindow,
                                    );
                                    updateDishItem(row.key, {
                                      cookDay: nextSlot.day,
                                      deliveryWindow: nextSlot.deliveryWindow,
                                      cookMeal:
                                        nextSlot.shift === "LUNCH"
                                          ? "LUNCH"
                                          : "DINNER",
                                    });
                                  }}
                                >
                                  {dayChoices.map((d) => {
                                    const anyOpen = DEMO_DELIVERY_WINDOWS.some(
                                      (w) => !isWindowExpired(d, w.id),
                                    );
                                    return (
                                      <option key={d} value={d} disabled={!anyOpen}>
                                        {dateLabel(d)}
                                        {!anyOpen ? " (Đã qua giờ chốt)" : ""}
                                      </option>
                                    );
                                  })}
                                </select>
                              </div>

                              <div className={styles.controlGroup}>
                                <label
                                  className={styles.controlLabel}
                                  htmlFor={`delivery-window-${row.key}`}
                                >
                                  Thời gian giao
                                </label>
                                <select
                                  id={`delivery-window-${row.key}`}
                                  className={styles.cookDaySelect}
                                  value={row.deliveryWindow}
                                  onChange={(e) => {
                                    const winId = e.target.value as DeliveryWindowId;
                                    const spec = DEMO_DELIVERY_WINDOWS.find(
                                      (w) => w.id === winId,
                                    );
                                    updateDishItem(row.key, {
                                      deliveryWindow: winId,
                                      cookMeal:
                                        spec?.shift === "LUNCH"
                                          ? "LUNCH"
                                          : "DINNER",
                                    });
                                  }}
                                >
                                  {DEMO_DELIVERY_WINDOWS.map((w) => {
                                    const expired = isWindowExpired(row.cookDay, w.id);
                                    return (
                                      <option key={w.id} value={w.id} disabled={expired}>
                                        {w.label} ({w.shift === "LUNCH" ? "Trưa" : "Tối"})
                                        {expired ? " · Hết hạn" : ""}
                                      </option>
                                    );
                                  })}
                                </select>
                              </div>
                            </div>

                            {slotCollision && (
                              <p className={styles.collisionHint} role="status">
                                Đang có từ 2 món giao cùng{" "}
                                <strong>
                                  {mealLabel(row.cookMeal)} {dateLabel(row.cookDay)}
                                </strong>
                                .
                              </p>
                            )}
                          </div>

                          <div className={styles.cartSideAction}>
                            <strong className={styles.packPriceValue}>
                              {currency(row.linePrice)}
                            </strong>
                            <div
                              className={styles.stepper}
                              aria-label={`Số lượng kit ${row.recipe.name}`}
                            >
                              <button
                                type="button"
                                aria-label={`Giảm số lượng kit ${row.recipe.name}`}
                                onClick={() =>
                                  updateDishItem(row.key, {
                                    quantity: row.item.quantity - 1,
                                    servings: row.servings,
                                  })
                                }
                              >
                                −
                              </button>
                              <output aria-live="polite">
                                {row.item.quantity} kit
                              </output>
                              <button
                                type="button"
                                aria-label={`Tăng số lượng kit ${row.recipe.name}`}
                                disabled={row.item.quantity >= 20}
                                onClick={() =>
                                  updateDishItem(row.key, {
                                    quantity: row.item.quantity + 1,
                                    servings: row.servings,
                                  })
                                }
                              >
                                +
                              </button>
                            </div>
                            <div className={styles.itemBtnRow}>
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => setSwappingKey(row.key)}
                              >
                                Đổi món
                              </button>
                              <button
                                type="button"
                                className="text-button"
                                onClick={() => removeDishItem(row.key)}
                              >
                                Xóa
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        <div className={styles.cartCopy}>
                          <span className={styles.originTag}>
                            Món lẻ thực đơn
                          </span>
                          <h3>
                            {row.known
                              ? `${row.known.name} (${row.known.data.menuSlot?.day ? dateLabel(row.known.data.menuSlot.day) : "lịch cũ"}) đã ngừng bán hoặc quá ngày`
                              : "Món không còn trong thực đơn hiện tại"}
                          </h3>
                          <p>Xóa món này khỏi giỏ để tiếp tục thanh toán.</p>
                          <button
                            type="button"
                            className="secondary"
                            onClick={() => removeDishItem(row.key)}
                          >
                            Xóa khỏi giỏ
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* 4. LỊCH GIAO HÀNG GỌN: NGÀY GIAO, THỜI GIAN GIAO & TÊN MÓN */}
          {deliveryBatches.length > 0 && (
            <section
              className={styles.deliveryBatchSection}
              aria-labelledby="cart-batches-heading"
            >
              <div className={styles.batchHeader}>
                <h2 id="cart-batches-heading">Lịch giao hàng</h2>
              </div>
              <div className={styles.batchGrid}>
                {deliveryBatches.map((batch) => (
                  <article key={batch.key} className={styles.batchCard}>
                    <div className={styles.batchCardHead}>
                      <strong>{dateLabel(batch.deliveryDay)}</strong>
                      <span>{batch.deliveryWindowLabel}</span>
                    </div>
                    <ul className={styles.batchMealList}>
                      {batch.items.map((bi) => (
                        <li key={bi.id}>
                          {bi.name}
                          {bi.quantity > 1 ? ` × ${bi.quantity}` : ""}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          )}

          {/* 5. MÃ GIẢM GIÁ & TỔNG TIỀN THANH TOÁN */}
          <div className={styles.cartBottom}>
            <div className={styles.cartLinks}>
              <Link href="/weekly-packs">← Chọn thêm gói tuần</Link>
              <Link href="/meal-kits">← Chọn thêm món lẻ</Link>

              <div className={styles.promoBox}>
                <label htmlFor="cart-promo-input" className={styles.controlLabel}>
                  Mã ưu đãi / Voucher
                </label>
                <div className={styles.promoInputRow}>
                  <input
                    id="cart-promo-input"
                    type="text"
                    placeholder="Nhập mã (VD: APOINT10)"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className={styles.promoApplyBtn}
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
            </div>

            <div className={styles.cartCheckoutBox}>
              <p>
                <span>Tiền món</span>
                <strong>{currency(grossSubtotal)}</strong>
              </p>
              {bundle.bundleDiscount > 0 && (
                <p className={styles.discountRow}>
                  <span>{bundle.label}</span>
                  <span>-{currency(bundle.bundleDiscount)}</span>
                </p>
              )}
              {promoDiscount > 0 && (
                <p className={styles.discountRow}>
                  <span>Mã {promoEval.code}</span>
                  <span>-{currency(promoDiscount)}</span>
                </p>
              )}
              <p>
                <span>Phí vận chuyển</span>
                <span className="small">Chưa tính</span>
              </p>
              <p>
                <span>
                  Tạm tính món
                  {bundle.bundleDiscount + promoDiscount > 0 ? " sau ưu đãi" : ""}
                </span>
                <strong>{currency(totalAfterDiscount)}</strong>
              </p>
              <button
                type="button"
                disabled={busy || hasIssues}
                onClick={() => void checkout()}
              >
                {busy ? "Đang chuẩn bị…" : "Tiếp tục thanh toán"}
              </button>
            </div>
          </div>
        </>
      )}
      {error && <Notice error>{error}</Notice>}

      {/* DRAWER ĐỔI MÓN TRỰC TIẾP TRONG GIỎ */}
      {swappingRow && (
        <Drawer
          title={`Đổi món thay cho "${swappingRow.recipe?.name ?? swappingRow.known?.name}"`}
          className="ap-sheet-drawer"
          onClose={() => setSwappingKey(null)}
        >
          {!swapCandidates.length ? (
            <Notice>
              Hiện chưa có thêm món mở bán nào khác trong tuần để đổi.
            </Notice>
          ) : (
            <ul className={styles.swapList}>
              {swapCandidates.map((cand) => {
                const candPrice = recipePrice(cand, swappingRow.servings);
                const delta = candPrice - swappingRow.unitPrice;
                return (
                  <li key={cand.id} className={styles.swapRow}>
                    <div>
                      <strong>{cand.name}</strong>
                      <p className="small">
                        {cand.data.minutes} phút ·{" "}
                        {currency(candPrice)}/{swappingRow.servings} người (
                        {delta > 0 ? `+${currency(delta)}` : delta < 0 ? currency(delta) : "bằng giá"}
                        )
                      </p>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        updateDishItem(swappingRow.key, { recipeId: cand.id });
                        setSwappingKey(null);
                      }}
                    >
                      Chọn món này
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Drawer>
      )}
    </section>
  );
}
