"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { Session, Meal } from "@/lib/types";
import type { ViewData, AvailableKit } from "@/lib/view";
import { currency, dateLabel, calculateMeal, addDays } from "@/lib/domain";
import {
  api,
  errorText,
  Notice,
  Field,
  Drawer,
  MealDetail,
  tabKeys,
} from "./ui";
import {
  WEEKLY_MENU_DISHES,
  WEEKLY_DAYS,
  normalizeSearchText,
  type WeeklyDish,
  type DayOfWeek,
} from "@/lib/weekly-menu-42";
import Planner from "./MealQuiz";
import Credits from "./Credits";
import { Plan, Checkout, Orders } from "./Commerce";
import Kitchen from "./Kitchen";
import { WeeklyPacksList, WeeklyPackDetail } from "./WeeklyPacks";
function IconPerson() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
      <path
        d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function IconShoppingBag() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 7h12l1 13H5L6 7Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 7V6a3 3 0 0 1 6 0v1"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function IconMenuBook() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 6c-2.2-1.4-5-1.8-8-1.5v14c3-.3 5.8.1 8 1.5m0-14c2.2-1.4 5-1.8 8-1.5v14c-3-.3-5.8.1-8 1.5m0-14v14"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function IconInventory() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 7h16v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M3 4h18v3H3V4Zm6 7h6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function IconSkillet() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3 13h12a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5Zm12 0 6-2M7 9c0-1.5 1-2 1-3.5M11 9c0-1.5 1-2 1-3.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function BrandLogo({ compact = false }: { compact?: boolean }) {
  const size = compact ? 28 : 32;
  return (
    <span className={`ap-brand-logo ${compact ? "compact" : ""}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="18" cy="18" r="14" stroke="#FCFBEC" strokeWidth="4.5" />
        <circle cx="18" cy="18" r="5" fill="#D3160C" />
      </svg>
      <span className="ap-brand-text">À POINT</span>
    </span>
  );
}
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
  const [accountMenu, setAccountMenu] = useState(false);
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
  const authHref = `/auth?next=${encodeURIComponent(route === "/" ? "/orders" : route)}`;
  const orderCount = data.orders?.length ?? 0;
  return (
    <div className="ap-shell">
      <a className="skip-link" href="#main">
        Đến nội dung chính
      </a>
      <header className="ap-header-wrap">
        <div className="ap-header-pill">
          <Link
            href="/"
            className="ap-logo-link"
            aria-label="À POINT Trang chủ"
          >
            <BrandLogo />
          </Link>
          <nav className="ap-nav" aria-label="Điều hướng chính">
            <Link
              href="/"
              className={`ap-nav-link ${route === "/" ? "active" : ""}`}
              aria-current={route === "/" ? "page" : undefined}
            >
              Trang chủ
            </Link>
            <Link
              href="/meal-kits"
              className={`ap-nav-link ${route.startsWith("/meal-kits") ? "active" : ""}`}
              aria-current={route.startsWith("/meal-kits") ? "page" : undefined}
            >
              Thực đơn
            </Link>
            <Link
              href="/weekly-packs"
              className={`ap-nav-link ${route.startsWith("/weekly-packs") ? "active" : ""}`}
              aria-current={route.startsWith("/weekly-packs") ? "page" : undefined}
            >
              Gói ăn theo tuần
            </Link>
            <Link
              href="/planner"
              className={`ap-nav-link ${route === "/planner" ? "active" : ""}`}
              aria-current={route === "/planner" ? "page" : undefined}
            >
              Meal Planner
            </Link>
            <Link
              href={route === "/" ? "#ve-a-point" : "/#ve-a-point"}
              className="ap-nav-link"
            >
              Về À Point
            </Link>
            {user?.role === "KITCHEN" && (
              <Link
                href="/kitchen"
                className={`ap-nav-link ${kitchen ? "active" : ""}`}
                aria-current={kitchen ? "page" : undefined}
              >
                Khu bếp
              </Link>
            )}
          </nav>
          <div className="ap-header-actions">
            <button
              type="button"
              className="ap-mobile-toggle"
              aria-label="Mở menu điều hướng"
              aria-expanded={menu}
              aria-controls="main-navigation"
              onClick={() => setMenu((v) => !v)}
            >
              Menu
            </button>
            {user ? (
              <div className="ap-account-wrap">
                <button
                  type="button"
                  className="ap-icon-btn"
                  aria-label={`Tài khoản: ${user.name}`}
                  aria-expanded={accountMenu}
                  onClick={() => setAccountMenu((v) => !v)}
                >
                  <IconPerson />
                </button>
                {accountMenu && (
                  <div className="ap-account-dropdown" role="menu">
                    <p className="ap-account-name">{user.name}</p>
                    <Link
                      href="/orders"
                      onClick={() => setAccountMenu(false)}
                      role="menuitem"
                    >
                      Đơn hàng
                    </Link>
                    {user.role === "CUSTOMER" && (
                      <Link
                        href="/credits"
                        onClick={() => setAccountMenu(false)}
                        role="menuitem"
                      >
                        Lượt cá nhân hóa
                      </Link>
                    )}
                    {user.role === "KITCHEN" && (
                      <Link
                        href="/kitchen"
                        onClick={() => setAccountMenu(false)}
                        role="menuitem"
                      >
                        Khu bếp
                      </Link>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        await api("auth/logout");
                        location.href = "/";
                      }}
                    >
                      Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link
                href={authHref}
                className="ap-icon-btn"
                aria-label="Tài khoản"
              >
                <IconPerson />
              </Link>
            )}
            <Link
              href="/orders"
              className="ap-icon-btn"
              aria-label={
                orderCount > 0
                  ? `Giỏ hàng, ${orderCount} đơn meal kit`
                  : "Giỏ hàng & Đơn hàng"
              }
            >
              <IconShoppingBag />
              {orderCount > 0 && (
                <span className="ap-badge-num" aria-hidden="true">
                  {orderCount}
                </span>
              )}
            </Link>
          </div>
        </div>
        {menu && (
          <nav
            id="main-navigation"
            className="ap-mobile-drawer"
            onClick={() => setMenu(false)}
            aria-label="Điều hướng di động"
          >
            <Link href="/" className={route === "/" ? "active" : undefined}>
              Trang chủ
            </Link>
            <Link
              href="/meal-kits"
              className={route.startsWith("/meal-kits") ? "active" : undefined}
            >
              Thực đơn
            </Link>
            <Link
              href="/weekly-packs"
              className={route.startsWith("/weekly-packs") ? "active" : undefined}
            >
              Gói ăn theo tuần
            </Link>
            <Link
              href="/planner"
              className={route === "/planner" ? "active" : undefined}
            >
              Meal Planner
            </Link>
            <Link href={route === "/" ? "#ve-a-point" : "/#ve-a-point"}>
              Về À Point
            </Link>
            <Link href="/orders">Đơn hàng</Link>
            <Link href="/credits">Lượt cá nhân hóa</Link>
            {user ? (
              <>
                {user.role === "KITCHEN" && <Link href="/kitchen">Khu bếp</Link>}
                <button
                  type="button"
                  onClick={async () => {
                    await api("auth/logout");
                    location.href = "/";
                  }}
                >
                  Đăng xuất
                </button>
              </>
            ) : (
              <Link href={authHref}>Đăng nhập</Link>
            )}
          </nav>
        )}
      </header>
      {kitchen ? (
        <Kitchen route={route} data={data} />
      ) : (
        <main id="main" className="ap-main" tabIndex={-1} key={route}>
          {route === "/" ? (
            <Home data={data} />
          ) : route === "/meal-kits" ? (
            <KitList data={data} />
          ) : route.startsWith("/meal-kits/") ? (
            <Product
              kit={data.kits.find((k) => k.id === route.split("/")[2])!}
              data={data}
            />
          ) : route === "/weekly-packs" ? (
            <WeeklyPacksList />
          ) : route.startsWith("/weekly-packs/") ? (
            <WeeklyPackDetail
              packId={route.split("/")[2]}
              kits={data.kits}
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
        <footer className="ap-footer">
          <div className="ap-wrap ap-footer-stack">
            <div className="ap-footer-grid">
              <div className="ap-footer-brand-col">
                <div className="ap-footer-brand-row">
                  <BrandLogo compact />
                </div>
                <p className="ap-footer-desc">
                  Dịch vụ meal kit cá nhân hóa tại Việt Nam. Giao nguyên liệu
                  tươi sơ chế sẵn và công thức từng bước để bạn tự tay nấu bữa
                  ngon tại nhà.
                </p>
                <span className="ap-slogan-badge">
                  Everything, at the right point.
                </span>
              </div>
              <div className="ap-footer-nav-col">
                <span className="ap-footer-heading">Khám phá</span>
                <Link href="/" className="ap-footer-link">
                  Trang chủ
                </Link>
                <Link href="/meal-kits" className="ap-footer-link">
                  Thực đơn tuần này
                </Link>
                <Link href="/weekly-packs" className="ap-footer-link">
                  Gói ăn theo tuần
                </Link>
                <Link href="/planner" className="ap-footer-link">
                  Meal Planner
                </Link>
                <Link
                  href={route === "/" ? "#ve-a-point" : "/#ve-a-point"}
                  className="ap-footer-link"
                >
                  Về À Point
                </Link>
              </div>
              <div className="ap-footer-contact-col">
                <span className="ap-footer-heading">Liên hệ &amp; Mạng xã hội</span>
                <span className="ap-footer-link">Email: hello@apoint.vn</span>
                <span className="ap-footer-link num">
                  Hotline: 1900 6868 (08:00 – 20:00)
                </span>
                <div className="ap-footer-socials">
                  <a href="#top" className="ap-footer-social-link">
                    Instagram
                  </a>
                  <a href="#top" className="ap-footer-social-link">
                    Facebook
                  </a>
                  <a href="#top" className="ap-footer-social-link">
                    TikTok
                  </a>
                </div>
              </div>
            </div>
            <div className="ap-footer-bottom">
              <span className="ap-footer-copy">
                © 2026 À POINT Vietnam.{" "}
                <span className="font-slogan">
                  Chuẩn từng phần, chất từng bữa.
                </span>
              </span>
              <span className="ap-footer-city">TP. Hồ Chí Minh • Hà Nội</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
const STITCH_HOME_IMAGES = {
  hero: "https://lh3.googleusercontent.com/aida/ALJJyrBWU_fFnP3WzZLRc0CtaFffYKE4HqTsvR4WUxlztsMeQFqAUNXz01FEmx_5K5gbh1BNYUeEoERVhyzb1MYIuSi-nyoR4CPuDcxGog45OCmQRgTYoMsu6-isM7mDNR5E41vUNvQSQ7syRDE20efTiI6qpNNdSl9dTl-MUPKe94wCb1uywUHSmP0dOexe5La1o246pzk3RBVVbmu3nJ6mMEgsKqomGRfvpIyrP2TPTnnLpgYaR2IL6odn",
  howItWorks:
    "https://lh3.googleusercontent.com/aida/ALJJyrB2-ojz-iSS5JYGyB4rtcuCtuaQsKMHyQ9d7ynKx_SK5SN6bgMoB97laAvfzdRZj_5obzVVnPoWNtzdbbw4Or7lIJrIf9hnaBwFdt3hjPCqtWrkkFf2ncSRB3_MGUELhRYIj9hgxMPz1R6Knt4-Kyxg41JiErLOxcbGJRCNc7UTaIXJf0iY5fuDQkpaZk0RHGyX6lhMJ1nnFQej1pzjvjK1MKulAur2StpCRoLmWLszRtcuJLQI2eVBYSKd5tIUQg",
  story:
    "https://lh3.googleusercontent.com/aida/ALJJyrBPMAv58Qn-8DMEwTdXE5j0-oHL2SDLtFKcoJjytmXk-iMBoqUmuOOVWejH-RxqHNqOuhu4v7auH9qqEfPboCHi-mP14PdiRSbAJKNiRbQVrwnmjmC8GAfqjbgpH2WTH3-bswwErMEF8w0VjOi4DOr6623bYNWYvx3BjnrS5CJ9jM7YgPe582rB2N_htPnYF2myZRt6bi-UJXx0lM9C97YlkrmNiSKi8OaqFP18-vtuOGwcZxAeL5BMC_rWHaFStZS5fnXY",
  dishes: [
    "https://lh3.googleusercontent.com/aida/ALJJyrAaKp_k-gfaGyTQh_aqy1gmCbxFgbmwfJ2tIUFszxaC0fCUu7_SS2gQWrvGfvfpMAfd4DpVKu09VSgZewy7Xcy6TaATjSCCSCeB-yqv_48zaQwJRuaB9R7LIjIcm-kagoSp4gqY3-qxVFze2Wcx_ZnJ2ix7WN6-zXvegnB9cLEInTlrYAhGMMevBdUYBP-70U6YOKC0Xij-xNbs2uK5N8Df5gpNonsFzUlHEgx-hiLj-H4KWIDQK7AZIPJ8Xxaa0lI",
    "https://lh3.googleusercontent.com/aida/ALJJyrArSwY5nnJCHmx87QPA-1OfnFW7yUhXdiJNH5MMJ7VfacWnWYkas3Xf0Tlz5LeAc7VGxkj2Jfjxah42J8EaW0lYNmdLxQ3_qWKc3ZLfyJRPbtt1JXikeEcSBqnW7Cq_UVchusXwzeWyxDegxzVrtTJfRkGRcPjT6pQ0zIanq9mcsx92Fk2htNahgrqTDKRo5tT9ACjqBfom-hQXkquSaRomp2Sfme0k1Nc81DSCS0R6SC6W2LNvSxHisT_zUtq3rA60Z2iC",
    "https://lh3.googleusercontent.com/aida/ALJJyrAHWWCq7HJQ1lD_oYuCIacwkxwvuTVWC0L92jWTGbmu2m7MCT0_jVh6fa2nZiLEFhxwISVmeuS8cpgRbL7qO3yXv9CvTDl5pbcMnDDLiGeZMY1depck0LwR19jFydnRgV6M-FKx84KDtKTa89X9UG8bv80_NZEijPTkAOyGvkis8aabsj_VgEtwJ9anK2PwQ_iraRxA8qbYZAa_g0GKIyS4vsOLLyZbK3w7lcsJfCUtqMTrxxCp1ed6KSe0hjEO_A",
    "https://lh3.googleusercontent.com/aida/ALJJyrB9IvlMFcbMIp81cgXSO5BN9cOZMPVy72KNRXQ4Rfk5_xmOvoHAzOoHNWZONlDZqBhlNZOYKx9k6DGZpr8GTWTcLcVfzptb0wmjcvCXAzPdrBJLKQWHAhWAcQYtc_PpWelzb_2Cmokxm2chc8smG-RB_V1Scw_bnydvjWWE6fQ7mrGa4SfaiiW0ijoqPmXVUWOjwRSava7TiIZSGj26hxmsqQbmshWlNqs7_yL7vCGQEALib44_3JBM5DQQgVo7a-9K",
  ],
};

function resolveHomeImageCandidates(src: string, slotIndex = 0): string[] {
  if (/^https?:\/\//i.test(src) || /^\/images\/m\d{2}_/i.test(src)) {
    return [src, "/images/m04_c_m_g_g_ng_c_i_th_a.jpeg"];
  }
  if (src.includes("kit-open")) {
    return [STITCH_HOME_IMAGES.howItWorks, "/images/m15_c_m_chi_n_tr_ng_c_r_t_b_p_d_a_leo.jpeg"];
  }
  if (src.includes("kit-five")) {
    return [STITCH_HOME_IMAGES.story, "/images/m05_b_x_o_b_ng_c_i_xanh.jpeg"];
  }
  if (src.includes("kit-three") || src.includes("hero")) {
    return [STITCH_HOME_IMAGES.hero, "/images/m04_c_m_g_g_ng_c_i_th_a.jpeg"];
  }
  if (src.includes("ga-gung")) {
    return [STITCH_HOME_IMAGES.dishes[0], "/images/m04_c_m_g_g_ng_c_i_th_a.jpeg"];
  }
  if (src.includes("dau-hu")) {
    return [STITCH_HOME_IMAGES.dishes[1], "/images/m06_u_h_s_t_c_chua_h_nh_l.jpeg"];
  }
  if (src.includes("ca-chua")) {
    return [STITCH_HOME_IMAGES.dishes[1], "/images/m02_c_basa_h_p_g_ng_h_nh_l_c_i_th_a.jpeg"];
  }
  if (src.includes("bo-nam") || src.includes("bun-bo")) {
    return [STITCH_HOME_IMAGES.dishes[2], "/images/m05_b_x_o_b_ng_c_i_xanh.jpeg"];
  }
  if (src.includes("tom")) {
    return [STITCH_HOME_IMAGES.dishes[3], "/images/m12_t_m_s_t_c_chua_h_ng_qu.jpeg"];
  }
  const idx = slotIndex % STITCH_HOME_IMAGES.dishes.length;
  const localFallbacks = [
    "/images/m04_c_m_g_g_ng_c_i_th_a.jpeg",
    "/images/m02_c_basa_h_p_g_ng_h_nh_l_c_i_th_a.jpeg",
    "/images/m05_b_x_o_b_ng_c_i_xanh.jpeg",
    "/images/m12_t_m_s_t_c_chua_h_ng_qu.jpeg",
  ];
  return [STITCH_HOME_IMAGES.dishes[idx], localFallbacks[idx]];
}

function DishImage({
  candidates,
  alt,
  className,
  loading = "lazy",
  fetchPriority,
}: {
  candidates: string[];
  alt: string;
  className?: string;
  loading?: "lazy" | "eager";
  fetchPriority?: "high" | "low" | "auto";
}) {
  const [idx, setIdx] = useState(0);
  const src = candidates[idx] ?? "/images/m01_th_t_heo_x_o_ti_u_en_u_que.jpeg";
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      fetchPriority={fetchPriority}
      onError={() => {
        setIdx((prev) => (prev + 1 < candidates.length ? prev + 1 : prev));
      }}
    />
  );
}
function KitCard({ kit }: { kit: AvailableKit }) {
  return (
    <article className="ap-kit-row-card">
      <Link href={`/meal-kits/${kit.id}`} className="ap-kit-thumb">
        <DishImage
          key={kit.data.image}
          candidates={resolveHomeImageCandidates(kit.data.image)}
          alt={`Bộ nguyên liệu sơ chế của gói ${kit.name.toLowerCase()}`}
        />
      </Link>
      <div className="ap-meal-card-body">
        <span className="ap-badge-pill ap-badge-yellow">
          {kit.data.recipes.length} bữa {kit.data.schedule ? "trưa / tối" : "tối"} · 1–2 phần
        </span>
        <h3 className="ap-meal-title">
          <Link href={`/meal-kits/${kit.id}`}>{kit.name}</Link>
        </h3>
        <p className="ap-meal-desc">{kit.data.description}</p>
        <div className="ap-meal-footer">
          <span className="ap-meal-price">
            {currency(kit.data.price1)}
          </span>
          <Link className="ap-card-btn" href={`/meal-kits/${kit.id}`}>
            Chọn gói
          </Link>
        </div>
      </div>
    </article>
  );
}
function recipeCategories(r: ViewData["recipes"][number]): {
  cats: ("high-protein" | "quick" | "balanced")[];
  badge: string;
  badgeClass: string;
} {
  const partIds = new Set(r.data.parts.map((p) => p.ingredientId));
  const tags = r.data.tags.join(" ").toLowerCase();
  const cats: ("high-protein" | "quick" | "balanced")[] = [];
  const isProtein =
    partIds.has("beef") ||
    partIds.has("chicken") ||
    partIds.has("fish") ||
    partIds.has("shrimp") ||
    tags.includes("bò") ||
    tags.includes("gà") ||
    tags.includes("hải sản");
  const isQuick = r.data.minutes <= 20;
  const isBalanced =
    partIds.has("fish") ||
    partIds.has("tofu") ||
    partIds.has("broccoli") ||
    partIds.has("greens") ||
    tags.includes("chay");
  if (isProtein) cats.push("high-protein");
  if (isQuick) cats.push("quick");
  if (isBalanced || !cats.length) cats.push("balanced");
  if (r.data.minutes <= 15) {
    return { cats, badge: "Nấu nhanh 15p", badgeClass: "ap-badge-orange" };
  }
  if (partIds.has("fish") || tags.includes("cá")) {
    return { cats, badge: "Cân bằng • Omega-3", badgeClass: "ap-badge-green" };
  }
  if (tags.includes("chay") || partIds.has("tofu")) {
    return { cats, badge: "Thanh đạm • Cân bằng", badgeClass: "ap-badge-green" };
  }
  if (partIds.has("shrimp") || tags.includes("hải sản")) {
    return { cats, badge: "Vị cơm nhà", badgeClass: "ap-badge-yellow" };
  }
  return { cats, badge: "Giàu đạm", badgeClass: "ap-badge-yellow" };
}
function Home({ data }: { data: ViewData }) {
  const [filter, setFilter] = useState<
    "all" | "high-protein" | "quick" | "balanced"
  >("all");
  const [detail, setDetail] = useState<Meal | null>(null);
  const enrichedRecipes = data.recipes.map((r) => {
    let meal: Meal | null = null;
    try {
      meal = calculateMeal(r, data.ingredients, 1, {
        day:
          r.data.menuSlot?.day ??
          data.planningDays?.[0] ??
          r.data.openDays?.[0] ??
          "",
        meal: r.data.menuSlot?.meal ?? "DINNER",
      });
    } catch {
      meal = null;
    }
    const meta = recipeCategories(r);
    const matchingKit = data.kits.find((k) => k.data.recipes.includes(r.id));
    return { recipe: r, meal, meta, matchingKit };
  });
  const filteredRecipes = enrichedRecipes
    .filter((item) => filter === "all" || item.meta.cats.includes(filter))
    .slice(0, 4);
  const plannerSlots = enrichedRecipes.slice(0, 4);
  const slotDays = ["Thứ Hai", "Thứ Tư", "Thứ Sáu", "Chủ Nhật"];
  return (
    <>
      {/* Section 1: Editorial Hero */}
      <section id="top" className="ap-wrap ap-hero-section">
        <div className="ap-hero-grid">
          <div className="ap-hero-copy">
            <div className="ap-eyebrow-pill">
              <span className="ap-dot ap-dot-red" aria-hidden="true" />
              <span>À POINT · A PERSONALIZED MEAL-KIT EXPERIENCE</span>
            </div>
            <h1 className="ap-hero-title font-slogan">
              Chuẩn từng phần, chất từng bữa.
            </h1>
            <p className="ap-hero-desc">
              Từ thực đơn hợp khẩu vị đến nguyên liệu được sơ chế và định lượng
              sẵn, À Point giúp bạn bớt đi những công đoạn chuẩn bị mà vẫn giữ
              trọn niềm vui tự tay nấu nướng.
            </p>
            <div className="ap-hero-ctas">
              <Link href="/meal-kits" className="ap-btn-primary">
                Khám phá thực đơn
              </Link>
              <Link href="/planner" className="ap-btn-secondary">
                Để À Point gợi ý nhé!
              </Link>
            </div>
            <div className="ap-tagline-strip">
              <div className="ap-tagline-item strong">
                <span className="ap-dot ap-dot-green" aria-hidden="true" />
                <span>Everything, at the right point.</span>
              </div>
              <div className="ap-tagline-item">
                <span className="ap-dot ap-dot-red" aria-hidden="true" />
                <span>The best meals begin long before the first bite.</span>
              </div>
            </div>
          </div>

          <div className="ap-hero-visual">
            <div className="ap-hero-frame">
              <div className="ap-hero-img-box">
                <DishImage
                  candidates={[
                    STITCH_HOME_IMAGES.hero,
                    "/images/m04_c_m_g_g_ng_c_i_th_a.jpeg",
                  ]}
                  alt="Minh họa bữa ăn hoàn chỉnh cùng nguyên liệu tươi của À Point"
                  loading="eager"
                  fetchPriority="high"
                />
              </div>
              <div className="ap-hero-sticker">
                Chuẩn bị sẵn • Nấu tại nhà
              </div>
              <div className="ap-hero-ticket">
                <div className="ap-ticket-left">
                  <span className="ap-ticket-dot" aria-hidden="true" />
                  <span className="ap-ticket-title">
                    Hộp Meal Kit Cá Nhân Hóa
                  </span>
                </div>
                <span className="ap-ticket-meta">1–2 phần • Đủ gia vị</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bold Color-Block Slogan Band */}
      <div className="ap-slogan-band">
        <div className="ap-wrap ap-slogan-inner">
          <span className="ap-slogan-txt font-slogan">
            Chuẩn từng phần, chất từng bữa
          </span>
          <span className="ap-dot ap-dot-yellow" aria-hidden="true" />
          <span className="ap-slogan-txt font-slogan">
            Everything, at the right point
          </span>
          <span className="ap-dot ap-dot-yellow" aria-hidden="true" />
          <span className="ap-slogan-badge">
            Nguyên liệu tươi sơ chế trong ngày
          </span>
          <span className="ap-dot ap-dot-yellow" aria-hidden="true" />
          <span className="ap-slogan-badge">
            Tự tay nấu ngon không cần đi chợ
          </span>
        </div>
      </div>

      {/* Section 2: Featured Meal Kits & Weekly Menu */}
      <section id="thuc-don" className="ap-wrap ap-section">
        <div className="ap-menu-head">
          <div className="ap-menu-titles">
            <span className="ap-eyebrow-text">Thực đơn tuần này</span>
            <h2 className="ap-headline-lg">Tuần này, mình nấu món gì nhỉ?</h2>
            <p className="ap-body-md">
              Những món ngon đã được chuẩn bị sẵn nguyên liệu, chờ bạn trổ tài.
            </p>
          </div>
          <div
            className="ap-filter-tabs"
            role="tablist"
            aria-label="Lọc thực đơn"
          >
            {(
              [
                ["all", "Tất cả"],
                ["high-protein", "Giàu đạm"],
                ["quick", "Nấu nhanh 15p"],
                ["balanced", "Cân bằng"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`ap-filter-btn ${filter === key ? "active" : ""}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="ap-meal-grid">
          {filteredRecipes.map(({ recipe, meal, meta, matchingKit }, idx) => (
            <article key={recipe.id} className="ap-meal-card">
              <div className="ap-meal-img-box">
                <DishImage
                  key={recipe.data.image}
                  candidates={resolveHomeImageCandidates(recipe.data.image, idx)}
                  alt={`Thành phẩm ${recipe.name.toLowerCase()}`}
                />
              </div>
              <div className="ap-meal-card-body">
                <span className={`ap-badge-pill ${meta.badgeClass}`}>
                  {meta.badge}
                </span>
                <h3 className="ap-meal-title">
                  {matchingKit ? (
                    <Link href={`/meal-kits/${matchingKit.id}`}>
                      {recipe.name}
                    </Link>
                  ) : (
                    recipe.name
                  )}
                </h3>
                <p className="ap-meal-desc">{recipe.data.description}</p>
              </div>
              <div className="ap-meal-meta">
                <span>{recipe.data.minutes} phút</span>
                <span>{meal ? `${meal.kcal} kcal` : "Đủ dinh dưỡng"}</span>
                <span>1–2 phần</span>
              </div>
              <div className="ap-meal-footer">
                <span className="ap-meal-price">
                  {currency(recipe.data.price)}
                </span>
                {meal ? (
                  <button
                    type="button"
                    className="ap-card-btn"
                    onClick={() => setDetail(meal)}
                  >
                    Xem chi tiết
                  </button>
                ) : (
                  <Link
                    href={matchingKit ? `/meal-kits/${matchingKit.id}` : "/meal-kits"}
                    className="ap-card-btn"
                  >
                    Xem chi tiết
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>

        {!!data.kits.length && (
          <div className="ap-kits-sub">
            <h3 className="ap-kits-sub-title">
              Gói meal-kit chuẩn đặt trước theo tuần
            </h3>
            <div className="ap-kits-grid">
              {data.kits.map((k) => (
                <KitCard key={k.id} kit={k} />
              ))}
            </div>
          </div>
        )}

        <div className="ap-menu-cta-wrap">
          <Link href="/meal-kits" className="ap-btn-outline">
            Xem tất cả món ăn
          </Link>
        </div>
      </section>

      {/* Section 3: How It Works */}
      <section className="ap-how-section">
        <div className="ap-wrap ap-how-stack">
          <div className="ap-how-head">
            <div className="ap-how-copy">
              <span className="ap-badge-pill ap-badge-yellow">
                Cách À Point hoạt động
              </span>
              <h2 className="ap-display-lg">
                Một chút chuẩn bị, thêm nhiều niềm vui.
              </h2>
              <p className="ap-body-lg">
                Everything prepared just right, so you can cook your way.
              </p>
            </div>
            <div className="ap-how-visual">
              <div className="ap-how-frame">
                <div className="ap-how-frame-inner">
                  <DishImage
                    candidates={[
                      STITCH_HOME_IMAGES.howItWorks,
                      "/images/m15_c_m_chi_n_tr_ng_c_r_t_b_p_d_a_leo.jpeg",
                    ]}
                    alt="Nguyên liệu đóng gói định lượng sẵn và thẻ công thức À Point"
                  />
                </div>
              </div>
              <svg
                className="ap-how-svg-accent"
                viewBox="0 0 64 64"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M18 46C14 30 26 14 48 14C48 34 34 48 18 46Z"
                  fill="#F1AA1A"
                />
                <path
                  d="M21 44C17 28 29 16 50 16"
                  stroke="#584D38"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <circle cx="46" cy="44" r="8" fill="#D3160C" />
                <circle cx="46" cy="44" r="3" fill="#FCFBEC" />
              </svg>
            </div>
          </div>

          <div className="ap-steps-grid" aria-label="Ba bước mua meal kit">
            <article className="ap-step-card">
              <div className="ap-step-top">
                <span className="ap-step-num">01</span>
                <span className="ap-step-icon">
                  <IconMenuBook />
                </span>
              </div>
              <h3 className="ap-step-title">Chọn món vừa ý.</h3>
              <p className="ap-step-desc">
                Tự chọn món yêu thích hoặc để À Point gợi ý theo nhu cầu của bạn.
              </p>
            </article>

            <article className="ap-step-card">
              <div className="ap-step-top">
                <span className="ap-step-num">02</span>
                <span className="ap-step-icon">
                  <IconInventory />
                </span>
              </div>
              <h3 className="ap-step-title">Nhận nguyên liệu đã sẵn sàng.</h3>
              <p className="ap-step-desc">
                Nguyên liệu được sơ chế, chia khẩu phần và gia vị được định lượng
                theo từng công thức.
              </p>
            </article>

            <article className="ap-step-card">
              <div className="ap-step-top">
                <span className="ap-step-num">03</span>
                <span className="ap-step-icon">
                  <IconSkillet />
                </span>
              </div>
              <h3 className="ap-step-title">Vào bếp thôi!</h3>
              <p className="ap-step-desc">
                Làm theo hướng dẫn, tự tay hoàn thiện món ăn và thưởng thức theo
                cách của bạn.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* Section 4: Meal Planner Highlight */}
      <section id="meal-planner" className="ap-wrap ap-section">
        <div className="ap-planner-grid">
          <div className="ap-planner-copy">
            <span className="ap-badge-pill ap-badge-orange">
              Bạn đã biết mình muốn ăn gì chưa?
            </span>
            <h2 className="ap-display-lg ap-planner-title">
              <span className="ap-planner-line">Hôm nay ăn gì?</span>
              <span className="ap-planner-line">Để À Point gợi ý nhé!</span>
            </h2>
            <p className="ap-body-lg">
              Chia sẻ khẩu vị, ngân sách và mục tiêu của bạn. À Point sẽ gợi ý
              những món phù hợp từ thực đơn hiện có — hoặc tự chọn món theo ý
              bạn từ thực đơn tuần.
            </p>
            <div className="ap-hero-ctas">
              <Link href="/planner" className="ap-btn-primary ap-btn-sm">
                Lên thực đơn cho tôi
              </Link>
              <Link href="/meal-kits" className="ap-btn-secondary ap-btn-sm">
                Xem thực đơn tuần
              </Link>
            </div>
            <div className="ap-planner-subblock">
              <h3>Một bữa cho hôm nay, hay chuẩn bị cho cả tuần?</h3>
              <p>
                Chọn từng meal-kit riêng lẻ hoặc chọn gói 3–5 kit trả trước. Bạn
                chủ động lựa chọn món và lịch giao phù hợp với kế hoạch nấu ăn
                của mình.
              </p>
              <Link href="/meal-kits" className="ap-inline-cta">
                Khám phá các gói meal-kit →
              </Link>
            </div>
          </div>

          <div className="ap-planner-board">
            <div className="ap-planner-status">
              <div className="ap-status-left">
                <span className="ap-dot ap-dot-green" aria-hidden="true" />
                <span>Kế hoạch tuần • 2 người • 4 bữa</span>
              </div>
              <span className="ap-status-right">
                Giao hàng theo ca trưa / chiều tối
              </span>
            </div>

            <div className="ap-slot-grid">
              {plannerSlots.map(({ recipe, meal, meta }, idx) => (
                <button
                  key={recipe.id}
                  type="button"
                  className="ap-slot-card"
                  onClick={() => (meal ? setDetail(meal) : (location.href = "/planner"))}
                >
                  <div className="ap-slot-thumb">
                    <DishImage
                      key={`${recipe.id}-${idx}`}
                      candidates={resolveHomeImageCandidates(recipe.data.image, idx)}
                      alt={recipe.name}
                    />
                  </div>
                  <div className="ap-slot-info">
                    <div className="ap-slot-top">
                      <span className="ap-slot-day">
                        {slotDays[idx] ?? `Ngày ${idx + 1}`}
                      </span>
                      <span className="ap-slot-kcal">
                        {meal ? `${meal.kcal} kcal` : `${recipe.data.minutes} phút`}
                      </span>
                    </div>
                    <h3 className="ap-slot-name">{recipe.name}</h3>
                    <p className="ap-slot-sub">
                      2 phần • {recipe.data.minutes} phút • {meta.badge}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Brand Story */}
      <section id="ve-a-point" className="ap-story-section">
        <div className="ap-wrap ap-story-grid">
          <div className="ap-story-visual-col">
            <div className="ap-story-visual">
              <div className="ap-story-visual-inner">
                <DishImage
                  candidates={[
                    STITCH_HOME_IMAGES.story,
                    "/images/m05_b_x_o_b_ng_c_i_xanh.jpeg",
                  ]}
                  alt="Nguyên liệu tươi theo mùa và các phần gia vị được chuẩn bị bởi À Point"
                />
              </div>
            </div>
          </div>

          <div className="ap-story-copy-col">
            <div className="ap-story-head">
              <span className="ap-badge-pill ap-badge-red">
                Câu chuyện À Point
              </span>
              <h2 className="ap-display-lg">
                Bữa ăn bắt đầu trước khi bật bếp.
              </h2>
            </div>

            <p className="ap-body-lg">
              Đằng sau một bữa ăn tự nấu là nhiều công đoạn hơn chúng ta nghĩ:
              chọn món, mua nguyên liệu, sơ chế và cân đong từng thành phần. À
              Point giúp bạn đơn giản hóa những bước chuẩn bị ấy, để vẫn giữ trọn
              trải nghiệm tự tay nấu nướng.{" "}
              <strong>
                <em>The best meals begin long before the first bite.</em>
              </strong>
            </p>

            <div className="ap-story-quote-bar">
              <span className="ap-story-quote">
                “Không cần nhiều hơn. Chỉ cần đúng hơn.”
              </span>
              <Link href="/planner" className="ap-story-btn">
                Khám phá câu chuyện À Point
              </Link>
            </div>

            <div className="ap-story-closing">
              <h3>The art of getting it just right.</h3>
              <p>
                Không chỉ là chuẩn bị một bộ nguyên liệu. Đó là cách À Point chăm
                chút để mọi thứ trở nên vừa vặn hơn với bạn.
              </p>
            </div>

            <div className="ap-values-grid">
              <div className="ap-value-pill">01 · Personalization</div>
              <div className="ap-value-pill">02 · Precision</div>
              <div className="ap-value-pill">03 · Convenience</div>
              <div className="ap-value-pill">04 · Enjoyment</div>
              <div className="ap-value-pill">05 · Thoughtfulness</div>
              <div className="ap-value-pill">06 · Health &amp; Well-being</div>
            </div>

            <div className="ap-story-bottom-slogans">
              <span className="ap-slogan-txt font-slogan">
                Chuẩn từng phần, chất từng bữa.
              </span>
              <span className="ap-story-bottom-tag">
                Everything, at the right point.
              </span>
            </div>
          </div>
        </div>
      </section>

      {detail && (
        <Drawer title={detail.name} onClose={() => setDetail(null)}>
          <MealDetail meal={detail} />
        </Drawer>
      )}
    </>
  );
}
function IconSearch() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2.2" />
      <path
        d="m16.5 16.5 4 4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function IconFlame() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3s5 4.2 5 9.2a5 5 0 1 1-10 0C7 9.8 8.3 7.5 9.8 6c0 2.1 1.4 3 2.2 3.2-.3-2.1 0-4.4 0-6.2Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function IconClockMini() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 7v5l3 2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function IconIngredients() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 8h12l-1 11H7L6 8Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 8V6a3 3 0 0 1 6 0v2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

type ProteinFilterKey = "all" | "Gà" | "Bò" | "Cá" | "Heo" | "Hải sản" | "Chay";
type SortKey =
  | "default"
  | "time-asc"
  | "kcal-asc"
  | "kcal-desc"
  | "price-asc"
  | "price-desc";

const MENU_PROTEIN_OPTIONS: Exclude<ProteinFilterKey, "all">[] = [
  "Gà",
  "Bò",
  "Cá",
  "Heo",
  "Hải sản",
  "Chay",
];

function matchesMenuProtein(dish: WeeklyDish, filter: ProteinFilterKey) {
  if (filter === "all") return true;
  if (filter === "Gà") return dish.proteinCategories.includes("Gà");
  if (filter === "Bò") return dish.proteinCategories.includes("Bò");
  if (filter === "Cá") return dish.proteinCategories.includes("Cá basa");
  if (filter === "Heo") return dish.proteinCategories.includes("Thịt heo");
  if (filter === "Hải sản") return dish.proteinCategories.includes("Tôm");
  if (filter === "Chay") {
    return dish.proteinCategories.every(
      (p) => p === "Đậu hũ" || p === "Trứng",
    );
  }
  return true;
}

function KitList({ data }: { data: ViewData }) {
  const [pack, setPack] = useState<"single" | "3" | "5">("3");
  const [portions, setPortions] = useState<1 | 2>(2);
  const [search, setSearch] = useState("");
  const [selectedDay, setSelectedDay] = useState<"all" | DayOfWeek>("all");
  const [selectedMeal, setSelectedMeal] = useState<
    "all" | "Bữa Trưa" | "Bữa Tối"
  >("all");
  const [selectedProtein, setSelectedProtein] =
    useState<ProteinFilterKey>("all");
  const [sortBy, setSortBy] = useState<SortKey>("default");
  const [selectedCodes, setSelectedCodes] = useState<string[]>([
    "M01",
    "M02",
    "M05",
  ]);
  const [detail, setDetail] = useState<WeeklyDish | null>(null);
  const [cartNotice, setCartNotice] = useState("");
  const [count, setCount] = useState("all");
  const [day, setDay] = useState("");

  useEffect(() => {
    if (!detail) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDetail(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detail]);

  const dishPrice = (d: WeeklyDish) => (portions === 1 ? d.price1 : d.price2);

  const q = normalizeSearchText(search);
  const filteredDishes = WEEKLY_MENU_DISHES.filter((d) => {
    if (selectedDay !== "all" && d.thu !== selectedDay) return false;
    if (selectedMeal !== "all" && d.buaAn !== selectedMeal) return false;
    if (!matchesMenuProtein(d, selectedProtein)) return false;
    if (q) {
      const hay = normalizeSearchText(
        `${d.maMon} ${d.tenMon} ${d.damChinh} ${d.rauCuChinh} ${d.nguyenLieuTyLe} ${d.thu} ${d.buaAn}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    if (sortBy === "time-asc")
      return a.tongThoiGianPhut - b.tongThoiGianPhut;
    if (sortBy === "kcal-asc")
      return a.kcalChuan100gDam - b.kcalChuan100gDam;
    if (sortBy === "kcal-desc")
      return b.kcalChuan100gDam - a.kcalChuan100gDam;
    if (sortBy === "price-asc") return dishPrice(a) - dishPrice(b);
    if (sortBy === "price-desc") return dishPrice(b) - dishPrice(a);
    return 0;
  });

  const hasFilters =
    Boolean(q) ||
    selectedDay !== "all" ||
    selectedMeal !== "all" ||
    selectedProtein !== "all" ||
    sortBy !== "default";

  function resetFilters() {
    setSearch("");
    setSelectedDay("all");
    setSelectedMeal("all");
    setSelectedProtein("all");
    setSortBy("default");
  }

  function toggleDish(maMon: string) {
    setCartNotice("");
    setSelectedCodes((prev) =>
      prev.includes(maMon) ? prev.filter((x) => x !== maMon) : [...prev, maMon],
    );
  }

  const selectedDishes = selectedCodes
    .map((code) => WEEKLY_MENU_DISHES.find((d) => d.maMon === code))
    .filter((d): d is WeeklyDish => Boolean(d));

  const rawSubtotal = selectedDishes.reduce((sum, d) => sum + dishPrice(d), 0);
  const discountRate = pack === "5" ? 0.12 : pack === "3" ? 0.08 : 0;
  const requiredMin = pack === "5" ? 5 : pack === "3" ? 3 : 1;
  const discountEligible =
    selectedDishes.length >= requiredMin && discountRate > 0;
  const discountAmount = discountEligible
    ? Math.round(rawSubtotal * discountRate)
    : 0;
  const finalTotal = rawSubtotal - discountAmount;

  const packLabel =
    pack === "5"
      ? "Gói 5 hộp"
      : pack === "3"
        ? "Gói 3 hộp"
        : "Mua lẻ từng hộp";

  const targetKit =
    data.kits.find(
      (k) =>
        k.data.recipes.length ===
        (pack === "5"
          ? 5
          : pack === "3"
            ? 3
            : Math.min(3, Math.max(2, selectedDishes.length))),
    ) ?? data.kits[0];

  function handleProceedToCart() {
    if (!selectedDishes.length) {
      setCartNotice("Hãy chọn ít nhất 1 món từ thực đơn bên trái để tiếp tục.");
      return;
    }
    try {
      sessionStorage.setItem(
        "apoint_weekly_selection",
        JSON.stringify({
          pack,
          portions,
          codes: selectedCodes,
          total: finalTotal,
        }),
      );
    } catch {}
    if (targetKit) {
      location.href = `/meal-kits/${targetKit.id}`;
      return;
    }
    location.href = "/planner";
  }

  const kits = data.kits.filter(
    (k) => count === "all" || k.data.recipes.length === Number(count),
  );

  return (
    <div className="ap-wm-page">
      {/* Page Header + Pack Selector */}
      <section className="ap-wm-header">
        <div className="ap-wm-header-copy">
          <span className="ap-wm-eyebrow">
            23/11 – 29/11 • Nguyên liệu tươi sơ chế sẵn
          </span>
          <h1 className="ap-wm-title">Thực đơn tuần (23/11 – 29/11)</h1>
          <p className="ap-wm-subtitle">
            Thực đơn 42 món đổi mới theo từng ngày — mỗi ngày 6 món riêng biệt
            (3 lựa chọn Bữa Trưa &amp; 3 lựa chọn Bữa Tối). Đặt lẻ từng hộp hoặc
            chọn gói 3–5 hộp tùy ý, không ràng buộc gia hạn.
          </p>
        </div>
        <div className="ap-wm-packs" role="group" aria-label="Chọn hình thức mua">
          {(
            [
              ["single", "Mua lẻ từng hộp"],
              ["3", "Gói 3 hộp (-8%)"],
              ["5", "Gói 5 hộp (-12%)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`ap-wm-pack-btn ${pack === id ? "active" : ""}`}
              aria-pressed={pack === id}
              onClick={() => setPack(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* 4-Row Independent Filter Controls */}
      <section className="ap-wm-controls" aria-label="Tìm kiếm và lọc thực đơn">
        {/* Hàng 1 – Ngày */}
        <div className="ap-wm-filter-row">
          <span className="ap-wm-filter-label">Ngày</span>
          <div
            className="ap-wm-filter-strip"
            role="tablist"
            aria-label="Lọc theo ngày trong tuần"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedDay === "all"}
              className={`ap-wm-pill ${selectedDay === "all" ? "active" : ""}`}
              onClick={() => setSelectedDay("all")}
            >
              Tất cả
            </button>
            {WEEKLY_DAYS.map((d) => {
              const [, m, dayNum] = d.ngay.split("-");
              return (
                <button
                  key={d.ngay}
                  type="button"
                  role="tab"
                  aria-selected={selectedDay === d.thu}
                  className={`ap-wm-pill ${selectedDay === d.thu ? "active" : ""}`}
                  onClick={() => setSelectedDay(d.thu)}
                >
                  {`${d.thu} (${dayNum}/${m})`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Hàng 2 – Bữa ăn */}
        <div className="ap-wm-filter-row">
          <span className="ap-wm-filter-label">Bữa ăn</span>
          <div
            className="ap-wm-filter-strip"
            role="tablist"
            aria-label="Lọc theo bữa ăn"
          >
            {(["all", "Bữa Trưa", "Bữa Tối"] as const).map((meal) => (
              <button
                key={meal}
                type="button"
                role="tab"
                aria-selected={selectedMeal === meal}
                className={`ap-wm-pill ${selectedMeal === meal ? "active" : ""}`}
                onClick={() => setSelectedMeal(meal)}
              >
                {meal === "all" ? "Tất cả bữa" : meal}
              </button>
            ))}
          </div>
        </div>

        {/* Hàng 3 – Nhóm đạm */}
        <div className="ap-wm-filter-row">
          <span className="ap-wm-filter-label">Nhóm đạm</span>
          <div
            className="ap-wm-filter-strip"
            role="tablist"
            aria-label="Lọc theo nhóm đạm"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedProtein === "all"}
              className={`ap-wm-pill ${selectedProtein === "all" ? "active" : ""}`}
              onClick={() => setSelectedProtein("all")}
            >
              Tất cả đạm
            </button>
            {MENU_PROTEIN_OPTIONS.map((p) => (
              <button
                key={p}
                type="button"
                role="tab"
                aria-selected={selectedProtein === p}
                className={`ap-wm-pill ${selectedProtein === p ? "active" : ""}`}
                onClick={() => setSelectedProtein(p)}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Hàng 4 – Tiện ích */}
        <div className="ap-wm-filter-row ap-wm-utility-row">
          <span className="ap-wm-filter-label">Tiện ích</span>
          <div className="ap-wm-utility-controls">
            <div className="ap-wm-search-wrap">
              <span className="ap-wm-search-icon">
                <IconSearch />
              </span>
              <input
                id="menu-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm món ăn, nguyên liệu..."
                className="ap-wm-search-input"
                aria-label="Tìm món ăn hoặc nguyên liệu"
              />
              {search && (
                <button
                  type="button"
                  className="ap-wm-search-clear"
                  aria-label="Xóa từ khóa tìm kiếm"
                  onClick={() => setSearch("")}
                >
                  ×
                </button>
              )}
            </div>

            <select
              className="ap-wm-sort-select"
              aria-label="Sắp xếp thực đơn"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
            >
              <option value="default">Sắp xếp: Mặc định</option>
              <option value="time-asc">Nấu nhanh nhất</option>
              <option value="kcal-asc">Kcal thấp đến cao</option>
              <option value="kcal-desc">Kcal cao đến thấp</option>
              <option value="price-asc">Giá thấp đến cao</option>
              <option value="price-desc">Giá cao đến thấp</option>
            </select>

            <div className="ap-wm-count-bar">
              <span>
                Hiển thị <strong>{filteredDishes.length}</strong> /{" "}
                {WEEKLY_MENU_DISHES.length} món
              </span>
              {hasFilters && (
                <button
                  type="button"
                  className="ap-wm-reset-btn"
                  onClick={resetFilters}
                >
                  Xóa bộ lọc
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main 12-Col Grid + Sticky Selected Summary Sidebar */}
      <div className="ap-wm-layout">
        <div>
          <div className="ap-wm-grid">
            {filteredDishes.map((dish) => {
              const isSelected = selectedCodes.includes(dish.maMon);
              const isLunch = dish.buaAn === "Bữa Trưa";
              return (
                <article
                  key={dish.maMon}
                  className={`ap-wm-card ${isSelected ? "is-selected" : ""}`}
                >
                  <button
                    type="button"
                    className="ap-wm-img-btn"
                    onClick={() => setDetail(dish)}
                    aria-label={`Xem chi tiết món ${dish.tenMon}`}
                  >
                    <DishImage
                      key={dish.maMon}
                      candidates={dish.imageCandidates}
                      alt={dish.tenMon}
                      className="ap-wm-img"
                    />
                    <span
                      className={`ap-wm-meal-chip ${isLunch ? "lunch" : "dinner"}`}
                    >
                      {dish.thu} • {dish.buaAn}
                    </span>
                  </button>

                  <h2 className="ap-wm-card-title">
                    <button
                      type="button"
                      className="ap-wm-title-btn"
                      onClick={() => setDetail(dish)}
                    >
                      {dish.tenMon}
                    </button>
                  </h2>

                  <div className="ap-wm-metrics-inline">
                    <span className="ap-wm-metric-item">
                      <IconFlame />
                      {dish.kcalChuan100gDam} kcal
                    </span>
                    <span aria-hidden="true" className="ap-wm-metric-dot">
                      •
                    </span>
                    <span className="ap-wm-metric-item">
                      <IconClockMini />
                      {dish.tongThoiGianPhut} phút
                    </span>
                    <span aria-hidden="true" className="ap-wm-metric-dot">
                      •
                    </span>
                    <span className="ap-wm-metric-item">
                      <IconIngredients />
                      {dish.soNguyenLieu} nguyên liệu
                    </span>
                  </div>

                  <footer className="ap-wm-card-footer">
                    <span className="ap-wm-price">
                      {currency(dishPrice(dish))}
                    </span>
                    <div className="ap-wm-actions">
                      <button
                        type="button"
                        className="ap-wm-btn-detail"
                        onClick={() => setDetail(dish)}
                      >
                        Xem chi tiết
                      </button>
                      <button
                        type="button"
                        className={`ap-wm-btn-select ${isSelected ? "selected" : ""}`}
                        onClick={() => toggleDish(dish.maMon)}
                      >
                        {isSelected ? "Đã chọn" : "Chọn"}
                      </button>
                    </div>
                  </footer>
                </article>
              );
            })}
          </div>

          {!filteredDishes.length && (
            <Notice>
              Không tìm thấy món phù hợp với bộ lọc hiện tại.{" "}
              <button
                type="button"
                className="ap-wm-reset-btn"
                onClick={resetFilters}
              >
                Xem đủ 42 món
              </button>
            </Notice>
          )}
        </div>

        {/* Sticky Selected Meal Summary Sidebar */}
        <aside className="ap-wm-sidebar" aria-label="Tóm tắt hộp meal kit đã chọn">
          <div className="ap-wm-sidebar-head">
            <span className="ap-wm-sidebar-title">
              Hộp đã chọn ({selectedDishes.length})
            </span>
            <span className="ap-wm-badge ap-wm-badge-yellow">
              {packLabel}
            </span>
          </div>

          <div
            className="ap-wm-portion-switch"
            role="group"
            aria-label="Chọn khẩu phần mỗi hộp"
          >
            {([1, 2] as const).map((p) => (
              <button
                key={p}
                type="button"
                className={`ap-wm-portion-btn ${portions === p ? "active" : ""}`}
                onClick={() => setPortions(p)}
              >
                {p} phần / hộp
              </button>
            ))}
          </div>

          <div className="ap-wm-selected-list">
            {selectedDishes.length ? (
              selectedDishes.map((d, index) => (
                <div key={d.maMon} className="ap-wm-selected-row">
                  <div className="ap-wm-selected-meta">
                    <strong>
                      {index + 1}. {d.tenMon} ({portions}p)
                    </strong>
                    <span className="ap-wm-selected-sub">
                      {d.maMon} · {d.thu} · {d.buaAn}
                    </span>
                  </div>
                  <div className="ap-wm-selected-right">
                    <span>{currency(dishPrice(d))}</span>
                    <button
                      type="button"
                      className="ap-wm-remove-btn"
                      aria-label={`Bỏ ${d.tenMon}`}
                      onClick={() => toggleDish(d.maMon)}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))
            ) : (
              <p className="ap-wm-note">
                Chưa chọn hộp nào. Nhấn <strong>Chọn</strong> trên các món từ
                thực đơn 42 món bên trái để tính giá và ưu đãi gói.
              </p>
            )}
          </div>

          {discountRate > 0 && !discountEligible && (
            <p className="ap-wm-note">
              Chọn thêm{" "}
              <strong>{requiredMin - selectedDishes.length} hộp</strong> nữa để
              nhận ưu đãi {packLabel.toLowerCase()} (-
              {Math.round(discountRate * 100)}%).
            </p>
          )}

          <div className="ap-wm-totals">
            {discountRate > 0 && (
              <div className="ap-wm-discount-row">
                <span>
                  Ưu đãi {packLabel.toLowerCase()} (-
                  {Math.round(discountRate * 100)}%)
                </span>
                <span>
                  {discountEligible
                    ? `-${currency(discountAmount)}`
                    : "Chưa đủ hộp"}
                </span>
              </div>
            )}
            <div className="ap-wm-total-row">
              <span>Tạm tính</span>
              <span>{currency(finalTotal)}</span>
            </div>
          </div>

          {cartNotice && <Notice error>{cartNotice}</Notice>}

          <button
            type="button"
            className="ap-wm-cta"
            onClick={handleProceedToCart}
          >
            Tiếp tục tới Giỏ hàng
          </button>

          <Link href="/planner" className="ap-wm-cta-secondary">
            Gợi ý tự động theo Kcal
          </Link>

          <p className="ap-wm-note">
            Không tự động gia hạn. Bạn chọn ngày giao và định lượng kcal ở bước
            tiếp theo.
          </p>
        </aside>
      </div>

      {/* Existing DB Meal Kits + Live Kitchen Recipes */}
      {(data.kits.length > 0 || data.recipes.length > 0) && (
        <section
          className="ap-wm-kits-section"
          aria-label="Gói meal-kit đặt trước"
        >
          {data.kits.length > 0 && (
            <>
              <h2 className="ap-wm-kits-title">
                Gói meal-kit chuẩn đặt trước từ bếp À Point
              </h2>
              <div className="filter-row">
                <Field label="Số bữa">
                  <select
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                  >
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
            </>
          )}
          {data.recipes.length > 0 && (
            <div>
              <p className="ap-wm-note">Món đang mở bán theo lịch bếp hôm nay:</p>
              <div className="ap-wm-live-recipes">
                {data.recipes.map((r) => (
                  <span key={r.id} className="ap-wm-live-chip">
                    {r.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Modal/Popup "Chi tiết món ăn" */}
      {detail && (
        <div
          className="ap-wm-modal-backdrop"
          role="presentation"
          onClick={() => setDetail(null)}
        >
          <div
            className="ap-wm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ap-wm-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ap-wm-modal-head">
              <div>
                <span className="ap-wm-modal-kicker">
                  Chi tiết món ăn • {detail.maMon}
                </span>
                <h2 id="ap-wm-modal-title" className="ap-wm-modal-title">
                  {detail.tenMon}
                </h2>
              </div>
              <button
                type="button"
                className="ap-wm-modal-close"
                aria-label="Đóng chi tiết món ăn"
                onClick={() => setDetail(null)}
              >
                ×
              </button>
            </div>

            <div className="ap-wm-modal-body">
              <div className="ap-wm-detail-hero">
                <DishImage
                  key={detail.maMon}
                  candidates={detail.imageCandidates}
                  alt={`${detail.maMon} - ${detail.tenMon}`}
                />
              </div>

              <div className="ap-wm-modal-tags">
                <span
                  className={`ap-wm-badge ${
                    detail.badgeTone === "green"
                      ? "ap-wm-badge-green"
                      : detail.badgeTone === "orange"
                        ? "ap-wm-badge-orange"
                        : "ap-wm-badge-yellow"
                  }`}
                >
                  {detail.badgeLabel}
                </span>
                <span className="ap-wm-badge ap-wm-badge-green">
                  {detail.buaAn}
                </span>
                <span className="ap-wm-modal-stock">
                  Còn {detail.remainingBoxes} hộp • {detail.thu} ({detail.ngay})
                  • Lựa chọn {detail.luaChon}
                </span>
              </div>

              <div className="ap-wm-detail-grid">
                <div className="ap-wm-detail-stat">
                  <span>Đạm chính</span>
                  <strong>{detail.damChinh}</strong>
                </div>
                <div className="ap-wm-detail-stat">
                  <span>Rau củ chính</span>
                  <strong>{detail.rauCuChinh}</strong>
                </div>
                <div className="ap-wm-detail-stat">
                  <span>Kcal chuẩn (100g đạm)</span>
                  <strong>{detail.kcalChuan100gDam} kcal</strong>
                </div>
                <div className="ap-wm-detail-stat">
                  <span>Thời gian chuẩn bị &amp; nấu</span>
                  <strong>
                    {detail.tongThoiGianPhut} phút (Sơ chế {detail.soChePhut}p ·
                    Nấu {detail.nauPhut}p)
                  </strong>
                </div>
                <div className="ap-wm-detail-stat">
                  <span>Số nguyên liệu</span>
                  <strong>{detail.soNguyenLieu} nguyên liệu</strong>
                </div>
                <div className="ap-wm-detail-stat">
                  <span>Giá hộp ({portions} phần)</span>
                  <strong>{currency(dishPrice(detail))}</strong>
                </div>
              </div>

              {detail.canhBaoDiUng !== "Không" && (
                <div className="ap-wm-detail-allergy">
                  Cảnh báo dị ứng: {detail.canhBaoDiUng}
                </div>
              )}

              <div className="ap-wm-detail-box">
                <h4>Nguyên liệu &amp; Tỷ lệ chuẩn</h4>
                <p>{detail.nguyenLieuTyLe}</p>
              </div>

              <div className="ap-wm-detail-box">
                <h4>Các bước thực hiện</h4>
                <p>{detail.thucHien}</p>
              </div>

              {detail.machNho && (
                <div className="ap-wm-detail-tip">
                  <strong>Mách nhỏ từ bếp À Point:</strong> {detail.machNho}
                </div>
              )}
            </div>

            <div className="ap-wm-modal-foot">
              <button
                type="button"
                className="ap-wm-btn-detail"
                onClick={() => setDetail(null)}
              >
                Đóng
              </button>
              <button
                type="button"
                className="ap-wm-cta"
                onClick={() => {
                  toggleDish(detail.maMon);
                  setDetail(null);
                }}
              >
                {selectedCodes.includes(detail.maMon)
                  ? `Bỏ ${detail.maMon} khỏi danh sách`
                  : `Chọn hộp ${detail.maMon} (${currency(dishPrice(detail))})`}
              </button>
            </div>
          </div>
        </div>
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
