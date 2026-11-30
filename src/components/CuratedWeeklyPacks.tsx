"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { CuratedPackage } from "@/lib/curation-types";
import { PACK_DAYS, packDateLabel } from "@/lib/weekly-packs";
import { currency, addDays } from "@/lib/domain";
function useWeeklyPackageRefresh() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
}
function Collage({ pack }: { pack: CuratedPackage }) {
  return (
    <div className="curation-collage" data-count={pack.images.length}>
      {pack.images.map((src) => (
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
export function CuratedWeeklyPacksList({
  packages,
}: {
  packages: CuratedPackage[];
}) {
  useWeeklyPackageRefresh();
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
export function CuratedWeeklyPackDetail({ pack }: { pack: CuratedPackage }) {
  useWeeklyPackageRefresh();
  const [days, setDays] = useState([0, 1, 2, 3, 4, 5, 6]),
    [servings, setServings] = useState<1 | 2>(1),
    [notice, setNotice] = useState("");
  const total =
    pack.dailyPrices
      .filter((d) => days.includes(d.dayIndex))
      .reduce((n, d) => n + d.price, 0) * servings;
  const filtered = {
    ...pack,
    images: [
      ...new Set(
        pack.entries
          .filter((e) => days.includes(e.dayIndex))
          .map((e) => pack.recipes.find((r) => r.id === e.recipeId)?.data.image)
          .filter((v): v is string => !!v),
      ),
    ].slice(0, 4),
  };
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
    <section className="ap-wrap wp-detail-wrap wp-styles">
      <Link className="wp-back-link" href="/weekly-packs">
        ← Xem các gói của tuần
      </Link>
      <div className="wp-detail-top">
        <div className="wp-gallery">
          <Collage pack={filtered} />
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
          {notice && <p role="status">{notice}</p>}
          <section className="wp-fixed-menu">
            <h2>Thực đơn theo ngày đã chọn</h2>
            {!days.length ? (
              <p>Chọn ngày ăn để xem món.</p>
            ) : (
              <div className="wp-calendar-frame">
                <table className="wp-fixed-calendar">
                  <caption>{pack.name}</caption>
                  <colgroup>
                    <col className="wp-date-column" />
                    <col />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Ngày ăn</th>
                      <th>
                        <span className="wp-lunch-label">TRƯA</span>
                      </th>
                      <th>
                        <span className="wp-dinner-label">TỐI</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {PACK_DAYS.map(
                      (day, d) =>
                        days.includes(d) && (
                          <tr key={day}>
                            <th scope="row">
                              <span className="wp-day-marker">
                                {day}
                                <time>
                                  {packDateLabel(addDays(pack.week_start, d))}
                                </time>
                              </span>
                            </th>
                            {(["LUNCH", "DINNER"] as const).map((meal) => {
                              const ref = pack.entries.find(
                                (e) => e.dayIndex === d && e.meal === meal,
                              );
                              const r = pack.recipes.find(
                                (r) => r.id === ref?.recipeId,
                              );
                              return (
                                <td key={meal}>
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
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
export function LiveMealCatalog({
  recipes,
}: {
  recipes: import("@/lib/types").Recipe[];
}) {
  const visible = recipes.filter((r) =>
    r.data.openDays.some(
      (day) =>
        day >=
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Ho_Chi_Minh",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(new Date()),
    ),
  );
  return (
    <section className="ap-wrap ap-section wp-styles">
      <h1 className="ap-title">Thực đơn của bếp</h1>
      {!visible.length ? (
        <div className="kitchen-empty">
          <h2>Bếp đang chuẩn bị thực đơn mới</h2>
          <p>
            Món ăn sẽ xuất hiện sau khi nhân viên chọn từ thư viện, duyệt và mở
            bán.
          </p>
        </div>
      ) : (
        <div className="wp-grid">
          {visible.map((r) => (
            <article className="wp-card" key={r.id}>
              <div className="wp-card-media">
                <img src={r.data.image} alt={r.name} />
              </div>
              <div className="wp-card-body">
                <h2>{r.name}</h2>
                <p>{r.data.description}</p>
                <strong>{currency(r.data.price)} / phần</strong>
                <Link href="/weekly-packs">Xem gói ăn theo tuần</Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
