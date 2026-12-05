"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type {
  DeliveryAddress,
  DraftData,
  Meal,
  Order,
  Session,
  Wallet,
  CreditCode,
  CustomerSupportTicket,
} from "@/lib/types";
import {
  type DeliveryWindowId,
  type SlotStateView,
  formatAddressLine,
  groupDeliveryLegs,
  isWindowExpired,
  resolveWindow,
  sameDeliveryAddress,
  windowLabel,
} from "@/lib/delivery-config";
import type { FlaggedSlot } from "@/lib/delivery-service";
import {
  totals,
  currency,
  dateLabel,
  mealLabel,
  statusLabels,
  today,
} from "@/lib/domain";
import {
  DEFAULT_PAYMENT_SELECTION,
  DELIVERY_SPEED_OPTIONS,
  detectCardBrand,
  getDeliverySpeedOption,
  NAPAS_BANKS,
  paymentCtaLabel,
  paymentDisplaySummary,
  validateAtmCard,
  validateInternationalCard,
  type DeliverySpeedId,
  type DemoOutcomeMode,
  type PaymentSelection,
} from "@/lib/checkout-payment";
import { api, APointLoader, errorText, Notice, Drawer, MealDetail } from "./ui";
import { CodeCard } from "./Credits";
import { removePurchasedCartItems } from "./ShoppingCart";
import { ReorderReviewDrawer } from "./Account";
import { HELP_REQUEST } from "@/lib/help-center";
import accountStyles from "./AccountCommerce.module.css";
import checkoutStyles from "./Checkout.module.css";
import AuthForm from "./AuthForm";
import {
  AddressPickerDrawer,
  RescheduleOrderDrawer,
  SharedAddressDrawer,
  TimeWindowPickerDrawer,
} from "./DeliveryPickers";
import {
  DemoOutcomePills,
  EWalletModal,
  OtpModal,
  PaymentMethodModal,
  VietQrModal,
  VoucherPickerModal,
} from "./CheckoutPaymentModals";

