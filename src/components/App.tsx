"use client";
import Link from "next/link";
import { useState } from "react";
import type { Session, Meal } from "@/lib/types";
import type { ViewData, AvailableKit } from "@/lib/view";
import { currency, dateLabel, calculateMeal, addDays } from "@/lib/domain";
import {
  api,
  errorText,
  Leaf,
  Notice,
  Field,
  Drawer,
  MealDetail,
  tabKeys,
} from "./ui";
import Planner from "./MealQuiz";
import Credits from "./Credits";
import { Plan, Checkout, Orders } from "./Commerce";
import Kitchen from "./Kitchen";
export default function App({
  route,
  data,
  user,
  next,
}: {
  route: string;
  data: ViewData;
  user: Session["user"];
  next: string;
}) {
  const kitchen = route.startsWith("/kitchen");
  const [menu, setMenu] = useState(false);
  if (route === "/planner")
    return (
      <>
        <a className="skip-link" href="#main">
          Đến nội dung chính
        </a>
        <main id="main" tabIndex={-1}>
          <Planner
            initial={data.profile}
            days={data.planningDays ?? data.kits[0]?.data.openDays ?? []}
            user={user}
            balance={data.credits?.balance}
            resume={data.resumePlanner}
            aiConfigured={data.aiConfigured}
          />
        </main>
      </>
    );
  return (
    <>
      <a className="skip-link" href="#main">
        Đến nội dung chính
      </a>
      <header className="site-header">
        <div className="container header-inner">
          <Link
            href="/"
            className="brand"
            aria-label="Smart Meal-Prep, trang chủ"
          >
            <Leaf />
            <span>Smart Meal-Prep</span>
          </Link>
          <button
            className="mobile-toggle"
            aria-label="Mở menu điều hướng"
            aria-expanded={menu}
            aria-controls="main-navigation"
            onClick={() => setMenu(!menu)}
          >
            Menu
          </button>
          <nav
            id="main-navigation"
            className={menu ? "mobile-open" : ""}
            onClick={() => setMenu(false)}
            aria-label="Điều hướng chính"
          >
            <Link
              href="/meal-kits"
              aria-current={route.startsWith("/meal-kits") ? "page" : undefined}
            >
              Gói có sẵn
            </Link>
            <Link
              href="/planner"
              aria-current={route === "/planner" ? "page" : undefined}
            >
              Tạo thực đơn
            </Link>
            <Link
              href="/orders"
              aria-current={route.startsWith("/orders") ? "page" : undefined}
            >
              Đơn hàng
            </Link>
            <Link
              href="/credits"
              aria-current={route === "/credits" ? "page" : undefined}
            >
              Lượt cá nhân hóa
            </Link>
            <div className="mobile-account">
              {user ? (
                <>
                  {user.role === "KITCHEN" && (
                    <Link href="/kitchen">Khu bếp</Link>
                  )}
                  <button
                    className="text-button"
                    onClick={async () => {
                      await api("auth/logout");
                      location.href = "/";
                    }}
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <Link href={`/auth?next=${encodeURIComponent(route)}`}>
                  Đăng nhập
                </Link>
              )}
            </div>
          </nav>
          <div className="account">
            {user ? (
              <>
                <span>{user.name}</span>
                {user.role === "KITCHEN" && (
                  <Link href="/kitchen">Khu bếp</Link>
                )}
                <button
                  className="text-button"
                  onClick={async () => {
                    await api("auth/logout");
                    location.href = "/";
                  }}
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <Link
                href={`/auth?next=${encodeURIComponent(route === "/" ? "/orders" : route)}`}
              >
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </header>
      {kitchen ? (
        <Kitchen route={route} data={data} />
      ) : (
        <main id="main" tabIndex={-1} key={route}>
          {route === "/" ? (
            <Home data={data} />
          ) : route === "/meal-kits" ? (
            <KitList data={data} />
          ) : route.startsWith("/meal-kits/") ? (
            <Product
              kit={data.kits.find((k) => k.id === route.split("/")[2])!}
              data={data}
            />
          ) : route === "/planner" ? (
            <Planner
              initial={data.profile}
              days={data.planningDays ?? data.kits[0]?.data.openDays ?? []}
              user={user}
              balance={data.credits?.balance}
              resume={data.resumePlanner}
              aiConfigured={data.aiConfigured}
            />
          ) : route.startsWith("/plan/") ? (
            <Plan initial={data.plan!} balance={data.credits?.balance} />
          ) : route.startsWith("/checkout/") ? (
            <Checkout initial={data.draft!} user={user} />
          ) : route.startsWith("/orders") ? (
            <Orders
              orders={data.orders}
              orderId={route.split("/")[2]}
              codes={data.credits?.codes}
            />
          ) : route === "/credits" ? (
            <Credits initial={data.credits!} returnTo={data.returnTo} />
          ) : (
            <Auth next={next} />
          )}
        </main>
      )}
      {!kitchen && (
        <footer className="site-footer">
          <div className="container footer-inner">
            <div className="brand">
              <Leaf size={24} />
              <span>Smart Meal-Prep</span>
            </div>
            <p>Chuẩn bị chu đáo. Tự nấu theo cách của bạn.</p>
            <small>Demo tại TP.HCM · Thanh toán & giao nhận mô phỏng</small>
          </div>
        </footer>
      )}
    </>
  );
}
function KitCard({ kit }: { kit: AvailableKit }) {
  return (
    <article className="kit-card">
      <Link href={`/meal-kits/${kit.id}`} className="image-link">
        <img
          src={kit.data.image}
          alt={`Bộ nguyên liệu sơ chế của gói ${kit.name.toLowerCase()}`}
          loading="lazy"
        />
      </Link>
      <div className="kit-meta">
        <span>
          {kit.data.recipes.length} bữa{" "}
          {kit.data.schedule ? "trưa / tối" : "tối"} · 1 hoặc 2 phần
        </span>
        <span>Đặt từng lần</span>
      </div>
      <h3>
        <Link href={`/meal-kits/${kit.id}`}>{kit.name}</Link>
      </h3>
      <p>{kit.data.description}</p>
      <div className="kit-bottom">
        <span>
          Từ <strong>{currency(kit.data.price1)}</strong>
        </span>
        <Link className="text-link" href={`/meal-kits/${kit.id}`}>
          Xem gói
        </Link>
      </div>
    </article>
  );
}
function Home({ data }: { data: ViewData }) {
  return (
    <>
      <section className="container hero">
        <div className="hero-copy">
          <h1>
            Bữa nhà,
            <br />
            nguyên liệu
            <br /> đã chuẩn bị.
          </h1>
          <p>
            Chọn gói có sẵn hoặc tạo thực đơn theo khẩu vị. Nhận nguyên liệu đã
            sơ chế, đủ gia vị để tự nấu.
          </p>
          <div className="hero-actions">
            <Link className="btn" href="/meal-kits">
              Xem gói có sẵn
            </Link>
            <Link className="btn secondary" href="/planner">
              Tạo thực đơn cho tôi
            </Link>
          </div>
          <div className="hero-note">
            <Leaf size={20} />
            <span>Sơ chế sẵn. Chia vừa phần. Bạn chỉ việc nấu.</span>
          </div>
        </div>
        <figure className="hero-photo">
          <img
            src="/images/hero.png"
            alt="Thịt bò, nấm, rau củ, gạo và các gói gia vị đã chia trên bàn gỗ"
            fetchPriority="high"
          />
          <figcaption>
            Mỗi bữa ngon bắt đầu từ những nguyên liệu tươi.
          </figcaption>
        </figure>
      </section>
      <div className="container">
        <div className="how-it-works" aria-label="Ba bước mua meal kit">
          {[
            ["Chọn bữa", "Gói sẵn hoặc theo khẩu vị."],
            ["Nhận kit", "Nguyên liệu đã sơ chế, chia phần."],
            ["Tự nấu", "Theo hướng dẫn, trong 15–25 phút."],
          ].map(([title, copy], i) => (
            <div key={title}>
              <span className="step-number">{i + 1}</span>
              <div>
                <h2>{title}</h2>
                <p>{copy}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <section className="container home-section">
        <div className="section-head">
          <div>
            <h2>
              Bữa tối tuần này,
              <br />
              để bếp chuẩn bị.
            </h2>
            <p>Hai gói món Việt, đủ nguyên liệu và gia vị cho từng bữa.</p>
          </div>
          <Link className="text-link" href="/meal-kits">
            Xem tất cả gói
          </Link>
        </div>
        <div className="kit-grid">
          {data.kits.map((k) => (
            <KitCard key={k.id} kit={k} />
          ))}
        </div>
        <p className="caption">
          Giá và lịch mở bán là dữ liệu demo. Phí giao hiển thị riêng trước khi
          đặt.
        </p>
      </section>
      <section className="kit-story">
        <div className="container story-grid">
          <img
            src="/images/kit-open.png"
            alt="Hộp kit mở với thịt, rau, gạo và hai gói gia vị chia riêng"
            loading="lazy"
          />
          <div>
            <h2>
              Mở hộp.
              <br />
              Thảnh thơi vào bếp.
            </h2>
            <p>
              Rau đã rửa. Thịt đã cắt. Gia vị được cân riêng cho đúng công thức.
              Mỗi thành phần nằm trong một hộp nhỏ, để bạn biết mình đang nấu
              gì.
            </p>
            <ul className="plain-list">
              <li>Nguyên liệu và gia vị chia theo 1 hoặc 2 phần</li>
              <li>Hướng dẫn nấu từng bước trong đơn hàng</li>
              <li>Lịch nhận kit rõ cho từng bữa</li>
            </ul>
            <Link className="btn secondary" href="/planner">
              Tạo thực đơn theo khẩu vị
            </Link>
          </div>
        </div>
      </section>
      <section className="container delivery-note">
        <Leaf size={36} />
        <div>
          <h2>Một bếp nhỏ, phục vụ bữa nhà tại TP.HCM.</h2>
          <p>
            Khu vực demo: Quận 1, Quận 3, Bình Thạnh và Phú Nhuận. Ca trưa
            trưa, ca chiều tối. Giao nhận mô phỏng.
          </p>
        </div>
      </section>
    </>
  );
}
function KitList({ data }: { data: ViewData }) {
  const [count, setCount] = useState("all");
  const [day, setDay] = useState("");
  const kits = data.kits.filter(
    (k) => count === "all" || k.data.recipes.length === Number(count),
  );
  return (
    <div className="container page">
      <div className="page-intro">
        <h1>Gói meal kit có sẵn</h1>
        <p>
          Chọn bữa ăn cho tuần. Bếp lo phần sơ chế, bạn giữ niềm vui tự nấu.
        </p>
      </div>
      <div className="filter-row">
        <Field label="Số bữa">
          <select value={count} onChange={(e) => setCount(e.target.value)}>
            <option value="all">Tất cả gói</option>
            <option value="2">2 bữa · trong ngày</option>
            <option value="3">3 bữa</option>
            <option value="5">5 bữa</option>
            <option value="14">14 bữa · trọn tuần</option>
          </select>
        </Field>
        <Field label="Ngày bắt đầu">
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            <option value="">Tất cả lịch mở bán</option>
            {[...new Set(data.kits.flatMap((k) => k.data.openDays))]
              .sort()
              .map((d) => (
                <option key={d} value={d}>
                  {dateLabel(d)}
                </option>
              ))}
          </select>
        </Field>
      </div>
      <div className="kit-grid">
        {kits.map((k) => (
          <div key={k.id}>
            {day &&
              !k.availability
                ?.find((a) => a.servings === 1)
                ?.days.find((d) => d.day === day)?.available && (
                <Notice error>
                  {k.availability
                    ?.find((a) => a.servings === 1)
                    ?.days.find((d) => d.day === day)?.reason ||
                    "Chưa mở bán ngày này"}
                  . Mở gói để chọn ngày khác.
                </Notice>
              )}
            <KitCard kit={k} />
          </div>
        ))}
      </div>
      {!kits.length && (
        <Notice>
          Chưa có gói phù hợp bộ lọc. Chọn số bữa khác để xem gói.
        </Notice>
      )}
    </div>
  );
}
function Product({ kit, data }: { kit: AvailableKit; data: ViewData }) {
  const [servings, setServings] = useState(1);
  const days =
    kit.availability?.find((x) => x.servings === servings)?.days || [];
  const [day, setDay] = useState(days.find((d) => d.available)?.day || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [detail, setDetail] = useState<Meal | null>(null);
  const [selections, setSelections] = useState(kit.data.recipes);
  const [changingSlot, setChangingSlot] = useState<number | null>(null);
  const [alternatives, setAlternatives] = useState<
    { meal: Meal; subtotal: number }[]
  >([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [optionError, setOptionError] = useState("");
  const delta =
    selections.reduce(
      (n, id, i) =>
        n +
        (data.recipes.find((r) => r.id === id)?.data.price ?? 0) -
        (data.recipes.find((r) => r.id === kit.data.recipes[i])?.data.price ??
          0),
      0,
    ) * servings;
  async function openKitReplacement(index: number) {
    setChangingSlot(index);
    setAlternatives([]);
    setOptionError("");
    setLoadingOptions(true);
    try {
      const result = await api("kits/replacement-options", {
        kitId: kit.id,
        servings,
        startDay: day,
        selections,
        slotIndex: index,
      });
      setAlternatives(result.options);
    } catch (error) {
      setOptionError(errorText(error));
    } finally {
      setLoadingOptions(false);
    }
  }
  const selected = days.find((d) => d.day === day);
  async function buy() {
    setBusy(true);
    setError("");
    try {
      const r = await api("drafts/standard", {
        kitId: kit.id,
        servings,
        startDay: day,
        selections,
      });
      location.href = `/checkout/${r.id}`;
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <div className="container page">
      <Link className="back-link" href="/meal-kits">
        Quay lại gói có sẵn
      </Link>
      <div className="product-grid">
        <figure>
          <img
            className="product-image"
            src={kit.data.image}
            alt={`Các bộ nguyên liệu trong gói ${kit.name.toLowerCase()}`}
          />
          <figcaption className="caption">
            Ảnh minh họa bộ kit nhận được. Bạn tự nấu thành phẩm tại nhà.
          </figcaption>
        </figure>
        <div className="product-info">
          <h1>{kit.name}</h1>
          <p>{kit.data.description}</p>
          <div className="product-price">
            {currency(
              (servings === 1 ? kit.data.price1 : kit.data.price2) + delta,
            )}
          </div>
          <p className="small">
            {kit.data.recipes.length} bữa{" "}
            {kit.data.schedule ? "trưa / tối" : "tối"} · đặt một lần · phí giao
            tính riêng
          </p>
          <fieldset>
            <legend>Số phần mỗi bữa</legend>
            <div className="choice-group">
              {[1, 2].map((n) => (
                <label
                  className={`choice ${servings === n ? "selected" : ""}`}
                  key={n}
                >
                  <input
                    type="radio"
                    name="servings"
                    checked={servings === n}
                    onChange={() => setServings(n)}
                  />
                  {n} phần
                </label>
              ))}
            </div>
          </fieldset>
          <Field
            label="Ngày bắt đầu nấu / nhận kit"
            hint={
              kit.data.recipeOptions
                ? "Bữa trưa giao ca trưa; bữa tối giao ca tối đúng ngày nấu."
                : "Mỗi kit được giao cùng ngày dự kiến nấu, ca tối. Có thể chuyển sang ca trưa tại checkout."
            }
          >
            <select value={day} onChange={(e) => setDay(e.target.value)}>
              <option value="" disabled>
                Chọn ngày
              </option>
              {days.map((d) => (
                <option key={d.day} value={d.day}>
                  {dateLabel(d.day)}
                  {!d.available ? " · Hết suất" : ""}
                </option>
              ))}
            </select>
          </Field>
          {selected && !selected.available && (
            <Notice error>
              {selected.reason}. Chọn một ngày khác còn chỗ hoặc{" "}
              <Link href="/meal-kits">xem gói khác</Link>.
            </Notice>
          )}
          {error && <Notice error>{error}</Notice>}
          <button
            className="full"
            disabled={busy || !selected?.available}
            onClick={buy}
          >
            {busy ? "Đang kiểm tra gói…" : "Chọn gói"}
          </button>
          <p className="small">
            Bạn có thể chọn gói và lịch trước khi đăng nhập. Thanh toán mô
            phỏng.
          </p>
        </div>
      </div>
      <section className="product-menu">
        <h2>Trong gói có gì?</h2>
        <p>
          Mỗi kit gồm nguyên liệu, gói gia vị và hướng dẫn nấu. Định lượng bên
          dưới là tổng cho {servings} phần.
        </p>
        <div className={kit.data.schedule ? "kit-meal-grid" : undefined}>
          {selections.map((id, i) => {
            const r = data.recipes.find((r) => r.id === id);
            if (!r)
              return (
                <Notice key={id} error>
                  Món thứ {i + 1} tạm ngừng bán. Chọn gói khác hoặc lịch khác.
                </Notice>
              );
            let meal: ReturnType<typeof calculateMeal> | null = null;
            try {
              meal = calculateMeal(r, data.ingredients, servings, {
                day: addDays(
                  day || kit.data.openDays[0],
                  kit.data.schedule?.[i]?.dayOffset ?? i,
                ),
                meal: kit.data.schedule?.[i]?.meal ?? "DINNER",
              });
            } catch {
              meal = null;
            }
            if (!meal)
              return (
                <Notice key={`${id}-${i}`} error>
                  Món &ldquo;{r.name}&rdquo; đang thiếu dữ liệu nguyên liệu trong danh mục kho.
                </Notice>
              );
            return (
              <article className="meal-row" key={`${id}-${i}`}>
                <img
                  src={r.data.image}
                  alt={`Thành phẩm ${r.name.toLowerCase()}`}
                  loading="lazy"
                />
                <div>
                  <span className="small meal-slot-label">
                    {kit.data.schedule
                      ? `${kit.data.schedule[i].meal === "LUNCH" ? "Bữa trưa" : "Bữa tối"} · ngày ${kit.data.schedule[i].dayOffset + 1}`
                      : `Bữa tối ngày ${i + 1}`}
                  </span>
                  <h3>{r.name}</h3>
                  <p>{r.data.description}</p>
                  <span className="small">
                    {meal.kcal} kcal / phần ước tính · {r.data.minutes} phút ·{" "}
                    {meal.totalWeight} g / kit
                  </span>
                </div>
                <div className="meal-row-actions">
                  <button
                    className="text-button"
                    onClick={() => setDetail(meal)}
                    aria-label={`Xem chi tiết ${r.name}`}
                  >
                    Xem chi tiết
                  </button>
                  {kit.data.recipeOptions && (
                    <button
                      className="text-button"
                      disabled={!day || loadingOptions}
                      onClick={() => void openKitReplacement(i)}
                      aria-label={"Đổi món bữa " + (i + 1)}
                    >
                      Đổi món
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
      {changingSlot !== null && (
        <Drawer
          title="Hai món thay thế cho bữa này"
          onClose={() => setChangingSlot(null)}
        >
          {loadingOptions ? (
            <p>Đang kiểm tra kho và các điều kiện…</p>
          ) : (
            <>
              {optionError && <Notice error>{optionError}</Notice>}
              {!optionError && !alternatives.length && (
                <Notice>
                  Hai món còn lại hiện không đủ kho hoặc không còn mở bán cho
                  lịch này. Giữ món hiện tại hoặc chọn lịch khác.
                </Notice>
              )}
              {alternatives.map((option) => (
                <article
                  className="replacement-option"
                  key={option.meal.recipeId}
                >
                  <h3>{option.meal.name}</h3>
                  <p>
                    {option.meal.kcal} kcal/phần · {option.meal.minutes} phút ·{" "}
                    {currency(option.meal.price)}
                  </p>
                  <p>Tổng tiền kit sau đổi: {currency(option.subtotal)}</p>
                  <button
                    onClick={() => {
                      setSelections((current) =>
                        current.map((id, i) =>
                          i === changingSlot ? option.meal.recipeId : id,
                        ),
                      );
                      setChangingSlot(null);
                    }}
                  >
                    Chọn món này
                  </button>
                </article>
              ))}
              <p className="small">
                Chỉ thay đúng bữa đang chọn. Kho được kiểm tra lại khi xác nhận
                đơn.
              </p>
            </>
          )}
        </Drawer>
      )}
      {detail && (
        <Drawer title={detail.name} onClose={() => setDetail(null)}>
          <MealDetail meal={detail} />
        </Drawer>
      )}
    </div>
  );
}
function Auth({ next }: { next: string }) {
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const safeNext =
    next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")
      ? next
      : "/orders";
  return (
    <div className="container narrow page auth-page">
      <h1>
        {mode === "login"
          ? "Chào bạn, lại vào bếp nhé."
          : "Bắt đầu những bữa nhà."}
      </h1>
      <p>
        Đăng nhập để lưu đơn và xem hướng dẫn nấu. Lựa chọn gói trước đó vẫn
        được giữ.
      </p>
      <div
        className="tabs"
        role="tablist"
        onKeyDown={tabKeys}
        aria-label="Xác thực"
      >
        {[
          ["login", "Đăng nhập"],
          ["register", "Tạo tài khoản"],
        ].map(([m, label]) => (
          <button
            key={m}
            role="tab"
            tabIndex={mode === m ? 0 : -1}
            aria-selected={mode === m}
            onClick={() => {
              setMode(m);
              setError("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const r = await api(`auth/${mode}`, {
              email,
              password,
              name: mode === "register" ? name : undefined,
            });
            location.href =
              r.user.role === "KITCHEN" && safeNext === "/orders"
                ? "/kitchen"
                : safeNext;
          } catch (e) {
            setError(errorText(e));
            setBusy(false);
          }
        }}
      >
        {mode === "register" && (
          <Field label="Họ tên">
            <input
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
        )}
        <Field label="Email">
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label="Mật khẩu" hint="Ít nhất 10 ký tự.">
          <input
            type="password"
            required
            minLength={10}
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </Field>
        {error && <Notice error>{error}</Notice>}
        <button className="full" disabled={busy}>
          {busy
            ? "Đang xác thực…"
            : mode === "login"
              ? "Đăng nhập"
              : "Tạo tài khoản"}
        </button>
      </form>
      <div className="demo-accounts">
        <h2>Dùng thử bản demo</h2>
        <p className="small">
          Chọn vai trò để điền tài khoản mẫu. Mật khẩu: Mealprep123!
        </p>
        <div className="button-row">
          <button
            className="secondary"
            onClick={() => {
              setMode("login");
              setEmail("khach@mealprep.vn");
              setPassword("Mealprep123!");
            }}
          >
            Khách hàng demo
          </button>
          <button
            className="secondary"
            onClick={() => {
              setMode("login");
              setEmail("bep@mealprep.vn");
              setPassword("Mealprep123!");
            }}
          >
            Nhân viên bếp
          </button>
        </div>
      </div>
    </div>
  );
}
