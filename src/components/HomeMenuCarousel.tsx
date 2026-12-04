"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Ingredient, Meal, Recipe } from "@/lib/types";
import { DEMO_CONFIG } from "@/lib/delivery-config";
import {
  addDays,
  calculateMeal,
  currency,
  weekStart,
} from "@/lib/domain";
import DishImage from "./DishImage";
import ScrollReveal from "./ScrollReveal";
import { DishQuantity } from "./ShoppingCart";
import { dishHref } from "@/lib/shopping-cart";
import commerceStyles from "./DishCommerce.module.css";

export default function HomeMenuCarousel({
  recipes,
  ingredients,
  catalogDay,
}: {
  recipes: Recipe[];
  ingredients: Ingredient[];
  catalogDay?: string;
}) {
  const trackRef = useRef<HTMLUListElement>(null);
  const [scrollState, setScrollState] = useState({ back: false, next: false });
  const start = catalogDay ? weekStart(catalogDay) : undefined;
  const end = start ? addDays(start, 6) : undefined;
  const available = recipes.filter((recipe) => {
    const day = recipe.data.menuSlot?.day;
    return (
      ["APPROVED", "SELLING"].includes(recipe.status) &&
      ["OPEN", "PREVIEW"].includes(recipe.data.menuState ?? "") &&
      !!day &&
      (!start || day >= start) &&
      (!end || day <= end)
    );
  });
  const featured = available
    .filter(
      (recipe, index, all) =>
        all.findIndex(
          (other) =>
            other.data.menuSlot?.day === recipe.data.menuSlot?.day &&
            other.data.menuSlot?.meal === recipe.data.menuSlot?.meal,
        ) === index,
    )
    .slice(0, 8)
    .map((recipe) => {
      let meal: Meal | null = null;
      try {
        meal = calculateMeal(recipe, ingredients, 1, recipe.data.menuSlot!);
      } catch {
        /* Incomplete nutrition is not displayed as a calculated value. */
      }
      return { recipe, meal };
    });

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const update = () =>
      setScrollState({
        back: track.scrollLeft > 1,
        next: track.scrollLeft + track.clientWidth < track.scrollWidth - 1,
      });
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, [recipes]);

  function move(direction: number) {
    const track = trackRef.current;
    if (!track) return;
    const width = track.firstElementChild?.getBoundingClientRect().width ?? 280;
    track.scrollBy({
      left: direction * (width + 24),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }

  return (
    <section
      className="ap-wrap ap-section ap-home-menu"
      aria-labelledby="home-menu-title"
    >
      <ScrollReveal className="ap-home-menu-heading">
        <div>
          <h2 id="home-menu-title" className="ap-headline-lg">
            Tuần này, mình nấu món gì nhỉ?
          </h2>
          <p className="ap-body-md">
            {available.length > 0
              ? `${available.length} món cho bữa trưa và tối — khám phá món hợp khẩu vị của bạn.`
              : "Món của tuần sẽ xuất hiện tại đây khi bếp duyệt danh sách tuần."}
          </p>
        </div>
        {featured.length > 0 && (
          <div className="ap-home-menu-controls">
            {([-1, 1] as const).map((direction) => (
              <button
                type="button"
                key={direction}
                onClick={() => move(direction)}
                disabled={direction < 0 ? !scrollState.back : !scrollState.next}
                aria-label={
                  direction < 0 ? "Xem món trước" : "Xem món tiếp theo"
                }
                aria-controls="home-menu-track"
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d={
                      direction < 0
                        ? "M19 12H5m6-6-6 6 6 6"
                        : "M5 12h14m-6-6 6 6-6 6"
                    }
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            ))}
          </div>
        )}
      </ScrollReveal>
      {featured.length > 0 && (
        <ul
          className="ap-home-menu-track"
          id="home-menu-track"
          ref={trackRef}
          aria-label="Món tiêu biểu trong tuần"
        >
          {featured.map(({ recipe, meal }, idx) => (
            <li className="ap-home-dish" key={recipe.id}>
              <ScrollReveal
                className={commerceStyles.revealFlexCol}
                delay={Math.min(idx, 4) * 0.1}
              >
              <Link href={dishHref(recipe)}>
                <DishImage candidates={[recipe.data.image]} alt={recipe.name} />
              </Link>
              <div className="ap-home-dish-copy">
                <span className="ap-home-dish-slot">
                  {recipe.data.menuSlot!.meal === "LUNCH"
                    ? "Bữa trưa"
                    : "Bữa tối"}
                </span>
                <Link href={dishHref(recipe)}>
                  <h3>{recipe.name}</h3>
                </Link>
                <p>
                  {meal && `${meal.kcal} kcal · `}
                  {recipe.data.minutes} phút
                </p>
                <strong className="font-slogan">
                  {currency(recipe.data.price)} / phần
                </strong>
                <p className="ap-home-dish-availability">
                  {!DEMO_CONFIG.allowPastMenuItemsInDemo &&
                  !recipe.data.directSale &&
                  catalogDay &&
                  recipe.data.menuSlot!.day < catalogDay
                    ? "Đã qua ngày phục vụ"
                    : recipe.data.menuState === "OPEN"
                      ? "Đã mở bán"
                      : recipe.data.menuState === "PENDING_STOCK"
                        ? "Chưa đủ nguyên liệu"
                        : "Chưa mở bán"}
                </p>
              </div>
              <div className={commerceStyles.homeCardActions}>
                <DishQuantity recipe={recipe} />
              </div>
              </ScrollReveal>
            </li>
          ))}
        </ul>
      )}
      <div className="ap-menu-cta-wrap">
        <Link href="/meal-kits" className="ap-btn-outline">
          {available.length > 0
            ? `Xem toàn bộ ${available.length} món trong tuần →`
            : "Xem thực đơn của bếp →"}
        </Link>
      </div>
    </section>
  );
}
