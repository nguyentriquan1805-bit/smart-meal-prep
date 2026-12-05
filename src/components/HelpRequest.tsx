"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { dateLabel } from "@/lib/domain";
import { windowLabel } from "@/lib/delivery-config";
import type { CustomerSupportTicket, SupportTicketCategory } from "@/lib/types";
import type { HelpOrder } from "@/lib/help-center";
import { api, errorText } from "./ui";
import styles from "./HelpCenter.module.css";

const issues: { label: string; category: SupportTicketCategory }[] = [
  { label: "Thiếu nguyên liệu hoặc gia vị", category: "MISSING_SEASONING" },
  { label: "Sai món hoặc thiếu phần", category: "WRONG_ITEM" },
  {
    label: "Nguyên liệu dập hỏng hoặc bao bì hư hỏng",
    category: "DAMAGED_INGREDIENT",
  },
  { label: "Giao trễ hoặc chưa nhận được hàng", category: "LATE_DELIVERY" },
  { label: "Sự cố thanh toán", category: "OTHER" },
  { label: "An toàn thực phẩm", category: "OTHER" },
  { label: "Yêu cầu khác", category: "OTHER" },
];
const process = [
  ["Tiếp nhận", "Hệ thống cấp mã tham chiếu sau khi gửi thành công."],
  [
    "Phân loại",
    "Bếp xác định nhóm vấn đề và ưu tiên đánh giá sự cố an toàn thực phẩm.",
  ],
  ["Xác minh", "Đối chiếu đơn hàng, phiếu đóng gói và thông tin bàn giao."],
  [
    "Đề xuất phương án",
    "Bếp thông báo phương án phù hợp và cập nhật kết quả sau khi xử lý.",
  ],
];

