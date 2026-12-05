"use client";
import Link from "next/link";
import type { Ingredient, Recipe, Session } from "@/lib/types";
import { calculateMeal, currency } from "@/lib/domain";
import { dishProductId, dishHref } from "@/lib/shopping-cart";
import DishImage from "./DishImage";
import { DishQuantity } from "./ShoppingCart";
import ProductReviews from "./ProductReviews";
import styles from "./DishCommerce.module.css";
export default function DishDetail({
  recipe,
  ingredients,
  user,
}: {
  recipe: Recipe;
  ingredients: Ingredient[];
  user: Session["user"];
}) {
  const slot = recipe.data.menuSlot!;
  const meal = calculateMeal(recipe, ingredients, 1, slot);
  const allergens = [...new Set(meal.parts.flatMap((part) => part.allergens))];
  return (
    <section className={`ap-wrap ap-section ${styles.dishDetail}`}>
      <Link href="/meal-kits" className={styles.back}>
        ← Thực đơn của bếp
      </Link>
      <div className={styles.dishTop}>
        <div className={styles.dishImage}>
          <DishImage candidates={[recipe.data.image]} alt={recipe.name} />
        </div>
        <div className={styles.dishInfo}>
          <h1 className="ap-title">{recipe.name}</h1>
          <p>{recipe.data.description}</p>
          <p className={styles.dishSchedule}>
            {slot.meal === "LUNCH" ? "Bữa trưa" : "Bữa tối"} · Phục vụ cả tuần
          </p>
          <dl className={styles.dishFacts}>
            <div>
              <dt>Năng lượng</dt>
              <dd>{meal.kcal} kcal / phần</dd>
            </div>
            <div>
              <dt>Thời gian nấu</dt>
              <dd>{recipe.data.minutes} phút</dd>
            </div>
          </dl>
          <strong className={styles.dishPrice}>
            {currency(recipe.data.price)} <small>/ phần</small>
          </strong>
          {recipe.data.price2 && <p>2 phần: {currency(recipe.data.price2)}</p>}
          <DishQuantity recipe={recipe} />
          <Link href="/cart" className={styles.cartLink}>
            Xem giỏ hàng →
          </Link>
        </div>
      </div>
      <div className={styles.recipeDetails}>
        <section>
          <h2>Trong phần ăn có gì?</h2>
          <dl className={styles.ingredientList}>
            {meal.parts.map((part) => (
              <div key={part.id}>
                <dt>{part.name}</dt>
                <dd>
                  {part.displayQuantity ?? (part.quantity > 0 ? Math.max(1, Math.round(part.quantity)) : 0)}{" "}
                  {part.displayUnit ?? part.unit}
                </dd>
              </div>
            ))}
            {(meal.seasonings ?? []).map((part, index) => (
              <div key={`seasoning-${index}`}>
                <dt>{part.name}</dt>
                <dd>
                  {part.quantity > 0 ? Math.max(1, Math.round(part.quantity)) : 0}{" "}
                  {part.unit}
                </dd>
              </div>
            ))}
          </dl>
          {allergens.length > 0 && (
            <p>
              <strong>Thông tin dị ứng:</strong> {allergens.join(", ")}
            </p>
          )}
        </section>
        <section>
          <h2>Cách nấu món này</h2>
          {meal.steps.length ? (
            <ol className={styles.steps}>
              {meal.steps.map((step, index) => (
                <li key={index}>{step}</li>
              ))}
            </ol>
          ) : (
            <p>Bếp đang cập nhật hướng dẫn nấu.</p>
          )}
          {meal.tools.length > 0 && (
            <p>
              <strong>Dụng cụ:</strong> {meal.tools.join(", ")}
            </p>
          )}
        </section>
      </div>
      <ProductReviews
        target={{ type: "DISH", productId: dishProductId(recipe) }}
        user={user}
        returnTo={dishHref(recipe)}
      />
    </section>
  );
}
