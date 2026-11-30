"use client";
import Link from "next/link";
import { useState } from "react";
import {
  WEEKLY_MENU_DISHES,
  type DayOfWeek,
  type WeeklyDish,
} from "@/lib/weekly-menu-42";
import type { ViewData } from "@/lib/view";
import { api, errorText } from "./ui";

export type WeeklyPackDef = {
  id: string;
  daysCount: number;
  title: string;
  subtitle: string;
  weeklyPrice: number;
  monthlyPrice: number;
  dayRangeLabel: string;
  kcalRange: string;
  audienceNote: string;
  highlights: string[];
  days: DayOfWeek[];
};

const ALL_DAYS: DayOfWeek[] = [
  "Thứ 2",
  "Thứ 3",
  "Thứ 4",
  "Thứ 5",
  "Thứ 6",
  "Thứ 7",
  "Chủ nhật",
];

export const WEEKLY_PACKS: WeeklyPackDef[] = [
  {
    id: "goi-3-ngay",
    daysCount: 3,
    title: "GÓI 3 NGÀY — KHỞI ĐỘNG",
    subtitle: "Gói 2 bữa TRƯA - TỐI mỗi ngày (6 bữa / tuần)",
    weeklyPrice: 390000,
    monthlyPrice: 1490000,
    dayRangeLabel: "Thứ 2 đến Thứ 4",
    kcalRange: "1100 – 1350 Kcal",
    audienceNote:
      "* Thích hợp cho người mới bắt đầu ăn cân bằng hoặc bận rộn đầu tuần",
    highlights: [
      "Thực đơn 2 bữa/ngày (Trưa & Tối) với món Việt thanh đạm, đổi món mỗi ngày.",
      "Giao 02 phần ăn tận nơi mỗi ngày, từ Thứ 2 đến Thứ 4.",
      "Calories dao động từ 1100 – 1350 Kcal phù hợp với thể trạng người Châu Á.",
      "Kèm tinh bột phức, ít đường, đảm bảo không bột ngọt, nhiều rau củ và chất đạm.",
    ],
    days: ALL_DAYS.slice(0, 3),
  },
  {
    id: "goi-4-ngay",
    daysCount: 4,
    title: "GÓI 4 NGÀY — NĂNG ĐỘNG",
    subtitle: "Gói 2 bữa TRƯA - TỐI mỗi ngày (8 bữa / tuần)",
    weeklyPrice: 510000,
    monthlyPrice: 1950000,
    dayRangeLabel: "Thứ 2 đến Thứ 5",
    kcalRange: "1150 – 1400 Kcal",
    audienceNote:
      "* Thích hợp cho dân văn phòng muốn duy trì thói quen ăn sạch 4 ngày đầu tuần",
    highlights: [
      "Thực đơn 2 bữa/ngày (Trưa & Tối) cân bằng đạm, xơ và tinh bột tốt.",
      "Giao 02 phần ăn tận nơi mỗi ngày, từ Thứ 2 đến Thứ 5.",
      "Calories dao động từ 1150 – 1400 Kcal phù hợp với thể trạng người Châu Á.",
      "Kèm tinh bột phức, ít đường, đảm bảo không bột ngọt, nhiều rau củ và chất đạm.",
    ],
    days: ALL_DAYS.slice(0, 4),
  },
  {
    id: "goi-5-ngay",
    daysCount: 5,
    title: "GÓI 5 NGÀY — VĂN PHÒNG",
    subtitle: "Gói 2 bữa TRƯA - TỐI mỗi ngày (10 bữa / tuần)",
    weeklyPrice: 625000,
    monthlyPrice: 2380000,
    dayRangeLabel: "Thứ 2 đến Thứ 6",
    kcalRange: "1200 – 1450 Kcal",
    audienceNote:
      "* Thích hợp cho người ăn kiêng bận rộn hoặc theo đuổi chế độ ăn lành mạnh trọn tuần làm việc",
    highlights: [
      "Thực đơn 2 bữa/ngày (Trưa & Tối) đầy đủ dinh dưỡng suốt tuần làm việc.",
      "Giao 02 phần ăn tận nơi mỗi ngày, từ Thứ 2 đến Thứ 6.",
      "Calories dao động từ 1200 – 1450 Kcal phù hợp với thể trạng người Châu Á.",
      "Kèm tinh bột phức, ít đường, đảm bảo không bột ngọt, nhiều rau củ và chất đạm.",
    ],
    days: ALL_DAYS.slice(0, 5),
  },
  {
    id: "goi-6-ngay",
    daysCount: 6,
    title: "GÓI 6 NGÀY — CÂN BẰNG",
    subtitle: "Gói 2 bữa TRƯA - TỐI mỗi ngày (12 bữa / tuần)",
    weeklyPrice: 740000,
    monthlyPrice: 2820000,
    dayRangeLabel: "Thứ 2 đến Thứ 7",
    kcalRange: "1250 – 1500 Kcal",
    audienceNote:
      "* Thích hợp cho người tập luyện đều đặn hoặc muốn kiểm soát khẩu phần cả thứ Bảy",
    highlights: [
      "Thực đơn 2 bữa/ngày (Trưa & Tối) phong phú từ Thứ 2 đến Thứ 7.",
      "Giao 02 phần ăn tận nơi mỗi ngày, từ Thứ 2 đến Thứ 7.",
      "Calories dao động từ 1250 – 1500 Kcal phù hợp với thể trạng người Châu Á.",
      "Kèm tinh bột phức, ít đường, đảm bảo không bột ngọt, nhiều rau củ và chất đạm.",
    ],
    days: ALL_DAYS.slice(0, 6),
  },
  {
    id: "goi-7-ngay",
    daysCount: 7,
    title: "GÓI FULL — 7 NGÀY",
    subtitle: "Gói 2 bữa TRƯA - TỐI trọn tuần (14 bữa / tuần)",
    weeklyPrice: 825000,
    monthlyPrice: 3150000,
    dayRangeLabel: "Thứ 2 đến Chủ nhật",
    kcalRange: "1300 – 1500 Kcal",
    audienceNote:
      "* Thích hợp cho người ăn kiêng bận rộn hoặc theo đuổi chế độ ăn lâu dài trọn 7 ngày",
    highlights: [
      "Thực đơn 2 bữa/ngày (Trưa & Tối) trọn vẹn cả tuần không lo lặp món.",
      "Giao 02 phần ăn tận nơi mỗi ngày, từ Thứ 2 đến Chủ nhật.",
      "Calories dao động từ 1300 – 1500 Kcal phù hợp với thể trạng người Châu Á.",
      "Kèm tinh bột phức, ít đường, đảm bảo không bột ngọt, nhiều rau củ và chất đạm.",
    ],
    days: ALL_DAYS.slice(0, 7),
  },
];

