"use client";
import Link from "next/link";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Meal, Order } from "@/lib/types";
import { addDays, currency, dateLabel, demands, statusLabels, today, weekStart } from "@/lib/domain";
import { packWeekLabel } from "@/lib/weekly-packs";
import { formatAllergenSources, mealAllergenSources } from "@/lib/recipe-components";
import {
  formatAddressLine,
  resolveWindow,
  windowLabel,
} from "@/lib/delivery-config";
import { api, errorText, Notice, Field, Drawer } from "./ui";
import styles from "./KitchenOperations.module.css";

type Leg = Order["deliveries"][number] & { order: Order };

const nextStatus: Partial<
  Record<string, "PACKED" | "HANDED_OFF" | "DELIVERED">
> = {
  CONFIRMED: "PACKED",
  PREPARING: "PACKED",
  PACKED: "HANDED_OFF",
  HANDED_OFF: "DELIVERED",
};
const actionLabels = {
  PACKED: "Đã chuẩn bị và đóng gói",
  HANDED_OFF: "Bàn giao cho đơn vị vận chuyển",
  DELIVERED: "Xác nhận đã giao",
};
const quantityFormat = new Intl.NumberFormat("vi-VN", {
  maximumFractionDigits: 3,
});

function getLegMeals(leg: Leg) {
  return leg.order.snapshot.meals.filter((meal) =>
    meal.deliveryId
      ? meal.deliveryId === leg.id
      : meal.deliveryDay === leg.day && meal.shift === leg.shift,
  );
}

