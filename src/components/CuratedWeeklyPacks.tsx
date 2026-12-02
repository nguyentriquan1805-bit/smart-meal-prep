"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CuratedPackage } from "@/lib/curation-types";
import { curationPackageGallery } from "@/lib/curation-types";
import { PACK_DAYS, packDateLabel } from "@/lib/weekly-packs";
import { currency, addDays, weekStart } from "@/lib/domain";
import DishImage from "./DishImage";
import styles from "./CuratedPackDetail.module.css";
import { DishQuantity } from "./ShoppingCart";
import ProductReviews from "./ProductReviews";
import { dishHref } from "@/lib/shopping-cart";
import type { Session } from "@/lib/types";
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
        <div className="ap-home-packs-heading">
          <span className="ap-home-packs-label">
            {count > 0
              ? `${count} gói thực đơn phối sẵn`
              : "Gói thực đơn phối sẵn"}
          </span>
          <h2 className="ap-display-lg" id="home-packs-title">
            Ngại chọn từng món? Chọn ngay một gói hợp gu cho cả tuần
          </h2>
        </div>
        {count > 0 ? (
          <div className="ap-home-packs-grid">
            {packages.map((pack, index) => (
              <Link
                className="ap-home-pack"
                href={`/weekly-packs/${pack.id}`}
                key={pack.id}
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
  const [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]),
    [servings, setServings] = useState<1 | 2>(1),
    [notice, setNotice] = useState("");
  const total = pack.dailyPrices
    .filter((d) => days.includes(d.dayIndex))
    .reduce(
      (n, d) => n + (servings === 2 ? (d.price2 ?? d.price * 2) : d.price),
      0,
    );
  function save() {
    try {
      sessionStorage.setItem(
        "mealprep:weekly-package-cart:" + pack.id,
        JSON.stringify({
          packId: pack.id,
          weekStart: pack.week_start,
          days,
          servings,
          revision: pack.revision,
        }),
      );
      setNotice("Đã lưu gói trong giỏ tạm. Chưa tạo đơn hàng.");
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
              {PACK_DAYS.map((day, d) => (
                <label key={day} className={days.includes(d) ? "selected" : ""}>
                  <input
                    type="checkbox"
                    aria-label={day}
                    checked={days.includes(d)}
                    onChange={() =>
                      setDays((current) =>
                        current.includes(d)
                          ? current.filter((x) => x !== d)
                          : [...current, d],
                      )
                    }
                  />
                  <span className="wp-day-date">
                    {day}
                    <time dateTime={addDays(pack.week_start, d)}>
                      {packDateLabel(addDays(pack.week_start, d))}
                    </time>
                  </span>
                </label>
              ))}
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
              {notice}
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
export function LiveMealCatalog({
  recipes,
  catalogDay,
}: {
  recipes: import("@/lib/types").Recipe[];
  catalogDay?: string;
}) {
  useCatalogRefresh();
  const start = catalogDay ? weekStart(catalogDay) : undefined;
  const end = start ? addDays(start, 6) : undefined;
  const visible = recipes.filter((r) =>
    r.data.openDays.some(
      (day) => (!start || day >= start) && (!end || day <= end),
    ),
  );
  return (
    <section className="ap-wrap ap-section wp-styles">
      <div className={commerceStyles.catalogHeading}>
        <h1 className="ap-title">Thực đơn của bếp</h1>
        <Link href="/cart">Xem giỏ hàng →</Link>
      </div>
      {!visible.length ? (
        <div className="kitchen-empty">
          <h2>Bếp đang chuẩn bị thực đơn mới</h2>
          <p>Món ăn sẽ xuất hiện và nhận đặt ngay khi bếp hiển thị thực đơn.</p>
        </div>
      ) : (
        <div className="wp-grid">
          {visible.map((r) => (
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
                <strong>{currency(r.data.price)} / phần</strong>
                <p>
                  {!r.data.directSale &&
                  catalogDay &&
                  r.data.openDays.every((day) => day < catalogDay)
                    ? "Đã qua ngày phục vụ"
                    : r.data.menuState === "OPEN"
                      ? "Đã mở bán"
                      : "Xem trước · Chưa mở bán"}
                </p>
                <div className={commerceStyles.cardActions}>
                  <DishQuantity recipe={r} />
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
