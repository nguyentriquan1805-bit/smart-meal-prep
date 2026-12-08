"use client";
import Link from "next/link";
import { useState } from "react";
import SloganMarquee from "./SloganMarquee";
import ScrollReveal from "./ScrollReveal";
import {
  CulinarySteam,
  ReadingProgressBar,
  SampleTicketRow,
  SmartHeaderShell,
  StepStampBadge,
  StepTrackLine,
  TactileFrame,
} from "./MotionPrimitives";
import DishImage from "./DishImage";
import HomeMenuCarousel from "./HomeMenuCarousel";
import AboutPoint from "./AboutPoint";
import HelpCenter from "./HelpCenter";
import { KnowledgeHub, KnowledgeStory } from "./Knowledge";
import { HELP_CENTER, HELP_REQUEST } from "@/lib/help-center";
import DishDetail from "./DishDetail";
import AuthForm from "./AuthForm";
import ShoppingCart, { CartCount } from "./ShoppingCart";
import { DISH_IMAGE_LIBRARY } from "@/lib/dish-image-library";
import type { Session, Meal } from "@/lib/types";
import type { ViewData, AvailableKit } from "@/lib/view";
import { currency, dateLabel, calculateMeal, addDays } from "@/lib/domain";
import {
  api,
  APointLoader,
  errorText,
  Notice,
  Field,
  Drawer,
  MealDetail,
  useGlobalLoading,
} from "./ui";