export default function HelpRequest({
  orders,
  initialOrderId,
}: {
  orders: HelpOrder[];
  initialOrderId?: string;
}) {
  const [orderId, setOrderId] = useState(initialOrderId ?? "");
  const [deliveryId, setDeliveryId] = useState("");
  const [mealId, setMealId] = useState("");
  const [issue, setIssue] = useState(0);
  const [ticket, setTicket] = useState<CustomerSupportTicket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sending = useRef(false);
  const order = orders.find((item) => item.id === orderId);
  const delivery = order?.deliveries.find((item) => item.id === deliveryId);
  const meals = order?.meals.filter(
    (meal) =>
      !delivery ||
      (meal.deliveryId
        ? meal.deliveryId === delivery.id
        : meal.deliveryDay === delivery.day && meal.shift === delivery.shift),
  );
  const meal = meals?.find((item) => item.id === mealId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    const description = String(
      new FormData(event.currentTarget).get("description") ?? "",
    ).trim();
    if (description.length < 8) {
      setError("Mô tả cần ít nhất 8 ký tự.");
      return;
    }
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const selected = issues[issue];
      const result = await api("support/create", {
        orderId: order?.id ?? null,
        deliveryId: delivery?.id ?? null,
        category: selected.category,
        subject: selected.label,
        description: meal
          ? `Món liên quan: ${meal.name}\n${description}`
          : description,
      });
      if (typeof result?.ticket?.id !== "string" || !result.ticket.id) {
        throw new Error("Không nhận được mã yêu cầu từ hệ thống.");
      }
      setTicket(result.ticket);
    } catch (err) {
      setError(errorText(err));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const orderHref = order
    ? `/orders/${encodeURIComponent(order.id)}`
    : "/orders";
  return (
    <>
      <header className={styles.requestHeader}>
        <h1>Gửi yêu cầu hỗ trợ</h1>
        <p>
          Chọn đơn hàng, lượt giao và loại vấn đề để bếp À POINT kiểm tra đúng
          phần ăn.
        </p>
      </header>
      <div className={styles.requestColumns}>
        {ticket ? (
          <section
            className={styles.confirmation}
            role="status"
            aria-live="polite"
          >
            <h2>Đã tiếp nhận yêu cầu</h2>
            <p>
              Mã tham chiếu của bạn: <strong>{ticket.id}</strong>
            </p>
            <ol className={styles.progress}>
              {process.map(([label], i) => (
                <li key={label} aria-current={i === 0 ? "step" : undefined}>
                  {i + 1}. {label}
                </li>
              ))}
            </ol>
            <dl>
              <div>
                <dt>Mã đơn hàng</dt>
                <dd>{ticket.order_id ?? "Hỗ trợ chung"}</dd>
              </div>
              {delivery && (
                <div>
                  <dt>Lượt giao</dt>
                  <dd>
                    {dateLabel(delivery.day)} ·{" "}
                    {windowLabel(delivery.delivery_window, delivery.shift)}
                  </dd>
                </div>
              )}
              {meal && (
                <div>
                  <dt>Món liên quan</dt>
                  <dd>{meal.name}</dd>
                </div>
              )}
              <div>
                <dt>Loại vấn đề</dt>
                <dd>{ticket.subject}</dd>
              </div>
            </dl>
            <div className={styles.actions}>
              <button
                className={styles.secondary}
                type="button"
                onClick={() => setTicket(null)}
              >
                Gửi thêm yêu cầu khác
              </button>
              <a href={orderHref} className={styles.primary}>
                Quay về Đơn hàng
              </a>
            </div>
          </section>
        ) : (
          <form className={styles.form} onSubmit={submit} aria-busy={busy}>
            <div className={styles.formField}>
              <label htmlFor="help-order">Mã đơn hàng</label>
              <select
                id="help-order"
                value={orderId}
                disabled={busy}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setDeliveryId("");
                  setMealId("");
                }}
              >
                <option value="">Hỗ trợ chung (không gắn đơn)</option>
                {orders.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.id}
                  </option>
                ))}
              </select>
            </div>
            {order && (
              <div className={styles.formPair}>
                <div className={styles.formField}>
                  <label htmlFor="help-delivery">Lượt giao bị ảnh hưởng</label>
                  <select
                    id="help-delivery"
                    value={deliveryId}
                    disabled={busy}
                    onChange={(e) => {
                      setDeliveryId(e.target.value);
                      setMealId("");
                    }}
                  >
                    <option value="">Toàn bộ đơn hàng</option>
                    {order.deliveries.map((item) => (
                      <option value={item.id} key={item.id}>
                        {dateLabel(item.day)} ·{" "}
                        {windowLabel(item.delivery_window, item.shift)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className={styles.formField}>
                  <label htmlFor="help-meal">Món ăn liên quan (nếu có)</label>
                  <select
                    id="help-meal"
                    value={mealId}
                    onChange={(e) => setMealId(e.target.value)}
                    disabled={busy}
                  >
                    <option value="">Không chọn món cụ thể</option>
                    {meals?.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
            <fieldset disabled={busy}>
              <legend>Loại vấn đề bạn đang gặp</legend>
              {issues.map((item, i) => (
                <label key={item.label} className={styles.radio}>
                  <input
                    type="radio"
                    name="issue"
                    value={i}
                    checked={issue === i}
                    onChange={() => setIssue(i)}
                  />
                  {item.label}
                </label>
              ))}
            </fieldset>
            <label>
              Mô tả chi tiết
              <textarea
                name="description"
                minLength={8}
                maxLength={meal ? Math.max(8, 784 - meal.name.length) : 800}
                rows={4}
                required
                disabled={busy}
                placeholder="Ví dụ: Hộp meal kit thiếu gói sốt. Tôi đã kiểm tra nhãn và các túi trong hộp."
              />
            </label>
            <p className={styles.hint}>
              Bạn vẫn có thể gửi yêu cầu sau 24 giờ. Video mở hộp là tùy chọn.
            </p>
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <div className={styles.actions}>
              <button className={styles.primary} type="submit" disabled={busy}>
                {busy ? "Đang gửi…" : "Gửi yêu cầu hỗ trợ"}
              </button>
            </div>
          </form>
        )}
        <aside className={styles.sidebar} id="quy-trinh">
          <section className={styles.panel}>
            <h2>Quy trình bếp xử lý yêu cầu</h2>
            <ol className={styles.steps}>
              {process.map(([label, body], i) => (
                <li key={label}>
                  <span aria-hidden="true">{i + 1}</span>
                  <div>
                    <h3>{label}</h3>
                    <p>{body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
          <section className={styles.callout}>
            <div>
              <h2>Theo dõi yêu cầu</h2>
              <p>
                Xem trạng thái tại mục Hỗ trợ trong Tài khoản hoặc tại đơn hàng
                liên quan.
              </p>
              <Link className={styles.underlined} href="/account?tab=support">
                Mở mục Hỗ trợ trong Tài khoản
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
