"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { currency } from "@/lib/domain";
import {
  PACK_DAYS,
  currentPackWeek,
  packDateLabel,
  WEEKLY_PACKS,
  packDish,
  packSelection,
} from "@/lib/weekly-packs";
import type { DayOfWeek } from "@/lib/weekly-menu-42";

function useCurrentPackWeek() {
  const [week, setWeek] = useState<ReturnType<typeof currentPackWeek> | null>(
    null,
  );
  useEffect(() => {
    const refresh = () => {
      const next = currentPackWeek();
      setWeek((previous) => (previous?.start === next.start ? previous : next));
    };
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  return week;
}
export function WeeklyPacksList() {
  const week = useCurrentPackWeek();
  return (
    <section className="ap-wrap ap-section wp-styles">
      <div className="ap-section-head">
        <h1 className="ap-title">Gói ăn theo tuần</h1>
        {week && <p className="wp-current-week">Tuần {week.label}</p>}
        <p className="ap-sub">
          Chọn phong cách bạn thích và những ngày cần ăn. Mỗi ngày có sẵn một
          món trưa và một món tối cố định theo gói.
        </p>
      </div>
      <div className="wp-grid">
        {WEEKLY_PACKS.map((pack) => {
          const hero = packDish(pack.menu["Thứ 2"][0])!;
          const fullWeek = packSelection(pack, PACK_DAYS, 1);
          return (
            <Link
              key={pack.id}
              href={"/weekly-packs/" + pack.id}
              className="wp-card"
            >
              <div className="wp-card-media">
                <img src={hero.imageSrc} alt={hero.tenMon} loading="lazy" />
                <span className="wp-card-badge">Tùy chọn ngày ăn</span>
              </div>
              <div className="wp-card-body">
                <h2>{pack.title}</h2>
                <p className="wp-card-sub">{pack.brief}</p>
                <p className="wp-card-meta">
                  Trưa & tối · chọn ngày trong tuần
                </p>
                <p className="wp-card-price">
                  {currency(fullWeek.reduce((sum, m) => sum + m.price, 0))}
                  <small> / 7 ngày · 1 người</small>
                </p>
                <span className="wp-card-cta">
                  Chọn gói & tinh chỉnh ngày →
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function WeeklyPackDetail({ packId }: { packId: string }) {
  const pack = WEEKLY_PACKS.find((p) => p.id === packId)!;
  const week = useCurrentPackWeek();
  const [days, setDays] = useState<DayOfWeek[]>([...PACK_DAYS]);
  const [servings, setServings] = useState<1 | 2>(1);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [activeCode, setActiveCode] = useState(pack.menu["Thứ 2"][0]);
  const [hydrated, setHydrated] = useState(false);
  const storageKey = "mealprep:weekly-pack:v1:" + pack.id;
  const selected = packSelection(pack, days, servings);
  const total = selected.reduce((sum, m) => sum + m.price, 0);
  const gallery = [
    ...new Set(
      PACK_DAYS.filter((day) => days.includes(day)).flatMap(
        (day) => pack.menu[day],
      ),
    ),
  ]
    .slice(0, 5)
    .map((code) => packDish(code)!);
  const activeDish =
    gallery.find((dish) => dish.maMon === activeCode) ?? gallery[0];

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || "null");
      if (
        (saved?.version === 1 ||
          saved?.version === 2 ||
          (saved?.version === 3 &&
            saved.weekStart === currentPackWeek().start)) &&
        saved.packId === pack.id &&
        Array.isArray(saved.days)
      ) {
        setDays(PACK_DAYS.filter((day) => saved.days.includes(day)));
        setServings(saved.servings === 2 ? 2 : 1);
      }
    } catch {
      /* An unavailable cache does not block selection. */
    }
    setHydrated(true);
  }, [pack, storageKey]);

  function changed() {
    setNotice("");
    setError("");
  }
  function toggleDay(day: DayOfWeek) {
    changed();
    setDays((current) =>
      current.includes(day)
        ? current.filter((d) => d !== day)
        : PACK_DAYS.filter((d) => d === day || current.includes(d)),
    );
  }
  function saveSelection() {
    if (!days.length) {
      setError("Chọn ít nhất một ngày ăn để lưu gói.");
      return;
    }
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          version: 3,
          weekStart: currentPackWeek().start,
          packId: pack.id,
          days,
          servings,
        }),
      );
      setError("");
      setNotice(
        "Đã lưu " +
          pack.title +
          " · " +
          days.length +
          " ngày · " +
          selected.length +
          " bữa · " +
          servings +
          " người trong tab này. Lựa chọn này chưa tạo đơn hàng.",
      );
    } catch {
      setError(
        "Trình duyệt chưa lưu được lựa chọn. Hãy cho phép lưu dữ liệu trang và thử lại.",
      );
    }
  }
  return (
    <section className="ap-wrap wp-detail-wrap wp-styles">
      <Link className="wp-back-link" href="/weekly-packs">
        ← Xem 5 phong cách
      </Link>
      <div className="wp-detail-top">
        <div className="wp-gallery">
          <div className="wp-gallery-main">
            {activeDish ? (
              <img src={activeDish.imageSrc} alt={activeDish.tenMon} />
            ) : (
              <p className="wp-empty">Chọn ngày ăn để xem ảnh món trong gói.</p>
            )}
          </div>
          <p className="wp-image-caption">
            {activeDish && (
              <>
                {activeDish.maMon} · {activeDish.tenMon}
              </>
            )}
          </p>
          <div className="wp-gallery-thumbs">
            {gallery.map((dish) => (
              <button
                type="button"
                key={dish.maMon}
                className={
                  "wp-thumb-btn " +
                  (activeDish?.maMon === dish.maMon ? "active" : "")
                }
                aria-label={"Xem ảnh " + dish.tenMon}
                aria-pressed={activeDish?.maMon === dish.maMon}
                onClick={() => setActiveCode(dish.maMon)}
              >
                <img src={dish.imageSrc} alt="" />
              </button>
            ))}
          </div>
        </div>
        <div className="wp-info">
          <h1>{pack.title}</h1>
          <p className="wp-info-sub">{pack.brief}</p>
          {week && <p className="wp-current-week">Tuần {week.label}</p>}

          <fieldset className="wp-day-options">
            <legend>Chọn ngày ăn</legend>
            <div className="wp-quick-days">
              {[3, 4, 5, 6, 7].map((count) => (
                <button
                  type="button"
                  key={count}
                  className="secondary"
                  onClick={() => {
                    changed();
                    setDays(PACK_DAYS.slice(0, count));
                  }}
                >
                  {count} ngày
                </button>
              ))}
            </div>
            <div className="wp-day-checkboxes">
              {PACK_DAYS.map((day) => (
                <label
                  key={day}
                  className={days.includes(day) ? "selected" : ""}
                >
                  <input
                    type="checkbox"
                    aria-label={day}
                    aria-describedby={
                      week ? "wp-date-" + PACK_DAYS.indexOf(day) : undefined
                    }
                    checked={days.includes(day)}
                    onChange={() => toggleDay(day)}
                  />
                  <span className="wp-day-date">
                    {day}
                    {week && (
                      <time
                        id={"wp-date-" + PACK_DAYS.indexOf(day)}
                        dateTime={week.dates[day]}
                      >
                        {packDateLabel(week.dates[day])}
                      </time>
                    )}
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
                    name="wp-servings"
                    checked={servings === n}
                    onChange={() => {
                      changed();
                      setServings(n);
                    }}
                  />
                  {n} người
                </label>
              ))}
            </div>
          </fieldset>
          <div className="wp-selection-total" aria-live="polite">
            <span>
              {days.length} ngày · {selected.length} bữa · {servings} người
            </span>
            <strong>{currency(total)}</strong>
          </div>
          <div className="wp-action-buttons">
            <button
              type="button"
              className="wp-btn-cart"
              disabled={!hydrated || !days.length}
              onClick={saveSelection}
            >
              Thêm vào giỏ
            </button>
            <Link href="/planner" className="wp-btn-consult">
              Tư vấn
            </Link>
          </div>
          {notice && (
            <p className="wp-notice" role="status">
              {notice}
            </p>
          )}
          {error && (
            <p className="wp-notice error" role="alert">
              {error}
            </p>
          )}
          <section className="wp-fixed-menu" aria-labelledby="wp-menu-title">
            <h2 id="wp-menu-title">Thực đơn theo ngày đã chọn</h2>

            {!days.length ? (
              <p className="wp-empty" role="status">
                Bạn chưa chọn ngày ăn. Chọn ngày ở trên để xem phần ăn tương
                ứng.
              </p>
            ) : (
              <div className="wp-calendar-frame">
                <table className="wp-fixed-calendar">
                  <caption>
                    {pack.title}
                    {week && <> · Tuần {week.label}</>} · {days.length} ngày
                  </caption>
                  <colgroup>
                    <col className="wp-date-column" />
                    <col />
                    <col />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">Ngày ăn</th>
                      <th scope="col">
                        <span className="wp-lunch-label">TRƯA</span>
                      </th>
                      <th scope="col">
                        <span className="wp-dinner-label">TỐI</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {PACK_DAYS.filter((day) => days.includes(day)).map(
                      (day) => (
                        <tr key={day} data-day={day}>
                          <th scope="row">
                            <span className="wp-day-marker">
                              {day}
                              {week && (
                                <time dateTime={week.dates[day]}>
                                  {packDateLabel(week.dates[day])}
                                </time>
                              )}
                            </span>
                          </th>
                          {([0, 1] as const).map((index) => {
                            const dish = packDish(pack.menu[day][index])!;
                            return (
                              <td
                                key={index}
                                data-code={dish.maMon}
                                data-meal={index === 0 ? "LUNCH" : "DINNER"}
                              >
                                <figure>
                                  <img
                                    src={dish.imageSrc}
                                    alt={dish.tenMon}
                                    loading="lazy"
                                  />
                                  <figcaption>
                                    <span className="wp-fixed-code">
                                      {dish.maMon}
                                    </span>
                                    <strong>{dish.tenMon}</strong>
                                  </figcaption>
                                </figure>
                              </td>
                            );
                          })}
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
                <details className="wp-pack-ingredients">
                  <summary>Nguyên liệu và dị ứng các ngày đã chọn</summary>
                  {selected.map((item) => (
                    <section key={item.day + item.meal}>
                      <h3>
                        {item.day} · {item.meal === "LUNCH" ? "Trưa" : "Tối"} ·{" "}
                        {item.dish.tenMon}
                      </h3>
                      <p>{item.dish.nguyenLieuTyLe}</p>
                      <p>
                        <strong>Dị ứng:</strong>{" "}
                        {item.dish.canhBaoDiUng ||
                          "Chưa có thông tin trong danh mục"}
                      </p>
                    </section>
                  ))}
                </details>
                <p className="wp-board-footnote">
                  Hình ảnh minh họa. Mở bán tùy theo nguyên liệu thực nhập và
                  xác nhận của bếp.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}
