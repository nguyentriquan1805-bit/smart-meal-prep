"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  DEMO_DELIVERY_WINDOWS,
  formatAddressLine,
  resolveWindow,
} from "@/lib/delivery-config";
import {
  currency,
  dateLabel,
  energyEstimate,
  mealLabel,
  statusLabels,
} from "@/lib/domain";
import { allergyNames } from "@/lib/planner-questionnaire";
import type {
  AccountOverview,
  CookingGuideEntry,
  CustomerSupportTicket,
  DeliveryAddress,
  Order,
  Profile,
  ReorderPreview,
  SupportTicketCategory,
} from "@/lib/types";
import { AddressPickerDrawer } from "./DeliveryPickers";
import styles from "./AccountCommerce.module.css";
import {
  api,
  APointLoader,
  Drawer,
  errorText,
  Field,
  MealDetail,
  Notice,
} from "./ui";

const SUPPORT_CATEGORY_LABELS: Record<SupportTicketCategory, string> = {
  MISSING_SEASONING: "Thiếu gói gia vị / sốt",
  DAMAGED_INGREDIENT: "Nguyên liệu dập hỏng / thiếu tươi",
  LATE_DELIVERY: "Giao trễ / sai khung giờ",
  WRONG_ITEM: "Thiếu phần hoặc giao nhầm món",
  OTHER: "Yêu cầu hỗ trợ khác",
};

const SUPPORT_STATUS_LABELS: Record<CustomerSupportTicket["status"], string> = {
  OPEN: "Đã tiếp nhận",
  IN_REVIEW: "Đang kiểm tra",
  RESOLVED: "Đã xử lý",
};

const GOAL_OPTIONS = [
  { value: "BALANCED", label: "Ăn uống cân bằng" },
  { value: "MAINTAIN", label: "Duy trì cân nặng" },
  { value: "LOSE", label: "Giảm cân (giảm 10% kcal)" },
  { value: "GAIN", label: "Tăng cơ (tăng 10% kcal)" },
  { value: "HEALTH", label: "Cải thiện sức khỏe" },
] as const;

const ACTIVITY_OPTIONS = [
  { value: 1.2, label: "Ít vận động (ngồi nhiều)" },
  { value: 1.375, label: "Vận động nhẹ (1–2 buổi/tuần)" },
  { value: 1.55, label: "Vận động trung bình (3–5 buổi/tuần)" },
  { value: 1.725, label: "Vận động nhiều (hằng ngày)" },
] as const;

const ALLERGY_CHOICES = Object.entries(allergyNames)
  .filter(([key]) => key !== "NONE" && key !== "OTHER")
  .map(([, label]) => label);

const windowLabel = (win?: string | null, shift?: string) =>
  resolveWindow(win, shift === "LUNCH" ? "LUNCH" : "EVENING").label;

function toAccountGoal(
  profile?: Profile | null,
): "BALANCED" | "MAINTAIN" | "LOSE" | "GAIN" | "HEALTH" {
  const ansGoal = profile?.survey?.answers?.goal;
  if (
    ansGoal === "BALANCED" ||
    ansGoal === "MAINTAIN" ||
    ansGoal === "LOSE" ||
    ansGoal === "GAIN" ||
    ansGoal === "HEALTH"
  ) {
    return ansGoal;
  }
  if (profile?.goal === "gain") return "GAIN";
  if (profile?.goal === "lose") return "LOSE";
  return "BALANCED";
}