import Planner from "./MealQuiz";
import Credits from "./Credits";
import { Plan, Checkout, Orders } from "./Commerce";
import Account, { KitGuideView } from "./Account";
import Kitchen from "./Kitchen";
import {
  LiveMealCatalog,
  CuratedWeeklyPacksList,
  CuratedWeeklyPackDetail,
  HomeWeeklyPackages,
  useCatalogRefresh,
} from "./CuratedWeeklyPacks";
function IconPerson() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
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
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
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
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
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
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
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
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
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
function BrandLogo({
  compact = false,
  loading = false,
}: {
  compact?: boolean;
  loading?: boolean;
}) {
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
      {loading ? (
        <APointLoader size="header" tone="cream" label="Đang tải…" />
      ) : (
        <span className="ap-brand-text">À POINT</span>
      )}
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
  const menuRoute =
    route.startsWith("/meal-kits") || route.startsWith("/dishes/");
  const [menu, setMenu] = useState(false);
  const [accountMenu, setAccountMenu] = useState(false);
  const globalLoading = useGlobalLoading();
  const authHref = `/auth?next=${encodeURIComponent(route === "/" ? "/orders" : route)}`;
  return (
    <div
      className={
        route === "/planner" ? "ap-shell ap-shell--planner" : "ap-shell"
      }
    >
      <ReadingProgressBar />
      <a className="skip-link" href="#main">
        Đến nội dung chính
      </a>
      <SmartHeaderShell forceVisible={menu || accountMenu}>
        <div className="ap-header-pill">
          <Link
            href="/"
            className="ap-logo-link"
            aria-label="À POINT Trang chủ"
          >
            <BrandLogo loading={globalLoading} />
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
              className={`ap-nav-link ${menuRoute ? "active" : ""}`}
              aria-current={menuRoute ? "page" : undefined}
            >
              Thực đơn
            </Link>
            <Link
              href="/weekly-packs"
              className={`ap-nav-link ${route.startsWith("/weekly-packs") ? "active" : ""}`}
              aria-current={
                route.startsWith("/weekly-packs") ? "page" : undefined
              }
            >
              Gói ăn theo tuần
            </Link>
            <Link
              href="/planner"
              className={`ap-nav-link ${route === "/planner" ? "active" : ""}`}
              aria-current={route === "/planner" ? "page" : undefined}
            >
              À Point gợi ý
            </Link>
            <Link
              href="/knowledge"
              className={`ap-nav-link ${route.startsWith("/knowledge") ? "active" : ""}`}
              aria-current={route.startsWith("/knowledge") ? "page" : undefined}
            >
              Kiến thức
            </Link>
            <Link
              href="/about"
              className={`ap-nav-link ${route === "/about" ? "active" : ""}`}
              aria-current={route === "/about" ? "page" : undefined}
            >
              Về À Point
            </Link>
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
                      href="/account"
                      onClick={() => setAccountMenu(false)}
                      role="menuitem"
                    >
                      Tài khoản cá nhân
                    </Link>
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
            <Link href="/cart" className="ap-icon-btn" aria-label="Giỏ hàng">
              <IconShoppingBag />
              <CartCount />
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
              className={menuRoute ? "active" : undefined}
            >
              Thực đơn
            </Link>
            <Link
              href="/weekly-packs"
              className={
                route.startsWith("/weekly-packs") ? "active" : undefined
              }
            >
              Gói ăn theo tuần
            </Link>
            <Link
              href="/planner"
              className={route === "/planner" ? "active" : undefined}
            >
              À Point gợi ý
            </Link>
            <Link
              href="/knowledge"
              className={route.startsWith("/knowledge") ? "active" : undefined}
              aria-current={route.startsWith("/knowledge") ? "page" : undefined}
            >
              Kiến thức
            </Link>
            <Link
              href="/about"
              className={route === "/about" ? "active" : undefined}
            >
              Về À Point
            </Link>
            <Link href="/account">Tài khoản cá nhân</Link>
            <Link href="/orders">Đơn hàng</Link>
            <Link href="/credits">Lượt cá nhân hóa</Link>
            {user ? (
              <>
                {user.role === "KITCHEN" && (
                  <Link href="/kitchen">Khu bếp</Link>
                )}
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
      </SmartHeaderShell>
      {kitchen ? (
        <Kitchen route={route} data={data} />
      ) : (
        <main id="main" className="ap-main" tabIndex={-1} key={route}>
          {route === "/" ? (
            <Home data={data} />
          ) : route === "/about" ? (
            <AboutPoint />
          ) : data.knowledge ? (
            data.knowledge.article ? (
              <KnowledgeStory
                article={data.knowledge.article}
                related={data.knowledge.articles.filter(({ id, category }) =>
                  id !== data.knowledge!.article!.id && category === data.knowledge!.article!.category,
                ).slice(0, 3)}
              />
            ) : <KnowledgeHub {...data.knowledge} />
          ) : route === "/meal-kits" ? (
            <LiveMealCatalog
              recipes={data.menuRecipes ?? data.recipes}
              catalogDay={data.catalogDay}
              ingredients={data.ingredients}
            />
          ) : route.startsWith("/dishes/") ? (
            <DishDetail
              key={data.dishRecipe!.id}
              recipe={data.dishRecipe!}
              ingredients={data.ingredients}
              user={user}
            />
          ) : route === "/cart" ? (
            <ShoppingCart
              recipes={data.recipes}
              menuRecipes={data.menuRecipes ?? data.recipes}
              ingredients={data.ingredients}
              weeklyPackages={data.weeklyPackages ?? []}
              catalogDay={data.catalogDay}
              cartStockMap={data.cartStockMap}
              checkoutPreviewAvailable={data.checkoutPreviewAvailable}
              slotStates={data.slotStates}
            />
          ) : route.startsWith("/meal-kits/") ? (
            <Product
              kit={data.kits.find((k) => k.id === route.split("/")[2])!}
              data={data}
            />
          ) : route === "/weekly-packs" ? (
            <CuratedWeeklyPacksList packages={data.weeklyPackages ?? []} />
          ) : route.startsWith("/weekly-packs/") ? (
            <CuratedWeeklyPackDetail
              user={user}
              key={route.split("/")[2]}
              pack={
                data.weeklyPackages!.find((p) => p.id === route.split("/")[2])!
              }
            />
          ) : route === "/planner" ? (
            <Planner
              initial={data.profile}
              firstDay={data.catalogDay!}
              menuSlots={data.plannerSlots ?? []}
              packs={(data.weeklyPackages ?? []).map(pack => ({
                id: pack.id,
                name: pack.name,
                description: pack.description,
                weekStart: pack.week_start,
                image: pack.images[0],
              }))}
              user={user}
              balance={data.credits?.balance}
              resume={data.resumePlanner}
              aiConfigured={data.aiConfigured}
            />
          ) : route.startsWith("/plan/") ? (
            <Plan initial={data.plan!} balance={data.credits?.balance} />
          ) : route.startsWith("/checkout/") ? (
            <Checkout
              initial={data.draft!}
              user={user}
              initialAddresses={data.addresses ?? []}
              initialSlotStates={data.slotStates ?? []}
              checkoutProblem={data.checkoutProblem}
            />
          ) : route === HELP_CENTER || route.startsWith(`${HELP_CENTER}/`) ? (
            <HelpCenter page={route.split("/")[2]} {...data.help} />
          ) : route === "/account" ? (
            <Account
              key={data.accountTab ?? "profile"}
              initial={data.account!}
              initialTab={data.accountTab}
            />
          ) : route.startsWith("/kit/") ? (
            <KitGuideView guide={data.kitGuide!} />
          ) : route.startsWith("/orders") ? (
            <Orders
              orders={data.orders}
              orderId={route.split("/")[2]}
              codes={data.credits?.codes}
              addresses={data.addresses ?? []}
              slotStates={data.slotStates ?? []}
              supportTickets={data.supportTickets ?? []}
              user={user}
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
                  À Point gợi ý
                </Link>
                <Link href="/knowledge" className="ap-footer-link">
                  Kiến thức
                </Link>
                <Link
                  href={route === "/" ? "#ve-a-point" : "/#ve-a-point"}
                  className="ap-footer-link"
                >
                  Về À Point
                </Link>
              </div>
              <div className="ap-footer-help-col">
                <span className="ap-footer-heading">Trung tâm trợ giúp</span>
                <Link
                  href={HELP_CENTER}
                  className="ap-footer-link"
                  aria-current={route === HELP_CENTER ? "page" : undefined}
                >
                  Câu hỏi thường gặp
                </Link>
                <Link
                  href={`${HELP_CENTER}?topic=giao-nhan#topic-articles`}
                  className="ap-footer-link"
                >
                  Giao nhận
                </Link>
                <Link
                  href={`${HELP_CENTER}?topic=doi-lich#topic-articles`}
                  className="ap-footer-link"
                >
                  Đổi lịch &amp; hủy đơn
                </Link>
                <Link
                  href={`${HELP_CENTER}?topic=su-co#topic-articles`}
                  className="ap-footer-link"
                >
                  Sự cố &amp; hoàn tiền
                </Link>
                <Link
                  href={HELP_REQUEST}
                  className="ap-footer-link"
                  aria-current={route === HELP_REQUEST ? "page" : undefined}
                >
                  Gửi yêu cầu hỗ trợ
                </Link>
              </div>
              <div className="ap-footer-contact-col">
                <span className="ap-footer-heading">Liên hệ</span>
                <a className="ap-footer-link" href="mailto:apointxinchao@gmail.com">
                  Email: apointxinchao@gmail.com
                </a>
                <a className="ap-footer-link num" href="tel:0787220349">
                  Hotline: 0787220349 (08:00 – 20:00)
                </a>
              </div>
            </div>
            <div className="ap-footer-bottom">
              <span className="ap-footer-copy">
                © 2026 À POINT Vietnam. Chuẩn từng phần, chất từng bữa.
              </span>
              <span className="ap-footer-city">TP. Hồ Chí Minh</span>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
const STITCH_HOME_IMAGES = {
  hero: "https://lh3.googleusercontent.com/aida/ALJJyrBv6Dxn3L5LkHmaEBoH8fLPbvv1hIrDLbzsarMffsZOUCaGfgzfwasNwhT0MX_om7HvgUQRUzFmkLRZVuVanJzPPy1bx90RN8ZozXvi2Jb6mVEL51ymTLDfzsTh5w8izqohFCDHH7aoWAKUGzjFVfsft6fz1ydImWQkit2-6oRuLUpL8QNAxsyjDVaUdld5wfd_bS_UCdQhs2CKh5Fm-4Hzg22JBfZPh2rBlYW0SAtIyvhysankl3br5V492bMLRFIjjkJ38zr9",
  howItWorks:
    "https://lh3.googleusercontent.com/aida/ALJJyrB2-ojz-iSS5JYGyB4rtcuCtuaQsKMHyQ9d7ynKx_SK5SN6bgMoB97laAvfzdRZj_5obzVVnPoWNtzdbbw4Or7lIJrIf9hnaBwFdt3hjPCqtWrkkFf2ncSRB3_MGUELhRYIj9hgxMPz1R6Knt4-Kyxg41JiErLOxcbGJRCNc7UTaIXJf0iY5fuDQkpaZk0RHGyX6lhMJ1nnFQej1pzjvjK1MKulAur2StpCRoLmWLszRtcuJLQI2eVBYSKd5tIUQg",
  story:
    "https://lh3.googleusercontent.com/aida/ALJJyrDSmUfr-hGRm8Tf-ZOr-NnCNOHR8-2r6C38809UpK4ZTOXoq-yiKuT6ycmYL5qZaO2D_nX9ra6toHkTmokFPeZsguOi5FA0tXYUsO5YQ0MdaREMP73cHy5_M6iK2tkBOo8NSgNFluY0kHdDRtLRs2qUAKBkU2rUt8jVplLA5nAtc61gj-YLQyqxDJNJimlmrbPjxr_J3d_lscK5PX3e9U2zdjUYweyeBVHHMO95vZWpntQzuY7ow70gfEeijGIWrecpkw",
  dishes: [
    "https://lh3.googleusercontent.com/aida/ALJJyrAaKp_k-gfaGyTQh_aqy1gmCbxFgbmwfJ2tIUFszxaC0fCUu7_SS2gQWrvGfvfpMAfd4DpVKu09VSgZewy7Xcy6TaATjSCCSCeB-yqv_48zaQwJRuaB9R7LIjIcm-kagoSp4gqY3-qxVFze2Wcx_ZnJ2ix7WN6-zXvegnB9cLEInTlrYAhGMMevBdUYBP-70U6YOKC0Xij-xNbs2uK5N8Df5gpNonsFzUlHEgx-hiLj-H4KWIDQK7AZIPJ8Xxaa0lI",
    "https://lh3.googleusercontent.com/aida/ALJJyrArSwY5nnJCHmx87QPA-1OfnFW7yUhXdiJNH5MMJ7VfacWnWYkas3Xf0Tlz5LeAc7VGxkj2Jfjxah42J8EaW0lYNmdLxQ3_qWKc3ZLfyJRPbtt1JXikeEcSBqnW7Cq_UVchusXwzeWyxDegxzVrtTJfRkGRcPjT6pQ0zIanq9mcsx92Fk2htNahgrqTDKRo5tT9ACjqBfom-hQXkquSaRomp2Sfme0k1Nc81DSCS0R6SC6W2LNvSxHisT_zUtq3rA60Z2iC",
    "https://lh3.googleusercontent.com/aida/ALJJyrAHWWCq7HJQ1lD_oYuCIacwkxwvuTVWC0L92jWTGbmu2m7MCT0_jVh6fa2nZiLEFhxwISVmeuS8cpgRbL7qO3yXv9CvTDl5pbcMnDDLiGeZMY1depck0LwR19jFydnRgV6M-FKx84KDtKTa89X9UG8bv80_NZEijPTkAOyGvkis8aabsj_VgEtwJ9anK2PwQ_iraRxA8qbYZAa_g0GKIyS4vsOLLyZbK3w7lcsJfCUtqMTrxxCp1ed6KSe0hjEO_A",
    "https://lh3.googleusercontent.com/aida/ALJJyrB9IvlMFcbMIp81cgXSO5BN9cOZMPVy72KNRXQ4Rfk5_xmOvoHAzOoHNWZONlDZqBhlNZOYKx9k6DGZpr8GTWTcLcVfzptb0wmjcvCXAzPdrBJLKQWHAhWAcQYtc_PpWelzb_2Cmokxm2chc8smG-RB_V1Scw_bnydvjWWE6fQ7mrGa4SfaiiW0ijoqPmXVUWOjwRSava7TiIZSGj26hxmsqQbmshWlNqs7_yL7vCGQEALib44_3JBM5DQQgVo7a-9K",
  ],
};

const HOME_SAMPLE_SCHEDULE = [
  {
    day: "Thứ 2",
    meals: [
      { code: "M01", name: "Heo xào tiêu đen" },
      { code: "M02", name: "Cá basa hấp gừng" },
    ],
  },
  {
    day: "Thứ 3",
    meals: [
      { code: "M04", name: "Cơm gà gừng cải thìa" },
      { code: "M06", name: "Đậu hũ sốt cà chua" },
    ],
  },
  {
    day: "Thứ 4",
    meals: [
      { code: "M05", name: "Bò xào bông cải xanh" },
      { code: "M03", name: "Trứng xào cà chua" },
    ],
  },
];
function HeroLeafCorner({ className }: { className: string }) {
  return (
    <svg
      className={className}
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 14C3 7.5 7.5 3 14 3C14 9.5 9.5 14 3 14Z"
        stroke="#165B33"
        strokeWidth="1.4"
        fill="#F7F2E6"
      />
      <path
        d="M3 14C6.5 10.5 10 7 14 3"
        stroke="#165B33"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <path
        d="M11 8.5C13.5 6.5 16.5 6 19 6.5C17.5 9.5 15 11 11.5 11"
        stroke="#165B33"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function Home({ data }: { data: ViewData }) {
  useCatalogRefresh();
  return (
    <>
      {/* Section 1: Editorial Hero */}
      <section id="top" className="ap-wrap ap-hero-section">
        <div className="ap-hero-grid">
          <ScrollReveal variant="hero" className="ap-hero-copy">
            <div className="ap-eyebrow-pill">
              <span className="ap-dot ap-dot-red" aria-hidden="true" />
              <span>À POINT · BỮA ĂN ĐÚNG VỚI BẠN</span>
            </div>
            <h1 className="ap-hero-title">Chuẩn từng phần, chất từng bữa.</h1>
            <p className="ap-hero-desc">
              Từ thực đơn hợp khẩu vị đến nguyên liệu được sơ chế và định lượng
              sẵn, À Point giúp bạn bớt đi những công đoạn chuẩn bị mà vẫn giữ
              trọn niềm vui tự tay nấu nướng.
            </p>
            <div className="ap-hero-ctas">
              <Link href="/planner" className="ap-btn-primary">
                Cá nhân hóa theo tuần ngay
              </Link>
              <Link href="/meal-kits" className="ap-btn-secondary">
                Khám phá thực đơn tuần
              </Link>
            </div>
            <div className="ap-tagline-strip">
              <div className="ap-tagline-item">
                <span className="ap-dot ap-dot-green" aria-hidden="true" />
                <span>Everything, at the right point.</span>
              </div>
              <div className="ap-tagline-item">
                <span className="ap-dot ap-dot-red" aria-hidden="true" />
                <span>Bữa ngon bắt đầu từ những điều đúng nhất.</span>
              </div>
            </div>
          </ScrollReveal>

          <ScrollReveal variant="hero" delay={0.1} className="ap-hero-visual">
            <TactileFrame>
              <div className="ap-hero-editorial-frame">
                <CulinarySteam className="ap-hero-steam" />
                <div className="ap-hero-editorial-media">
                  <DishImage
                    candidates={[
                      STITCH_HOME_IMAGES.hero,
                      "/images/m04_c_m_g_g_ng_c_i_th_a.jpeg",
                    ]}
                    alt="Minh họa bộ nguyên liệu nấu ăn À Point trên thớt gỗ"
                    loading="eager"
                    fetchPriority="high"
                  />
                </div>
                <div className="ap-hero-editorial-inset" aria-hidden="true">
                  <HeroLeafCorner className="ap-hero-leaf tl" />
                  <HeroLeafCorner className="ap-hero-leaf tr" />
                  <HeroLeafCorner className="ap-hero-leaf bl" />
                  <HeroLeafCorner className="ap-hero-leaf br" />
                </div>
              </div>
            </TactileFrame>
          </ScrollReveal>
        </div>
      </section>

      {/* Bold Color-Block Slogan Band */}
      <ScrollReveal variant="fade">
        <SloganMarquee />
      </ScrollReveal>

      {/* Section 3: How It Works */}
      <section className="ap-how-section">
        <div className="ap-wrap ap-how-stack">
          <ScrollReveal className="ap-how-copy">
            <span className="ap-badge-pill ap-badge-yellow">
              Cách À Point hoạt động
            </span>
            <h2 className="ap-display-lg">
              Thèm món gì, chọn món đó. Phần chuẩn bị để tụi mình lo!
            </h2>
            <p className="ap-body-lg">
              Bữa cơm nhà ngon lành không cần phải bắt đầu từ buổi sáng đi chợ
              vội vã. Chỉ với 3 bước gọn nhẹ cùng À Point:
            </p>
          </ScrollReveal>

          <div className="ap-steps-grid" aria-label="Ba bước mua meal kit">
            <StepTrackLine />
            <ScrollReveal className="ap-step-card" delay={0}>
              <div className="ap-step-top">
                <StepStampBadge delay={0.05}>Bước 01</StepStampBadge>
                <span className="ap-step-icon">
                  <IconMenuBook />
                </span>
              </div>
              <h3 className="ap-step-title">01. Chọn món hợp gu</h3>
              <p className="ap-step-desc">
                Lướt thực đơn tuần hoặc để À Point gợi ý lịch ăn theo khẩu vị,
                mức calo và thời gian nấu của riêng bạn.
              </p>
            </ScrollReveal>

            <ScrollReveal className="ap-step-card" delay={0.1}>
              <div className="ap-step-top">
                <StepStampBadge delay={0.15}>Bước 02</StepStampBadge>
                <span className="ap-step-icon">
                  <IconInventory />
                </span>
              </div>
              <h3 className="ap-step-title">
                02. Tụi mình sơ chế & giao tận nơi
              </h3>
              <p className="ap-step-desc">
                Nguyên liệu tươi trong ngày được nhặt rửa sạch, cắt thái vừa ăn
                và chia sẵn gói gia vị chuẩn vị từng bữa.
              </p>
            </ScrollReveal>

            <ScrollReveal className="ap-step-card" delay={0.2}>
              <div className="ap-step-top">
                <StepStampBadge delay={0.25}>Bước 03</StepStampBadge>
                <span className="ap-step-icon">
                  <IconSkillet />
                </span>
              </div>
              <h3 className="ap-step-title">
                03. Bật bếp thôi, tới lượt bạn rồi!
              </h3>
              <p className="ap-step-desc">
                Mở hộp ra là nấu ngay theo thẻ hướng dẫn từng bước. Gọn gàng sau
                20–25 phút, không thừa thãi, không lỉnh kỉnh.
              </p>
            </ScrollReveal>
          </div>
        </div>
      </section>

      {/* Giới thiệu tính năng gợi ý bữa ăn */}
      <section id="meal-planner" className="ap-wrap ap-section">
        <div className="ap-planner-grid">
          <ScrollReveal className="ap-planner-copy">
            <h2 className="ap-display-lg ap-planner-title">
              <span className="ap-planner-line">Chưa biết tuần này ăn gì?</span>
              <span className="ap-planner-line">
                Để À Point lên lịch cùng bạn nhé!
              </span>
            </h2>
            <p className="ap-body-lg">
              Chọn mục tiêu dinh dưỡng, nguyên liệu ưu tiên và số bữa mỗi tuần.
              À Point sẽ sắp xếp thực đơn phù hợp để bạn duyệt lại trước khi
              đặt.
            </p>
            <div className="ap-hero-ctas">
              <Link href="/planner" className="ap-btn-primary ap-btn-sm">
                Cá nhân hóa theo tuần ngay
              </Link>
            </div>
          </ScrollReveal>

          <ScrollReveal className="ap-sample-board" delay={0.15}>
            <div className="ap-sample-heading">
              <h3 className="font-slogan">Lịch ăn mẫu</h3>
              <span>1.850 kcal/ngày</span>
            </div>
            <p className="ap-sample-meta">
              Cân bằng dinh dưỡng · Trưa & tối · Nấu 20–25 phút
            </p>
            <table className="ap-sample-table">
              <caption className="sr-only">
                Thực đơn trưa và tối mẫu cho ba ngày
              </caption>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Ngày</span>
                  </th>
                  <th scope="col" className="font-slogan">
                    Trưa
                  </th>
                  <th scope="col" className="font-slogan">
                    Tối
                  </th>
                </tr>
              </thead>
              <tbody>
                {HOME_SAMPLE_SCHEDULE.map(({ day, meals }, idx) => (
                  <SampleTicketRow className="ap-sample-day" key={day} index={idx}>
                    <th scope="row" className="ap-sample-weekday font-slogan">
                      {day}
                    </th>
                    {meals.map((dish) => (
                      <td key={dish.code}>
                        <div className="ap-sample-meal">
                          <DishImage
                            candidates={[
                              DISH_IMAGE_LIBRARY.find(
                                (image) => image.code === dish.code,
                              )!.image,
                            ]}
                            alt={dish.name}
                          />
                          <span>{dish.name}</span>
                        </div>
                      </td>
                    ))}
                  </SampleTicketRow>
                ))}
              </tbody>
            </table>
          </ScrollReveal>
        </div>
      </section>

      {/* Section 5: Brand Story */}
      <HomeWeeklyPackages packages={data.weeklyPackages ?? []} />
      <HomeMenuCarousel
        recipes={data.menuRecipes ?? data.recipes}
        ingredients={data.ingredients}
        catalogDay={data.catalogDay}
      />

      <section id="ve-a-point" className="ap-story-section ap-story-teaser">
        <div className="ap-wrap ap-story-grid">
          <ScrollReveal variant="image" delay={0.15} className="ap-story-visual-col">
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
          </ScrollReveal>

          <ScrollReveal className="ap-story-copy-col">
            <div className="ap-story-head">
              <span className="ap-badge-pill ap-badge-red">Về À Point</span>
              <h2 className="ap-headline-lg">
                Bữa ăn bắt đầu trước khi bật bếp.
              </h2>
            </div>

            <p className="ap-body-md">
              Nghĩ món, đi chợ, nhặt rau rồi cân đong gia vị... Có quá nhiều
              việc lặt vặt trước khi một bữa cơm thực sự bắt đầu. À Point chuẩn
              bị sẵn nguyên liệu tươi mỗi ngày, chia định lượng theo từng công
              thức — giữ lại cho bạn phần vui nhất: tự tay nấu một bữa ngon lành
              cho chính mình.
            </p>

            <div className="ap-story-quote-bar">
              <span className="ap-story-quote">
                “Không cần nhiều hơn. Chỉ cần đúng hơn.”
              </span>
              <Link href="/about" className="ap-story-btn">
                Đọc câu chuyện của À Point →
              </Link>
            </div>

            <div className="ap-story-values">
              <ScrollReveal delay={0}>
                <span>01 · Cá nhân hóa theo thể trạng</span>
              </ScrollReveal>
              <ScrollReveal delay={0.1}>
                <span>02 · Định lượng chuẩn từng bữa</span>
              </ScrollReveal>
              <ScrollReveal delay={0.2}>
                <span>03 · Nguyên liệu tươi mỗi ngày</span>
              </ScrollReveal>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </>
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
                  Món &ldquo;{r.name}&rdquo; đang thiếu dữ liệu nguyên liệu
                  trong danh mục kho.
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
            <div style={{ padding: "24px 0", textAlign: "center" }}>
              <APointLoader
                size="md"
                tone="green"
                label="Đang kiểm tra kho và các điều kiện…"
              />
            </div>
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
  const [mode, setMode] = useState<"login" | "register">("login");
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
      <AuthForm
        mode={mode}
        onModeChange={setMode}
        showDemo
        onAuthenticated={(user) => {
          location.href =
            user.role === "KITCHEN" && safeNext === "/orders"
              ? "/kitchen"
              : safeNext;
        }}
      />
    </div>
  );
}
