"use client";
import Link from "next/link";
import { useSyncExternalStore, useState } from "react";
import type { Recipe } from "@/lib/types";
import { cartItemsSchema, dishHref, type CartItem } from "@/lib/shopping-cart";
import { recipePrice } from "@/lib/recipe-pricing";
import { currency, dateLabel } from "@/lib/domain";
import DishImage from "./DishImage";
import { api, errorText, Notice } from "./ui";
import styles from "./DishCommerce.module.css";
const key = "mealprep:dish-cart:v1";
const empty: CartItem[] = [];
let previousRaw: string | null | undefined,
  previousItems: CartItem[] = empty;
function snapshot() {
  try {
    const raw = localStorage.getItem(key);
    if (raw !== previousRaw) {
      previousRaw = raw;
      const parsed = cartItemsSchema.safeParse(raw ? JSON.parse(raw) : []);
      previousItems = parsed.success ? parsed.data : empty;
    }
    return previousItems;
  } catch {
    return empty;
  }
}
function subscribe(listener: () => void) {
  window.addEventListener("mealprep-cart", listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener("mealprep-cart", listener);
    window.removeEventListener("storage", listener);
  };
}
export function useShoppingCart() {
  const items = useSyncExternalStore(subscribe, snapshot, () => empty);
  function setQuantity(recipeId: string, quantity: number) {
    const current = snapshot();
    const next =
      quantity <= 0
        ? current.filter((item) => item.recipeId !== recipeId)
        : current.some((item) => item.recipeId === recipeId)
          ? current.map((item) =>
              item.recipeId === recipeId
                ? { ...item, quantity: Math.min(20, quantity) }
                : item,
            )
          : [...current, { recipeId, quantity: Math.min(20, quantity) }];
    if (next.length > 42)
      throw Error("Giỏ có tối đa 42 món. Xóa bớt món để thêm món khác.");
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event("mealprep-cart"));
  }
  return {
    items,
    setQuantity,
    count: items.reduce((sum, item) => sum + item.quantity, 0),
  };
}
export function removePurchasedCartItems(items: CartItem[]) {
  try {
    const remaining = snapshot()
      .map((item) => ({
        ...item,
        quantity:
          item.quantity -
          (items.find((purchased) => purchased.recipeId === item.recipeId)
            ?.quantity ?? 0),
      }))
      .filter((item) => item.quantity > 0);
    localStorage.setItem(key, JSON.stringify(remaining));
    window.dispatchEvent(new Event("mealprep-cart"));
  } catch {
    // Storage failure must not turn an already confirmed order into a failed checkout.
  }
}
export function CartCount() {
  const { count } = useShoppingCart();
  return count > 0 ? (
    <span className="ap-badge-num" aria-label={`${count} phần trong giỏ`}>
      {count}
    </span>
  ) : null;
}
export function DishQuantity({ recipe }: { recipe: Recipe }) {
  const { items, setQuantity } = useShoppingCart();
  const quantity =
    items.find((item) => item.recipeId === recipe.id)?.quantity ?? 0;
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
  if (recipe.data.menuState !== "OPEN")
    return <p className={styles.closed}>Chưa mở bán</p>;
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
export default function ShoppingCart({ recipes }: { recipes: Recipe[] }) {
  const { items, setQuantity } = useShoppingCart();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const rows = items.map((item) => ({
    ...item,
    recipe: recipes.find(
      (recipe) =>
        recipe.id === item.recipeId && recipe.data.menuState === "OPEN",
    ),
  }));
  const total = rows.reduce(
    (sum, row) =>
      sum +
      (row.recipe
        ? Math.floor(row.quantity / 2) * recipePrice(row.recipe, 2) +
          (row.quantity % 2) * recipePrice(row.recipe, 1)
        : 0),
    0,
  );
  async function checkout() {
    setBusy(true);
    setError("");
    try {
      const draft = await api("drafts/cart", { items });
      window.location.assign(`/checkout/${draft.id}`);
    } catch (error) {
      setError(errorText(error));
      setBusy(false);
    }
  }
  return (
    <section className={`ap-wrap ap-section ${styles.cart}`}>
      <h1 className="ap-title">Giỏ hàng của bạn</h1>
      {!rows.length ? (
        <div className={styles.empty}>
          <p>Bạn chưa chọn món nào.</p>
          <Link href="/meal-kits">Khám phá thực đơn →</Link>
        </div>
      ) : (
        <>
          <ul className={styles.cartRows}>
            {rows.map((row) => (
              <li key={row.recipeId}>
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
                      <Link href={dishHref(row.recipe)}>
                        <h2>{row.recipe.name}</h2>
                      </Link>
                      <p>
                        {dateLabel(row.recipe.data.menuSlot!.day)} ·{" "}
                        {row.recipe.data.menuSlot!.meal === "LUNCH"
                          ? "Trưa"
                          : "Tối"}
                      </p>
                      <strong>
                        {currency(
                          Math.floor(row.quantity / 2) *
                            recipePrice(row.recipe, 2) +
                            (row.quantity % 2) * recipePrice(row.recipe, 1),
                        )}
                      </strong>
                    </div>
                    <DishQuantity recipe={row.recipe} />
                  </>
                ) : (
                  <div className={styles.cartCopy}>
                    <h2>Món không còn trong thực đơn hiện tại</h2>
                    <p>Xóa món này để tiếp tục thanh toán.</p>
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          setQuantity(row.recipeId, 0);
                        } catch {
                          setError("Chưa xóa được món. Vui lòng thử lại.");
                        }
                      }}
                    >
                      Xóa khỏi giỏ
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className={styles.cartBottom}>
            <Link href="/meal-kits">← Chọn thêm món</Link>
            <div>
              <p>
                Tiền món <strong>{currency(total)}</strong>
              </p>
              <small>Phí giao được tính ở bước thanh toán.</small>
              <button
                type="button"
                disabled={busy || rows.some((row) => !row.recipe)}
                onClick={() => void checkout()}
              >
                {busy ? "Đang chuẩn bị…" : "Tiếp tục thanh toán"}
              </button>
            </div>
          </div>
        </>
      )}
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}