export const WEEKLY_PACK_IDS = new Set(WEEKLY_PACKS.map((p) => p.id));

function formatVnd(n: number) {
  return n.toLocaleString("en-US") + "đ";
}

function getDishForSlot(
  day: DayOfWeek,
  meal: "Bữa Trưa" | "Bữa Tối",
  choice = 1,
): WeeklyDish | undefined {
  return (
    WEEKLY_MENU_DISHES.find(
      (d) => d.thu === day && d.buaAn === meal && d.luaChon === choice,
    ) || WEEKLY_MENU_DISHES.find((d) => d.thu === day && d.buaAn === meal)
  );
}

function getPackGallery(pack: WeeklyPackDef): WeeklyDish[] {
  const dishes: WeeklyDish[] = [];
  for (const day of pack.days) {
    const lunch = getDishForSlot(day, "Bữa Trưa", 1);
    const dinner = getDishForSlot(day, "Bữa Tối", 1);
    if (lunch) dishes.push(lunch);
    if (dinner && dishes.length < 5) dishes.push(dinner);
    if (dishes.length >= 5) break;
  }
  return dishes.slice(0, 5);
}

export function WeeklyPacksList() {
  return (
    <section className="ap-wrap ap-section">
      <div className="ap-section-head">
        <span className="ap-kicker">GÓI ĂN BÁN SẴN 3–7 NGÀY</span>
        <h1 className="ap-title">Gói ăn theo tuần</h1>
        <p className="ap-sub">
          Chọn sẵn lộ trình 3 đến 7 ngày trong tuần với thực đơn Trưa – Tối cố
          định theo ngày, nguyên liệu tươi sơ chế chuẩn và giao tận nơi. Nhấp vào
          từng gói để xem lịch món chi tiết.
        </p>
      </div>

      <div className="wp-grid">
        {WEEKLY_PACKS.map((pack) => {
          const heroDish = getDishForSlot(pack.days[0], "Bữa Trưa", 1);
          return (
            <Link
              key={pack.id}
              href={`/weekly-packs/${pack.id}`}
              className="wp-card"
            >
              <div className="wp-card-media">
                {heroDish && (
                  <img src={heroDish.imageSrc} alt={pack.title} loading="lazy" />
                )}
                <span className="wp-card-badge">{pack.daysCount} ngày / tuần</span>
              </div>
              <div className="wp-card-body">
                <div className="wp-card-top">
                  <h2>{pack.title}</h2>
                  <strong className="wp-card-price">
                    {formatVnd(pack.weeklyPrice)}
                  </strong>
                </div>
                <p className="wp-card-sub">{pack.subtitle}</p>
                <p className="wp-card-meta">
                  {pack.dayRangeLabel} · {pack.kcalRange}
                </p>
                <span className="wp-card-cta">Xem lịch món &amp; đặt gói →</span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function WeeklyPackDetail({
  packId,
  kits,
}: {
  packId: string;
  kits: ViewData["kits"];
}) {
  const pack = WEEKLY_PACKS.find((p) => p.id === packId) ?? WEEKLY_PACKS[2];
  const gallery = getPackGallery(pack);
  const [activeIdx, setActiveIdx] = useState(0);
  const [cycle, setCycle] = useState<"WEEK" | "MONTH">("WEEK");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const currentPrice = cycle === "WEEK" ? pack.weeklyPrice : pack.monthlyPrice;
  const activeImage = gallery[activeIdx] ?? gallery[0];

  async function addToCart() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const kitMatch =
        kits.find((k) =>
          pack.daysCount >= 5 ? k.id === "nam-bua-toi" : k.id === "ba-bua-toi",
        ) ?? kits[0];

      if (kitMatch && kitMatch.data.openDays.length > 0) {
        const res = await api("drafts/standard", {
          kitId: kitMatch.id,
          day: kitMatch.data.openDays[0],
          servings: 1,
        });
        window.location.assign("/checkout/" + res.id);
        return;
      }

      setNotice(
        `Đã chọn ${pack.title} (${cycle === "WEEK" ? `Gói Tuần - ${pack.daysCount} ngày` : "Gói Tháng (4 tuần)"}) · ${formatVnd(currentPrice)}. Bạn có thể tùy chỉnh thêm tại Meal Planner hoặc liên hệ bếp để chốt lịch giao.`,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="ap-wrap wp-detail-wrap">
      <Link className="wp-back-link" href="/weekly-packs">
        ← Quay lại Gói ăn theo tuần
      </Link>

      <div className="wp-detail-top">
        {/* Cột trái: Ảnh lớn + Thumbnail */}
        <div className="wp-gallery">
          <div className="wp-gallery-main">
            {activeImage && (
              <img src={activeImage.imageSrc} alt={activeImage.tenMon} />
            )}
            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  className="wp-gallery-arrow left"
                  aria-label="Ảnh trước"
                  onClick={() =>
                    setActiveIdx((i) => (i - 1 + gallery.length) % gallery.length)
                  }
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="wp-gallery-arrow right"
                  aria-label="Ảnh tiếp theo"
                  onClick={() => setActiveIdx((i) => (i + 1) % gallery.length)}
                >
                  ›
                </button>
              </>
            )}
          </div>
          <div className="wp-gallery-thumbs">
            {gallery.map((dish, idx) => (
              <button
                type="button"
                key={dish.maMon}
                className={`wp-thumb-btn ${idx === activeIdx ? "active" : ""}`}
                onClick={() => setActiveIdx(idx)}
                aria-label={`Xem ảnh ${dish.tenMon}`}
              >
                <img src={dish.imageSrc} alt={dish.tenMon} />
              </button>
            ))}
          </div>
        </div>

        {/* Cột phải: Thông tin gói + Chọn tuần/tháng + Nút hành động + Lịch thực đơn */}
        <div className="wp-info">
          <div className="wp-info-header">
            <h1>{pack.title}</h1>
            <strong className="wp-info-price">{formatVnd(currentPrice)}</strong>
          </div>

          <p className="wp-info-sub">{pack.subtitle}</p>

          <ul className="wp-highlights">
            {pack.highlights.map((line) => (
              <li key={line}>- {line}</li>
            ))}
          </ul>

          <p className="wp-audience-note">{pack.audienceNote}</p>

          <div className="wp-cycle-radios" role="radiogroup" aria-label="Chu kỳ gói ăn">
            <label className="wp-radio-item">
              <input
                type="radio"
                name="pack-cycle"
                checked={cycle === "WEEK"}
                onChange={() => setCycle("WEEK")}
              />
              <span>Gói Tuần - {pack.daysCount} ngày</span>
            </label>
            <label className="wp-radio-item">
              <input
                type="radio"
                name="pack-cycle"
                checked={cycle === "MONTH"}
                onChange={() => setCycle("MONTH")}
              />
              <span>Gói Tháng (4 tuần)</span>
            </label>
          </div>

          <div className="wp-action-buttons">
            <button
              type="button"
              className="wp-btn-cart"
              disabled={busy}
              onClick={() => void addToCart()}
            >
              {busy ? "Đang xử lý…" : "Thêm vào giỏ"}
            </button>
            <Link href="/planner" className="wp-btn-consult">
              Tư Vấn
            </Link>
          </div>

          {error && <div className="wp-notice error">{error}</div>}
          {notice && <div className="wp-notice">{notice}</div>}

          {/* Bảng lịch thực đơn tuần giống hình mẫu */}
          <div className="wp-menu-board">
            <div className="wp-menu-board-head">
              <span className="wp-pill wp-pill-week">Tuần này</span>
              <span className="wp-pill wp-pill-lunch">TRƯA</span>
              <span className="wp-pill wp-pill-dinner">TỐI</span>
            </div>

            <div className="wp-menu-board-rows">
              {pack.days.map((day) => {
                const lunch = getDishForSlot(day, "Bữa Trưa", 1);
                const dinner = getDishForSlot(day, "Bữa Tối", 1);
                return (
                  <div className="wp-menu-row" key={day}>
                    <div className="wp-day-badge">
                      {day.toUpperCase()}
                    </div>
                    <div className="wp-dish-cell">
                      {lunch && (
                        <>
                          <div className="wp-dish-photo">
                            <img src={lunch.imageSrc} alt={lunch.tenMon} />
                          </div>
                          <span className="wp-dish-name">
                            {lunch.tenMon.toUpperCase()}
                          </span>
                        </>
                      )}
                    </div>
                    <div className="wp-dish-cell">
                      {dinner && (
                        <>
                          <div className="wp-dish-photo">
                            <img src={dinner.imageSrc} alt={dinner.tenMon} />
                          </div>
                          <span className="wp-dish-name">
                            {dinner.tenMon.toUpperCase()}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="wp-board-footnote">
              * HÌNH ẢNH MANG TÍNH CHẤT MINH HỌA, MỘT SỐ MÓN CÓ THỂ THAY ĐỔI TÙY
              THEO TÌNH HÌNH NGUYÊN LIỆU THỰC TẾ
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