export function ReorderReviewDrawer({
  orderId,
  onClose,
}: {
  orderId: string;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<ReorderPreview | null>(null);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [selectedMap, setSelectedMap] = useState<
    Record<string, { included: boolean; recipeId: string; servings: 1 | 2 }>
  >({});

  useEffect(() => {
    let ignore = false;
    void (async () => {
      setLoading(true);
      setError("");
      try {
        const res = (await api(
          `orders/${orderId}/reorder-preview`,
        )) as ReorderPreview;
        if (ignore) return;
        setPreview(res);
        const init: Record<
          string,
          { included: boolean; recipeId: string; servings: 1 | 2 }
        > = {};
        for (const item of res.items) {
          const fallbackAlt =
            item.alternatives.find((alt) => alt.canOrder)?.recipeId ?? "";
          init[item.originalMealId] = {
            included: Boolean(item.matchedRecipeId || fallbackAlt),
            recipeId: item.matchedRecipeId ?? fallbackAlt,
            servings: item.servings,
          };
        }
        setSelectedMap(init);
      } catch (err) {
        if (!ignore) setError(errorText(err));
      } finally {
        if (!ignore) setLoading(false);
      }
    })();
    return () => {
      ignore = true;
    };
  }, [orderId]);

  const reviewedItems =
    preview?.items.flatMap((item) => {
      const selection = selectedMap[item.originalMealId];
      if (!selection) return [];
      const alternative = item.alternatives.find(
        (alt) => alt.recipeId === selection.recipeId,
      );
      const price =
        alternative?.pricesByServing[selection.servings] ??
        item.matchedPricesByServing?.[selection.servings];
      return [{ item, selection, alternative, price }];
    }) ?? [];
  const activeSelections = reviewedItems.filter(
    ({ selection }) => selection.included && selection.recipeId,
  );
  const subtotal = activeSelections.reduce(
    (sum, { price }) => sum + (price ?? 0),
    0,
  );

  async function submitReorder() {
    if (!activeSelections.length) {
      setError("Chọn ít nhất 1 món đang mở bán để tiếp tục thanh toán.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const draft = await api(`orders/${orderId}/reorder-checkout`, {
        selections: activeSelections.map(({ selection }) => ({
          recipeId: selection.recipeId,
          servings: selection.servings,
        })),
      });
      window.location.assign(`/checkout/${draft.id}`);
    } catch (err) {
      setError(errorText(err));
      setSubmitting(false);
    }
  }

  return (
    <Drawer
      title="Kiểm tra đơn mua lại."
      className={styles.reorder}
      onClose={onClose}
    >
      <p className="small">
        Đơn gốc {orderId}. Kiểm tra món đang mở bán, số phần và giá trước khi
        tiếp tục.
      </p>
      {error && <Notice error>{error}</Notice>}
      {loading ? (
        <div style={{ padding: "24px 0", textAlign: "center" }}>
          <APointLoader
            size="md"
            tone="green"
            label="Đang đối chiếu với thực đơn tuần hiện tại…"
          />
        </div>
      ) : preview ? (
        <div className={styles.orderSplit}>
          <div className="ap-reorder-list">
            {(preview.hasUnavailable || preview.hasPriceChange) && (
              <Notice>
                {preview.hasUnavailable
                  ? "Có món trong đơn cũ đã ngừng bán hoặc hết nguyên liệu ở thực đơn hiện tại. Bạn có thể chọn món thay thế gợi ý bên dưới hoặc bỏ chọn."
                  : "Đơn giá một số món đã cập nhật theo thực đơn tuần này."}
              </Notice>
            )}
            {reviewedItems.map(
              ({ item, selection: sel, alternative, price }) => {
                return (
                  <article
                    className="ap-reorder-item"
                    key={item.originalMealId}
                  >
                    <div className="ap-reorder-head">
                      <label className="check-line">
                        <input
                          type="checkbox"
                          checked={sel.included}
                          disabled={
                            !item.matchedRecipeId && !item.alternatives.length
                          }
                          onChange={(e) =>
                            setSelectedMap({
                              ...selectedMap,
                              [item.originalMealId]: {
                                ...sel,
                                included: e.target.checked,
                              },
                            })
                          }
                        />
                        <strong>{item.originalName}</strong>
                      </label>
                      <span
                        className={`ap-reorder-badge ${item.status === "UNAVAILABLE" ? "warn" : item.status === "PRICE_CHANGED" ? "info" : "ok"}`}
                      >
                        {item.status === "UNAVAILABLE"
                          ? "Cần đổi món"
                          : item.status === "PRICE_CHANGED"
                            ? "Đổi giá"
                            : "Còn mở bán"}
                      </span>
                    </div>
                    <div className={styles.reorderMeal}>
                      {(alternative?.image || item.image) && (
                        <img
                          src={alternative?.image || item.image}
                          alt=""
                          loading="lazy"
                        />
                      )}
                      <div className={styles.stack}>
                        <div>
                          {alternative && (
                            <p>
                              <strong>{alternative.name}</strong>
                            </p>
                          )}
                          <p className="small">
                            {mealLabel(item.mealSlot)} ·{" "}
                            {alternative?.stockNote ?? item.stockNote}
                          </p>
                          <p className="small">{item.statusReason}</p>
                        </div>
                        {sel.recipeId && (
                          <div
                            className={styles.quantity}
                            role="group"
                            aria-label={`Số phần ${alternative?.name ?? item.originalName}`}
                          >
                            <button
                              type="button"
                              className="secondary"
                              aria-label="Giảm số phần"
                              disabled={!sel.included || sel.servings === 1}
                              onClick={() =>
                                setSelectedMap((current) => ({
                                  ...current,
                                  [item.originalMealId]: {
                                    ...current[item.originalMealId],
                                    servings: 1,
                                  },
                                }))
                              }
                            >
                              −
                            </button>
                            <span>{sel.servings} phần</span>
                            <button
                              type="button"
                              className="secondary"
                              aria-label="Tăng số phần"
                              disabled={!sel.included || sel.servings === 2}
                              onClick={() =>
                                setSelectedMap((current) => ({
                                  ...current,
                                  [item.originalMealId]: {
                                    ...current[item.originalMealId],
                                    servings: 2,
                                  },
                                }))
                              }
                            >
                              +
                            </button>
                            {price != null && (
                              <strong>{currency(price)}</strong>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {item.alternatives.length > 0 && (
                      <Field label="Chọn giữ món gốc hoặc đổi sang món mở bán gợi ý">
                        <select
                          value={sel.recipeId}
                          onChange={(e) =>
                            setSelectedMap({
                              ...selectedMap,
                              [item.originalMealId]: {
                                ...sel,
                                included: true,
                                recipeId: e.target.value,
                              },
                            })
                          }
                        >
                          {!sel.recipeId && (
                            <option value="" disabled>Chọn món thay thế</option>
                          )}
                          {item.matchedRecipeId && (
                            <option value={item.matchedRecipeId}>
                              Giữ món gốc: {item.matchedName} (
                              {currency(
                                item.matchedPricesByServing?.[sel.servings] ??
                                  item.oldPrice,
                              )}
                              )
                            </option>
                          )}
                          {item.alternatives.map((alt) => (
                            <option key={alt.recipeId} value={alt.recipeId}>
                              Đổi sang: {alt.name} · {dateLabel(alt.day)} ·{" "}
                              {currency(alt.pricesByServing[sel.servings])} (
                              {alt.stockNote})
                            </option>
                          ))}
                        </select>
                      </Field>
                    )}
                  </article>
                );
              },
            )}
          </div>
          <aside className={`${styles.tinted} ${styles.reorderSummary}`}>
            <h3>Tóm tắt đơn mua lại</h3>
            <dl className={styles.summaryLines} aria-live="polite">
              <div>
                <dt>Món đã chọn</dt>
                <dd>{activeSelections.length}</dd>
              </div>
              <div>
                <dt>Tổng số phần</dt>
                <dd>
                  {activeSelections.reduce(
                    (sum, row) => sum + row.selection.servings,
                    0,
                  )}
                </dd>
              </div>
              <div>
                <dt>Tạm tính tiền món</dt>
                <dd>
                  <strong>{currency(subtotal)}</strong>
                </dd>
              </div>
            </dl>
            <p className="small">
              Phí giao và ưu đãi được tính ở bước thanh toán.
            </p>
            <button
              type="button"
              className="full"
              disabled={submitting || !activeSelections.length}
              onClick={() => void submitReorder()}
            >
              {submitting
                ? "Đang tạo bản nháp thanh toán…"
                : `Xác nhận đưa ${activeSelections.length} món vào thanh toán`}
            </button>
          </aside>
        </div>
      ) : null}
    </Drawer>
  );
}

export function SupportTicketDrawer({
  orders,
  defaultOrderId,
  onCreated,
  onClose,
}: {
  orders: Order[];
  defaultOrderId?: string | null;
  onCreated: (ticket: CustomerSupportTicket) => void;
  onClose: () => void;
}) {
  const [orderId, setOrderId] = useState(
    defaultOrderId ?? orders[0]?.id ?? "",
  );
  const [deliveryId, setDeliveryId] = useState("");
  const [category, setCategory] =
    useState<SupportTicketCategory>("MISSING_SEASONING");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activeOrder = orders.find((o) => o.id === orderId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await api("support/create", {
        orderId: orderId || null,
        deliveryId: deliveryId || null,
        category,
        subject:
          subject.trim() ||
          SUPPORT_CATEGORY_LABELS[category],
        description,
      });
      onCreated(res.ticket);
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Drawer
      title="Gửi yêu cầu hỗ trợ đơn hàng"
      className="ap-sheet-drawer"
      onClose={onClose}
    >
      <p className="small">
        Báo nhanh sự cố thiếu gói gia vị, nguyên liệu dập hỏng hoặc giao trễ để
        đội ngũ bếp và CSKH tiếp nhận xử lý trực tiếp theo mã đơn.
      </p>
      {error && <Notice error>{error}</Notice>}
      <form onSubmit={(e) => void submit(e)}>
        <Field label="Đơn hàng liên quan">
          <select
            value={orderId}
            onChange={(e) => {
              setOrderId(e.target.value);
              setDeliveryId("");
            }}
          >
            <option value="">Hỗ trợ chung (không gắn đơn)</option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                {o.id} · {currency(o.total)} · {statusLabels[o.status] ?? o.status}
              </option>
            ))}
          </select>
        </Field>
        {activeOrder && activeOrder.deliveries.length > 0 && (
          <Field label="Lượt giao cụ thể (tùy chọn)">
            <select
              value={deliveryId}
              onChange={(e) => setDeliveryId(e.target.value)}
            >
              <option value="">Toàn bộ đơn hàng</option>
              {activeOrder.deliveries.map((d) => (
                <option key={d.id} value={d.id}>
                  {dateLabel(d.day)} ·{" "}
                  {windowLabel(d.delivery_window, d.shift)}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Nhóm sự cố">
          <select
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as SupportTicketCategory)
            }
          >
            {(
              Object.entries(SUPPORT_CATEGORY_LABELS) as [
                SupportTicketCategory,
                string,
              ][]
            ).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tiêu đề ngắn">
          <input
            required
            minLength={3}
            maxLength={120}
            placeholder={SUPPORT_CATEGORY_LABELS[category]}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          />
        </Field>
        <Field label="Mô tả chi tiết">
          <textarea
            required
            minLength={8}
            maxLength={800}
            rows={4}
            placeholder="Ví dụ: Lượt giao ngày mai thiếu 1 gói sốt me hoặc túi rau xà lách bị dập."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="ap-drawer-actions">
          <button type="submit" className="full" disabled={busy}>
            {busy ? "Đang gửi yêu cầu…" : "Gửi yêu cầu hỗ trợ"}
          </button>
        </div>
      </form>
    </Drawer>
  );
}

export function KitGuideView({ guide }: { guide: CookingGuideEntry }) {
  return (
    <div className="container page ap-account-page">
      <Link href="/account" className="back-link">
        ← Kho hướng dẫn nấu ăn
      </Link>
      <div className="page-intro">
        <h1>{guide.meal.name}</h1>
        <p>
          Mã bao bì QR: <strong className="num">{guide.code}</strong> · Đơn{" "}
          <Link href={`/orders/${guide.orderId}`} className="text-link">
            {guide.orderId}
          </Link>{" "}
          · Ngày dự kiến nấu: <strong>{dateLabel(guide.day)}</strong>
        </p>
      </div>
      <div className="ap-guide-card">
        <Notice>
          <strong>Hướng dẫn bảo quản:</strong>{" "}
          {guide.storageTips.join(" ")}
        </Notice>
        <MealDetail meal={guide.meal} />
      </div>
    </div>
  );
}

type AccountTab =
  | "profile"
  | "orders"
  | "addresses"
  | "guides"
  | "support"
  | "security";

export default function Account({
  initial,
  initialTab = "profile",
}: {
  initial: AccountOverview;
  initialTab?: AccountTab;
}) {
  const [tab, setTab] = useState<AccountTab>(initialTab);
  const [user, setUser] = useState(initial.user);
  const [addresses, setAddresses] = useState(initial.addresses);
  const [tickets, setTickets] = useState(initial.supportTickets);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Tab 1: Basic Info
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [prefLunch, setPrefLunch] = useState(
    user.preferred_lunch_window ?? "11:00-12:00",
  );
  const [prefEvening, setPrefEvening] = useState(
    user.preferred_evening_window ?? "17:00-18:00",
  );

  // Tab 1b: Dietary & TDEE Profile synced with À Point gợi ý
  const sp = initial.savedProfile;
  const [sex, setSex] = useState<"male" | "female" | "other">(
    sp?.sex ?? "female",
  );
  const [age, setAge] = useState(String(sp?.age ?? 28));
  const [height, setHeight] = useState(String(sp?.height ?? 162));
  const [weight, setWeight] = useState(String(sp?.weight ?? 56));
  const [activity, setActivity] = useState(String(sp?.activity ?? 1.375));
  const [goal, setGoal] = useState<
    "BALANCED" | "MAINTAIN" | "LOSE" | "GAIN" | "HEALTH"
  >(() => toAccountGoal(sp));
  const [avoid, setAvoid] = useState<string[]>(sp?.avoid ?? []);
  const [dislikes, setDislikes] = useState(sp?.dislikes ?? []);
  const [dislikesText, setDislikesText] = useState("");

  function collectDislikes() {
    return [
      ...new Set([
        ...dislikes,
        ...dislikesText
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      ]),
    ].slice(0, 10);
  }

  function addDislikes() {
    setDislikes(collectDislikes());
    setDislikesText("");
  }

  // Tab 2/3/4/5 Drawers & filters
  const [reorderOrderId, setReorderOrderId] = useState<string | null>(null);
  const [addressDrawerOpen, setAddressDrawerOpen] = useState<{
    open: boolean;
    editing?: DeliveryAddress | null;
  }>({ open: false });
  const [activeGuide, setActiveGuide] = useState<CookingGuideEntry | null>(
    null,
  );
  const [guideSearch, setGuideSearch] = useState("");
  const [supportOpen, setSupportOpen] = useState(false);

  // Tab 6: Change Password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const liveEnergy = energyEstimate({
    sex,
    age: Math.max(16, Math.min(95, Number(age) || 28)),
    height: Math.max(120, Math.min(230, Number(height) || 162)),
    weight: Math.max(30, Math.min(250, Number(weight) || 56)),
    activity: Number(activity) || 1.375,
    goal: goal === "GAIN" ? "gain" : goal === "LOSE" ? "lose" : "healthy",
  });

  async function saveBasic(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await api("account/update-basic", {
        name,
        phone,
        preferredLunchWindow: prefLunch,
        preferredEveningWindow: prefEvening,
      });
      setUser(res.user);
      setMessage("Đã lưu thông tin cá nhân và khung giờ ưu tiên.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveDietary(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const nextDislikes = collectDislikes();
      await api("account/update-dietary", {
        sex,
        age: Number(age),
        height: Number(height),
        weight: Number(weight),
        activity: Number(activity),
        goal,
        servings: sp?.servings ?? 1,
        avoid,
        dislikes: nextDislikes,
      });
      setDislikes(nextDislikes);
      setDislikesText("");
      setMessage(
        "Đã cập nhật hồ sơ thể chất & khẩu vị. À Point gợi ý sẽ tự động dùng hồ sơ này ở lần tạo thực đơn tiếp theo.",
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      setError("Mật khẩu mới nhập lại chưa khớp.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("auth/change-password", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setMessage("Đã đổi mật khẩu thành công.");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function updateAddressBook(
    path: "addresses/save" | "addresses/delete",
    data: Partial<DeliveryAddress>,
    success: string,
  ) {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await api(path, data);
      setAddresses(result.addresses);
      setMessage(success);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const filteredGuides = initial.cookingGuides.filter((g) => {
    const q = guideSearch.trim().toLocaleLowerCase("vi");
    if (!q) return true;
    return (
      g.meal.name.toLocaleLowerCase("vi").includes(q) ||
      g.code.toLocaleLowerCase("vi").includes(q) ||
      g.orderId.toLocaleLowerCase("vi").includes(q)
    );
  });

  return (
    <div className={`container page ap-account-page ${styles.account}`}>
      <div
        className="ap-account-tabs"
        role="tablist"
        aria-label="Mục tài khoản cá nhân"
        onKeyDown={(e) => {
          const tabs = Array.from(
            e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
          );
          const current = tabs.findIndex((button) => button === e.target);
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? tabs.length - 1
                : e.key === "ArrowRight"
                  ? (current + 1) % tabs.length
                  : e.key === "ArrowLeft"
                    ? (current - 1 + tabs.length) % tabs.length
                    : -1;
          if (current < 0 || next < 0) return;
          e.preventDefault();
          tabs[next].focus();
          tabs[next].click();
        }}
      >
        {(
          [
            ["profile", "Hồ sơ & khẩu vị"],
            ["orders", "Đơn hàng"],
            ["addresses", "Địa chỉ"],
            ["guides", "Hướng dẫn nấu"],
            ["support", "Hỗ trợ"],
            ["security", "Bảo mật"],
          ] as [AccountTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`account-tab-${key}`}
            aria-controls="account-panel"
            aria-selected={tab === key}
            tabIndex={tab === key ? 0 : -1}
            className={`ap-account-tab ${tab === key ? "active" : ""}`}
            onClick={() => {
              setTab(key);
              setError("");
              setMessage("");
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        id="account-panel"
        role="tabpanel"
        aria-labelledby={`account-tab-${tab}`}
        className={styles.panel}
      >
        <header className={styles.pageHeading}>
          <div>
            <h1>
              {
                {
                  profile: "Hồ sơ & khẩu vị.",
                  orders: "Đơn hàng của bạn.",
                  addresses: "Địa chỉ nhận hàng.",
                  guides: "Hướng dẫn nấu.",
                  support: "Hỗ trợ đơn hàng.",
                  security: "Bảo mật tài khoản.",
                }[tab]
              }
            </h1>
            <p>
              {
                {
                  profile:
                    "Cập nhật thông tin liên hệ và khẩu vị để cá nhân hóa thực đơn của bạn.",
                  orders:
                    "Xem lịch nhận hàng, chi tiết đơn và đặt lại món bạn thích.",
                  addresses: "Lưu địa chỉ giao hàng để đặt món nhanh hơn.",
                  guides:
                    "Xem công thức từng bước và cách bảo quản các meal kit đã đặt.",
                  support: "Theo dõi yêu cầu hỗ trợ đã gửi cho À Point.",
                  security: "Quản lý mật khẩu và phiên đăng nhập hiện tại.",
                }[tab]
              }
            </p>
          </div>
          {tab === "addresses" && (
            <button
              type="button"
              onClick={() =>
                setAddressDrawerOpen({ open: true, editing: null })
              }
            >
              + Thêm địa chỉ
            </button>
          )}
        </header>
        {error && <Notice error>{error}</Notice>}
        {message && <Notice>{message}</Notice>}

        {/* TAB 1: HỒ SƠ & DINH DƯỠNG */}
        {tab === "profile" && (
          <div className={styles.accountSplit}>
            <div className={styles.stack}>
              <section className="ap-account-card">
                <h2>Thông tin liên hệ</h2>
                <form onSubmit={(e) => void saveBasic(e)}>
                  <Field label="Họ và tên">
                    <input
                      required
                      minLength={2}
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </Field>
                  <Field
                    label="Số điện thoại liên hệ"
                    hint="10 chữ số, bắt đầu bằng 0."
                  >
                    <input
                      type="tel"
                      inputMode="tel"
                      placeholder="0901234567"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                    />
                  </Field>
                  <Field label="Email đăng nhập">
                    <input value={user.email} disabled readOnly />
                  </Field>
                  <div className="form-grid">
                    <Field label="Khung giờ trưa ưu tiên">
                      <select
                        value={prefLunch}
                        onChange={(e) => setPrefLunch(e.target.value)}
                      >
                        {DEMO_DELIVERY_WINDOWS.filter(
                          (w) => w.shift === "LUNCH",
                        ).map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Khung giờ tối ưu tiên">
                      <select
                        value={prefEvening}
                        onChange={(e) => setPrefEvening(e.target.value)}
                      >
                        {DEMO_DELIVERY_WINDOWS.filter(
                          (w) => w.shift === "EVENING",
                        ).map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <button type="submit" disabled={busy}>
                    {busy ? "Đang lưu…" : "Lưu thông tin cá nhân"}
                  </button>
                </form>
              </section>

              <section className="ap-account-card">
                <h2>Khẩu vị của bạn</h2>
                <form onSubmit={(e) => void saveDietary(e)}>
                  <div className="form-grid">
                    <Field label="Giới tính">
                      <select
                        value={sex}
                        onChange={(e) =>
                          setSex(e.target.value as "male" | "female" | "other")
                        }
                      >
                        <option value="female">Nữ</option>
                        <option value="male">Nam</option>
                        <option value="other">Khác</option>
                      </select>
                    </Field>
                    <Field label="Độ tuổi">
                      <input
                        type="number"
                        min={16}
                        max={95}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                      />
                    </Field>
                    <Field label="Chiều cao (cm)">
                      <input
                        type="number"
                        min={120}
                        max={230}
                        value={height}
                        onChange={(e) => setHeight(e.target.value)}
                      />
                    </Field>
                    <Field label="Cân nặng (kg)">
                      <input
                        type="number"
                        min={30}
                        max={250}
                        step="0.5"
                        value={weight}
                        onChange={(e) => setWeight(e.target.value)}
                      />
                    </Field>
                  </div>
                  <div className="form-grid">
                    <Field label="Mức độ vận động">
                      <select
                        value={activity}
                        onChange={(e) => setActivity(e.target.value)}
                      >
                        {ACTIVITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Mục tiêu dinh dưỡng">
                      <select
                        value={goal}
                        onChange={(e) =>
                          setGoal(
                            e.target.value as
                              | "BALANCED"
                              | "MAINTAIN"
                              | "LOSE"
                              | "GAIN"
                              | "HEALTH",
                          )
                        }
                      >
                        {GOAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                  </div>
                  <fieldset className="ap-label-fieldset">
                    <legend>Nhóm nguyên liệu cần tránh / dị ứng</legend>
                    <div className="ap-chip-row">
                      {ALLERGY_CHOICES.map((label) => {
                        const active = avoid.includes(label);
                        return (
                          <button
                            key={label}
                            type="button"
                            aria-pressed={active}
                            className={`ap-choice-chip ${active ? "active" : ""}`}
                            onClick={() =>
                              setAvoid(
                                active
                                  ? avoid.filter((a) => a !== label)
                                  : [...avoid, label],
                              )
                            }
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                  <fieldset className="ap-label-fieldset">
                    <legend>Món hoặc nguyên liệu không thích</legend>
                    {dislikes.length > 0 && (
                      <div className="ap-chip-row">
                        {dislikes.map((name) => (
                          <button
                            type="button"
                            key={name}
                            className="ap-choice-chip active"
                            aria-label={`Bỏ ${name}`}
                            onClick={() =>
                              setDislikes(
                                dislikes.filter((item) => item !== name),
                              )
                            }
                          >
                            {name} <span aria-hidden="true">×</span>
                          </button>
                        ))}
                      </div>
                    )}
                    <div className={styles.inlineField}>
                      <input
                        aria-label="Thêm nguyên liệu không thích"
                        placeholder="Ví dụ: Hành tây, ngò rí"
                        value={dislikesText}
                        disabled={dislikes.length >= 10}
                        onChange={(e) => setDislikesText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            addDislikes();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="secondary"
                        disabled={!dislikesText.trim() || dislikes.length >= 10}
                        onClick={addDislikes}
                      >
                        Thêm
                      </button>
                    </div>
                    <p className="small">
                      À Point gợi ý dùng tối đa 10 mục để lọc nguyên liệu khi gợi
                      ý thực đơn.
                    </p>
                  </fieldset>
                  <button type="submit" disabled={busy}>
                    {busy
                      ? "Đang lưu…"
                      : "Lưu hồ sơ ăn uống & đồng bộ À Point gợi ý"}
                  </button>
                </form>
              </section>
            </div>
            <aside className={`ap-account-card ${styles.tinted}`}>
              <h2>Hồ sơ À Point gợi ý</h2>
              <dl className={styles.energy} aria-live="polite">
                <div>
                  <dt>TDEE duy trì ước tính</dt>
                  <dd>{liveEnergy.tdee} kcal/ngày</dd>
                </div>
                <div>
                  <dt>Mục tiêu gợi ý</dt>
                  <dd>{liveEnergy.goalCalories} kcal/ngày</dd>
                </div>
                <div>
                  <dt>BMR cơ bản</dt>
                  <dd>{liveEnergy.bmr} kcal</dd>
                </div>
              </dl>
              <Link href="/planner" className="btn secondary">
                Mở À Point gợi ý
              </Link>
            </aside>
          </div>
        )}

        {/* TAB 2: ĐƠN HÀNG & ĐẶT LẠI */}
        {tab === "orders" && (
          <section className="ap-account-card">
            <div className="ap-section-bar">
              <h2>Đơn hàng &amp; Lịch phân bổ đợt giao</h2>
              <Link href="/orders" className="text-link">
                Mở trang Đơn hàng đầy đủ →
              </Link>
            </div>
            {!initial.orders.length ? (
              <div className="empty">
                <h3>Bạn chưa có đơn hàng nào.</h3>
                <Link href="/weekly-packs" className="btn">
                  Xem gói ăn theo tuần
                </Link>
              </div>
            ) : (
              <div className="ap-account-order-list">
                {initial.orders.map((order) => (
                  <article className="ap-account-order-row" key={order.id}>
                    <div className="ap-account-order-head">
                      <div>
                        <Link href={`/orders/${order.id}`}>
                          <h3>{order.id}</h3>
                        </Link>
                        <p className="small">
                          {order.snapshot.meals.length} kit ·{" "}
                          {order.deliveries.length} đợt giao ·{" "}
                          <strong>{currency(order.total)}</strong>
                        </p>
                      </div>
                      <div className="ap-account-order-actions">
                        <span className="status">
                          {statusLabels[order.status] ?? order.status}
                        </span>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => setReorderOrderId(order.id)}
                        >
                          Đặt lại đơn này
                        </button>
                        <Link
                          href={`/orders/${order.id}`}
                          className="text-link"
                        >
                          Chi tiết &amp; Đổi lịch
                        </Link>
                      </div>
                    </div>
                    <ul className="ap-account-leg-list">
                      {order.deliveries.map((d) => (
                        <li key={d.id}>
                          <strong>
                            Giao: {dateLabel(d.day)} (
                            {windowLabel(d.delivery_window, d.shift)})
                          </strong>{" "}
                          · Dự kiến nấu: <span>{dateLabel(d.day)}</span> ·{" "}
                          <span className="small">
                            {statusLabels[d.status] ?? d.status}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 3: SỔ ĐỊA CHỈ */}
        {tab === "addresses" && (
          <section
            className={styles.stack}
            aria-label="Sổ địa chỉ giao hàng TP.HCM"
          >
            <p className="small">
              Khu vực phục vụ giao tươi sống trong ngày: Quận 1, Quận 3, Bình
              Thạnh, Phú Nhuận (TP.HCM).
            </p>
            {!addresses.length ? (
              <Notice>
                Sổ địa chỉ đang trống. Thêm địa chỉ để đặt hàng nhanh hơn ở bước
                Thanh toán.
              </Notice>
            ) : (
              <div className={styles.cardGrid}>
                {addresses.map((addr) => (
                  <div
                    key={addr.id}
                    className={`ap-saved-address-row ${addr.is_default ? "selected" : ""}`}
                  >
                    <div>
                      <p className="ap-addr-title-line">
                        <span className="ap-addr-badge">
                          {addr.label || "Nhà"}
                        </span>
                        <strong>{addr.name}</strong> ·{" "}
                        <span className="num">{addr.phone}</span>
                        {addr.is_default && (
                          <span className="ap-selected-tag">Mặc định</span>
                        )}
                      </p>
                      <p className="small">{formatAddressLine(addr)}</p>
                      {addr.preferred_window && (
                        <p className="small">
                          Khung giờ ưu tiên: {addr.preferred_window}
                        </p>
                      )}
                      {addr.note && (
                        <p className="small">Ghi chú giao: {addr.note}</p>
                      )}
                    </div>
                    <div className="ap-leg-controls">
                      {!addr.is_default && addr.id && (
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void updateAddressBook(
                              "addresses/save",
                              { ...addr, is_default: true },
                              "Đã đặt địa chỉ mặc định.",
                            )
                          }
                        >
                          Đặt mặc định
                        </button>
                      )}
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() =>
                          setAddressDrawerOpen({ open: true, editing: addr })
                        }
                      >
                        Sửa
                      </button>
                      {addr.id && (
                        <button
                          type="button"
                          className="text-button"
                          disabled={busy}
                          onClick={() =>
                            void updateAddressBook(
                              "addresses/delete",
                              { id: addr.id },
                              "Đã xóa địa chỉ khỏi sổ.",
                            )
                          }
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: KHO HƯỚNG DẪN NẤU */}
        {tab === "guides" && (
          <section
            className={styles.stack}
            aria-label="Kho hướng dẫn nấu ăn và bảo quản theo QR"
          >
            <div className={styles.search}>
              <Field label="Tìm món hoặc mã bao bì QR (KIT-...)">
                <input
                  placeholder="Ví dụ: Cá Basa hoặc KIT-..."
                  value={guideSearch}
                  onChange={(e) => setGuideSearch(e.target.value)}
                />
              </Field>
            </div>
            {!filteredGuides.length ? (
              <Notice>
                {initial.cookingGuides.length
                  ? "Không tìm thấy món hoặc mã QR phù hợp. Hãy thử từ khóa khác."
                  : "Sau khi bạn đặt meal kit, hướng dẫn nấu và định lượng gia vị sẽ xuất hiện tại đây."}
              </Notice>
            ) : (
              <div className={styles.cardGrid}>
                {filteredGuides.map((g) => (
                  <article
                    className="ap-guide-item"
                    key={`${g.orderId}-${g.kitId}`}
                  >
                    {g.meal.image && (
                      <img
                        className={styles.guideImage}
                        src={g.meal.image}
                        alt=""
                        loading="lazy"
                      />
                    )}
                    <div>
                      <span className="small num">
                        Mã bao bì QR: {g.code} · Đơn {g.orderId}
                      </span>
                      <h3>{g.meal.name}</h3>
                      <p className="small">
                        {g.meal.servings} phần · {g.meal.minutes} phút ·{" "}
                        {g.meal.kcal} kcal/phần · Ngày dự kiến nấu:{" "}
                        <strong>{dateLabel(g.day)}</strong>
                      </p>
                      <p className="small">{g.storageTips[0]}</p>
                    </div>
                    <div className="ap-leg-controls">
                      <button
                        type="button"
                        className="secondary"
                        onClick={() => setActiveGuide(g)}
                      >
                        Xem công thức từng bước
                      </button>
                      <Link href={`/kit/${g.code}`} className="text-link">
                        Mở trang QR
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 5: HỖ TRỢ ĐƠN HÀNG */}
        {tab === "support" && (
          <section className="ap-account-card">
            <div className="ap-section-bar">
              <h2>Hỗ trợ &amp; Báo cáo sự cố đơn hàng</h2>
              <button type="button" onClick={() => setSupportOpen(true)}>
                + Gửi yêu cầu hỗ trợ
              </button>
            </div>
            {!tickets.length ? (
              <Notice>
                Bạn chưa gửi yêu cầu hỗ trợ nào. Nếu gặp thiếu gia vị, nguyên
                liệu hỏng hoặc giao trễ, hãy gửi báo cáo gắn trực tiếp với mã
                đơn hàng.
              </Notice>
            ) : (
              <div className="ap-support-list">
                {tickets.map((t) => (
                  <article className="ap-support-row" key={t.id}>
                    <div className="ap-section-bar">
                      <strong>
                        {t.id} · {t.subject}
                      </strong>
                      <span className="status">
                        {SUPPORT_STATUS_LABELS[t.status]}
                      </span>
                    </div>
                    <p className="small">
                      {SUPPORT_CATEGORY_LABELS[t.category]}
                      {t.order_id ? ` · Đơn ${t.order_id}` : ""} ·{" "}
                      {new Date(t.created_at).toLocaleDateString("vi-VN")}
                    </p>
                    <p>{t.description}</p>
                    {t.kitchen_note && (
                      <p className="small">
                        <strong>Phản hồi bếp:</strong> {t.kitchen_note}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 6: BẢO MẬT & MVP ROADMAP */}
        {tab === "security" && (
          <div className={styles.accountSplit}>
            <section className="ap-account-card">
              <h2>Đổi mật khẩu</h2>
              <form onSubmit={(e) => void savePassword(e)}>
                <Field label="Mật khẩu hiện tại">
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                </Field>
                <Field label="Mật khẩu mới" hint="Tối thiểu 10 ký tự.">
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                </Field>
                <Field label="Nhập lại mật khẩu mới">
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                  />
                </Field>
                <div className="ap-account-order-actions">
                  <button type="submit" disabled={busy}>
                    {busy ? "Đang cập nhật…" : "Cập nhật mật khẩu"}
                  </button>
                </div>
              </form>
            </section>

            <section className={`ap-account-card ${styles.tinted}`}>
              <h2>Phiên đăng nhập</h2>
              <p>
                <strong>{user.name}</strong>
                <br />
                {user.email}
              </p>
              <p className="small">
                Đăng xuất nếu bạn đang dùng thiết bị dùng chung.
              </p>
              <button
                type="button"
                className="secondary"
                onClick={async () => {
                  setError("");
                  try {
                    await api("auth/logout");
                    location.href = "/";
                  } catch (err) {
                    setError(errorText(err));
                  }
                }}
              >
                Đăng xuất
              </button>
            </section>
          </div>
        )}
      </div>

      {reorderOrderId && (
        <ReorderReviewDrawer
          orderId={reorderOrderId}
          onClose={() => setReorderOrderId(null)}
        />
      )}

      {addressDrawerOpen.open && (
        <AddressPickerDrawer
          title={
            addressDrawerOpen.editing
              ? "Chỉnh sửa địa chỉ"
              : "Thêm địa chỉ mới vào sổ"
          }
          savedAddresses={addresses}
          currentAddress={addressDrawerOpen.editing}
          user={user}
          initialMode="NEW"
          onApply={async (addr) => {
            const res = await api("addresses/save", {
              ...addr,
              id: addressDrawerOpen.editing?.id,
            });
            setAddresses(res.addresses);
            setMessage("Đã lưu địa chỉ vào sổ địa chỉ cá nhân.");
          }}
          onDeleteSaved={async (id) => {
            const res = await api("addresses/delete", { id });
            setAddresses(res.addresses);
          }}
          onClose={() => setAddressDrawerOpen({ open: false })}
        />
      )}

      {activeGuide && (
        <Drawer
          title={activeGuide.meal.name}
          onClose={() => setActiveGuide(null)}
        >
          <Notice>
            <strong>Mã QR bao bì:</strong> {activeGuide.code} ·{" "}
            <strong>Bảo quản:</strong> {activeGuide.storageTips.join(" ")}
          </Notice>
          <MealDetail meal={activeGuide.meal} />
        </Drawer>
      )}

      {supportOpen && (
        <SupportTicketDrawer
          orders={initial.orders}
          onCreated={(ticket) => {
            setTickets([ticket, ...tickets]);
            setMessage(`Đã tiếp nhận yêu cầu hỗ trợ ${ticket.id}.`);
          }}
          onClose={() => setSupportOpen(false)}
        />
      )}
    </div>
  );
}
