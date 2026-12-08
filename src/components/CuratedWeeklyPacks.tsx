"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CuratedPackage } from "@/lib/curation-types";
import { curationPackageGallery } from "@/lib/curation-types";
import { PACK_DAYS, packDateLabel, packWeekLabel } from "@/lib/weekly-packs";
import { DEMO_CONFIG } from "@/lib/delivery-config";
import { isOrderingPackDayOpen, isOrderingWeekOpen, orderingWeeks, UNPUBLISHED_WEEK_MESSAGE } from "@/lib/ordering-week";
import { currency, addDays, calculateMeal, today } from "@/lib/domain";
import { api, errorText } from "./ui";
import { normalizeFood } from "@/lib/ingredient-match";
import { mainProteinRules, recipeMainProteins } from "@/lib/recipe-components";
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

function CatalogWeekFilter({ value, onChange }: { value: string; onChange: (week: string) => void }) {
  const { current, next } = orderingWeeks();
  return (
    <div className={`${commerceStyles.filterPills} ${commerceStyles.weekFilter}`} role="group" aria-label="Tuần áp dụng">
      {[current, next].map((week, index) => (
        <button key={week} type="button" aria-pressed={value === week}
          className={`${commerceStyles.filterPill} ${value === week ? commerceStyles.filterPillActive : ""}`}
          onClick={() => onChange(week)}>
          {index ? "Tuần tiếp theo" : "Tuần hiện tại"} · {packWeekLabel(week)}
        </button>
      ))}
    </div>
  );
}
export function HomeWeeklyPackages({
  packages: published,
}: {
  packages: CuratedPackage[];
}) {
  const packages = published.filter((pack) => pack.week_start === orderingWeeks().defaultWeek);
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
  packages: published,
}: {
  packages: CuratedPackage[];
}) {
  useCatalogRefresh();
  const [selectedWeek, setSelectedWeek] = useState<string>();
  const week = selectedWeek ?? orderingWeeks().defaultWeek;
  const packages = published.filter((pack) => pack.week_start === week);
  return (
    <section className="ap-wrap ap-section wp-styles">
      <div className="ap-section-head">
        <h1 className="ap-title">Gói ăn theo tuần</h1>
        <p className="ap-sub">
          Các gói do bếp chọn món và biên soạn theo từng tuần.
        </p>
      </div>
      <CatalogWeekFilter value={week} onChange={setSelectedWeek} />
      {!isOrderingWeekOpen(week) && <p className="ap-sub">Tuần này hiện chưa nhận đặt hàng.</p>}
      {!packages.length ? (
        <div className="kitchen-empty">
          <h2>Chưa có gói khả dụng cho tuần này</h2>
          <p>
            Bếp đang chuẩn bị các gói cho tuần mới. Bạn quay lại vào Thứ 7 để
            xem và đặt gói nhé!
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
                  Tuần {packWeekLabel(p.week_start)}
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
  const now = Date.now();
  const validDayIndices = PACK_DAYS.map((_, index) => index).filter(
    (index) => isOrderingPackDayOpen(addDays(pack.week_start, index), now),
  );
  const existingInCart = weeklyPacks.find(
    (wp) => wp.packId === pack.id && wp.weekStart === pack.week_start,
  );
  const [selection, setDays] = useState(() => existingInCart?.dayIndices ?? validDayIndices);
  const days = selection.filter((day) => validDayIndices.includes(day));
  const servings = 1 as const;
  const [quantity, setQuantity] = useState(() => existingInCart?.quantity ?? 1);
  const [notice, setNotice] = useState("");
  const [checking, setChecking] = useState(false);
  const unitTotal = pack.dailyPrices
    .filter((d) => days.includes(d.dayIndex))
    .reduce((n, d) => n + d.price, 0);
  const total = unitTotal * quantity;
  async function save() {
    if (checking) return;
    const actionTime = Date.now();
    if (!days.length || days.some((day) => !isOrderingPackDayOpen(addDays(pack.week_start, day), actionTime))) {
      setNotice("Ngày đã chọn hết giờ đặt. Vui lòng chọn ngày còn mở trong tuần của gói.");
      return;
    }
    const item = {
        packId: pack.id,
        packName: pack.name,
        weekStart: pack.week_start,
        dayIndices: days,
        servings,
        quantity,
        revision: pack.revision,
    };
    setChecking(true);
    try {
      await api("cart/validate-add", { items: [], weeklyPacks: [{ ...item, id: pack.id }] });
      addWeeklyPack(item);
      setNotice(
        `Đã thêm ${quantity} gói ${pack.name} (${days.length} ngày · ${days.length * 2} bữa · 1 người) vào giỏ hàng.`,
      );
    } catch (error) {
      setNotice(errorText(error));
    } finally {
      setChecking(false);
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
            Tuần {packWeekLabel(pack.week_start)}
          </p>
          <fieldset className="wp-day-options">
            <legend>Chọn ngày ăn</legend>
            <div className="wp-day-checkboxes">
              {PACK_DAYS.map((day, d) => {
                const iso = addDays(pack.week_start, d);
                const expired = !validDayIndices.includes(d);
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
                      <time dateTime={iso}>{packDateLabel(iso)}</time>
                      {expired && <small>{iso < currentDay ? "Đã qua" : "Hết giờ đặt"}</small>}
                    </span>
                  </label>
                );
              })}
            </div>
            {!validDayIndices.length && (
              <p className={styles.notice}>Gói tuần này đã hết ngày có thể đặt.</p>
            )}
          </fieldset>
          <div className="wp-portions">
            <span>Số lượng gói (1 người/gói)</span>
            <div className="wp-qty-control" role="group" aria-label="Số lượng gói">
              <button
                type="button"
                className="secondary"
                aria-label="Giảm số lượng gói"
                disabled={checking || quantity <= 1}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              >
                −
              </button>
              <output aria-live="polite">{quantity} gói</output>
              <button
                type="button"
                className="secondary"
                aria-label="Tăng số lượng gói"
                disabled={checking || quantity >= 20}
                onClick={() => setQuantity((q) => Math.min(20, q + 1))}
              >
                +
              </button>
            </div>
          </div>
          <div className="wp-selection-total">
            <span>
              {days.length} ngày · {days.length * 2} bữa · 1 người{quantity > 1 ? ` · ${quantity} gói` : ""}
            </span>
            <strong>{currency(total)}</strong>
          </div>
          <div className="wp-action-buttons">
            <button
              type="button"
              className="wp-btn-cart"
              disabled={!days.length || checking}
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
  return normalizeFood(`${recipe.name} ${ingNames}`);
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

  const [selectedWeek, setSelectedWeek] = useState<string>();
  const start = selectedWeek ?? orderingWeeks().defaultWeek;
  const end = addDays(start, 6);
  const visible = recipes.filter((r) =>
    r.data.openDays.some(
      (day) => day >= start && day <= end,
    ),
  );

  const byId = new Map(ingredients.map((i) => [i.id, i]));
  const enriched = visible.map((r) => ({
    recipe: r,
    blob: recipeTextBlob(r, byId),
    proteins: recipeMainProteins(r, byId),
    kcal: recipeKcalValue(r, ingredients),
  }));

  const availableProteins = mainProteinRules.filter(({ key }) =>
    enriched.some(({ proteins }) => proteins.has(key)),
  );
  const availableVegs = VEG_FILTER_TOKENS.filter((veg) => {
    const normVeg = normalizeFood(veg);
    return enriched.some(({ blob }) => blob.includes(normVeg));
  });

  const filtered = enriched.filter(({ recipe, blob, proteins, kcal }) => {
    if (
      priceFilters.length &&
      !priceFilters.some((bracket) =>
        matchesPriceBracket(recipe.data.price, bracket),
      )
    )
      return false;

    if (proteinFilters.length && !proteinFilters.some((key) => proteins.has(key)))
      return false;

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
      <CatalogWeekFilter value={start} onChange={(week) => { setSelectedWeek(week); resetFilters(); }} />
      {!isOrderingWeekOpen(start) && <p className="ap-sub">Tuần này hiện chưa nhận đặt hàng.</p>}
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
                      {p.key}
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
          <h2>{UNPUBLISHED_WEEK_MESSAGE}</h2>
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
