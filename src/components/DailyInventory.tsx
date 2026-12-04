"use client";
import Link from "next/link";
import { Fragment, useState, useRef } from "react";
import { addDays, dateLabel, today, weekStart } from "@/lib/domain";
import { inventoryBudget } from "@/lib/inventory-budget";
import type { ViewData } from "@/lib/view";
import { api, Drawer, Field, Notice, errorText } from "./ui";
import StockImport from "./StockImport";
import StockOperations from "./StockOperations";
import IngredientPriceFields, { useReceiptPrices } from "./IngredientPriceFields";
import {
  receiptUnitOptions,
  categoryOrderIndex,
  categoryBadgeLabel,
} from "@/lib/ingredient-meta";

type ReceiptLine = {
  key: string;
  ingredientId: string;
  quantity: string;
  unit: string;
  isNew?: boolean;
};

export default function DailyInventory({
  data,
  refresh,
  newIngredient,
}: {
  data: ViewData;
  refresh: () => Promise<void>;
  newIngredient: () => void;
}) {
  const nextRowKey = useRef(0);
  const pricing = useReceiptPrices(data.ingredientPrices);
  const newReceiptRow = (
    ingredientId = "",
    quantity = "",
    unit = "",
    isNew = ingredientId === "",
  ): ReceiptLine => ({
    key: "r-" + ++nextRowKey.current,
    ingredientId,
    quantity,
    unit,
    isNew,
  });
  const [week, setWeek] = useState(weekStart(today()));
  const [day, setDay] = useState(today());
  const [showMatrix, setShowMatrix] = useState(false);
  const [panel, setPanel] = useState<"receive" | "issue" | "clear" | null>(
    null,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [receiptQuery, setReceiptQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<ReceiptLine[]>([
    { key: "init-0", ingredientId: "", quantity: "", unit: "" },
  ]);
  const [requestId, setRequestId] = useState(crypto.randomUUID());
  const [receiptRevision, setReceiptRevision] = useState(0);
  const [noReceipt, setNoReceipt] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");

  const rows = data.inventory ?? [];
  const allocations = data.inventoryAllocations ?? [];
  const manager = data.permissions?.includes("MANAGE");
  const [receiptFromForecast, setReceiptFromForecast] = useState(false);
  const proposalAttempt = useRef<{ key: string; id: string } | null>(null);

  const [target, setTarget] = useState("PLANS");
  const [scope, setScope] = useState("WEEK");
  const [confirmation, setConfirmation] = useState("");
  const [preview, setPreview] = useState<{
    revision: number;
    rows: number;
    physical: number;
    issued: number;
    blockedQuantity: number;
    unresolvedIssues: number;
    catalogCount: number;
    blocked: boolean;
    reservations: number;
  } | null>(null);

  const available = inventoryBudget(rows, allocations, day);

  const weekDays = Array.from({ length: 7 }, (_, index) =>
    addDays(week, index),
  );

  function isConfirmed(d: string) {
    return (
      data.inventoryDays?.some((v) => v.day === d) ||
      rows.some((r) => r.day === d && r.actual_confirmed)
    );
  }

  // Weekly overview aggregations
  const weekRows = rows.filter((r) => weekDays.includes(r.day));
  const weekIngredientIds = [
    ...new Set([
      ...weekRows.map((r) => r.ingredient_id),
      ...data.ingredients
        .filter(
          (i) =>
            i.inventory_mode === "PANTRY" && (available.get(i.id) ?? 0) > 0,
        )
        .map((i) => i.id),
    ]),
  ];
  const allWeekIngredients = weekIngredientIds
    .map((id) => data.ingredients.find((i) => i.id === id))
    .filter((i): i is NonNullable<typeof i> => Boolean(i))
    .sort(
      (a, b) =>
        categoryOrderIndex(a.category) - categoryOrderIndex(b.category) ||
        a.name.localeCompare(b.name, "vi"),
    );
  const weekIngredients = allWeekIngredients.filter(
    (i) =>
      categoryFilter === "ALL" ||
      (i.category ?? "Chưa phân nhóm") === categoryFilter,
  );
  const groupedWeekIngredients = weekIngredients.reduce<
    { category: string; items: typeof weekIngredients }[]
  >((acc, ing) => {
    const cat = ing.category ?? "Chưa phân nhóm";
    const last = acc[acc.length - 1];
    if (last && last.category === cat) last.items.push(ing);
    else acc.push({ category: cat, items: [ing] });
    return acc;
  }, []);
  const categories = [
    ...new Set(
      data.ingredients.map((i) => i.category ?? "Chưa phân nhóm"),
    ),
  ].sort(
    (a, b) =>
      categoryOrderIndex(a) - categoryOrderIndex(b) ||
      a.localeCompare(b, "vi"),
  );

  const confirmedDaysCount = weekDays.filter(
    (d) =>
      isConfirmed(d) &&
      !rows.some(
        (r) => r.day === d && Number(r.planned) > 0 && Number(r.received) <= 0,
      ),
  ).length;
  const pendingDaysCount = weekDays.filter((d) =>
    rows.some(
      (r) => r.day === d && Number(r.planned) > 0 && Number(r.received) <= 0,
    ),
  ).length;

  async function act(path: string, body: unknown, text: string) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api(path, body);
      if (path.endsWith("-preview")) setPreview(result);
      else {
        await refresh();
        setMessage(text);
        setPanel(null);
        setPreview(null);
      }
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function selectWeek(w: string) {
    setWeek(w);
    setDay(w <= today() && today() <= addDays(w, 6) ? today() : w);
    setPreview(null);
  }

  async function confirmWeekForecast() {
    const pendingDays = weekDays.filter((d) =>
      rows.some(
        (r) => r.day === d && Number(r.planned) > 0 && Number(r.received) <= 0,
      ),
    );
    if (!pendingDays.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let currentRev = data.inventoryRevision ?? 0;
      for (const d of pendingDays) {
        const dayRows = rows.filter(
          (r) =>
            r.day === d && (Number(r.planned) > 0 || Number(r.received) > 0),
        );
        if (!dayRows.length) continue;
        await api("kitchen/inventory-reconcile", {
          day: d,
          revision: currentRev,
          requestId: crypto.randomUUID(),
          ...(isConfirmed(d)
            ? { reason: "Xác nhận thực nhận dự kiến cả tuần vào kho trữ" }
            : {}),
          rows: dayRows.map((r) => ({
            ingredientId: r.ingredient_id,
            quantity: Math.max(Number(r.received || 0), Number(r.planned || 0)),
          })),
        });
        const snap = await api("kitchen/state", {});
        currentRev = Number(snap.inventoryRevision ?? currentRev + 1);
      }
      await refresh();
      setMessage(
        `Đã xác nhận thực nhận ${pendingDays.length} ngày dự kiến vào kho trữ tuần.`,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmForecast(targetDay = day) {
    const dayRows = rows.filter(
      (r) =>
        r.day === targetDay &&
        (Number(r.planned) > 0 || Number(r.received) > 0),
    );
    if (!dayRows.length) return;
    const proposed = dayRows.map((r) => ({
      ingredientId: r.ingredient_id,
      quantity: Math.max(Number(r.received || 0), Number(r.planned || 0)),
    }));
    const key = JSON.stringify([targetDay, data.inventoryRevision, proposed]);
    if (proposalAttempt.current?.key !== key)
      proposalAttempt.current = { key, id: crypto.randomUUID() };
    await act(
      "kitchen/inventory-reconcile",
      {
        day: targetDay,
        revision: data.inventoryRevision,
        requestId: proposalAttempt.current.id,
        ...(isConfirmed(targetDay)
          ? { reason: "Xác nhận nhập thêm phần dự kiến từ lịch tuần" }
          : {}),
        rows: proposed,
      },
      "Đã xác nhận nhập đủ theo dự kiến ngày " +
        dateLabel(targetDay) +
        ". Bạn vẫn có thể thêm/bớt sau.",
    );
  }

  function open(p: typeof panel, receiptDay = day) {
    pricing.reset();
    setDay(receiptDay);
    setPanel(p);
    setError("");
    setPreview(null);
    setConfirmation("");
    setCorrectionReason("");
    setReceiptQuery("");
    const existing = rows.filter((r) => r.day === receiptDay);
    const hasPending = existing.some(
      (r) => Number(r.planned) > 0 && Number(r.received) <= 0,
    );
    const useActual =
      !hasPending &&
      (isConfirmed(receiptDay) || existing.some((r) => Number(r.received) > 0));
    const initial = existing
      .filter((r) => Math.max(Number(r.received || 0), Number(r.planned || 0)) > 0)
      .map((r) =>
        newReceiptRow(
          r.ingredient_id,
          String(
            useActual
              ? Number(r.received || 0)
              : Math.max(Number(r.received || 0), Number(r.planned || 0)),
          ),
          data.ingredients.find((i) => i.id === r.ingredient_id)?.unit ?? "",
        ),
      );
    setReceiptFromForecast(p === "receive" && !useActual && initial.length > 0);
    setReceipt(
      p === "receive" && initial.length ? initial : [newReceiptRow()],
    );
    setNoReceipt(
      p === "receive" && !!isConfirmed(receiptDay) && !initial.length,
    );
    setReceiptRevision(data.inventoryRevision ?? 0);
    setRequestId(crypto.randomUUID());
  }

  return (
    <div className="daily-inventory">
      {/* Week Navigator */}
      <div className="inventory-nav-toolbar">
        <div className="inventory-nav-top">
          <div className="week-quick-nav">
            <button
              type="button"
              className="secondary"
              onClick={() => selectWeek(addDays(week, -7))}
              disabled={busy}
              title="Xem tuần trước"
            >
              ← Tuần trước
            </button>
            <button
              type="button"
              className={week === weekStart(today()) ? "primary" : "secondary"}
              onClick={() => selectWeek(weekStart(today()))}
              disabled={busy}
            >
              Tuần này
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => selectWeek(addDays(week, 7))}
              disabled={busy}
              title="Xem tuần sau"
            >
              Tuần sau →
            </button>
            <input
              type="date"
              aria-label="Chọn tuần khác"
              title="Chọn tuần khác"
              className="week-date-input"
              value={week}
              step={7}
              min={addDays(weekStart(today()), -28)}
              max={addDays(weekStart(today()), 56)}
              disabled={busy}
              onChange={(e) => selectWeek(weekStart(e.target.value || today()))}
            />
          </div>

          <div className="week-title-badge">
            <strong>
              Tuần {dateLabel(week)} – {dateLabel(addDays(week, 6))}
            </strong>
          </div>
        </div>

        <div className="week-actions-group">
          <button
            type="button"
            className="secondary import-toggle-btn"
            onClick={() => setImportOpen(!importOpen)}
            aria-expanded={importOpen}
          >
            {importOpen ? "Đóng nhập kho Excel" : "📥 Nhập kho tuần (Excel)"}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => open("receive", week <= today() ? today() : week)}
          >
            + Nhập kho / bổ sung tuần
          </button>
          {pendingDaysCount > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void confirmWeekForecast()}
            >
              ✓ Thực nhận cả tuần ({pendingDaysCount} ngày)
            </button>
          )}
        </div>
      </div>

      {importOpen && (
        <StockImport
          refresh={refresh}
          history={data.imports}
          week={week}
          setWeek={selectWeek}
        />
      )}

      {error && !panel && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}

      {/* 7-Day Calendar Strip with Quick Actions */}
      <div className="inventory-calendar" aria-label="Lịch nguyên liệu tuần">
        {weekDays.map((d, index) => {
          const confirmed = isConfirmed(d);
          const isSelected = day === d;
          const isToday = d === today();
          const dayPendingPlanned = rows.filter(
            (r) =>
              r.day === d &&
              Number(r.planned) > 0 &&
              Number(r.received) <= 0,
          );
          const dayReceived = rows.filter(
            (r) =>
              r.day === d &&
              Number(r.received || 0) + Math.max(0, Number(r.adjustment ?? 0)) >
                0,
          );
          const dayClosed = Boolean(
            data.inventoryClosures?.some((c) => c.day === d),
          );
          const dayHasProposal = dayPendingPlanned.length > 0;

          return (
            <div
              key={d}
              className={`inventory-day-cell ${isSelected ? "cell-selected" : ""} ${isToday ? "cell-today" : ""}`}
            >
              <Link
                href={"/kitchen/ingredients/" + d}
                className={`inventory-day ${isSelected ? "selected" : ""}`}
                aria-current={isSelected ? "date" : undefined}
                title={`Mở trang chi tiết kho ngày ${dateLabel(d)}`}
              >
                <div className="inventory-day-header">
                  <span className="inventory-day-title">
                    {index === 6 ? "Chủ nhật" : "Thứ " + (index + 2)}
                    {isToday && <span className="today-tag">Hôm nay</span>}
                  </span>
                  <strong className="inventory-day-date-num">
                    {d.slice(8) + "/" + d.slice(5, 7)}
                  </strong>
                </div>

                <div className="day-badge-wrap">
                  {dayHasProposal ? (
                    <span className="status-badge badge-pending">
                      ⏳{" "}
                      {dayReceived.length > 0
                        ? `Chờ ${dayPendingPlanned.length} · Đã nhận ${dayReceived.length}`
                        : `Dự kiến (${dayPendingPlanned.length})`}
                    </span>
                  ) : dayClosed ? (
                    <span className="status-badge badge-neutral">
                      🔒 Đã kết sổ
                    </span>
                  ) : confirmed || dayReceived.length > 0 ? (
                    <span className="status-badge badge-confirmed">
                      ✓ Đã nhận ({dayReceived.length})
                    </span>
                  ) : (
                    <span className="status-badge badge-empty">
                      Chưa có hàng
                    </span>
                  )}
                </div>
              </Link>

              {/* Action Buttons for this Day */}
              <div className="day-cell-actions">
                {dayHasProposal ? (
                  <>
                    <button
                      type="button"
                      className="primary mini-btn"
                      disabled={busy}
                      title="Xác nhận thực nhận đủ phần dự kiến ngày này"
                      onClick={(e) => {
                        e.stopPropagation();
                        void confirmForecast(d);
                      }}
                    >
                      {dayReceived.length > 0 ? "Thực nhận phần chờ" : "✓ Thực nhận đủ"}
                    </button>
                    <button
                      type="button"
                      className="secondary mini-btn"
                      disabled={busy}
                      title="Sửa số lượng thực nhận trước khi lưu"
                      onClick={(e) => {
                        e.stopPropagation();
                        open("receive", d);
                      }}
                    >
                      Sửa
                    </button>
                  </>
                ) : confirmed ? (
                  <button
                    type="button"
                    className="secondary mini-btn"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      open("receive", d);
                    }}
                  >
                    + Nhập thêm / sửa
                  </button>
                ) : (
                  <button
                    type="button"
                    className="secondary mini-btn"
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation();
                      open("receive", d);
                    }}
                  >
                    + Nhập thêm nếu thiếu
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <section className="weekly-overview-section">
          {/* Summary KPI Cards */}
          <div className="overview-kpi-grid">
            <div className="kpi-card">
              <span className="kpi-label">Kho trữ trong tuần</span>
              <strong className="kpi-value">{allWeekIngredients.length}</strong>
              <small>Đang trữ hoặc có kế hoạch tuần</small>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Ngày đã thực nhận</span>
              <strong className="kpi-value">{confirmedDaysCount} / 7</strong>
              <small>Ngày đã ghi nhận nhập kho</small>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Chờ thực nhận</span>
              <strong className="kpi-value text-amber">
                {pendingDaysCount}
              </strong>
              <small>Ngày dự kiến chưa bấm nhận</small>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Trạng thái kho</span>
              <strong className="kpi-value text-green">
                {pendingDaysCount === 0 ? "Đang theo dõi" : "Chờ nhận dự kiến"}
              </strong>
              <small>Kết sổ cuối ngày để đẩy tồn sang hôm sau</small>
            </div>
          </div>

          <div className="button-row">
            <button
              type="button"
              className="secondary"
              aria-expanded={showMatrix}
              onClick={() => setShowMatrix((v) => !v)}
            >
              {showMatrix
                ? "▲ Thu gọn bảng lọc & tổng hợp nguyên liệu tuần"
                : `▼ Xem bảng lọc & tổng hợp nguyên liệu tuần (${allWeekIngredients.length} nguyên liệu)`}
            </button>
          </div>

          {showMatrix && (
            <>
              <div className="category-filter-bar">
                <Field label="Lọc theo nhóm nguyên liệu">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="ALL">
                      Tất cả nhóm ({allWeekIngredients.length})
                    </option>
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {categoryBadgeLabel(c)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              {!weekIngredients.length ? (
            <div className="kitchen-empty">
              <h3>Tuần này chưa có dự kiến nguyên liệu</h3>
              <p>
                Bấm &quot;Tải dự kiến tuần (Excel)&quot; ở trên để nhập kế hoạch,
                hoặc bấm nút &quot;+ Nhập phát sinh&quot; trên từng ngày.
              </p>
            </div>
          ) : (
            <div className="matrix-table-wrap">
              <table className="matrix-table work-table">
                <thead>
                  <tr>
                    <th className="sticky-col">Nguyên liệu</th>
                    <th>Đơn vị</th>
                    <th>Lưu kho</th>
                    <th className="text-right">Tổng dự kiến</th>
                    <th className="text-right">Tổng thực nhận</th>
                    {weekDays.map((d, idx) => (
                      <th
                        key={d}
                        className={`text-center col-day ${d === day ? "col-selected" : ""} ${d === today() ? "col-today" : ""}`}
                      >
                        <div className="th-day-title">
                          {idx === 6 ? "CN" : "T" + (idx + 2)}
                        </div>
                        <small className="th-day-sub">
                          {d.slice(8) + "/" + d.slice(5, 7)}
                        </small>
                      </th>
                    ))}
                    <th className="text-right">Khả dụng</th>
                    <th className="text-center">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedWeekIngredients.map((group) => (
                    <Fragment key={group.category}>
                      <tr className="matrix-group-row">
                        <td colSpan={14}>
                          <strong>{categoryBadgeLabel(group.category)}</strong>{" "}
                          <small className="text-muted">
                            ({group.items.length} nguyên liệu)
                          </small>
                        </td>
                      </tr>
                      {group.items.map((i) => {
                        const iRows = weekRows.filter(
                          (r) => r.ingredient_id === i.id,
                        );
                        const totalPlan = iRows.reduce(
                          (s, r) => s + Number(r.planned || 0),
                          0,
                        );
                        const totalRec = iRows.reduce(
                          (s, r) => s + Number(r.received || 0),
                          0,
                        );
                        const isFullyReceived =
                          totalPlan > 0 && totalRec >= totalPlan;
                        const isPantry = i.inventory_mode === "PANTRY";

                        return (
                          <tr key={i.id}>
                            <th scope="row" className="sticky-col">
                              <strong>{i.name}</strong>
                              <small className="text-muted">
                                <br />
                                {categoryBadgeLabel(i.category)}
                                {i.data_status !== "KNOWN"
                                  ? " · chờ Kcal"
                                  : ""}
                              </small>
                            </th>
                            <td>{i.unit}</td>
                            <td>
                              <span
                                className={`tag-mini ${isPantry ? "tag-pantry" : "tag-daily"}`}
                              >
                                {isPantry ? "Dùng dần" : "Đúng ngày"}
                              </span>
                            </td>
                            <td className="text-right">
                              <strong>
                                {totalPlan > 0
                                  ? totalPlan.toLocaleString("vi-VN")
                                  : "—"}
                              </strong>
                            </td>
                            <td className="text-right">
                              <span
                                className={
                                  totalRec > 0
                                    ? "text-green font-bold"
                                    : "text-muted"
                                }
                              >
                                {totalRec > 0
                                  ? totalRec.toLocaleString("vi-VN")
                                  : "0"}
                              </span>
                            </td>

                            {/* 7 Daily Values */}
                            {weekDays.map((d) => {
                              const r = iRows.find((row) => row.day === d);
                              const planVal = Number(r?.planned || 0);
                              const recVal = Number(r?.received || 0);

                              return (
                                <td
                                  key={d}
                                  className={`text-center cell-day-data ${d === day ? "col-selected" : ""}`}
                                >
                                  {planVal > 0 || recVal > 0 ? (
                                    <div className="cell-quantities">
                                      {planVal > 0 && (
                                        <span className="cq-plan" title="Dự kiến">
                                          DK: {planVal.toLocaleString("vi-VN")}
                                        </span>
                                      )}
                                      {recVal > 0 ? (
                                        <span
                                          className="cq-rec text-green"
                                          title="Đã thực nhận"
                                        >
                                          ✓ {recVal.toLocaleString("vi-VN")}
                                        </span>
                                      ) : (
                                        <span
                                          className="cq-pending text-amber"
                                          title="Chưa thực nhập"
                                        >
                                          Chưa nhập
                                        </span>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="cell-empty">—</span>
                                  )}
                                </td>
                              );
                            })}

                            <td className="text-right">
                              <strong>
                                {Math.max(
                                  0,
                                  available.get(i.id) ?? 0,
                                ).toLocaleString("vi-VN")}
                              </strong>
                            </td>
                            <td className="text-center">
                              {isFullyReceived ? (
                                <span className="status-badge badge-confirmed">
                                  Đã nhập đủ
                                </span>
                              ) : totalPlan > 0 && totalRec > 0 ? (
                                <span
                                  className="status-badge badge-pending"
                                  title={`Còn thiếu ${(totalPlan - totalRec).toLocaleString("vi-VN")} ${i.unit}`}
                                >
                                  Mới nhập một phần
                                </span>
                              ) : totalPlan > 0 ? (
                                <span className="status-badge badge-pending">
                                  Chờ nhập
                                </span>
                              ) : totalRec > 0 ? (
                                <span
                                  className="status-badge badge-confirmed"
                                  title="Đã ghi nhận thực nhập trong tuần (nhập phát sinh / không qua file dự kiến)"
                                >
                                  Đã thực nhập
                                </span>
                              ) : (available.get(i.id) ?? 0) > 0 ? (
                                <span
                                  className="status-badge badge-neutral"
                                  title="Gia vị / hàng dùng dần còn tồn từ các ngày trước"
                                >
                                  Còn tồn kho
                                </span>
                              ) : (
                                <span className="status-badge badge-neutral">
                                  Chưa có kế hoạch
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="matrix-foot-row">
                    <td colSpan={5} className="sticky-col">
                      <strong>Thao tác nhanh cho từng ngày:</strong>
                    </td>
                    {weekDays.map((d, idx) => {
                      const dayPending = rows.some(
                        (r) =>
                          r.day === d &&
                          Number(r.planned) > 0 &&
                          Number(r.received) <= 0,
                      );
                      const dayHasPlan = rows.some(
                        (r) => r.day === d && Number(r.planned) > 0,
                      );

                      return (
                        <td key={d} className="text-center">
                          {dayPending ? (
                            <button
                              type="button"
                              className="primary mini-btn"
                              disabled={busy}
                              title={`Xác nhận nhập đủ ngày ${dateLabel(d)}`}
                              onClick={() => void confirmForecast(d)}
                            >
                              Nhập {idx === 6 ? "CN" : "T" + (idx + 2)}
                            </button>
                          ) : dayHasPlan ? (
                            <span className="text-green text-sm">✓ Đã chốt</span>
                          ) : (
                            <span className="text-muted text-sm">—</span>
                          )}
                        </td>
                      );
                    })}
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
            </>
          )}

          <details className="inventory-history">
            <summary>
              Báo hỏng &amp; kiểm kê ngày {dateLabel(day)}
            </summary>
            <StockOperations data={data} day={day} refresh={refresh} />
          </details>
        </section>

      <div className="button-row">
        <button
          type="button"
          className="secondary danger"
          onClick={() => open("clear")}
        >
          Xóa nguyên liệu…
        </button>
      </div>

      {/* DRAWER MODAL */}
      {panel && (
        <Drawer
          title={
            panel === "clear"
              ? "Chọn dữ liệu cần xóa"
              : panel === "receive"
                ? receiptFromForecast
                  ? "Phiếu nhập từ dự kiến ngày " + dateLabel(day)
                  : isConfirmed(day)
                    ? "Chỉnh sửa hoặc thêm nguyên liệu ngày " + dateLabel(day)
                    : "Nhập nguyên liệu ngày " + dateLabel(day)
                : "Xuất dùng / hao hụt"
          }
          onClose={() => {
            if (!busy) setPanel(null);
          }}
        >
          {error && <Notice error>{error}</Notice>}
          {panel === "clear" ? (
            <div className="inventory-clear-form">
              <Field label="Dữ liệu cần xóa">
                <select
                  disabled={busy}
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value);
                    setPreview(null);
                    if (e.target.value === "CATALOG") setScope("ALL");
                  }}
                >
                  <option value="PLANS">Chỉ dự kiến nhập</option>
                  <option disabled={!manager} value="ACTUAL">
                    Chỉ tồn thực tế còn lại
                  </option>
                  <option disabled={!manager} value="BOTH">
                    Dự kiến và tồn thực tế
                  </option>
                  <option disabled={!manager} value="CATALOG">
                    Tất cả, gồm danh mục nguyên liệu
                  </option>
                </select>
              </Field>
              <Field label="Phạm vi">
                <select
                  value={scope}
                  disabled={busy || target === "CATALOG"}
                  onChange={(e) => {
                    setScope(e.target.value);
                    setPreview(null);
                  }}
                >
                  <option value="DAY">Ngày {dateLabel(day)}</option>
                  <option value="WEEK">Tuần {dateLabel(week)}</option>
                  <option value="ALL">Toàn bộ các ngày</option>
                </select>
              </Field>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() =>
                  void act(
                    "kitchen/inventory-clear-preview",
                    { target, scope, day },
                    "",
                  )
                }
              >
                Xem dữ liệu bị ảnh hưởng
              </button>
              {preview && (
                <>
                  <Notice error={preview.blocked}>
                    {preview.rows} dòng kho · tồn vật lý {preview.physical} đơn
                    vị bị ảnh hưởng.
                  </Notice>
                  <Field label="Nhập XÓA để xác nhận">
                    <input
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                      autoComplete="off"
                    />
                  </Field>
                  <button
                    type="button"
                    className="danger"
                    disabled={busy || preview.blocked || confirmation !== "XÓA"}
                    onClick={() =>
                      void act(
                        "kitchen/inventory-clear",
                        {
                          target,
                          scope,
                          day,
                          revision: preview.revision,
                          confirmation,
                        },
                        "Đã xóa dữ liệu trong phạm vi đã chọn.",
                      )
                    }
                  >
                    {busy ? "Đang xóa…" : "Xác nhận xóa"}
                  </button>
                </>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const mergedRows = new Map<string, number>();
                if (panel !== "receive" || !noReceipt) {
                  for (const r of receipt) {
                    if (!r.ingredientId) continue;
                    const ing = data.ingredients.find(
                      (i) => i.id === r.ingredientId,
                    );
                    const opt = receiptUnitOptions(ing).find(
                      (o) => o.unit === r.unit,
                    );
                    const factor = opt?.factor ?? 1;
                    const qty =
                      Math.round(Number(r.quantity) * factor * 1000) / 1000;
                    mergedRows.set(
                      r.ingredientId,
                      Math.round(
                        ((mergedRows.get(r.ingredientId) ?? 0) + qty) * 1000,
                      ) / 1000,
                    );
                  }
                }
                void act(
                  panel === "receive"
                    ? "kitchen/inventory-reconcile"
                    : "kitchen/inventory-issue",
                  {
                    day,
                    requestId,
                    ...(panel === "receive" && isConfirmed(day)
                      ? {
                          reason:
                            correctionReason ||
                            "Chỉnh sửa hoặc thêm nguyên liệu thực nhập",
                        }
                      : {}),
                    revision: receiptRevision,
                    rows:
                      panel === "receive" && noReceipt
                        ? []
                        : [...mergedRows.entries()].map(
                            ([ingredientId, quantity]) => ({
                              ingredientId,
                              quantity,
                              prices: panel === "receive" ? pricing.changes(
                                ingredientId,
                                data.ingredients.find((item) => item.id === ingredientId)?.unit ?? "",
                              ) : undefined,
                            }),
                          ),
                  },
                  panel === "receive"
                    ? isConfirmed(day)
                      ? "Đã cập nhật nguyên liệu trong ngày."
                      : "Đã xác nhận nhập nguyên liệu thành công."
                    : "Đã trừ tồn thực tế.",
                );
              }}
            >
              <Field label="Ngày thực nhập / xuất dùng">
                <input
                  type="date"
                  value={day}
                  min={addDays(today(), -30)}
                  max={addDays(today(), 60)}
                  required
                  disabled={busy}
                  onChange={(e) => {
                    setDay(e.target.value);
                    setWeek(weekStart(e.target.value || today()));
                    setRequestId(crypto.randomUUID());
                  }}
                />
              </Field>

              {panel === "receive" && isConfirmed(day) && (
                <Field label="Lý do chỉnh sửa / thêm (nếu có)">
                  <textarea
                    placeholder="VD: Bổ sung thêm nguyên liệu, điều chỉnh số lượng thực nhận..."
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                  />
                </Field>
              )}

              {panel === "receive" && (
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={noReceipt}
                    disabled={busy}
                    onChange={(e) => {
                      setNoReceipt(e.target.checked);
                      setRequestId(crypto.randomUUID());
                    }}
                  />
                  Ngày này không nhận nguyên liệu nào
                </label>
              )}

              {(!noReceipt || panel !== "receive") && (
                <>
                  {receipt.length > 5 && (
                    <div className="button-row">
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy || receipt.length >= 300}
                        onClick={() => {
                          setReceipt([newReceiptRow(), ...receipt]);
                          setReceiptQuery("");
                          setRequestId(crypto.randomUUID());
                        }}
                      >
                        + Thêm nguyên liệu mới vào ngày
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={newIngredient}
                      >
                        + Tạo tên nguyên liệu mới
                      </button>
                      <button type="submit" className="primary" disabled={busy}>
                        {busy
                          ? "Đang lưu…"
                          : panel === "receive"
                            ? isConfirmed(day)
                              ? "Lưu chỉnh sửa / thêm"
                              : "Xác nhận lưu thực nhập"
                            : "Xác nhận xuất dùng"}
                      </button>
                    </div>
                  )}
                  {receipt.length > 8 && (
                    <Field label="Tìm nhanh nguyên liệu trong phiếu">
                      <input
                        placeholder="Gõ tên nguyên liệu để lọc nhanh..."
                        value={receiptQuery}
                        onChange={(e) => setReceiptQuery(e.target.value)}
                      />
                    </Field>
                  )}
                  {receipt.map((r, index) => {
                    const ing = data.ingredients.find(
                      (i) => i.id === r.ingredientId,
                    );
                    if (
                      receiptQuery.trim() &&
                      r.ingredientId &&
                      !(ing?.name ?? r.ingredientId)
                        .toLocaleLowerCase("vi")
                        .includes(receiptQuery.toLocaleLowerCase("vi"))
                    ) {
                      return null;
                    }
                    const unitOpts = receiptUnitOptions(ing);
                    const activeUnit =
                      unitOpts.find((o) => o.unit === r.unit) ?? unitOpts[0];
                    const convertedQty =
                      Number(r.quantity || 0) * (activeUnit?.factor ?? 1);
                    return (
                      <div className="inventory-receipt-group" key={r.key}>
                        <div className="inventory-receipt-row">
                          <Field label={"Nguyên liệu " + (index + 1)}>
                            <select
                              required
                              disabled={busy}
                              value={r.ingredientId}
                              onChange={(e) => {
                                if (e.target.value === "__change__") {
                                  setReceipt(
                                    receipt.map((v) =>
                                      v.key === r.key
                                        ? { ...v, ingredientId: "", unit: "", isNew: true }
                                        : v,
                                    ),
                                  );
                                  return;
                                }
                                const nextIng = data.ingredients.find(
                                  (i) => i.id === e.target.value,
                                );
                                setReceipt(
                                  receipt.map((v) =>
                                    v.key === r.key
                                      ? {
                                          ...v,
                                          ingredientId: e.target.value,
                                          unit: nextIng?.unit ?? "",
                                        }
                                      : v,
                                  ),
                                );
                                setRequestId(crypto.randomUUID());
                              }}
                            >
                              {!r.isNew && ing ? (
                                <>
                                  <option value={ing.id}>
                                    {ing.name} ({ing.unit}) ·{" "}
                                    {ing.category ?? "Chưa phân nhóm"}
                                  </option>
                                  <option value="__change__">
                                    Đổi sang nguyên liệu khác…
                                  </option>
                                </>
                              ) : (
                                <>
                                  <option value="">Chọn nguyên liệu</option>
                                  {data.ingredients.map((i) => (
                                    <option key={i.id} value={i.id}>
                                      {i.name} ({i.unit}) ·{" "}
                                      {i.category ?? "Chưa phân nhóm"}
                                    </option>
                                  ))}
                                </>
                              )}
                            </select>
                          </Field>
                          <Field label="Số lượng">
                            <input
                              type="number"
                              min={panel === "receive" ? "0" : "0.001"}
                              max="10000000"
                              step="0.001"
                              required
                              disabled={busy}
                              value={r.quantity}
                              onChange={(e) => {
                                setReceipt(
                                  receipt.map((v) =>
                                    v.key === r.key
                                      ? { ...v, quantity: e.target.value }
                                      : v,
                                  ),
                                );
                                setRequestId(crypto.randomUUID());
                              }}
                            />
                          </Field>
                          <Field label="Đơn vị nhập">
                            <select
                              disabled={busy || !ing}
                              value={activeUnit?.unit ?? ""}
                              onChange={(e) => {
                                setReceipt(
                                  receipt.map((v) =>
                                    v.key === r.key
                                      ? { ...v, unit: e.target.value }
                                      : v,
                                  ),
                                );
                                setRequestId(crypto.randomUUID());
                              }}
                            >
                              {unitOpts.map((o) => (
                                <option key={o.unit} value={o.unit}>
                                  {o.label}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <button
                            type="button"
                            className="secondary"
                            aria-label={"Bỏ dòng " + (index + 1)}
                            disabled={busy || receipt.length === 1}
                            onClick={() => {
                              setReceipt(receipt.filter((v) => v.key !== r.key));
                              setRequestId(crypto.randomUUID());
                            }}
                          >
                            Bỏ
                          </button>
                        </div>
                        {panel === "receive" && ing && (
                          <IngredientPriceFields
                            unit={ing.unit}
                            value={pricing.display(ing.id, ing.unit)}
                            onChange={(value) => {
                              pricing.set(ing.id, value);
                              setRequestId(crypto.randomUUID());
                            }}
                            disabled={busy}
                          />
                        )}
                        {ing && activeUnit && activeUnit.factor !== 1 && r.quantity && (
                          <small className="conversion-hint">
                            Quy đổi tồn kho:{" "}
                            <strong>
                              {convertedQty.toLocaleString("vi-VN")} {ing.unit}
                            </strong>
                          </small>
                        )}
                      </div>
                    );
                  })}
                </>
              )}

              <div className="button-row">
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    busy ||
                    receipt.length >= 300 ||
                    (panel === "receive" && noReceipt)
                  }
                  onClick={() => {
                    setReceipt([...receipt, newReceiptRow()]);
                    setRequestId(crypto.randomUUID());
                  }}
                >
                  + Thêm dòng
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={newIngredient}
                >
                  + Tạo nguyên liệu mới
                </button>
                <button type="submit" className="primary" disabled={busy}>
                  {busy
                    ? "Đang ghi nhận…"
                    : panel === "receive"
                      ? isConfirmed(day)
                        ? "Lưu chỉnh sửa / thêm"
                        : "Xác nhận lưu thực nhập"
                      : "Xác nhận xuất dùng"}
                </button>
              </div>
            </form>
          )}
        </Drawer>
      )}
    </div>
  );
}
