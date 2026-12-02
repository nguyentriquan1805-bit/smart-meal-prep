"use client";
import Link from "next/link";
import { useState } from "react";
import type {
  DraftData,
  Meal,
  Order,
  Session,
  Wallet,
  CreditCode,
} from "@/lib/types";
import {
  totals,
  currency,
  dateLabel,
  mealLabel,
  shiftLabel,
  statusLabels,
} from "@/lib/domain";
import { api, errorText, Notice, Drawer, MealDetail, Field } from "./ui";
import { CreditStrip, CodeCard } from "./Credits";
import { removePurchasedCartItems } from "./ShoppingCart";
export function Plan({
  initial,
  balance,
}: {
  initial: { id: string; data: DraftData; revision: number };
  balance?: Wallet;
}) {
  const [plan, setPlan] = useState(initial);
  const [detail, setDetail] = useState<Meal | null>(null);
  const [replacing, setReplacing] = useState<Meal | null>(null);
  const [options, setOptions] = useState<
    { meal: Meal; subtotal: number; delta: number }[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dialogError, setDialogError] = useState("");
  const [message, setMessage] = useState("");
  const [ai, setAI] = useState("");
  const [wallet, setWallet] = useState(balance);
  const [actionId, setActionId] = useState(() => crypto.randomUUID());
  const data = plan.data;
  const [selected, setSelected] = useState<string[]>(
    initial.data.meals.filter((m) => m.orderable).map((m) => m.id),
  );
  const selectedData = totals({
    ...data,
    meals: data.meals.filter((m) => selected.includes(m.id) && m.orderable),
  });
  async function openReplacement(m: Meal) {
    setReplacing(m);
    setOptions([]);
    setDialogError("");
    if (!wallet || wallet.swap_credits < 1) {
      setDialogError(
        "Bạn cần 1 lượt đổi món. Mua gói lượt hoặc nạp mã quà từ đơn meal kit để tiếp tục.",
      );
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const r = await api(`plans/${plan.id}/replacement-options`, {
        slotId: m.id,
      });
      setOptions(r.options);
      setAI(r.status);
    } catch (e) {
      setDialogError(errorText(e));
    } finally {
      setLoading(false);
    }
  }
  async function replace(m: Meal) {
    setBusy(true);
    setDialogError("");
    try {
      const r = await api(`plans/${plan.id}/replace`, {
        slotId: replacing!.id,
        recipeId: m.recipeId,
        revision: plan.revision,
        requestId: actionId,
      });
      setPlan((p) => ({ ...p, data: r.data, revision: r.revision }));
      setMessage(`${r.message} ${r.usageMessage || ""}`);
      setWallet(r.entitlements);
      setActionId(crypto.randomUUID());
      setReplacing(null);
    } catch (e) {
      setDialogError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container page">
      <Link href="/planner" className="back-link">
        Tạo một thực đơn khác
      </Link>
      <div className="page-intro">
        <h1>Những bữa nhà của bạn.</h1>
        <p>
          {new Set(data.meals.map((m) => m.day)).size} ngày ·{" "}
          {data.meals.length} bữa · {data.servings} người. Xem từng bữa và đổi
          món theo ý bạn.
        </p>
      </div>
      <p className="ai-status">{data.aiStatus || "Gợi ý theo tiêu chí"}</p>
      <CreditStrip balance={wallet} />
      {!!data.planNotes?.length && (
        <Notice>
          <strong>Theo thói quen của bạn</strong>
          <ul>
            {data.planNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </Notice>
      )}
      {message && <Notice>{message}</Notice>}
      {error && (
        <Notice error>
          {error} <Link href="/planner">Chỉnh hồ sơ hoặc lịch</Link>.
        </Notice>
      )}
      <div className="commerce-grid">
        <div className="plan-list">
          {[...new Set(data.meals.map((m) => m.day))].sort().map((day) => (
            <section className="day-section" key={day}>
              <h2>{dateLabel(day)}</h2>
              {data.meals
                .filter((m) => m.day === day)
                .map((m) => (
                  <article className="meal-row plan-meal" key={m.id}>
                    <img
                      src={m.image}
                      alt={`Thành phẩm ${m.name.toLowerCase()}`}
                    />
                    <div className="meal-row-copy">
                      <span className="small">
                        {mealLabel(m.meal)} ·{" "}
                        {m.orderable
                          ? "Đang mở bán"
                          : m.menuState === "NEEDS_REVIEW"
                            ? "Bếp đang kiểm tra"
                            : "Chờ mở bán"}
                      </span>
                      <label className="check-line">
                        <input
                          type="checkbox"
                          disabled={!m.orderable || busy}
                          checked={!!m.orderable && selected.includes(m.id)}
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, m.id]
                                : selected.filter((id) => id !== m.id),
                            )
                          }
                        />
                        Chọn mua bữa này
                      </label>
                      {!m.orderable && (
                        <p className="small">
                          {m.availabilityReason ??
                            "Kế hoạch đã lưu; bữa này chưa nhận đơn."}
                        </p>
                      )}
                      <h3>{m.name}</h3>
                      <p>
                        {m.servings} phần · {m.kcal} kcal / phần ước tính ·{" "}
                        {m.minutes} phút
                      </p>
                      <strong>{currency(m.price)}</strong>
                      <div className="row-actions">
                        <button
                          className="text-button"
                          onClick={() => setDetail(m)}
                          aria-label={`Xem chi tiết ${m.name}, ${mealLabel(m.meal)} ${dateLabel(day)}`}
                        >
                          Xem chi tiết
                        </button>
                        <button
                          className="text-button"
                          onClick={() => openReplacement(m)}
                          aria-label={`Đổi món ${mealLabel(m.meal)} ${dateLabel(day)}`}
                        >
                          Đổi món
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
            </section>
          ))}
        </div>
        <aside className="summary">
          <h2>Các bữa chọn mua</h2>
          <dl>
            <div>
              <dt>Số kit</dt>
              <dd>{selectedData.meals.length}</dd>
            </div>
            <div>
              <dt>Cỡ phần</dt>
              <dd>{data.servings} phần / kit</dd>
            </div>
            <div>
              <dt>Tiền kit</dt>
              <dd>{currency(selectedData.subtotal)}</dd>
            </div>
            <div>
              <dt>Phí giao dự kiến</dt>
              <dd>{currency(selectedData.shipping)}</dd>
            </div>
            <div className="total">
              <dt>Tổng dự kiến</dt>
              <dd aria-live="polite">{currency(selectedData.total)}</dd>
            </div>
          </dl>
          <p className="small">
            Phí giao 15.000 ₫ / lượt. Bạn chọn ca và xem kit của từng lượt ở
            bước tiếp theo.
          </p>
          <button
            className="full"
            disabled={busy || !selectedData.meals.length}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                const r = await api(`plans/${plan.id}/checkout`, {
                  mealIds: selectedData.meals.map((m) => m.id),
                  revision: plan.revision,
                });
                location.href = `/checkout/${r.id}`;
              } catch (e) {
                setError(errorText(e));
                setBusy(false);
              }
            }}
          >
            {busy ? "Đang kiểm tra…" : "Đặt các bữa đã chọn"}
          </button>
          <p className="small">
            Kế hoạch chưa giữ hàng. Chỉ các bữa đã chọn được tính tiền và giữ
            nguyên liệu khi xác nhận đơn. Thanh toán và giao nhận mô phỏng.
          </p>
          {data.target && (
            <p className="small">
              Mục tiêu mỗi bữa: {data.target} kcal / phần. Định lượng nằm trong
              giới hạn đã duyệt; kcal thực tế có thể khác mục tiêu.
            </p>
          )}
        </aside>
      </div>
      {detail && (
        <Drawer title={detail.name} onClose={() => setDetail(null)}>
          <MealDetail meal={detail} />
        </Drawer>
      )}
      {replacing && (
        <Drawer
          title={`Đổi ${mealLabel(replacing.meal).toLowerCase()} ${dateLabel(replacing.day)}`}
          onClose={() => {
            if (!busy) setReplacing(null);
          }}
        >
          <p>
            Thay cả bữa <strong>{replacing.name}</strong>. Các bữa còn lại được
            giữ nguyên.
          </p>
          <p className="small">
            Lưu đổi bữa thành công dùng 1 lượt đổi món. Bạn còn{" "}
            {wallet?.swap_credits || 0} lượt.
          </p>
          {loading ? (
            <Notice>Đang tìm món và kiểm tra nguyên liệu của cả plan…</Notice>
          ) : (
            <>
              <p className="small">{ai}</p>
              {!options.length && !dialogError && (
                <Notice>
                  Không còn lựa chọn phù hợp lịch, khẩu vị, ngân sách và nguyên
                  liệu dùng chung. Bạn có thể giữ món hiện tại hoặc tạo lại
                  lịch.
                </Notice>
              )}
              {options.map((o) => (
                <article className="replacement" key={o.meal.recipeId}>
                  <img
                    src={o.meal.image}
                    alt={`Thành phẩm ${o.meal.name.toLowerCase()}`}
                  />
                  <h3>{o.meal.name}</h3>
                  <p>
                    {o.meal.kcal} kcal / phần ước tính · {o.meal.minutes} phút ·{" "}
                    {currency(o.meal.price)}
                  </p>
                  <p className="small">
                    Nguyên liệu chính:{" "}
                    {o.meal.parts
                      .slice(0, 4)
                      .map((p) => p.name)
                      .join(", ")}
                    .
                  </p>
                  <p>
                    Tổng tiền kit sau đổi:{" "}
                    <strong>{currency(o.subtotal)}</strong>
                    <br />
                    <span className="small">
                      Chênh lệch {o.delta >= 0 ? "+" : ""}
                      {currency(o.delta)}
                    </span>
                  </p>
                  <button
                    className="full secondary"
                    disabled={busy}
                    onClick={() => replace(o.meal)}
                  >
                    {busy ? "Đang lưu thay đổi…" : `Chọn ${o.meal.name}`}
                  </button>
                </article>
              ))}
            </>
          )}
          {dialogError && (
            <Notice error>
              {dialogError} Bữa hiện tại vẫn được giữ.{" "}
              <Link href="/credits">Nạp lượt</Link>
            </Notice>
          )}
        </Drawer>
      )}
    </div>
  );
}
export function Checkout({
  initial,
  user,
}: {
  initial: { id: string; data: DraftData };
  user: Session["user"];
}) {
  const [data, setData] = useState(initial.data);
  const [address, setAddress] = useState({
    name: user?.name || "",
    phone: "",
    address: "",
    district: "Quận 1",
    note: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState("");
  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const r = await api(`drafts/${initial.id}/refresh`);
      setData(r.data);
      setChanged(false);
      setMessage(
        "Báo giá đã được cập nhật. Hãy xem tổng tiền mới trước khi xác nhận.",
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function changeShift(slotId: string, shift: string) {
    setBusy(true);
    setError("");
    try {
      const r = await api(`drafts/${initial.id}/deliveries`, {
        deliveries: [{ slotId, shift }],
      });
      setData(r.data);
      setMessage("Lượt giao và tổng phí đã được cập nhật.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="container page">
      <Link
        href={
          data.cartItems
            ? "/cart"
            : data.planId
              ? `/plan/${data.planId}`
              : `/meal-kits/${data.kitId}`
        }
        className="back-link"
      >
        Quay lại{" "}
        {data.cartItems ? "giỏ hàng" : data.planId ? "thực đơn" : "gói đã chọn"}
      </Link>
      <div className="page-intro">
        <h1>Chuẩn bị cho bữa nhà.</h1>
        <p>Kiểm tra thông tin, lịch nhận kit và tổng tiền trước khi đặt.</p>
      </div>
      <Notice>
        Thanh toán và giao nhận mô phỏng. Không phát sinh khoản thu hoặc giao
        hàng thật.
      </Notice>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      <form
        className="commerce-grid"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!user) return;
          setBusy(true);
          setError("");
          setFields({});
          try {
            const r = await api(`drafts/${initial.id}/confirm`, address);
            if (data.cartItems) removePurchasedCartItems(data.cartItems);
            location.href = `/orders/${r.id}`;
          } catch (e) {
            setError(errorText(e));
            const err = e as Error & {
              fields?: { path: string; message: string }[];
              details?: { changed?: boolean };
            };
            setFields(
              Object.fromEntries(
                (err.fields || []).map((f) => [f.path, f.message]),
              ),
            );
            if (err.details?.changed) setChanged(true);
            setBusy(false);
          }
        }}
      >
        <div>
          <section className="checkout-section">
            <h2>Thông tin giao</h2>
            {!user ? (
              <div className="login-gate">
                <p>
                  Đăng nhập để lưu đơn. Gói, cỡ phần và lịch giao của bạn đã
                  được giữ trong bản nháp 2 giờ.
                </p>
                <Link
                  className="btn"
                  href={`/auth?next=${encodeURIComponent(`/checkout/${initial.id}`)}`}
                >
                  Đăng nhập để đặt gói
                </Link>
              </div>
            ) : (
              <>
                <div className="form-grid">
                  <Field label="Họ tên người nhận" error={fields.name}>
                    <input
                      required
                      autoComplete="name"
                      value={address.name}
                      onChange={(e) =>
                        setAddress({ ...address, name: e.target.value })
                      }
                      aria-invalid={!!fields.name}
                    />
                  </Field>
                  <Field label="Số điện thoại" error={fields.phone}>
                    <input
                      required
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={address.phone}
                      onChange={(e) =>
                        setAddress({ ...address, phone: e.target.value })
                      }
                      aria-invalid={!!fields.phone}
                    />
                  </Field>
                </div>
                <Field label="Số nhà và tên đường" error={fields.address}>
                  <input
                    required
                    autoComplete="street-address"
                    value={address.address}
                    onChange={(e) =>
                      setAddress({ ...address, address: e.target.value })
                    }
                    aria-invalid={!!fields.address}
                  />
                </Field>
                <Field label="Khu vực giao tại TP.HCM" error={fields.district}>
                  <select
                    value={address.district}
                    onChange={(e) =>
                      setAddress({ ...address, district: e.target.value })
                    }
                  >
                    {["Quận 1", "Quận 3", "Bình Thạnh", "Phú Nhuận"].map(
                      (d) => (
                        <option key={d}>{d}</option>
                      ),
                    )}
                  </select>
                </Field>
                <Field
                  label="Ghi chú giao hàng (không bắt buộc)"
                  error={fields.note}
                >
                  <textarea
                    maxLength={300}
                    value={address.note}
                    onChange={(e) =>
                      setAddress({ ...address, note: e.target.value })
                    }
                  />
                </Field>
              </>
            )}
          </section>
          <section className="checkout-section">
            <h2>Các lượt giao</h2>
            <p className="small">
              Ngày nhận trùng ngày dự kiến nấu. Mỗi lượt 15.000 ₫; hai bữa cùng
              ca được giao chung.
            </p>
            {[...new Set(data.meals.map((m) => `${m.deliveryDay}|${m.shift}`))]
              .sort(
                (a, b) =>
                  a.slice(0, 10).localeCompare(b.slice(0, 10)) ||
                  (a.endsWith("LUNCH") ? -1 : 1),
              )
              .map((key) => {
                const [day, shift] = key.split("|");
                return (
                  <div className="delivery-group" key={key}>
                    <h3>
                      {dateLabel(day)} · {shiftLabel(shift)}
                    </h3>
                    <p className="small">Giao nhận mô phỏng</p>
                    {data.meals
                      .filter((m) => m.deliveryDay === day && m.shift === shift)
                      .map((m) => (
                        <div className="delivery-line" key={m.id}>
                          <div>
                            <strong>{m.name}</strong>
                            <span className="small">
                              Nấu {mealLabel(m.meal).toLowerCase()} ·{" "}
                              {m.servings} phần
                            </span>
                          </div>
                          {m.meal === "DINNER" ? (
                            <Field
                              label={`Ca nhận · ${mealLabel(m.meal)} ${dateLabel(day)}`}
                            >
                              <select
                                value={m.shift}
                                disabled={busy}
                                onChange={(e) =>
                                  changeShift(m.id, e.target.value)
                                }
                              >
                                <option value="LUNCH">trưa</option>
                                <option value="EVENING">tối</option>
                              </select>
                            </Field>
                          ) : (
                            <span className="small">Ca trưa</span>
                          )}
                        </div>
                      ))}
                  </div>
                );
              })}
          </section>
        </div>
        <aside className="summary">
          <h2>Tổng tiền</h2>
          <p>
            <strong>{data.title}</strong>
            <br />
            <span className="small">
              {data.cartItems ? (
                `${data.cartItems.reduce((sum, item) => sum + item.quantity, 0)} phần đã chọn`
              ) : (
                <>
                  {data.source === "STANDARD" ? "Gói có sẵn" : "Cá nhân hóa"} ·{" "}
                  {data.servings} phần / kit
                </>
              )}
            </span>
          </p>
          <ul className="summary-meals">
            {data.meals.map((m) => (
              <li key={m.id}>
                <span>
                  {m.name}
                  {data.cartItems && ` · ${m.servings} phần`}
                </span>
                <strong>{currency(m.price)}</strong>
              </li>
            ))}
          </ul>
          <dl>
            <div>
              <dt>Tiền kit</dt>
              <dd>{currency(data.subtotal)}</dd>
            </div>
            <div>
              <dt>Phí giao · {data.shipping / 15000} lượt</dt>
              <dd>{currency(data.shipping)}</dd>
            </div>
            <div className="total">
              <dt>Tổng cộng</dt>
              <dd aria-live="polite">{currency(data.total)}</dd>
            </div>
          </dl>
          {changed && (
            <button
              type="button"
              className="secondary full"
              onClick={refresh}
              disabled={busy}
            >
              Kiểm tra & chấp nhận báo giá mới
            </button>
          )}
          <button className="full" disabled={!user || busy || changed}>
            {busy ? "Đang kiểm tra đơn…" : "Xác nhận đơn mô phỏng"}
          </button>
          <p className="small">
            Đặt một lần. Không thu tiền thật, không tự động gia hạn. Kho và giá
            được kiểm tra lại khi xác nhận.
          </p>
        </aside>
      </form>
    </div>
  );
}
export function Orders({
  orders,
  orderId,
  codes = [],
}: {
  orders: Order[];
  orderId?: string;
  codes?: CreditCode[];
}) {
  const [detail, setDetail] = useState<Meal | null>(null);
  const order = orderId ? orders.find((o) => o.id === orderId) : null;
  if (order)
    return (
      <div className="container page">
        <Link className="back-link" href="/orders">
          Tất cả đơn hàng
        </Link>
        <div className="page-intro">
          <h1>Đơn {order.id}</h1>
          <p>
            {order.source === "STANDARD" ? "Gói có sẵn" : "Cá nhân hóa"} ·{" "}
            {order.snapshot.meals.length} kit ·{" "}
            <strong>{currency(order.total)}</strong>
          </p>
        </div>
        <Notice>
          Đã xác nhận thanh toán mô phỏng. Giao nhận mô phỏng; trạng thái do bếp
          cập nhật trong bản demo.
        </Notice>
        {codes
          .filter((c) => c.source === "MEAL_KIT" && c.source_id === order.id)
          .map((c) => (
            <section className="order-bonus" key={c.id}>
              <h2>Mã tặng cá nhân hóa</h2>
              <CodeCard code={c} />
              <Link className="text-link" href="/credits">
                Xem ví lượt và lịch sử nạp
              </Link>
            </section>
          ))}
        <div className="commerce-grid">
          <div>
            {order.deliveries.map((d) => (
              <section className="order-delivery" key={d.id}>
                <div className="section-head compact">
                  <h2>{dateLabel(d.day)}</h2>
                  <span className="status">{statusLabels[d.status]}</span>
                </div>
                <p>Nhận kit {shiftLabel(d.shift)} · TP.HCM</p>
                {order.snapshot.meals
                  .filter((m) => m.deliveryDay === d.day && m.shift === d.shift)
                  .map((m) => (
                    <article className="meal-row" key={m.id}>
                      <img
                        src={m.image}
                        alt={`Thành phẩm ${m.name.toLowerCase()}`}
                      />
                      <div>
                        <h3>{m.name}</h3>
                        <p>
                          {m.servings} phần · {m.totalWeight} g / kit · {m.kcal}{" "}
                          kcal / phần ước tính
                        </p>
                        <button
                          className="text-button"
                          onClick={() => setDetail(m)}
                          aria-label={`Xem hướng dẫn nấu ${m.name} ${dateLabel(m.day)}`}
                        >
                          Xem hướng dẫn nấu
                        </button>
                      </div>
                    </article>
                  ))}
              </section>
            ))}
          </div>
          <aside className="summary">
            <h2>Thông tin đơn</h2>
            <dl>
              <div>
                <dt>Trạng thái</dt>
                <dd>{statusLabels[order.status]}</dd>
              </div>
              <div>
                <dt>Tiền kit</dt>
                <dd>{currency(order.total - order.shipping)}</dd>
              </div>
              <div>
                <dt>Phí giao</dt>
                <dd>{currency(order.shipping)}</dd>
              </div>
              <div className="total">
                <dt>Đã đặt</dt>
                <dd>{currency(order.total)}</dd>
              </div>
            </dl>
            <h3>Người nhận</h3>
            <p>
              {order.address.name}
              <br />
              {order.address.phone}
              <br />
              {order.address.address}, {order.address.district}, TP.HCM
            </p>
            {order.address.note && (
              <p className="small">Ghi chú: {order.address.note}</p>
            )}
            <button
              className="secondary full"
              onClick={() => location.reload()}
            >
              Tải lại trạng thái
            </button>
            <p className="small">
              Nội dung công thức và giá được lưu theo lúc đặt.
            </p>
          </aside>
        </div>
        {detail && (
          <Drawer title={detail.name} onClose={() => setDetail(null)}>
            <MealDetail meal={detail} />
          </Drawer>
        )}
      </div>
    );
  return (
    <div className="container page">
      <div className="page-intro">
        <h1>Những bữa đã hẹn.</h1>
        <p>Đơn hàng, lịch nhận kit và hướng dẫn nấu của bạn ở đây.</p>
      </div>
      {!orders.length ? (
        <div className="empty">
          <h2>Bữa nhà đầu tiên đang chờ bạn.</h2>
          <p>Chọn gói có sẵn để bắt đầu, hoặc tạo thực đơn theo khẩu vị.</p>
          <Link className="btn" href="/meal-kits">
            Xem gói có sẵn
          </Link>
        </div>
      ) : (
        <div className="order-list">
          {orders.map((o) => {
            const next = o.deliveries.find((d) => d.status !== "DELIVERED");
            return (
              <article className="order-list-row" key={o.id}>
                <div>
                  <Link href={`/orders/${o.id}`}>
                    <h2>{o.id}</h2>
                  </Link>
                  <p>
                    {o.source === "STANDARD" ? "Gói có sẵn" : "Cá nhân hóa"} ·{" "}
                    {o.snapshot.meals.length} kit · {o.snapshot.servings} phần /
                    kit
                  </p>
                  <small>
                    {next
                      ? `Lượt tiếp: ${dateLabel(next.day)} · ${shiftLabel(next.shift)}`
                      : "Tất cả lượt giao đã hoàn tất (mô phỏng)"}
                  </small>
                </div>
                <div>
                  <span className="status">{statusLabels[o.status]}</span>
                  <strong>{currency(o.total)}</strong>
                  <Link className="text-link" href={`/orders/${o.id}`}>
                    Xem đơn và hướng dẫn
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
