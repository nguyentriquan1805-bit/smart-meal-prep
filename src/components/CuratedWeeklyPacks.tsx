"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CuratedPackage } from "@/lib/curation-types";
import { curationPackageGallery } from "@/lib/curation-types";
import { PACK_DAYS, packDateLabel } from "@/lib/weekly-packs";
import { DEMO_CONFIG, nextWeekdayOccurrence } from "@/lib/delivery-config";
import { currency, addDays, weekStart, calculateMeal, today } from "@/lib/domain";
import { normalizeFood } from "@/lib/ingredient-match";
import DishImage from "./DishImage";
import ScrollReveal from "./ScrollReveal";
import { PackDeckCard } from "./MotionPrimitives";
import styles from "./CuratedPackDetail.module.css";
import { DishQuantity, useShoppingCart } from "./ShoppingCart";
import ProductReviews from "./ProductReviews";
import { dishHref } from "@/lib/shopping-cart";
import type { Ingredient, Recipe, Session } from "@/lib/types";
import commerceStyles from "./DishCommerce.module.css";
export function useCatalogRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
}
export function HomeWeeklyPackages({
  packages,
}: {
  packages: CuratedPackage[];
}) {
  const count = packages.length;
  return (
    <section className="ap-home-packs" aria-labelledby="home-packs-title">
      <div className="ap-wrap">
        <ScrollReveal className="ap-home-packs-heading">
          <span className="ap-home-packs-label">
            {count > 0
              ? `${count} gói thực đơn phối sẵn`
              : "Gói thực đơn phối sẵn"}
          </span>
          <h2 className="ap-display-lg" id="home-packs-title">
            Ngại chọn từng món? Chọn ngay một gói hợp gu cho cả tuần
          </h2>
        </ScrollReveal>
        {count > 0 ? (
          <div className="ap-home-packs-grid">
            {packages.map((pack, index) => (
              <PackDeckCard key={pack.id} index={index}>
                <Link
                  className="ap-home-pack"
                  href={`/weekly-packs/${pack.id}`}
                >
                  <DishImage
                    candidates={[
                      pack.images[0] ??
                        pack.recipes[0]?.data.image ??
                        "/images/recipe-placeholder.svg",
                    ]}
                    alt={`Món đại diện của gói ${pack.name}`}
                  />
                  <div className="ap-home-pack-copy">
                    <span className="ap-home-pack-number font-slogan">
                      Gói {String(index + 1).padStart(2, "0")}
                    </span>
                    <h3>{pack.name}</h3>
                    {pack.description && <p>{pack.description}</p>}
                  </div>
                </Link>
              </PackDeckCard>
            ))}
          </div>
        ) : (
          <p className="ap-home-packs-empty">
            Bếp đang chuẩn bị các gói của tuần này. Gói sẽ xuất hiện tại đây sau
            khi được duyệt và công bố.
          </p>
        )}
        <Link className="ap-home-packs-cta" href="/weekly-packs">
          {count > 0
            ? `Khám phá chi tiết ${count} gói →`
            : "Xem gói ăn theo tuần →"}
        </Link>
      </div>
    </section>
  );
}
function Collage({ pack }: { pack: CuratedPackage }) {
  const images = pack.packageImages?.length
    ? [pack.packageImages[0]]
    : pack.images.slice(0, 4);
  return (
    <div className="curation-collage" data-count={images.length}>
      {images.map((src) => (
        <img
          key={src}
          src={src}
          alt={"Món trong " + pack.name}
          loading="lazy"
        />
      ))}
    </div>
  );
}
export function PackageGallery({ pack }: { pack: CuratedPackage }) {
  const images = curationPackageGallery(pack);
  const [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, images.length - 1));
  const current = images[index];
  return (
    <div className="wp-package-gallery">
      <div className="wp-gallery-main">
        <DishImage
          candidates={current ? [current.src] : []}
          alt={current?.alt ?? `Gói ${pack.name}`}
        />
        {images.length > 1 && (
          <>
            <button
              type="button"
              className="wp-gallery-arrow left"
              aria-label="Ảnh trước của gói"
              onClick={() =>
                setSelected((index - 1 + images.length) % images.length)
              }
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path d="m15 6-6 6 6 6" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
            <button
              type="button"
              className="wp-gallery-arrow right"
              aria-label="Ảnh tiếp theo của gói"
              onClick={() => setSelected((index + 1) % images.length)}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path d="m9 6 6 6-6 6" stroke="currentColor" strokeWidth="2" />
              </svg>
            </button>
          </>
        )}
      </div>
      {current && (
        <p className="wp-gallery-caption" aria-live="polite">
          {current.alt}{" "}
          <span>
            {index + 1}/{images.length}
          </span>
        </p>
      )}
      {images.length > 1 && (
        <div
          className="wp-package-thumbnails"
          aria-label="Ảnh riêng và ảnh món trong gói"
        >
          {images.map((image, imageIndex) => (
            <button
              type="button"
              key={`${imageIndex}-${image.src}`}
              className="wp-thumb-btn"
              aria-pressed={imageIndex === index}
              aria-label={`Xem ${image.alt}`}
              onClick={() => setSelected(imageIndex)}
            >
              <DishImage candidates={[image.src]} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export function CuratedWeeklyPacksList({
  packages,
}: {
  packages: CuratedPackage[];
}) {
  useCatalogRefresh();
  return (
    <section className="ap-wrap ap-section wp-styles">
      <div className="ap-section-head">
        <h1 className="ap-title">Gói ăn theo tuần</h1>
        <p className="ap-sub">
          Các gói do bếp chọn món và biên soạn cho tuần hiện tại.
        </p>
      </div>
      {!packages.length ? (
        <div className="kitchen-empty">
          <h2>Bếp đang chuẩn bị thực đơn tuần mới</h2>
          <p>
            Các gói sẽ xuất hiện sau khi bếp chọn món, tinh chỉnh công thức và
            duyệt gói.
          </p>
        </div>
      ) : (
        <div className="wp-grid">
          {packages.map((p) => (
            <Link className="wp-card" key={p.id} href={"/weekly-packs/" + p.id}>
              <Collage pack={p} />
              <div className="wp-card-body">
                <h2>{p.name}</h2>
                <p>{p.description}</p>
                <p>
                  Tuần {packDateLabel(p.week_start)} –{" "}
                  {packDateLabel(addDays(p.week_start, 6))}
                </p>
                <strong className="wp-card-price">
                  {currency(p.price)}
                  <small> / 7 ngày · 1 người</small>
                </strong>
                <span className="wp-card-cta">Chọn ngày ăn →</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
export function CuratedWeeklyPackDetail({
  pack,
  user = null,
}: {
  pack: CuratedPackage;
  user?: Session["user"];
}) {
  useCatalogRefresh();
  const { addWeeklyPack, weeklyPacks } = useShoppingCart();
  const currentDay = today();
  const defaultDayIndices = [0, 1, 2, 3, 4, 5, 6].filter(
    (d) => addDays(pack.week_start, d) >= currentDay,
  );
  const validDayIndices = DEMO_CONFIG.allowPastMenuItemsInDemo
    ? [0, 1, 2, 3, 4, 5, 6]
    : defaultDayIndices;
  const existingInCart = weeklyPacks.find(
    (wp) => wp.packId === pack.id && wp.weekStart === pack.week_start,
  );
  const [days, setDays] = useState<number[]>(() =>
    existingInCart?.dayIndices.filter((d) => validDayIndices.includes(d))
      ?.length
      ? existingInCart.dayIndices.filter((d) => validDayIndices.includes(d))
      : defaultDayIndices.length
        ? defaultDayIndices
        : validDayIndices,
  );
  const [servings, setServings] = useState<1 | 2>(
    existingInCart?.servings ?? 1,
  );
  const [notice, setNotice] = useState("");
  const total = pack.dailyPrices
    .filter((d) => days.includes(d.dayIndex))
    .reduce(
      (n, d) => n + (servings === 2 ? (d.price2 ?? d.price * 2) : d.price),
      0,
    );
  function save() {
    const activeDays = days.filter((d) => validDayIndices.includes(d));
    if (!activeDays.length) {
      setNotice("Chọn ít nhất một ngày ăn từ hôm nay trở đi.");
      return;
    }
    try {
      addWeeklyPack({
        packId: pack.id,
        packName: pack.name,
        weekStart: pack.week_start,
        dayIndices: activeDays,
        servings,
        revision: pack.revision,
      });
      setNotice(
        `Đã thêm gói ${pack.name} (${activeDays.length} ngày · ${activeDays.length * 2} bữa · ${servings} người) vào giỏ hàng.`,
      );
    } catch {
      setNotice("Không lưu được giỏ. Kiểm tra quyền lưu dữ liệu trình duyệt.");
    }
  }
  return (
    <section className={`ap-wrap wp-detail-wrap wp-styles ${styles.detail}`}>
      <Link className="wp-back-link" href="/weekly-packs">
        ← Xem các gói của tuần
      </Link>
      <div className="wp-detail-top">
        <div className="wp-gallery">
          <PackageGallery pack={pack} />
        </div>
        <div className="wp-info">
          <h1>{pack.name}</h1>
          <p>{pack.description}</p>
          <p className="wp-current-week">
            Tuần {packDateLabel(pack.week_start)} –{" "}
            {packDateLabel(addDays(pack.week_start, 6))}/
            {pack.week_start.slice(0, 4)}
          </p>
          <fieldset className="wp-day-options">
            <legend>Chọn ngày ăn</legend>
            <div className="wp-day-checkboxes">
              {PACK_DAYS.map((day, d) => {
                const iso = addDays(pack.week_start, d);
                const expired =
                  !DEMO_CONFIG.allowPastMenuItemsInDemo && iso < currentDay;
                const displayIso =
                  DEMO_CONFIG.allowPastMenuItemsInDemo && iso < currentDay
                    ? nextWeekdayOccurrence(iso)
                    : iso;
                return (
                  <label
                    key={day}
                    className={`${days.includes(d) ? "selected" : ""} ${expired ? "expired" : ""}`}
                  >
                    <input
                      type="checkbox"
                      aria-label={day}
                      disabled={expired}
                      checked={!expired && days.includes(d)}
                      onChange={() =>
                        setDays((current) =>
                          current.includes(d)
                            ? current.filter((x) => x !== d)
                            : [...current, d].sort((a, b) => a - b),
                        )
                      }
                    />
                    <span className="wp-day-date">
                      {day}
                      <time dateTime={displayIso}>
                        {expired ? "Đã qua" : packDateLabel(displayIso)}
                      </time>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <fieldset className="wp-portions">
            <legend>Số người ăn mỗi bữa</legend>
            <div>
              {([1, 2] as const).map((n) => (
                <label key={n}>
                  <input
                    type="radio"
                    checked={servings === n}
                    onChange={() => setServings(n)}
                  />
                  {n} người
                </label>
              ))}
            </div>
          </fieldset>
          <div className="wp-selection-total">
            <span>
              {days.length} ngày · {days.length * 2} bữa · {servings} người
            </span>
            <strong>{currency(total)}</strong>
          </div>
          <div className="wp-action-buttons">
            <button
              type="button"
              className="wp-btn-cart"
              disabled={!days.length}
              onClick={save}
            >
              Thêm vào giỏ
            </button>
            <Link className="wp-btn-consult" href="/planner">
              Tư vấn
            </Link>
          </div>
          {notice && (
            <p className={styles.notice} role="status">
              {notice}{" "}
              <Link href="/cart" className={commerceStyles.cartLink}>
                Xem giỏ hàng →
              </Link>
            </p>
          )}
        </div>
      </div>
      <section className={styles.menu}>
        <h2>Thực đơn theo ngày đã chọn</h2>
        {!days.length ? (
          <p className={styles.empty}>Chọn ngày ăn để xem món.</p>
        ) : (
          <table className={styles.calendar} role="table">
            <caption>{pack.name}</caption>
            <thead role="rowgroup" className={styles.columnHeaders}>
              <tr role="row">
                <th scope="col" role="columnheader">
                  Ngày ăn
                </th>
                <th scope="col" role="columnheader">
                  TRƯA
                </th>
                <th scope="col" role="columnheader">
                  TỐI
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup" className={styles.days}>
              {PACK_DAYS.map(
                (day, d) =>
                  days.includes(d) && (
                    <tr key={day} role="row" className={styles.dayCard}>
                      <th
                        scope="row"
                        role="rowheader"
                        className={styles.dayHeading}
                      >
                        {day}
                        <time dateTime={addDays(pack.week_start, d)}>
                          {packDateLabel(addDays(pack.week_start, d))}
                        </time>
                      </th>
                      {(["LUNCH", "DINNER"] as const).map((meal) => {
                        const ref = pack.entries.find(
                          (e) => e.dayIndex === d && e.meal === meal,
                        );
                        const r = pack.recipes.find(
                          (r) => r.id === ref?.recipeId,
                        );
                        const lunch = meal === "LUNCH";
                        return (
                          <td
                            key={meal}
                            role="cell"
                            className={styles.mealCell}
                          >
                            <span
                              className={lunch ? styles.lunch : styles.dinner}
                              aria-hidden="true"
                            >
                              {lunch ? "TRƯA" : "TỐI"}
                            </span>
                            {r && (
                              <figure>
                                <img src={r.data.image} alt={r.name} />
                                <figcaption>
                                  <strong>{r.name}</strong>
                                </figcaption>
                              </figure>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ),
              )}
            </tbody>
          </table>
        )}
      </section>
      <ProductReviews
        target={{ type: "PACKAGE", productId: pack.id }}
        user={user}
        returnTo={`/weekly-packs/${pack.id}`}
      />
    </section>
  );
}
const PROTEIN_FILTER_RULES: { key: string; label: string; tokens: string[] }[] = [
  { key: "Thịt heo", label: "Thịt heo", tokens: ["thit than heo", "thit heo", "heo"] },
  { key: "Thịt bò", label: "Thịt bò", tokens: ["thit bo", "bo"] },
  { key: "Gà", label: "Gà", tokens: ["dui ga", "uc ga", "ga"] },
  { key: "Cá", label: "Cá", tokens: ["ca basa", "ca"] },
  { key: "Tôm", label: "Tôm", tokens: ["tom"] },
  { key: "Trứng", label: "Trứng", tokens: ["trung"] },
  { key: "Đậu hũ", label: "Đậu hũ", tokens: ["dau hu"] },
];

const VEG_FILTER_TOKENS = [
  "Bông cải xanh",
  "Cải thìa",
  "Rau muống",
  "Bắp cải",
  "Cà chua",
  "Cà rốt",
  "Đậu que",
  "Ớt chuông",
  "Dưa leo",
  "Nấm bào ngư",
  "Cà tím",
  "Bí đỏ",
  "Bắp ngọt",
];

function recipeTextBlob(recipe: Recipe, byId: Map<string, Ingredient>): string {
  const ingNames = recipe.data.parts
    .map((p) => byId.get(p.ingredientId)?.name ?? p.ingredientId)
    .join(" ");
  return normalizeFood(`${recipe.name} ${recipe.data.proteinGroup ?? ""} ${ingNames}`);
}

function recipeKcalValue(recipe: Recipe, ingredients: Ingredient[]): number {
  if (recipe.data.baseKcal && recipe.data.baseKcal > 0) {
    return Math.round(recipe.data.baseKcal);
  }
  if (!ingredients.length) return 0;
  try {
    return calculateMeal(recipe, ingredients, 1, {
      day: recipe.data.menuSlot?.day ?? recipe.data.openDays[0] ?? "",
      meal: recipe.data.menuSlot?.meal ?? "DINNER",
    }).kcal;
  } catch {
    return 0;
  }
}

const PRICE_FILTER_OPTIONS = [
  { key: "under-70", label: "Dưới 70.000 đ" },
  { key: "70-85", label: "70.000 – 85.000 đ" },
  { key: "over-85", label: "Trên 85.000 đ" },
] as const;

function toggleMultiFilter(current: string[], key: string): string[] {
  return current.includes(key)
    ? current.filter((item) => item !== key)
    : [...current, key];
}

function matchesPriceBracket(price: number, bracket: string): boolean {
  if (bracket === "under-70") return price < 70000;
  if (bracket === "70-85") return price >= 70000 && price <= 85000;
  if (bracket === "over-85") return price > 85000;
  return true;
}

export function LiveMealCatalog({
  recipes,
  catalogDay,
  ingredients = [],
}: {
  recipes: Recipe[];
  catalogDay?: string;
  ingredients?: Ingredient[];
}) {
  useCatalogRefresh();
  const [priceFilters, setPriceFilters] = useState<string[]>([]);
  const [proteinFilters, setProteinFilters] = useState<string[]>([]);
  const [vegFilters, setVegFilters] = useState<string[]>([]);
  const [timeFilter, setTimeFilter] = useState("all");
  const [kcalFilter, setKcalFilter] = useState("all");

  const start = catalogDay ? weekStart(catalogDay) : undefined;
  const end = start ? addDays(start, 6) : undefined;
  const visible = recipes.filter((r) =>
    r.data.openDays.some(
      (day) => (!start || day >= start) && (!end || day <= end),
    ),
  );

  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const enriched = visible.map((r) => ({
    recipe: r,
    blob: recipeTextBlob(r, byId),
    kcal: recipeKcalValue(r, ingredients),
  }));

  const availableProteins = PROTEIN_FILTER_RULES.filter((rule) =>
    enriched.some(({ blob }) => rule.tokens.some((t) => blob.includes(t))),
  );
  const availableVegs = VEG_FILTER_TOKENS.filter((veg) => {
    const normVeg = normalizeFood(veg);
    return enriched.some(({ blob }) => blob.includes(normVeg));
  });

  const filtered = enriched.filter(({ recipe, blob, kcal }) => {
    if (
      priceFilters.length &&
      !priceFilters.some((bracket) =>
        matchesPriceBracket(recipe.data.price, bracket),
      )
    )
      return false;

    if (proteinFilters.length) {
      const matchedProtein = proteinFilters.some((key) => {
        const rule = PROTEIN_FILTER_RULES.find((p) => p.key === key);
        return rule ? rule.tokens.some((t) => blob.includes(t)) : false;
      });
      if (!matchedProtein) return false;
    }

    if (
      vegFilters.length &&
      !vegFilters.some((veg) => blob.includes(normalizeFood(veg)))
    ) {
      return false;
    }

    if (timeFilter === "fast" && recipe.data.minutes > 20) return false;
    if (
      timeFilter === "medium" &&
      (recipe.data.minutes < 21 || recipe.data.minutes > 25)
    )
      return false;
    if (timeFilter === "long" && recipe.data.minutes <= 25) return false;

    if (kcalFilter === "light" && (kcal <= 0 || kcal >= 600)) return false;
    if (kcalFilter === "balanced" && (kcal < 600 || kcal > 680)) return false;
    if (kcalFilter === "high" && kcal <= 680) return false;

    return true;
  });

  const hasFilter =
    priceFilters.length > 0 ||
    proteinFilters.length > 0 ||
    vegFilters.length > 0 ||
    timeFilter !== "all" ||
    kcalFilter !== "all";

  function resetFilters() {
    setPriceFilters([]);
    setProteinFilters([]);
    setVegFilters([]);
    setTimeFilter("all");
    setKcalFilter("all");
  }

  return (
    <section className="ap-wrap ap-section wp-styles">
      <div className={commerceStyles.catalogHeading}>
        <h1 className="ap-title">Thực đơn của bếp</h1>
        <Link href="/cart">Xem giỏ hàng →</Link>
      </div>
      {!!visible.length && (
        <div className={commerceStyles.filterBar} aria-label="Bộ lọc thực đơn">
          <div className={commerceStyles.filterPillRows}>
            <div className={commerceStyles.filterPillGroup}>
              <span className={commerceStyles.filterGroupLabel}>Giá</span>
              <div className={commerceStyles.filterPills} role="group" aria-label="Lọc theo giá">
                <button
                  type="button"
                  aria-pressed={priceFilters.length === 0}
                  className={`${commerceStyles.filterPill} ${priceFilters.length === 0 ? commerceStyles.filterPillActive : ""}`}
                  onClick={() => setPriceFilters([])}
                >
                  Tất cả
                </button>
                {PRICE_FILTER_OPTIONS.map((opt) => {
                  const active = priceFilters.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      aria-pressed={active}
                      className={`${commerceStyles.filterPill} ${active ? commerceStyles.filterPillActive : ""}`}
                      onClick={() =>
                        setPriceFilters((prev) => toggleMultiFilter(prev, opt.key))
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={commerceStyles.filterPillGroup}>
              <span className={commerceStyles.filterGroupLabel}>Đạm chính</span>
              <div className={commerceStyles.filterPills} role="group" aria-label="Lọc theo đạm chính">
                <button
                  type="button"
                  aria-pressed={proteinFilters.length === 0}
                  className={`${commerceStyles.filterPill} ${proteinFilters.length === 0 ? commerceStyles.filterPillActive : ""}`}
                  onClick={() => setProteinFilters([])}
                >
                  Tất cả
                </button>
                {availableProteins.map((p) => {
                  const active = proteinFilters.includes(p.key);
                  return (
                    <button
                      key={p.key}
                      type="button"
                      aria-pressed={active}
                      className={`${commerceStyles.filterPill} ${active ? commerceStyles.filterPillActive : ""}`}
                      onClick={() =>
                        setProteinFilters((prev) => toggleMultiFilter(prev, p.key))
                      }
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className={commerceStyles.filterPillGroup}>
              <span className={commerceStyles.filterGroupLabel}>Rau củ chính</span>
              <div className={commerceStyles.filterPills} role="group" aria-label="Lọc theo rau củ chính">
                <button
                  type="button"
                  aria-pressed={vegFilters.length === 0}
                  className={`${commerceStyles.filterPill} ${vegFilters.length === 0 ? commerceStyles.filterPillActive : ""}`}
                  onClick={() => setVegFilters([])}
                >
                  Tất cả
                </button>
                {availableVegs.map((v) => {
                  const active = vegFilters.includes(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={active}
                      className={`${commerceStyles.filterPill} ${active ? commerceStyles.filterPillActive : ""}`}
                      onClick={() =>
                        setVegFilters((prev) => toggleMultiFilter(prev, v))
                      }
                    >
                      {v}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className={commerceStyles.filterSelectGrid}>
            <div className={commerceStyles.filterField}>
              <label htmlFor="filter-time">Thời gian nấu</label>
              <select
                id="filter-time"
                value={timeFilter}
                onChange={(e) => setTimeFilter(e.target.value)}
              >
                <option value="all">Tất cả thời gian</option>
                <option value="fast">Nhanh (≤ 20 phút)</option>
                <option value="medium">Vừa (21 – 25 phút)</option>
                <option value="long">Trên 25 phút</option>
              </select>
            </div>
            <div className={commerceStyles.filterField}>
              <label htmlFor="filter-kcal">Năng lượng (kcal)</label>
              <select
                id="filter-kcal"
                value={kcalFilter}
                onChange={(e) => setKcalFilter(e.target.value)}
              >
                <option value="all">Tất cả mức kcal</option>
                <option value="light">Nhẹ (&lt; 600 kcal)</option>
                <option value="balanced">Cân bằng (600 – 680 kcal)</option>
                <option value="high">Năng lượng cao (&gt; 680 kcal)</option>
              </select>
            </div>
          </div>
          <div className={commerceStyles.filterMeta}>
            <span>
              Hiển thị <strong>{filtered.length}</strong> / {visible.length} món
            </span>
            {hasFilter && (
              <button
                type="button"
                className={commerceStyles.filterReset}
                onClick={resetFilters}
              >
                Xóa bộ lọc
              </button>
            )}
          </div>
        </div>
      )}
      {!visible.length ? (
        <div className="kitchen-empty">
          <h2>Bếp đang chuẩn bị thực đơn mới</h2>
          <p>Món ăn sẽ xuất hiện và nhận đặt ngay khi bếp hiển thị thực đơn.</p>
        </div>
      ) : !filtered.length ? (
        <div className="kitchen-empty">
          <h2>Không có món nào khớp bộ lọc</h2>
          <p>Thử điều chỉnh lại tiêu chí hoặc xóa bộ lọc để xem toàn bộ món.</p>
          <button
            type="button"
            className={commerceStyles.filterReset}
            onClick={resetFilters}
          >
            Xóa bộ lọc
          </button>
        </div>
      ) : (
        <div className={`wp-grid ${commerceStyles.dishGrid}`}>
          {filtered.map(({ recipe: r, kcal }) => (
            <article
              className={`wp-card ${commerceStyles.dishCard}`}
              key={r.id}
            >
              <Link
                className={`wp-card-media ${commerceStyles.cardImage}`}
                href={dishHref(r)}
              >
                <DishImage candidates={[r.data.image]} alt={r.name} />
              </Link>
              <div className="wp-card-body">
                <Link href={dishHref(r)} className={commerceStyles.cardTitle}>
                  <h2>{r.name}</h2>
                </Link>
                <p>{r.data.description}</p>
                <span className={commerceStyles.dishMetaLine}>
                  {kcal ? `${kcal} kcal · ` : ""}
                  {r.data.minutes} phút
                </span>
                <strong>{currency(r.data.price)} / phần</strong>
                <p>
                  {!DEMO_CONFIG.allowPastMenuItemsInDemo &&
                  catalogDay &&
                  ((r.data.menuSlot?.day && r.data.menuSlot.day < catalogDay) ||
                    (r.data.openDays.length > 0 &&
                      r.data.openDays.every((day) => day < catalogDay)))
                    ? "Đã qua ngày phục vụ"
                    : r.data.menuState === "OPEN"
                      ? "Đã mở bán"
                      : r.data.menuState === "PENDING_STOCK"
                        ? "Chưa đủ nguyên liệu"
                        : "Xem trước · Chưa mở bán"}
                </p>
                <div className={commerceStyles.cardActions}>
                  <DishQuantity recipe={r} catalogDay={catalogDay || undefined} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