const planMealStatusLabels: Record<string, string> = {
  EXPIRED: "Đã qua ngày",
  PREVIEW: "Chưa mở bán",
  NEEDS_REVIEW: "Bếp đang kiểm tra",
  PENDING_STOCK: "Chưa đủ nguyên liệu",
};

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
  const selectableIds = new Set(
    data.meals.filter((meal) => meal.orderable).map((meal) => meal.id),
  );
  const allSelected =
    selectableIds.size > 0 &&
    [...selectableIds].every((id) => selected.includes(id));
  const selectedData = totals({
    ...data,
    meals: data.meals.filter(
      (meal) => selectableIds.has(meal.id) && selected.includes(meal.id),
    ),
  });
  async function openReplacement(m: Meal) {
    setReplacing(m);
    setOptions([]);
    setDialogError("");
    if (!wallet || (!wallet.unlimited && wallet.swap_credits < 1)) {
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
          <div className="plan-selection">
            <button
              className="secondary"
              type="button"
              disabled={busy || selectableIds.size === 0}
              onClick={() => setSelected(allSelected ? [] : [...selectableIds])}
            >
              {allSelected ? "Bỏ chọn hết" : "Chọn hết"}
            </button>
          </div>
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
                          : (planMealStatusLabels[m.menuState ?? ""] ??
                            "Chưa mở bán")}
                      </span>
                      <label className="check-line">
                        <input
                          type="checkbox"
                          disabled={busy || !selectableIds.has(m.id)}
                          checked={
                            selectableIds.has(m.id) && selected.includes(m.id)
                          }
                          onChange={(event) => {
                            const checked = event.target.checked;
                            setSelected((current) =>
                              checked
                                ? [...current, m.id]
                                : current.filter((id) => id !== m.id),
                            );
                          }}
                        />
                        Chọn mua bữa này
                      </label>
                      {!m.orderable && m.availabilityReason && (
                        <p className="small">{m.availabilityReason}</p>
                      )}
                      <h3>{m.name}</h3>
                      {data.weeklyPlan &&
                        m.reason &&
                        m.reason !==
                          "Món thay từ danh sách tuần, phù hợp các điều kiện đã chọn." && (
                          <p className="small">{m.reason}</p>
                        )}
                      <p>
                        {m.servings} phần · {m.kcal} kcal / phần ước tính ·{" "}
                        {m.minutes} phút
                      </p>
                      <strong>{currency(m.price)}</strong>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="text-button"
                          onClick={() => setDetail(m)}
                          aria-label={`Xem chi tiết ${m.name}, ${mealLabel(m.meal)} ${dateLabel(day)}`}
                        >
                          Xem chi tiết
                        </button>
                        <button
                          type="button"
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
              <dt>Phí vận chuyển</dt>
              <dd className="small">Chưa tính</dd>
            </div>
            <div className="total">
              <dt>Tạm tính món</dt>
              <dd aria-live="polite">{currency(selectedData.subtotal)}</dd>
            </div>
          </dl>
          <button
            type="button"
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
            {wallet?.unlimited
              ? "Tài khoản demo được đổi món không giới hạn lượt."
              : `Lưu đổi bữa thành công dùng 1 lượt đổi món. Bạn còn ${wallet?.swap_credits || 0} lượt.`}
          </p>
          {loading ? (
            <div style={{ padding: "24px 0", textAlign: "center" }}>
              <APointLoader
                size="md"
                tone="green"
                label={
                  data.weeklyPlan
                    ? "Đang tìm món phù hợp với nguyên liệu dự kiến…"
                    : "Đang tìm món và kiểm tra nguyên liệu của cả thực đơn…"
                }
              />
            </div>
          ) : (
            <>
              <p className="small">{ai}</p>
              {!options.length && !dialogError && (
                <Notice>
                  Không còn lựa chọn phù hợp lịch, khẩu vị, ngân sách và tiêu chí
                  bữa ăn. Bạn có thể giữ món hiện tại hoặc tạo lại lịch.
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
                    type="button"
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
  initialAddresses = [],
  initialSlotStates = [],
}: {
  initial: { id: string; data: DraftData };
  user: Session["user"];
  initialAddresses?: DeliveryAddress[];
  initialSlotStates?: SlotStateView[];
}) {
  const [data, setData] = useState<DraftData>(initial.data);
  const checkoutPreview = initial.data.checkoutPreview === true;
  const [savedAddresses, setSavedAddresses] =
    useState<DeliveryAddress[]>(initialAddresses);
  const [slotStates, setSlotStates] =
    useState<SlotStateView[]>(initialSlotStates);
  const [busy, setBusy] = useState(false);
  const [processingPayment, setProcessingPayment] = useState(false);
  const confirmingRef = useRef(false);
  const [error, setError] = useState("");
  const [changed, setChanged] = useState(false);
  const [message, setMessage] = useState("");
  const [flaggedSlots, setFlaggedSlots] = useState<FlaggedSlot[]>([]);

  const [driverNote, setDriverNote] = useState(
    initial.data.deliveryNote ?? initial.data.defaultAddress?.note ?? "",
  );
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [payment, setPayment] = useState<PaymentSelection>(
    DEFAULT_PAYMENT_SELECTION,
  );
  const [demoOutcome, setDemoOutcome] = useState<DemoOutcomeMode>("SUCCESS");
  const [resultView, setResultView] = useState<
    | {
        kind: "SUCCESS";
        orderId: string;
        etaLabel: string;
        paymentLabel: string;
      }
    | { kind: "FAIL"; reason: string }
    | { kind: "TIMEOUT"; reason: string }
    | null
  >(null);

  const [voucherModalOpen, setVoucherModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [activePayFlow, setActivePayFlow] = useState<
    "VIETQR" | "EWALLET" | "OTP" | null
  >(null);
  const [qrSeed, setQrSeed] = useState(() => initial.id);

  const [addressDrawer, setAddressDrawer] = useState<{
    mode: "DEFAULT" | "LEG";
    legKey?: string;
    day?: string;
    currentAddress?: DeliveryAddress | null;
  } | null>(null);
  const [slotDrawer, setSlotDrawer] = useState<{
    legKey: string;
    day: string;
    mealTypes: ("LUNCH" | "DINNER")[];
    currentWindow: DeliveryWindowId;
  } | null>(null);
  const [sharedPrompt, setSharedPrompt] = useState<{
    day: string;
    targetWindow: DeliveryWindowId;
    candidates: DeliveryAddress[];
    pendingInput: Record<string, unknown>;
  } | null>(null);

  const defaultAddr = data.defaultAddress ?? null;
  const legs = groupDeliveryLegs(data.meals, defaultAddr);
  const hasAddress = Boolean(
    defaultAddr || legs.some((l) => Boolean(l.address)),
  );
  const foodSubtotalAfterDiscount = Math.max(
    0,
    data.subtotal - (data.discount ?? 0),
  );
  const displayTotal = hasAddress ? data.total : foodSubtotalAfterDiscount;
  const speedId: DeliverySpeedId = data.deliverySpeed ?? "STANDARD";
  const speedSpec = getDeliverySpeedOption(speedId);
  const daysOrdered = [...new Set(legs.map((l) => l.day))].sort();
  const paymentSummary = paymentDisplaySummary(payment);
  const ctaLabel = paymentCtaLabel(payment);
  const refCode = `AP${initial.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;

  async function refresh() {
    setBusy(true);
    setError("");
    try {
      const r = await api(`drafts/${initial.id}/refresh`);
      setData(r.data);
      if (r.slotStates) setSlotStates(r.slotStates);
      setChanged(false);
      setMessage("Đã cập nhật lại đơn hàng.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function updateOptions(
    payload: Record<string, unknown>,
    options?: { silent?: boolean },
  ) {
    if (!options?.silent) setBusy(true);
    setError("");
    try {
      const r = await api(`drafts/${initial.id}/options`, payload);
      setData(r.data);
      return r.data as DraftData;
    } catch (e) {
      if (!options?.silent) setError(errorText(e));
      throw e;
    } finally {
      if (!options?.silent) setBusy(false);
    }
  }

  async function mutateDeliveries(
    payload: Record<string, unknown>,
    reportInPicker = false,
  ) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await api(`drafts/${initial.id}/deliveries`, payload);
      if (r.needsSharedAddress) {
        setSharedPrompt({
          day: r.needsSharedAddress.day,
          targetWindow: r.needsSharedAddress.targetWindow,
          candidates: r.needsSharedAddress.candidates,
          pendingInput: payload,
        });
        return false;
      }
      setData(r.data);
      if (r.slotStates) setSlotStates(r.slotStates);
      setFlaggedSlots(r.flaggedSlots ?? []);
      const savedLegCount = groupDeliveryLegs(
        r.data.meals,
        r.data.defaultAddress,
      ).length;
      const mergedCount = legs.length - savedLegCount;
      const shippingSaved = data.shipping - r.data.shipping;
      const notices = [];
      if (mergedCount > 0)
        notices.push(
          shippingSaved > 0 && hasAddress
            ? `Đã gộp lượt giao. Tiết kiệm ${currency(shippingSaved)} phí giao hàng.`
            : "Đã gộp lượt giao.",
        );
      if (r.flaggedSlots?.length)
        notices.push(
          `${r.flaggedSlots.length} bữa chưa đổi được được đánh dấu trong lịch nhận hàng.`,
        );
      setMessage(notices.join(" "));
      return true;
    } catch (e) {
      if (reportInPicker) throw e;
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleAddressApply(
    chosen: DeliveryAddress,
    options: { saveToBook: boolean; applyFollowing: boolean },
  ) {
    let addressToUse = chosen;
    if (options.saveToBook && user) {
      const savedRes = await api("addresses/save", {
        ...chosen,
        is_default: savedAddresses.length === 0 || chosen.is_default,
      });
      setSavedAddresses(savedRes.addresses);
      addressToUse = savedRes.address;
    }
    if (addressDrawer?.mode === "DEFAULT") {
      await mutateDeliveries({ defaultAddress: addressToUse }, true);
    } else if (addressDrawer?.mode === "LEG") {
      await mutateDeliveries(
        {
          legKey: addressDrawer.legKey,
          day: addressDrawer.day,
          deliveryAddress: addressToUse,
          applyAddressFollowing: options.applyFollowing,
        },
        true,
      );
    }
  }

  async function finalizeSimulatedPayment() {
    if (checkoutPreview || !user || !defaultAddr || confirmingRef.current) return;
    confirmingRef.current = true;
    setProcessingPayment(true);
    setBusy(true);
    setError("");

    await new Promise((resolve) => window.setTimeout(resolve, 1500));

    if (demoOutcome === "FAIL") {
      setActivePayFlow(null);
      setProcessingPayment(false);
      setBusy(false);
      confirmingRef.current = false;
      setResultView({
        kind: "FAIL",
        reason: "Giao dịch không thành công. Số dư không đủ hoặc bị từ chối.",
      });
      return;
    }

    if (demoOutcome === "TIMEOUT") {
      setActivePayFlow(null);
      setProcessingPayment(false);
      setBusy(false);
      confirmingRef.current = false;
      setResultView({
        kind: "TIMEOUT",
        reason: "Hết thời gian thanh toán. Vui lòng tạo lại mã hoặc thử lại.",
      });
      return;
    }

    try {
      const r = await api(`drafts/${initial.id}/confirm`, {
        defaultAddress: defaultAddr,
        deliveryNote: driverNote.trim(),
        paymentMethod: {
          group: payment.group,
          providerId:
            payment.group === "ewallet"
              ? payment.ewalletId
              : payment.group === "atm"
                ? payment.atmBankId
                : undefined,
          label: paymentSummary.label,
          detail: paymentSummary.detail,
        },
      });
      if (data.cartItems || data.weeklyPackItems) {
        removePurchasedCartItems(
          data.cartItems ?? [],
          data.weeklyPackItems ?? [],
        );
      }
      setActivePayFlow(null);
      setResultView({
        kind: "SUCCESS",
        orderId: r.id,
        etaLabel: speedSpec.eta,
        paymentLabel: paymentSummary.label,
      });
    } catch (e) {
      setActivePayFlow(null);
      setError(errorText(e));
      const err = e as Error & { details?: { changed?: boolean } };
      if (err.details?.changed) setChanged(true);
    } finally {
      setProcessingPayment(false);
      setBusy(false);
      confirmingRef.current = false;
    }
  }

  function handlePrimaryCheckoutClick() {
    if (checkoutPreview || !user || busy || confirmingRef.current) return;
    if (!defaultAddr) {
      setError(
        "Chọn hoặc thêm địa chỉ giao hàng ở mục Giao đến trước khi đặt.",
      );
      setSlotDrawer(null);
      setAddressDrawer({ mode: "DEFAULT", currentAddress: null });
      requestAnimationFrame(() =>
        document
          .getElementById("checkout-address-heading")
          ?.scrollIntoView({ block: "center" }),
      );
      return;
    }
    if (payment.group === "card" && payment.card.mode === "new") {
      const errs = validateInternationalCard(payment.card);
      if (errs.number || errs.expiry || errs.cvv) {
        setError("Kiểm tra lại thông tin thẻ quốc tế.");
        setPaymentModalOpen(true);
        return;
      }
    }
    if (payment.group === "atm" && validateAtmCard(payment.atmCardNumber)) {
      setError("Nhập số thẻ ATM nội địa hợp lệ.");
      setPaymentModalOpen(true);
      return;
    }

    setError("");
    if (payment.group === "vietqr") {
      setActivePayFlow("VIETQR");
      return;
    }
    if (payment.group === "ewallet") {
      setActivePayFlow("EWALLET");
      return;
    }
    if (payment.group === "card" || payment.group === "atm") {
      setActivePayFlow("OTP");
      return;
    }
    void finalizeSimulatedPayment();
  }

  const backHref =
    data.cartItems || data.weeklyPackItems
      ? "/cart"
      : data.planId
        ? `/plan/${data.planId}`
        : data.kitId
          ? `/meal-kits/${data.kitId}`
          : "/orders";

  // Màn hình kết quả sau khi thanh toán
  if (resultView) {
    return (
      <div className="container page ap-checkout-page">
        <div className="ap-result-card" role="status" aria-live="polite">
          {resultView.kind === "SUCCESS" ? (
            <>
              <div className="ap-result-icon success" aria-hidden="true">
                <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
                  <path
                    d="m5 12 5 5L19 7"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <h1>Đặt hàng thành công</h1>
              <div className="ap-result-meta">
                <div>
                  <span>Mã đơn hàng</span>
                  <strong className="num">{resultView.orderId}</strong>
                </div>
                <div>
                  <span>Giao dự kiến</span>
                  <strong>{resultView.etaLabel}</strong>
                </div>
                <div>
                  <span>Thanh toán</span>
                  <strong>{resultView.paymentLabel}</strong>
                </div>
              </div>
              <div className="ap-result-actions">
                <Link className="btn" href={`/orders/${resultView.orderId}`}>
                  Theo dõi đơn hàng
                </Link>
                <Link className="btn secondary" href="/">
                  Về trang chủ
                </Link>
              </div>
            </>
          ) : resultView.kind === "FAIL" ? (
            <>
              <div className="ap-result-icon error" aria-hidden="true">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                  <path
                    d="m6 6 12 12M18 6 6 18"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <h1>Thanh toán thất bại</h1>
              <p className="ap-result-reason">{resultView.reason}</p>
              <div className="ap-result-actions">
                <button
                  type="button"
                  onClick={() => {
                    setDemoOutcome("SUCCESS");
                    setResultView(null);
                  }}
                >
                  Thử lại
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setResultView(null);
                    setPaymentModalOpen(true);
                  }}
                >
                  Đổi phương thức khác
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="ap-result-icon warn" aria-hidden="true">
                <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
                  <circle
                    cx="12"
                    cy="12"
                    r="9"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  />
                  <path
                    d="M12 7v5l3 2"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <h1>Hết thời gian thanh toán</h1>
              <p className="ap-result-reason">{resultView.reason}</p>
              <div className="ap-result-actions">
                <button
                  type="button"
                  onClick={() => {
                    setDemoOutcome("SUCCESS");
                    setResultView(null);
                    if (
                      payment.group === "vietqr" ||
                      payment.group === "ewallet"
                    ) {
                      setQrSeed(`${initial.id}-${Date.now()}`);
                      setActivePayFlow(
                        payment.group === "vietqr" ? "VIETQR" : "EWALLET",
                      );
                    }
                  }}
                >
                  Tạo lại mã QR
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    setResultView(null);
                    setPaymentModalOpen(true);
                  }}
                >
                  Đổi phương thức khác
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const otpCardLabel =
    payment.group === "atm"
      ? `${
          NAPAS_BANKS.find((b) => b.id === payment.atmBankId)?.name ??
          "ATM Napas"
        } •••• ${payment.atmCardNumber.replace(/\D/g, "").slice(-4) || "0000"}`
      : payment.card.mode === "saved"
        ? `${payment.card.savedBrand} •••• ${payment.card.savedLast4}`
        : `${detectCardBrand(payment.card.number)} •••• ${payment.card.number.replace(/\D/g, "").slice(-4) || "0000"}`;

  const addressPicker = addressDrawer && (
    <AddressPickerDrawer
      inline
      title={
        addressDrawer.mode === "DEFAULT"
          ? "Chọn địa chỉ giao đến"
          : `Đổi địa chỉ · ${dateLabel(addressDrawer.day!)}`
      }
      savedAddresses={savedAddresses}
      currentAddress={addressDrawer.currentAddress}
      user={user}
      allowApplyFollowing={addressDrawer.mode === "LEG"}
      onApply={handleAddressApply}
      onDeleteSaved={async (id) => {
        const res = await api("addresses/delete", { id });
        setSavedAddresses(res.addresses);
      }}
      onClose={() => setAddressDrawer(null)}
    />
  );

  const slotPicker = slotDrawer && (
    <TimeWindowPickerDrawer
      inline
      title={`Chọn khung giờ · ${dateLabel(slotDrawer.day)}`}
      day={slotDrawer.day}
      mealTypes={slotDrawer.mealTypes}
      currentWindow={slotDrawer.currentWindow}
      slotStates={slotStates}
      canBatchApply={daysOrdered.some((d) => d > slotDrawer.day)}
      batchApplyLabel={
        slotDrawer.mealTypes.includes("LUNCH")
          ? "Áp dụng giờ này cho các bữa trưa tiếp theo"
          : "Áp dụng giờ này cho các bữa tối tiếp theo"
      }
      onApply={async (windowId, applyFollowing) => {
        const scope = applyFollowing
          ? slotDrawer.mealTypes.includes("LUNCH")
            ? "FOLLOWING_LUNCH"
            : "FOLLOWING_DINNER"
          : "NONE";
        await mutateDeliveries(
          {
            legKey: slotDrawer.legKey,
            day: slotDrawer.day,
            deliveryWindow: windowId,
            applyFollowingScope: scope,
          },
          true,
        );
      }}
      onClose={() => setSlotDrawer(null)}
    />
  );

  return (
    <div className={`container page ap-checkout-page ${checkoutStyles.page}`}>
      <Link href={backHref} className="back-link">
        Quay lại{" "}
        {data.cartItems || data.weeklyPackItems
          ? "giỏ hàng"
          : data.planId
            ? "thực đơn"
            : data.kitId
              ? "gói đã chọn"
              : "đơn hàng"}
      </Link>
      <header className={checkoutStyles.intro}>
        <h1>Chuẩn bị cho bữa nhà.</h1>
        <p>
          {user
            ? "Chọn địa chỉ nhận, hẹn khung giờ từng ngày và đối chiếu tổng tiền."
            : "Đăng nhập để xác nhận địa chỉ và khung giờ giao. Giỏ hàng và lịch ăn sẽ được giữ lại."}
        </p>
      </header>

      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {checkoutPreview && <Notice>Bản xem thử local. Bạn có thể kiểm tra giao diện thanh toán. Bản xem thử không tạo đơn hàng.</Notice>}

      <div className="commerce-grid ap-grab-checkout-grid">
        <div className="ap-checkout-stack">
          {/* KHỐI 1: GIAO ĐẾN */}
          {!user ? (
            <section
              className={`checkout-section ap-grab-card ${checkoutStyles.quickAuth}`}
              aria-labelledby="checkout-login-heading"
            >
              <h2 id="checkout-login-heading">Đăng nhập để tiếp tục</h2>
              <AuthForm
                mode={authMode}
                onModeChange={setAuthMode}
                customerOnly
                loginLabel="Đăng nhập và tiếp tục"
                onAuthenticated={() => location.reload()}
              />
            </section>
          ) : (
            <section
              className="checkout-section ap-grab-card ap-checkout-address"
              aria-labelledby="checkout-address-heading"
            >
              <div className="ap-section-bar">
                <h2 id="checkout-address-heading">Giao đến</h2>
                <button
                  type="button"
                  className="secondary ap-compact-btn"
                  disabled={busy}
                  aria-expanded={addressDrawer?.mode === "DEFAULT"}
                  onClick={() => {
                    setSlotDrawer(null);
                    setAddressDrawer({
                      mode: "DEFAULT",
                      currentAddress: defaultAddr,
                    });
                  }}
                >
                  {defaultAddr ? "Đổi địa chỉ" : "Thêm địa chỉ"}
                </button>
              </div>

              {addressDrawer?.mode === "DEFAULT" ? (
                addressPicker
              ) : defaultAddr ? (
                <>
                  <div className="ap-selected-address-box ap-grab-addr-box">
                    <span className="ap-pin-icon" aria-hidden="true">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                      >
                        <path
                          d="M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.8 12 21 12 21Z"
                          stroke="currentColor"
                          strokeWidth="2"
                        />
                        <circle cx="12" cy="9.5" r="2.5" fill="currentColor" />
                      </svg>
                    </span>
                    <div className="ap-grab-addr-info">
                      <p className="ap-addr-street">
                        {formatAddressLine(defaultAddr)}
                      </p>
                      <p className="ap-addr-title-line">
                        <span className="ap-addr-badge">
                          {defaultAddr.label || "Nhà"}
                        </span>
                        <strong>{defaultAddr.name}</strong> ·{" "}
                        <span className="num">{defaultAddr.phone}</span>
                      </p>
                    </div>
                  </div>
                  <div className="ap-driver-note-wrap">
                    <input
                      type="text"
                      value={driverNote}
                      maxLength={200}
                      onChange={(e) => setDriverNote(e.target.value)}
                      onBlur={() => {
                        if (driverNote !== (data.deliveryNote ?? "")) {
                          void updateOptions(
                            { deliveryNote: driverNote },
                            { silent: true },
                          ).catch(() => {});
                        }
                      }}
                      placeholder="Ghi chú cho tài xế"
                      aria-label="Ghi chú cho tài xế"
                    />
                  </div>
                </>
              ) : (
                <p className="small">
                  Thêm địa chỉ để tính phí giao cho đơn hàng.
                </p>
              )}
            </section>
          )}

          {/* KHỐI 2: TÙY CHỌN GIAO HÀNG */}
          <section
            className="checkout-section ap-grab-card"
            aria-labelledby="checkout-schedule-heading"
          >
            <h2 id="checkout-schedule-heading">
              {user ? "Lịch nhận hàng" : "Lịch nhận hàng dự kiến"}
            </h2>
            <p className={checkoutStyles.scheduleHelp}>
              Các món cùng ngày, cùng khung giờ và cùng địa chỉ được gộp vào một
              lượt giao.{" "}
              {user && (
                <>
                  Phí mỗi lượt theo lựa chọn hiện tại là{" "}
                  <strong>{currency(speedSpec.fee)}</strong>.
                </>
              )}
            </p>

            {user && (
              <div
                className="ap-speed-grid"
                role="group"
                aria-label="Tốc độ giao hàng"
              >
                {DELIVERY_SPEED_OPTIONS.map((opt) => {
                  const selected = speedId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={busy}
                      className={`ap-speed-card ${selected ? "selected" : ""}`}
                      onClick={() => {
                        if (selected) return;
                        void updateOptions({ deliverySpeed: opt.id }).catch(
                          () => {},
                        );
                      }}
                    >
                      <strong>{opt.name}</strong>
                      <span>{opt.eta}</span>
                      <span className="ap-speed-fee num">
                        {currency(opt.fee)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="ap-schedule-days">
              {daysOrdered.map((day) => {
                const dayLegs = legs.filter((l) => l.day === day);
                const dayFlags = flaggedSlots.filter((f) => f.day === day);
                const dayHasSeparateLunchAndDinner =
                  dayLegs.length > 1 &&
                  dayLegs.some((l) =>
                    l.meals.some((m) => m.meal === "LUNCH"),
                  ) &&
                  dayLegs.some((l) =>
                    l.meals.every((m) => m.meal === "DINNER"),
                  );
                return (
                  <section className="ap-schedule-day" key={day}>
                    <div className="ap-schedule-day-head">
                      <h3>{dateLabel(day)}</h3>
                      <span className="small">
                        {dayLegs.length} lượt giao
                        {hasAddress
                          ? ` · ${currency(dayLegs.length * speedSpec.fee)}`
                          : ""}
                      </span>
                    </div>

                    {dayFlags.map((flag, idx) => (
                      <div className="ap-day-flag" role="alert" key={idx}>
                        {mealLabel(flag.meal)}: {flag.reason}
                      </div>
                    ))}

                    {dayLegs.map((leg) => {
                      const mealTypes = [
                        ...new Set(leg.meals.map((m) => m.meal)),
                      ];
                      const legAddr = leg.address ?? defaultAddr;
                      const onlyDinner = leg.meals.every(
                        (m) => m.meal === "DINNER",
                      );
                      const isDiffFromDefault =
                        legAddr &&
                        defaultAddr &&
                        !sameDeliveryAddress(legAddr, defaultAddr);

                      return (
                        <div className="ap-delivery-leg" key={leg.key}>
                          <div className="ap-leg-header">
                            <div className="ap-leg-primary">
                              <strong className="ap-leg-window">
                                {windowLabel(leg.deliveryWindow, leg.shift)}
                              </strong>
                              <span className="ap-leg-fee num">
                                {hasAddress
                                  ? currency(speedSpec.fee)
                                  : "Chờ địa chỉ"}
                              </span>
                            </div>
                            {user && (
                              <div className="ap-leg-controls">
                                <button
                                  type="button"
                                  className="secondary ap-compact-btn"
                                  disabled={busy}
                                  aria-expanded={slotDrawer?.legKey === leg.key}
                                  onClick={() => {
                                    setAddressDrawer(null);
                                    setSlotDrawer({
                                      legKey: leg.key,
                                      day: leg.day,
                                      mealTypes,
                                      currentWindow: leg.deliveryWindow,
                                    });
                                  }}
                                >
                                  Đổi giờ
                                </button>
                                <button
                                  type="button"
                                  className="secondary ap-compact-btn"
                                  disabled={busy}
                                  aria-expanded={
                                    addressDrawer?.legKey === leg.key
                                  }
                                  onClick={() => {
                                    setSlotDrawer(null);
                                    setAddressDrawer({
                                      mode: "LEG",
                                      legKey: leg.key,
                                      day: leg.day,
                                      currentAddress: legAddr,
                                    });
                                  }}
                                >
                                  Đổi địa chỉ lượt này
                                </button>
                                {onlyDinner && dayHasSeparateLunchAndDinner && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    disabled={busy}
                                    onClick={() =>
                                      void mutateDeliveries({
                                        day: leg.day,
                                        mergeDinnerToLunch: true,
                                      })
                                    }
                                  >
                                    Nhận chung bữa trưa
                                  </button>
                                )}
                                {leg.isMergedLunchDinner && (
                                  <button
                                    type="button"
                                    className="text-button"
                                    disabled={busy}
                                    onClick={() =>
                                      void mutateDeliveries({
                                        day: leg.day,
                                        splitDinnerToEvening: true,
                                      })
                                    }
                                  >
                                    Tách nhận riêng ca tối
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {legAddr && (
                            <p className="ap-leg-address">
                              <span className="ap-addr-badge subtle">
                                {legAddr.label || "Địa chỉ"}
                              </span>{" "}
                              {legAddr.name} · {formatAddressLine(legAddr)}
                              {isDiffFromDefault && " (riêng lượt này)"}
                            </p>
                          )}

                          {leg.isMergedLunchDinner && (
                            <p className="ap-merged-note">
                              Hai bữa trưa và tối được giao chung trong một lượt
                              này.
                            </p>
                          )}
                          {slotDrawer?.legKey === leg.key && slotPicker}
                          {addressDrawer?.legKey === leg.key && addressPicker}
                          <ul
                            className={checkoutStyles.legMeals}
                            aria-label="Món trong lượt giao"
                          >
                            {leg.meals.map((meal) => (
                              <li key={meal.id}>
                                <img src={meal.image} alt="" loading="lazy" />
                                <div>
                                  <strong>{meal.name}</strong>
                                  <p className="small">
                                    Dự kiến nấu {dateLabel(meal.day)} ·{" "}
                                    {mealLabel(meal.meal)} ·{" "}
                                    {meal.servings * (meal.quantity ?? 1)} phần
                                  </p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          </section>

          {/* KHỐI 3: TÓM TẮT ĐƠN HÀNG */}
          {user && (
            <section
              className="checkout-section ap-grab-card"
              aria-labelledby="checkout-voucher-heading"
            >
              <h2 id="checkout-voucher-heading">Ưu đãi</h2>

              <button
                type="button"
                className="ap-voucher-trigger"
                disabled={busy}
                onClick={() => setVoucherModalOpen(true)}
              >
                <span className="ap-voucher-trigger-left">
                  <span
                    className="ap-pay-badge"
                    style={{ background: "#f5561c" }}
                  >
                    %
                  </span>
                  <strong>Mã giảm giá / Voucher</strong>
                </span>
                <span className="ap-voucher-trigger-right">
                  {data.promoCode ? (
                    <span className="ap-voucher-pill">{data.promoCode}</span>
                  ) : (
                    "Chọn mã"
                  )}
                </span>
              </button>
            </section>
          )}

          {/* KHỐI 4: PHƯƠNG THỨC THANH TOÁN */}
          {user && (
            <section
              className="checkout-section ap-grab-card ap-grab-card-last"
              aria-labelledby="checkout-payment-heading"
            >
              <div className="ap-section-bar">
                <h2 id="checkout-payment-heading">Phương thức thanh toán</h2>
                <button
                  type="button"
                  className="secondary ap-compact-btn"
                  disabled={busy}
                  onClick={() => setPaymentModalOpen(true)}
                >
                  Thay đổi
                </button>
              </div>
              <button
                type="button"
                className="ap-payment-summary-card"
                onClick={() => setPaymentModalOpen(true)}
              >
                <span
                  className="ap-pay-badge"
                  style={{ background: "#0e8223" }}
                >
                  {paymentSummary.badge}
                </span>
                <div>
                  <strong>{paymentSummary.label}</strong>
                  {paymentSummary.detail && (
                    <span>{paymentSummary.detail}</span>
                  )}
                </div>
                <span aria-hidden="true">›</span>
              </button>
              <div
                className={checkoutStyles.demo}
                aria-label="Công tắc giả lập kết quả"
              >
                <span className="small">Kết quả mô phỏng</span>
                <DemoOutcomePills
                  value={demoOutcome}
                  onChange={setDemoOutcome}
                />
              </div>
            </section>
          )}
        </div>

        {/* KHỐI 5: CHI TIẾT THANH TOÁN & CTA */}
        <aside className="summary ap-grab-summary">
          <h2>Tổng tiền</h2>
          <div className={checkoutStyles.mealSummary}>
            <h3>Thực đơn của bạn</h3>
            <p className="small">
              {data.meals.length} món ·{" "}
              {data.meals.reduce(
                (count, meal) => count + meal.servings * (meal.quantity ?? 1),
                0,
              )}{" "}
              phần · {legs.length} lượt giao
            </p>
          </div>
          <ul className="ap-checkout-item-list">
            {data.meals.map((m) => {
              const qty = m.quantity ?? 1;
              return (
                <li key={m.id} className="ap-checkout-item-row">
                  <img src={m.image} alt="" loading="lazy" />
                  <div className="ap-checkout-item-info">
                    <strong>{m.name}</strong>
                    <span>
                      {dateLabel(m.day)} · {mealLabel(m.meal)} ·{" "}
                      {m.servings * qty} phần
                    </span>
                  </div>
                  {user && (
                    <div
                      className="ap-checkout-qty"
                      role="group"
                      aria-label={`Số lượng ${m.name}`}
                    >
                      <button
                        type="button"
                        disabled={busy || qty <= 1}
                        aria-label={`Giảm số lượng ${m.name}`}
                        onClick={() =>
                          void updateOptions({
                            itemQuantity: { mealId: m.id, quantity: qty - 1 },
                          }).catch(() => {})
                        }
                      >
                        −
                      </button>
                      <span className="num">{qty}</span>
                      <button
                        type="button"
                        disabled={busy || qty >= 20}
                        aria-label={`Tăng số lượng ${m.name}`}
                        onClick={() =>
                          void updateOptions({
                            itemQuantity: { mealId: m.id, quantity: qty + 1 },
                          }).catch(() => {})
                        }
                      >
                        +
                      </button>
                    </div>
                  )}
                  <strong className="ap-checkout-item-price num">
                    {currency(m.price)}
                  </strong>
                </li>
              );
            })}
          </ul>

          <dl>
            <div>
              <dt>Tạm tính</dt>
              <dd>{currency(data.subtotal)}</dd>
            </div>
            {hasAddress ? (
              <div>
                <dt>Phí giao ({legs.length} lượt)</dt>
                <dd>{currency(data.shipping)}</dd>
              </div>
            ) : (
              <div>
                <dt>Phí vận chuyển</dt>
                <dd className="small">Chưa tính (chọn địa chỉ giao)</dd>
              </div>
            )}
            {(data.bundleDiscount ?? 0) > 0 && (
              <div>
                <dt>{data.bundleLabel || "Giảm giá"}</dt>
                <dd>-{currency(data.bundleDiscount ?? 0)}</dd>
              </div>
            )}
            {(data.promoDiscount ?? 0) > 0 && (
              <div>
                <dt>{data.promoLabel || `Giảm giá (${data.promoCode})`}</dt>
                <dd>-{currency(data.promoDiscount ?? 0)}</dd>
              </div>
            )}
            <div className="total">
              <dt>Tổng cộng</dt>
              <dd aria-live="polite">{currency(displayTotal)}</dd>
            </div>
          </dl>
          {changed && (
            <button
              type="button"
              className="secondary full"
              onClick={() => void refresh()}
              disabled={busy}
            >
              Kiểm tra &amp; chấp nhận báo giá mới
            </button>
          )}
          {user ? (
            <button
              type="button"
              className="full ap-confirm-cta"
              disabled={checkoutPreview || !user || busy || changed}
              onClick={handlePrimaryCheckoutClick}
            >
              {processingPayment || busy ? "Đang xử lý…" : ctaLabel}
            </button>
          ) : (
            <a className="btn full" href="#checkout-login-heading">
              Đăng nhập để đặt hàng
            </a>
          )}
        </aside>
      </div>

      {/* Thanh cố định đáy màn hình (Mobile) */}
      <div className="ap-mobile-checkout-bar">
        <div>
          <span className="small">Tổng cộng</span>
          <strong className="num">{currency(displayTotal)}</strong>
        </div>
        {!user ? (
          <a className="btn" href="#checkout-login-heading">
            Đăng nhập
          </a>
        ) : changed ? (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void refresh()}
          >
            Cập nhật giá
          </button>
        ) : (
          <button
            type="button"
            className="ap-confirm-cta"
            disabled={checkoutPreview || !user || busy || changed}
            onClick={handlePrimaryCheckoutClick}
          >
            {processingPayment || busy ? "Đang xử lý…" : ctaLabel}
          </button>
        )}
      </div>

      {sharedPrompt && (
        <SharedAddressDrawer
          day={sharedPrompt.day}
          targetWindow={sharedPrompt.targetWindow}
          candidates={sharedPrompt.candidates}
          fee={speedSpec.fee}
          onConfirm={async (chosen) => {
            await mutateDeliveries(
              {
                ...sharedPrompt.pendingInput,
                sharedAddress: chosen,
              },
              true,
            );
          }}
          onClose={() => setSharedPrompt(null)}
        />
      )}

      <VoucherPickerModal
        open={voucherModalOpen}
        activeCode={data.promoCode}
        foodSubtotalAfterBundle={Math.max(
          0,
          data.subtotal - (data.bundleDiscount ?? 0),
        )}
        shippingFee={hasAddress ? data.shipping : speedSpec.fee}
        busy={busy}
        onApply={async (code) => {
          await updateOptions({ promoCode: code });
        }}
        onClear={async () => {
          await updateOptions({ promoCode: null });
        }}
        onClose={() => setVoucherModalOpen(false)}
      />

      <PaymentMethodModal
        open={paymentModalOpen}
        value={payment}
        totalAmount={displayTotal}
        onConfirm={(next) => {
          setPayment(next);
          setError("");
        }}
        onClose={() => setPaymentModalOpen(false)}
      />

      <VietQrModal
        open={activePayFlow === "VIETQR"}
        qrSeed={qrSeed}
        amount={displayTotal}
        referenceCode={refCode}
        demoMode={demoOutcome}
        busy={processingPayment || busy}
        onDemoModeChange={setDemoOutcome}
        onConfirmPaid={() => void finalizeSimulatedPayment()}
        onClose={() => !processingPayment && setActivePayFlow(null)}
      />

      <EWalletModal
        open={activePayFlow === "EWALLET"}
        walletId={payment.ewalletId}
        amount={displayTotal}
        referenceCode={refCode}
        demoMode={demoOutcome}
        busy={processingPayment || busy}
        onDemoModeChange={setDemoOutcome}
        onConfirm={() => void finalizeSimulatedPayment()}
        onClose={() => !processingPayment && setActivePayFlow(null)}
      />

      <OtpModal
        open={activePayFlow === "OTP"}
        title={
          payment.group === "atm"
            ? "Xác thực OTP thẻ ATM"
            : "Xác thực OTP thẻ quốc tế"
        }
        cardLabel={otpCardLabel}
        amount={displayTotal}
        demoMode={demoOutcome}
        busy={processingPayment || busy}
        onDemoModeChange={setDemoOutcome}
        onConfirm={() => void finalizeSimulatedPayment()}
        onClose={() => !processingPayment && setActivePayFlow(null)}
      />

      {processingPayment && (
        <APointLoader
          size="lg"
          tone="green"
          overlay
          label="Đang xử lý thanh toán…"
        />
      )}
    </div>
  );
}

export function Orders({
  orders,
  orderId,
  codes = [],
  addresses = [],
  slotStates = [],
  supportTickets = [],
  user = null,
}: {
  orders: Order[];
  orderId?: string;
  codes?: CreditCode[];
  addresses?: DeliveryAddress[];
  slotStates?: SlotStateView[];
  supportTickets?: CustomerSupportTicket[];
  user?: Session["user"];
}) {
  const [detail, setDetail] = useState<Meal | null>(null);
  const [reschedulingLeg, setReschedulingLeg] = useState<
    Order["deliveries"][number] | null
  >(null);
  const [reorderOrderId, setReorderOrderId] = useState<string | null>(null);
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [orderMessage, setOrderMessage] = useState("");
  const order = orderId ? orders.find((o) => o.id === orderId) : null;
  if (order) {
    const activeLegs = order.deliveries.filter((d) => d.status !== "CANCELLED");
    const canReschedule = (delivery: Order["deliveries"][number]) =>
      delivery.status === "CONFIRMED" &&
      !delivery.issued_at &&
      delivery.day >= today() &&
      !isWindowExpired(
        delivery.day,
        resolveWindow(delivery.delivery_window, delivery.shift).id,
      );
    const editableLegs = activeLegs.filter(canReschedule);
    const canCancelOrder =
      order.status !== "CANCELLED" &&
      activeLegs.length > 0 &&
      editableLegs.length === activeLegs.length;
    const orderTickets = supportTickets.filter((t) => t.order_id === order.id);

    return (
      <div className={`container page ${accountStyles.orderDetail}`}>
        <Link className="back-link" href="/orders">
          Tất cả đơn hàng
        </Link>
        <header className={accountStyles.pageHeading}>
          <div>
            <h1>Đơn {order.id}</h1>
            <p>
              {order.source === "STANDARD"
                ? "Gói & thực đơn"
                : "Thực đơn cá nhân hóa"}
            </p>
          </div>
          <span className="status">
            {statusLabels[order.status] ?? order.status}
          </span>
        </header>
        <dl className={accountStyles.orderFacts}>
          <div>
            <dt>Ngày đặt</dt>
            <dd>
              {new Date(order.created_at).toLocaleDateString("vi-VN", {
                timeZone: "Asia/Ho_Chi_Minh",
              })}
            </dd>
          </div>
          <div>
            <dt>Số món</dt>
            <dd>{order.snapshot.meals.length} món</dd>
          </div>
          <div>
            <dt>Lịch nhận hàng</dt>
            <dd>{order.deliveries.length} đợt giao</dd>
          </div>
          <div>
            <dt>Tổng đơn hàng</dt>
            <dd>{currency(order.total)}</dd>
          </div>
        </dl>
        {orderError && <Notice error>{orderError}</Notice>}
        {orderMessage && <Notice>{orderMessage}</Notice>}
        <Notice>
          {order.status === "CANCELLED"
            ? "Đơn hàng đã được hủy theo yêu cầu trước giờ chốt đơn."
            : `Đã xác nhận đơn mô phỏng (${statusLabels[order.status] ?? order.status}). Đối chiếu mã đơn, ngày giao và ngày dự kiến nấu theo từng đợt bên dưới.`}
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
        <div className={accountStyles.orderSplit}>
          <section
            className={accountStyles.stack}
            aria-labelledby="order-deliveries-title"
          >
            <h2 id="order-deliveries-title">Lịch nhận hàng &amp; món ăn</h2>
            {order.deliveries.map((d) => {
              const win = resolveWindow(d.delivery_window, d.shift);
              const legAddress = d.address ?? order.address;
              const legMeals = order.snapshot.meals.filter((m) =>
                m.deliveryId
                  ? m.deliveryId === d.id
                  : m.deliveryDay === d.day && m.shift === d.shift,
              );
              const canEdit = canReschedule(d);

              return (
                <section
                  className="order-delivery"
                  key={d.id}
                  id={`delivery-${d.id}`}
                >
                  <div className="section-head compact">
                    <div>
                      <h3>{dateLabel(d.day)}</h3>
                      <p className="ap-order-leg-window">
                        <strong>Ngày giao hàng: {dateLabel(d.day)}</strong> (
                        {win.label} ·{" "}
                        {win.shift === "LUNCH" ? "Ca trưa" : "Ca tối"})
                        <br />
                        <span className="small">
                          Ngày dự kiến nấu: <strong>{dateLabel(d.day)}</strong>
                          {d.issued_at ? " · Bếp đã xuất nguyên liệu" : ""}
                        </span>
                      </p>
                    </div>
                    <div className="ap-order-leg-actions">
                      <span className="status">{statusLabels[d.status]}</span>
                      {canEdit && (
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setReschedulingLeg(d)}
                        >
                          Đổi giờ / địa chỉ
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="small">
                    Giao đến: <strong>{legAddress.label || "Địa chỉ"}</strong> ·{" "}
                    {legAddress.name} ({legAddress.phone}) —{" "}
                    {formatAddressLine(legAddress)}
                  </p>
                  {legMeals.map((m) => (
                    <article className="meal-row" key={m.id}>
                      <img
                        src={m.image}
                        alt={`Thành phẩm ${m.name.toLowerCase()}`}
                      />
                      <div>
                        {m.originLabel &&
                          m.originLabel !== "Thực đơn cá nhân hóa" && (
                            <span className="small">{m.originLabel}</span>
                          )}
                        <h3>{m.name}</h3>
                        <p>
                          {m.servings} phần · {m.totalWeight} g / kit · {m.kcal}{" "}
                          kcal / phần ước tính
                        </p>
                        <button
                          type="button"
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
              );
            })}
          </section>
          <aside className={accountStyles.stack}>
            <section className={`ap-account-card ${accountStyles.tinted}`}>
              <h2>Thao tác đơn hàng</h2>
              {editableLegs.length > 1 ? (
                <a
                  className="btn secondary full"
                  href={`#delivery-${editableLegs[0].id}`}
                >
                  Chọn đợt giao để đổi lịch
                </a>
              ) : (
                <button
                  type="button"
                  className="secondary full"
                  disabled={!editableLegs.length}
                  onClick={() => setReschedulingLeg(editableLegs[0] ?? null)}
                >
                  Đổi lịch nhận hàng
                </button>
              )}
              <button
                type="button"
                className={`secondary full ${accountStyles.cancelAction}`}
                disabled={orderBusy || !canCancelOrder}
                onClick={async () => {
                  setOrderBusy(true);
                  setOrderError("");
                  try {
                    await api(`orders/${order.id}/cancel`);
                    location.reload();
                  } catch (err) {
                    setOrderError(errorText(err));
                    setOrderBusy(false);
                  }
                }}
              >
                {orderBusy ? "Đang hủy đơn…" : "Hủy đơn hàng"}
              </button>
              {!canCancelOrder && order.status !== "CANCELLED" && (
                <p className="small">
                  Bạn chỉ có thể hủy khi mọi đợt giao còn trước giờ chốt và bếp
                  chưa xử lý nguyên liệu.
                </p>
              )}
              <button
                type="button"
                className="full"
                onClick={() => setReorderOrderId(order.id)}
              >
                Đặt lại đơn này
              </button>
            </section>
            <section className="ap-account-card">
              <h2>Báo sự cố</h2>
              <Link
                className="btn secondary full"
                href={`${HELP_REQUEST}?order=${encodeURIComponent(order.id)}`}
              >
                Gửi yêu cầu hỗ trợ đơn
              </Link>
              {orderTickets.length > 0 && (
                <ul className={accountStyles.ticketList}>
                  {orderTickets.map((t) => (
                    <li key={t.id} className="small">
                      <strong>{t.subject}</strong> ·{" "}
                      <span className="num">{t.id}</span> ·{" "}
                      {t.status === "RESOLVED"
                        ? "Đã xử lý"
                        : t.status === "IN_REVIEW"
                          ? "Đang kiểm tra"
                          : "Đã tiếp nhận"}
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="ap-account-card">
              <h2>Thông tin đơn</h2>
              <dl className={accountStyles.summaryLines}>
                <div>
                  <dt>Mã đơn</dt>
                  <dd className="num">{order.id}</dd>
                </div>
                <div>
                  <dt>Trạng thái</dt>
                  <dd>{statusLabels[order.status]}</dd>
                </div>
                <div>
                  <dt>Tiền món</dt>
                  <dd>{currency(order.total - order.shipping)}</dd>
                </div>
                <div>
                  <dt>Phí giao · {order.deliveries.length} lượt</dt>
                  <dd>{currency(order.shipping)}</dd>
                </div>
                <div className="total">
                  <dt>Tổng cộng</dt>
                  <dd>{currency(order.total)}</dd>
                </div>
              </dl>
              <h3>Địa chỉ chính</h3>
              <p>
                <strong>{order.address.label || "Nhà"}</strong> ·{" "}
                {order.address.name}
                <br />
                {order.address.phone}
                <br />
                {formatAddressLine(order.address)}
              </p>
              {order.address.note && (
                <p className="small">Ghi chú: {order.address.note}</p>
              )}
              <button
                type="button"
                className="text-button"
                onClick={() => location.reload()}
              >
                Tải lại trạng thái
              </button>
              <p className="small">
                Bản sao địa chỉ, công thức và giá được lưu cố định theo từng
                lượt của đơn.
              </p>
            </section>
          </aside>
        </div>
        {detail && (
          <Drawer title={detail.name} onClose={() => setDetail(null)}>
            <MealDetail meal={detail} />
          </Drawer>
        )}
        {reschedulingLeg && (
          <RescheduleOrderDrawer
            order={order}
            leg={reschedulingLeg}
            savedAddresses={addresses}
            slotStates={slotStates}
            user={user}
            onSaved={() => location.reload()}
            onClose={() => setReschedulingLeg(null)}
          />
        )}
        {reorderOrderId && (
          <ReorderReviewDrawer
            orderId={reorderOrderId}
            onClose={() => setReorderOrderId(null)}
          />
        )}
      </div>
    );
  }
  return (
    <div className="container page">
      <div className="page-intro">
        <h1>Những bữa đã hẹn.</h1>
        <p>Đơn hàng, lịch nhận kit theo từng lượt và hướng dẫn nấu của bạn.</p>
      </div>
      {!orders.length ? (
        <div className="empty">
          <h2>Bữa nhà đầu tiên đang chờ bạn.</h2>
          <p>Chọn gói ăn theo tuần để bắt đầu, hoặc chọn từng món theo ý.</p>
          <Link className="btn" href="/weekly-packs">
            Xem gói ăn theo tuần
          </Link>
        </div>
      ) : (
        <div className="order-list">
          {orders.map((o) => {
            const next = o.deliveries.find(
              (d) => d.status !== "DELIVERED" && d.status !== "CANCELLED",
            );
            return (
              <article className="order-list-row" key={o.id}>
                <div>
                  <Link href={`/orders/${o.id}`}>
                    <h2>{o.id}</h2>
                  </Link>
                  <p>
                    {o.source === "STANDARD" ? "Gói & thực đơn" : "Cá nhân hóa"}{" "}
                    · {o.snapshot.meals.length} kit · {o.deliveries.length} lượt
                    giao
                  </p>
                  <small>
                    {o.status === "CANCELLED"
                      ? "Đơn đã hủy trước giờ chốt"
                      : next
                        ? `Lượt tiếp: ${dateLabel(next.day)} · ${windowLabel(next.delivery_window, next.shift)}`
                        : "Tất cả lượt giao đã hoàn tất (mô phỏng)"}
                  </small>
                </div>
                <div>
                  <span className="status">{statusLabels[o.status]}</span>
                  <strong>{currency(o.total)}</strong>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setReorderOrderId(o.id)}
                  >
                    Đặt lại nhanh
                  </button>
                  <Link className="text-link" href={`/orders/${o.id}`}>
                    Xem đơn và đổi lịch
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {reorderOrderId && (
        <ReorderReviewDrawer
          orderId={reorderOrderId}
          onClose={() => setReorderOrderId(null)}
        />
      )}
    </div>
  );
}