export default function KitchenOperations({
  data,
  day,
  shift,
  refresh,
  onWeekChange,
  orders = false,
}: {
  data: ViewData;
  day: string;
  shift: string;
  refresh: () => Promise<void>;
  onWeekChange: (week: string) => void;
  orders?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("ALL");
  const [selectedWeek, setSelectedWeek] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<"CANCEL" | "SWAP" | null>(null);
  const isManager = data.permissions?.includes("MANAGE");
  const allLegs = data.orders
    .flatMap((order) =>
      order.deliveries.map((delivery) => ({ ...delivery, order })),
    )
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        resolveWindow(a.delivery_window, a.shift).startTime.localeCompare(
          resolveWindow(b.delivery_window, b.shift).startTime,
        ),
    );
  const byDay = new Map<string, Leg[]>();
  const currentWeek = weekStart(today());
  const nextWeek = addDays(currentWeek, 7);
  const availableWeeks = [...new Set([currentWeek, nextWeek, ...allLegs.flatMap((leg) =>
    getLegMeals(leg).map((meal) => meal.appliedWeek ?? weekStart(meal.day))
  )])].sort();
  for (const leg of allLegs) {
    if (
      (day !== "ALL" && day !== leg.day) ||
      (shift !== "ALL" && shift !== leg.shift) ||
      (status !== "ALL" && status !== leg.status) ||
      (selectedWeek !== "ALL" && !getLegMeals(leg).some((meal) =>
        (meal.appliedWeek ?? weekStart(meal.day)) === selectedWeek))
    )
      continue;
    const group = byDay.get(leg.day) ?? [];
    group.push(leg);
    byDay.set(leg.day, group);
  }
  const selected = allLegs.find((leg) => leg.id === selectedId);
  const selectedKits = selected
    ? (data.kitchenKits ?? []).filter((kit) => kit.delivery_id === selected.id)
    : [];
  const selectedIssues = selected
    ? (data.kitchenIssues ?? []).filter(
        (issue) =>
          issue.order_id === selected.order.id &&
          (!issue.day || issue.day === selected.day),
      )
    : [];
  const managementIssues = (data.kitchenIssues ?? []).filter(
    (issue) =>
      issue.kind !== "SHORTAGE" &&
      (day === "ALL" || !issue.day || issue.day === day),
  );
  const selectedAddress = selected?.address ?? selected?.order.address;
  const next = selected ? nextStatus[selected.status] : undefined;
  const canAdvance =
    isManager ||
    data.permissions?.includes(next === "PACKED" ? "PREP" : "DISPATCH");
  const pendingDemand = orders
    ? []
    : [...byDay.values()]
        .flat()
        .filter((leg) => !leg.issued_at && leg.status === "CONFIRMED")
        .flatMap(getLegMeals);
  const demandParts = new Map(
    pendingDemand.flatMap((meal) => meal.parts.map((part) => [part.id, part])),
  );

  async function act(path: string, body: object) {
    setBusy(true);
    setError("");
    try {
      await api(path, { ...body, requestId: crypto.randomUUID() });
      await refresh();
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    setError("");
    setMode(null);
    setSelectedId(null);
  }

  return (
    <section className={styles.board} aria-label="Lượt giao của bếp">
      <div className={`${styles.filters} no-print`}>
        <Field label="Tuần áp dụng">
          <select value={selectedWeek} onChange={(e) => {
            setSelectedWeek(e.target.value);
            onWeekChange(e.target.value);
          }}>
            <option value="ALL">Tất cả các tuần</option>
            {availableWeeks.map((week) => (
              <option key={week} value={week}>
                {week === currentWeek ? "Tuần hiện tại · " : week === nextWeek ? "Tuần tiếp theo · " : ""}
                {packWeekLabel(week)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Trạng thái">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="ALL">Tất cả trạng thái</option>
            {Object.entries(statusLabels).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        {pendingDemand.length > 0 && (
          <details className={styles.totals}>
            <summary>Tổng nguyên liệu chờ soạn</summary>
            <ul className={styles.ingredients}>
              {demands(pendingDemand).map((item) => {
                const part = demandParts.get(item.ingredientId)!;
                return (
                  <li key={item.day + item.ingredientId}>
                    <span>
                      <strong>{part.name}</strong>
                      {day === "ALL" && <small>{dateLabel(item.day)}</small>}
                    </span>
                    <strong>
                      {quantityFormat.format(item.quantity)} {part.unit}
                    </strong>
                  </li>
                );
              })}
            </ul>
          </details>
        )}
      </div>
      {!selected && error && <Notice error>{error}</Notice>}
      {isManager && managementIssues.length > 0 && (
        <details className={`${styles.totals} no-print`}>
          <summary>
            Vấn đề cần quản lý xử lý ({managementIssues.length})
          </summary>
          {managementIssues.map((issue) => (
            <details className={styles.issue} key={issue.id}>
              <summary>
                {issue.order_id} ·{" "}
                {issue.kind === "ISSUED_CANCEL"
                  ? "Hàng đã xuất của lượt bị hủy"
                  : "Thông tin nguyên liệu đã đổi"}
              </summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  await act("kitchen/resolve-issue", {
                    issueId: issue.id,
                    version: 0,
                    note: String(form.get("note")),
                    confirmed: true,
                    ...(issue.kind === "ISSUED_CANCEL"
                      ? { disposition: String(form.get("disposition")) }
                      : {}),
                  });
                }}
              >
                {issue.kind === "ISSUED_CANCEL" && (
                  <Field label="Kết quả hàng đã xuất">
                    <select required name="disposition" defaultValue="">
                      <option value="">Chọn kết quả thực tế</option>
                      <option value="DISCARDED">Đã loại bỏ toàn bộ</option>
                      <option value="RETURNED">
                        Đã ghi phiếu hoàn phần thu hồi
                      </option>
                      <option value="PARTIAL_RETURN">
                        Hoàn một phần, phần còn lại đã loại bỏ
                      </option>
                    </select>
                  </Field>
                )}
                <Field label="Kết quả kiểm tra và cách xử lý">
                  <textarea name="note" required minLength={5} />
                </Field>
                <button type="submit" disabled={busy}>
                  Xác nhận xử lý
                </button>
              </form>
            </details>
          ))}
        </details>
      )}
      {byDay.size === 0 && (
        <p className={styles.empty}>Không có lượt giao khớp bộ lọc.</p>
      )}
      {[...byDay].map(([deliveryDay, legs]) => (
        <section className={styles.dayGroup} key={deliveryDay}>
          <h2>{dateLabel(deliveryDay)}</h2>
          <div className={styles.cards}>
            {legs.map((leg) => {
              const meals = getLegMeals(leg);
              const recipient = leg.address ?? leg.order.address;
              return (
                <article className="prep-ticket" key={leg.id}>
                  <button
                    type="button"
                    className={styles.card}
                    onClick={() => {
                      setError("");
                      setSelectedId(leg.id);
                    }}
                    aria-haspopup="dialog"
                  >
                    <span className={styles.cardTop}>
                      <strong>
                        {windowLabel(leg.delivery_window, leg.shift)}
                      </strong>
                      <span className={styles.badge} data-status={leg.status}>
                        {statusLabels[leg.status] ?? leg.status}
                      </span>
                    </span>
                    <span className={styles.recipient}>{recipient.name}</span>
                    <span className={styles.metadata}>
                      <span>{leg.order.id}</span>
                      <span>
                        {meals.reduce((sum, meal) => sum + meal.servings, 0)}{" "}
                        phần
                      </span>
                    </span>
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      ))}
      {selected && selectedAddress && (
        <Drawer
          title={
            mode === "CANCEL"
              ? "Hủy lượt giao"
              : mode === "SWAP"
                ? "Đổi món"
                : `Lượt giao ${selected.order.id}`
          }
          className={styles.prepDrawer}
          onClose={close}
        >
          {error && <Notice error>{error}</Notice>}
          {mode ? (
            <>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => {
                  setError("");
                  setMode(null);
                }}
              >
                Quay về phiếu soạn
              </button>
              <OrderChange
                key={mode + selected.id}
                leg={selected}
                mode={mode}
                data={data}
                save={async (body) => {
                  if (
                    await act(
                      mode === "CANCEL"
                        ? "kitchen/delivery-status"
                        : "kitchen/order-swap",
                      {
                        deliveryId: selected.id,
                        version: selected.version,
                        ...body,
                      },
                    )
                  )
                    setMode(null);
                }}
              />
            </>
          ) : (
            <>
              <div className={styles.deliveryInfo}>
                <div>
                  <strong>
                    {dateLabel(selected.day)} ·{" "}
                    {windowLabel(selected.delivery_window, selected.shift)}
                  </strong>
                  <p>
                    {selectedAddress.name} · {selectedAddress.phone}
                  </p>
                  <p>{formatAddressLine(selectedAddress)}</p>
                  {selectedAddress.note && (
                    <p>Ghi chú · {selectedAddress.note}</p>
                  )}
                </div>
                <span
                  role="status"
                  className={styles.badge}
                  data-status={selected.status}
                >
                  {statusLabels[selected.status] ?? selected.status}
                </span>
              </div>
              {selectedIssues.length > 0 && (
                <Notice error>
                  <ul className={styles.issueList}>
                    {selectedIssues.map((issue) => (
                      <li key={issue.id}>
                        {issue.kind === "SHORTAGE"
                          ? `Thiếu ${String(issue.details.name ?? issue.details.ingredientId)}: ${String(issue.details.shortage)} ${String(issue.details.unit ?? "")}`
                          : issue.kind === "ISSUED_CANCEL"
                            ? "Cần xử lý hàng đã xuất của lượt bị hủy"
                            : "Cần kiểm tra thông tin nguyên liệu đã thay đổi"}
                      </li>
                    ))}
                  </ul>
                  <Link href="/kitchen/ingredients">Mở kho nguyên liệu</Link>
                </Notice>
              )}
              {selectedKits.length === 0 ? (
                <Notice error>Lượt giao chưa có phiếu soạn.</Notice>
              ) : (
                <section className={styles.packingList}>
                  <h3>Danh sách cần chuẩn bị</h3>
                  {selectedKits.map((kit) => (
                    <PrepMeal
                      key={kit.id}
                      meal={kit.meal_data}
                      code={kit.code}
                    />
                  ))}
                </section>
              )}
              <div className={`${styles.actions} no-print`}>
                {next === "PACKED" && canAdvance && (
                  <p className="small">
                    Kiểm tra món, định lượng, dị ứng và nhãn trước khi xác nhận.
                    {!selected.issued_at && " Xác nhận sẽ trừ kho một lần."}
                  </p>
                )}
                {next && canAdvance && (
                  <button
                    type="button"
                    disabled={
                      busy ||
                      selectedIssues.length > 0 ||
                      selectedKits.length === 0
                    }
                    onClick={() =>
                      void act("kitchen/delivery-status", {
                        deliveryId: selected.id,
                        version: selected.version,
                        status: next,
                        ...(next === "PACKED" ? { confirmed: true } : {}),
                      })
                    }
                  >
                    {busy ? "Đang cập nhật…" : actionLabels[next]}
                  </button>
                )}
                <div className={styles.secondaryActions}>
                  {selectedKits.length > 0 && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => window.print()}
                    >
                      In phiếu
                    </button>
                  )}
                  {selected.status === "CONFIRMED" &&
                    (isManager || data.permissions?.includes("PREP")) && (
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() => setMode("SWAP")}
                      >
                        Đổi món
                      </button>
                    )}
                  {isManager &&
                    ["CONFIRMED", "PREPARING", "PACKED"].includes(
                      selected.status,
                    ) && (
                      <button
                        type="button"
                        className="text-button"
                        disabled={busy}
                        onClick={() => setMode("CANCEL")}
                      >
                        Hủy lượt giao
                      </button>
                    )}
                </div>
              </div>
            </>
          )}
        </Drawer>
      )}
    </section>
  );
}

function PrepMeal({ meal, code }: { meal: Meal; code: string }) {
  const allergens = mealAllergenSources(meal);
  return (
    <section className={styles.kit}>
      <header>
        <h4>
          {meal.name} · {meal.servings} phần
        </h4>
        <span className={styles.metadata}>{code}</span>
      </header>
      <ul className={styles.ingredients}>
        {meal.parts.map((part, index) => (
          <li key={part.id + index}>
            <span>
              <strong>{part.name}</strong>
              <small>
                {part.weight_basis === "RAW"
                  ? "Cân trước sơ chế"
                  : part.weight_basis === "PREPPED"
                    ? "Cân sau sơ chế"
                    : "Chưa xác nhận cách cân"}
                {part.prep && ` · ${part.prep}`}
                {part.packet && ` · Gói ${part.packet}`}
              </small>
            </span>
            <strong>
              {quantityFormat.format(part.displayQuantity ?? part.quantity)}{" "}
              {part.displayUnit ?? part.unit}
            </strong>
          </li>
        ))}
      </ul>
      {meal.seasonings && meal.seasonings.length > 0 && (
        <p className="small">
          <strong>Gia vị · </strong>
          {meal.seasonings
            .map(
              (part) =>
                `${part.name} ${quantityFormat.format(part.quantity)} ${part.unit}${part.note ? ` (${part.note})` : ""}`,
            )
            .join(", ")}
        </p>
      )}
      <p className="small">
        <strong>Dị ứng · </strong>
        {formatAllergenSources(allergens) || "Chưa ghi nhận trong công thức"}
      </p>
      {meal.steps.length > 0 && (
        <details className="kit-instructions">
          <summary>Hướng dẫn nấu · phiên bản {meal.version}</summary>
          <ol>
            {meal.steps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function OrderChange({
  leg,
  mode,
  data,
  save,
}: {
  leg: Leg;
  mode: "CANCEL" | "SWAP";
  data: ViewData;
  save: (body: object) => Promise<void>;
}) {
  const meals = getLegMeals(leg);
  const [mealId, setMealId] = useState(meals[0]?.id ?? ""),
    [recipeId, setRecipeId] = useState(""),
    [note, setNote] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false);
  const old = meals.find((m) => m.id === mealId),
    options = (data.menuOffers ?? []).filter(
      (r) =>
        r.data.menuSlot?.day === old?.day &&
        r.data.menuSlot?.meal === old?.meal &&
        r.data.menuState === "OPEN",
    ),
    recipe = options.find((r) => r.id === recipeId),
    delta = recipe && old ? recipe.data.price * old.servings - old.price : 0;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await save(
            mode === "CANCEL"
              ? { status: "CANCELLED", confirmed, note }
              : { mealId, recipeId, confirmed, note, acceptedDelta: delta },
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      {mode === "CANCEL" ? (
        <Notice>
          {leg.issued_at
            ? "Hàng đã xuất không tự hoàn kho. Quản lý cần xác nhận lượng thu hồi thực tế hoặc phần loại bỏ sau khi hủy."
            : "Hủy trước sơ chế sẽ giải phóng chỗ trong ca giao."}
        </Notice>
      ) : (
        <>
          <Field label="Bữa cần đổi">
            <select
              value={mealId}
              onChange={(e) => {
                setMealId(e.target.value);
                setRecipeId("");
              }}
            >
              {meals.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Món thay thế đang mở bán">
            <select
              required
              value={recipeId}
              onChange={(e) => setRecipeId(e.target.value)}
            >
              <option value="">Chọn món</option>
              {options.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </Field>
          {recipe && (
            <p>
              Chênh lệch tiền kit:{" "}
              <strong>
                {delta > 0 ? "+" : ""}
                {currency(delta)}
              </strong>
              . Đổi do bếp xử lý cung ứng không trừ lượt AI của khách.
            </p>
          )}
        </>
      )}
      <Field label="Lý do và ghi nhận thống nhất với khách">
        <textarea
          required
          minLength={5}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <label className="check-line">
        <input
          type="checkbox"
          required
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        Tôi xác nhận thao tác và chênh lệch giá đã được khách chấp nhận.
      </label>
      <button disabled={busy || !confirmed}>
        {busy
          ? "Đang lưu…"
          : "Xác nhận " + (mode === "CANCEL" ? "hủy lượt giao" : "đổi món")}
      </button>
    </form>
  );
}
