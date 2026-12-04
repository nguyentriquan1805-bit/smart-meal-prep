"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import { addDays, dateLabel, today } from "@/lib/domain";
import {
  categoryBadgeLabel,
  categoryOrderIndex,
  receiptUnitOptions,
} from "@/lib/ingredient-meta";
import type { ViewData } from "@/lib/view";
import StockOperations from "./StockOperations";
import IngredientPriceFields, { useReceiptPrices } from "./IngredientPriceFields";
import { api, Drawer, Field, Notice, errorText } from "./ui";

type ReceiptLine = {
  key: string;
  ingredientId: string;
  quantity: string;
  unit: string;
  isNew?: boolean;
};

type ItemActionMode = "ISSUE" | "TOPUP" | "WASTE";

export default function DayInventory({
  day,
  data,
  refresh,
  newIngredient,
}: {
  day: string;
  data: ViewData;
  refresh: () => Promise<void>;
  newIngredient: () => void;
}) {
  const nextRowKey = useRef(0);
  const pricing = useReceiptPrices(data.ingredientPrices);
  const pricesFor = (id: string) =>
    pricing.changes(id, data.ingredients.find((item) => item.id === id)?.unit ?? "");
  const newReceiptRow = (
    ingredientId = "",
    quantity = "",
    unit = "",
    isNew = ingredientId === "",
  ): ReceiptLine => ({
    key: "day-r-" + ++nextRowKey.current,
    ingredientId,
    quantity,
    unit,
    isNew,
  });

  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [stockFilter, setStockFilter] = useState<"ALL" | "IN_STOCK" | "SHORT">("ALL");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Quick add/top-up drawer
  const [topupOpen, setTopupOpen] = useState(false);
  const [topupRows, setTopupRows] = useState<ReceiptLine[]>([]);

  // Full reconcile drawer
  const [editOpen, setEditOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptLine[]>([]);
  const [receiptQuery, setReceiptQuery] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [noReceipt, setNoReceipt] = useState(false);
  const [receiptRevision, setReceiptRevision] = useState(0);
  const [requestId, setRequestId] = useState("");

  // Per-row action drawer (Xuất dùng / Nhập thêm / Hao hụt)
  const [itemTarget, setItemTarget] = useState<{
    ingredientId: string;
    name: string;
    unit: string;
    remaining: number;
  } | null>(null);
  const [itemMode, setItemMode] = useState<ItemActionMode>("ISSUE");
  const [itemQty, setItemQty] = useState("");
  const [itemReason, setItemReason] = useState("Xuất dùng trong ngày");

  const rows = data.inventory ?? [];
  const allocations = data.inventoryAllocations ?? [];
  const nextDay = addDays(day, 1);
  const prevDay = addDays(day, -1);
  const isDayClosed = Boolean(data.inventoryClosures?.some((c) => c.day === day));
  const thisClosure = data.inventoryClosures?.find((c) => c.day === day);
  const prevClosure = data.inventoryClosures?.find((c) => c.day === prevDay);
  const closureNote = thisClosure?.note;
  const carriedInMap = new Map(
    (prevClosure?.summary?.moved ?? []).map((m) => [
      m.ingredientId,
      Number(m.quantity || 0),
    ]),
  );
  const carriedOutMap = new Map(
    (thisClosure?.summary?.moved ?? []).map((m) => [
      m.ingredientId,
      Number(m.quantity || 0),
    ]),
  );
  const canIssueToday = day <= today() && day >= addDays(today(), -30);
  const canRollover = day <= addDays(today(), 14) && day >= addDays(today(), -30);
  const isConfirmed =
    Boolean(data.inventoryDays?.some((v) => v.day === day)) ||
    rows.some((r) => r.day === day && r.actual_confirmed);
  const dayPlannedRows = rows.filter(
    (r) => r.day === day && (Number(r.planned) > 0 || Number(r.received) > 0),
  );
  const dayPendingCount = rows.filter(
    (r) => r.day === day && Number(r.planned) > 0 && Number(r.received) <= 0,
  ).length;

  const activeIds = [
    ...new Set([
      ...rows
        .filter((r) =>
          r.inventory_mode === "PANTRY" ? r.day <= day : r.day === day,
        )
        .map((r) => r.ingredient_id),
      ...allocations
        .filter((a) => a.inventory_mode === "PANTRY" || a.day === day)
        .map((a) => a.ingredient_id),
      ...carriedInMap.keys(),
      ...carriedOutMap.keys(),
    ]),
  ];

  const dayItems = activeIds
    .map((id) => {
      const ing = data.ingredients.find((i) => i.id === id);
      if (!ing) return null;
      const mode = ing.inventory_mode ?? "DAILY";
      const todayRow = rows.find((r) => r.day === day && r.ingredient_id === id);
      const reservedToday = allocations
        .filter(
          (a) =>
            a.ingredient_id === id &&
            (mode === "PANTRY" ? a.day <= day : a.day === day),
        )
        .reduce((n, a) => n + Number(a.quantity || 0), 0);

      const movedIn = carriedInMap.get(id) ?? 0;
      const movedOut = carriedOutMap.get(id) ?? 0;
      let carryIn = 0;
      let received = Number(todayRow?.received ?? 0);
      if (mode === "PANTRY") {
        const priorNet = rows
          .filter((r) => r.ingredient_id === id && r.day < day)
          .reduce(
            (n, r) =>
              n +
              Number(r.received || 0) +
              Number(r.adjustment ?? 0) -
              Number(r.consumed || 0) -
              Number(r.blocked ?? 0) -
              Number(r.disposed ?? 0),
            0,
          );
        const priorReserved = allocations
          .filter((a) => a.ingredient_id === id && a.day < day)
          .reduce((n, a) => n + Number(a.quantity || 0), 0);
        carryIn = Math.max(0, priorNet - priorReserved);
        received += Math.max(0, Number(todayRow?.adjustment ?? 0));
      } else {
        carryIn = Math.max(
          movedIn,
          Math.max(0, Number(todayRow?.adjustment ?? 0) + movedOut),
        );
      }

      const planned = Number(todayRow?.planned ?? 0);
      const consumed = Number(todayRow?.consumed ?? 0);
      const disposed = Number(todayRow?.disposed ?? 0);
      const blocked = Number(todayRow?.blocked ?? 0);
      const totalAvailable = carryIn + received;
      const deducted = consumed + disposed + blocked + reservedToday;
      const carriedOut = movedOut;
      const remaining = isDayClosed
        ? Math.max(0, totalAvailable - deducted - carriedOut)
        : Math.max(0, totalAvailable - deducted);

      if (
        totalAvailable <= 0 &&
        planned <= 0 &&
        deducted <= 0 &&
        carriedOut <= 0
      )
        return null;
      return {
        ingredientId: id,
        name: ing.name,
        unit: ing.unit,
        category: ing.category ?? "Chưa phân nhóm",
        carryIn: Math.round(carryIn * 1000) / 1000,
        received: Math.round(received * 1000) / 1000,
        planned: Math.round(planned * 1000) / 1000,
        totalAvailable: Math.round(totalAvailable * 1000) / 1000,
        deducted: Math.round(deducted * 1000) / 1000,
        carriedOut: Math.round(carriedOut * 1000) / 1000,
        remaining: Math.round(remaining * 1000) / 1000,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x))
    .sort(
      (a, b) =>
        categoryOrderIndex(a.category) - categoryOrderIndex(b.category) ||
        a.name.localeCompare(b.name, "vi"),
    );

  const visibleItems = dayItems.filter(
    (item) =>
      (stockFilter === "ALL" ||
        (stockFilter === "IN_STOCK" ? item.remaining > 0 : item.remaining <= 0)) &&
      (categoryFilter === "ALL" || item.category === categoryFilter) &&
      (!query.trim() ||
        (item.name + " " + item.category)
          .toLocaleLowerCase("vi")
          .includes(query.toLocaleLowerCase("vi"))),
  );

  const categories = [...new Set(dayItems.map((i) => i.category))].sort(
    (a, b) => categoryOrderIndex(a) - categoryOrderIndex(b) || a.localeCompare(b, "vi"),
  );

  async function receiveForDay(itemsMap: Map<string, number>) {
    if (day <= today()) {
      await api("kitchen/inventory-receive", {
        day,
        requestId: crypto.randomUUID(),
        revision: data.inventoryRevision ?? 0,
        rows: [...itemsMap.entries()].map(([ingredientId, quantity]) => ({
          ingredientId,
          quantity,
          prices: pricesFor(ingredientId),
        })),
      });
    } else {
      const nextMap = new Map<string, number>();
      for (const r of rows) {
        if (r.day === day && Number(r.received || 0) > 0) {
          nextMap.set(r.ingredient_id, Number(r.received || 0));
        }
      }
      for (const [id, addQty] of itemsMap.entries()) {
        nextMap.set(id, Math.round(((nextMap.get(id) ?? 0) + addQty) * 1000) / 1000);
      }
      await api("kitchen/inventory-reconcile", {
        day,
        requestId: crypto.randomUUID(),
        revision: data.inventoryRevision ?? 0,
        ...(isConfirmed
          ? { reason: "Nhập bổ sung thêm nguyên liệu cho ngày kế hoạch" }
          : {}),
        rows: [...nextMap.entries()].map(([ingredientId, quantity]) => ({
          ingredientId,
          quantity,
          prices: itemsMap.has(ingredientId) ? pricesFor(ingredientId) : undefined,
        })),
      });
    }
  }

  function openTopup() {
    pricing.reset();
    setTopupRows([newReceiptRow()]);
    setTopupOpen(true);
    setError("");
  }

  async function saveTopup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const merged = new Map<string, number>();
      for (const r of topupRows) {
        if (!r.ingredientId) continue;
        const ing = data.ingredients.find((i) => i.id === r.ingredientId);
        const opt = receiptUnitOptions(ing).find((o) => o.unit === r.unit);
        const factor = opt?.factor ?? 1;
        const qty = Math.round(Number(r.quantity) * factor * 1000) / 1000;
        if (qty <= 0) continue;
        merged.set(
          r.ingredientId,
          Math.round(((merged.get(r.ingredientId) ?? 0) + qty) * 1000) / 1000,
        );
      }
      if (!merged.size) throw new Error("Nhập ít nhất 1 nguyên liệu với số lượng dương.");
      await receiveForDay(merged);
      await refresh();
      setTopupOpen(false);
      setMessage(`Đã nhập thêm ${merged.size} nguyên liệu vào ngày ${dateLabel(day)}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function openEditOpening() {
    pricing.reset();
    const existing = rows.filter((r) => r.day === day);
    const hasPending = existing.some(
      (r) => Number(r.planned) > 0 && Number(r.received) <= 0,
    );
    const useActual =
      !hasPending &&
      (isConfirmed || existing.some((r) => Number(r.received) > 0));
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
    setReceipt(initial.length ? initial : [newReceiptRow()]);
    setReceiptQuery("");
    setCorrectionReason("");
    setNoReceipt(isConfirmed && !initial.length);
    setReceiptRevision(data.inventoryRevision ?? 0);
    setRequestId(crypto.randomUUID());
    setEditOpen(true);
    setError("");
  }

  async function saveOpening() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const mergedRows = new Map<string, number>();
      if (!noReceipt) {
        for (const r of receipt) {
          if (!r.ingredientId) continue;
          const ing = data.ingredients.find((i) => i.id === r.ingredientId);
          const opt = receiptUnitOptions(ing).find((o) => o.unit === r.unit);
          const factor = opt?.factor ?? 1;
          const qty = Math.round(Number(r.quantity) * factor * 1000) / 1000;
          mergedRows.set(
            r.ingredientId,
            Math.round(((mergedRows.get(r.ingredientId) ?? 0) + qty) * 1000) /
              1000,
          );
        }
      }
      await api("kitchen/inventory-reconcile", {
        day,
        requestId,
        revision: receiptRevision,
        ...(isConfirmed
          ? { reason: correctionReason || "Cập nhật thực nhận nguyên liệu" }
          : {}),
        rows: noReceipt
          ? []
          : [...mergedRows.entries()].map(([ingredientId, quantity]) => ({
              ingredientId,
              quantity,
              prices: pricesFor(ingredientId),
            })),
      });
      await refresh();
      setEditOpen(false);
      setMessage(`Đã lưu thực nhận ngày ${dateLabel(day)}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDailyReceipt() {
    if (!dayPlannedRows.length) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api("kitchen/inventory-reconcile", {
        day,
        revision: data.inventoryRevision ?? 0,
        requestId: crypto.randomUUID(),
        ...(isConfirmed
          ? { reason: "Xác nhận thực nhận đủ phần dự kiến trong ngày" }
          : {}),
        rows: dayPlannedRows.map((r) => ({
          ingredientId: r.ingredient_id,
          quantity: Math.max(Number(r.received || 0), Number(r.planned || 0)),
        })),
      });
      await refresh();
      setMessage(`Đã xác nhận thực nhận nguyên liệu ngày ${dateLabel(day)}.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function rolloverToNextDay() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = (await api("kitchen/inventory-day-rollover", {
        day,
        requestId: crypto.randomUUID(),
        revision: data.inventoryRevision ?? 0,
      })) as { movedCount?: number; nextDay?: string };
      await refresh();
      setMessage(
        `Đã kết sổ ngày ${dateLabel(day)}: chuyển ${res.movedCount ?? 0} nguyên liệu còn lại sang ngày ${dateLabel(res.nextDay ?? nextDay)}.`,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitItemAction(e: React.FormEvent) {
    e.preventDefault();
    if (!itemTarget) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const qty = Number(itemQty);
      if (itemMode === "TOPUP") {
        await receiveForDay(new Map([[itemTarget.ingredientId, qty]]));
        setMessage(
          `Đã nhập thêm ${qty.toLocaleString("vi-VN")} ${itemTarget.unit} ${itemTarget.name}.`,
        );
      } else if (itemMode === "ISSUE") {
        await api("kitchen/inventory-issue", {
          day,
          requestId: crypto.randomUUID(),
          revision: data.inventoryRevision ?? 0,
          rows: [{ ingredientId: itemTarget.ingredientId, quantity: qty }],
        });
        setMessage(
          `Đã xuất dùng ${qty.toLocaleString("vi-VN")} ${itemTarget.unit} ${itemTarget.name}.`,
        );
      } else {
        await api("kitchen/inventory-movement", {
          day,
          requestId: crypto.randomUUID(),
          revision: data.inventoryRevision ?? 0,
          ingredientId: itemTarget.ingredientId,
          kind: "WASTE",
          quantity: qty,
          reason: itemReason.trim() || "Hao hụt / hư hỏng trong ngày",
        });
        setMessage(
          `Đã ghi nhận hao hụt ${qty.toLocaleString("vi-VN")} ${itemTarget.unit} ${itemTarget.name}.`,
        );
      }
      await refresh();
      setItemTarget(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="daily-inventory">
      <div className="inventory-nav-toolbar">
        <div className="button-row">
          <Link href="/kitchen/ingredients" className="button secondary">
            ← Lịch tuần
          </Link>
          <Link
            href={"/kitchen/ingredients/" + prevDay}
            className="button secondary"
          >
            ← Ngày trước
          </Link>
          <Link
            href={"/kitchen/ingredients/" + nextDay}
            className="button secondary"
          >
            Ngày sau →
          </Link>
        </div>
        <div className="week-actions-group">
          {dayPendingCount > 0 && (
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => void confirmDailyReceipt()}
            >
              ✓ Xác nhận thực nhận đủ ({dayPendingCount})
            </button>
          )}
          <button
            type="button"
            className={dayPendingCount > 0 ? "secondary" : "primary"}
            disabled={busy}
            onClick={() => openTopup()}
          >
            + Nhập thêm
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => openEditOpening()}
          >
            Sửa thực nhận
          </button>
          {canRollover && (!isDayClosed || dayItems.some((i) => i.remaining > 0)) && (
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => void rolloverToNextDay()}
            >
              {busy
                ? "Đang kết sổ…"
                : isDayClosed
                  ? `🔒 Kết sổ bổ sung → đẩy sang ${nextDay.slice(8)}/${nextDay.slice(5, 7)}`
                  : `🔒 Kết sổ → đẩy tồn sang ${nextDay.slice(8)}/${nextDay.slice(5, 7)}`}
            </button>
          )}
        </div>
      </div>

      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {isDayClosed && (
        <Notice>
          <span>
            🔒 <strong>Đã kết sổ ngày {dateLabel(day)}</strong>
            {closureNote ? ` (${closureNote})` : ""}.{" "}
            <Link href={"/kitchen/ingredients/" + nextDay}>
              Mở ngày tiếp theo ({dateLabel(nextDay)}) →
            </Link>
          </span>
        </Notice>
      )}

      <div className="overview-kpi-grid">
        <div className="kpi-card">
          <span className="kpi-label">Có trong ngày</span>
          <strong className="kpi-value">
            {dayItems.filter((i) => i.totalAvailable > 0).length}
          </strong>
          <small>Ngày trước chuyển sang + nhập thêm</small>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Thực nhận trong ngày</span>
          <strong className="kpi-value">
            {dayItems.filter((i) => i.received > 0).length}
          </strong>
          <small>
            {dayPendingCount > 0
              ? `${dayPendingCount} món dự kiến chờ xác nhận`
              : "Nhập đầu ngày hoặc nhập thêm"}
          </small>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Đã xuất dùng</span>
          <strong className="kpi-value">
            {dayItems.filter((i) => i.deducted > 0).length}
          </strong>
          <small>Đã xuất nấu, giữ đơn hoặc hao hụt</small>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Còn lại cuối ngày</span>
          <strong className="kpi-value text-green">
            {dayItems.filter((i) => i.remaining > 0).length}
          </strong>
          <small>
            {isDayClosed
              ? "Đã kết sổ sang ngày hôm sau"
              : `Kết sổ để đẩy sang ${nextDay.slice(8)}/${nextDay.slice(5, 7)}`}
          </small>
        </div>
      </div>

      <section className="weekly-overview-section">
        <div className="section-head compact">
          <div>
            <h2>Tồn kho ngày {dateLabel(day)}</h2>
            <p className="small">
              Tổng có = Tồn hôm trước chuyển sang + Thực nhận trong ngày. Hết
              ngày bấm <strong>Kết sổ</strong> để đẩy phần còn lại sang ngày tiếp
              theo.
            </p>
          </div>
        </div>

        <div className="form-grid">
          <Field label="Tìm nguyên liệu">
            <input
              placeholder="Gõ tên nguyên liệu..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Field>
          <Field label="Trạng thái">
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
            >
              <option value="ALL">Tất cả ({dayItems.length})</option>
              <option value="IN_STOCK">
                Còn hàng ({dayItems.filter((i) => i.remaining > 0).length})
              </option>
              <option value="SHORT">
                Hết ({dayItems.filter((i) => i.remaining <= 0).length})
              </option>
            </select>
          </Field>
          <Field label="Nhóm nguyên liệu">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">Tất cả nhóm</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {categoryBadgeLabel(c)}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {!visibleItems.length ? (
          <div className="kitchen-empty">
            <h3>
              {isDayClosed
                ? `Ngày ${dateLabel(day)} đã kết sổ chuyển tồn sang ${dateLabel(nextDay)}`
                : `Ngày ${dateLabel(day)} chưa có nguyên liệu trong kho`}
            </h3>
            <p>
              Nếu còn hàng từ ngày <strong>{dateLabel(prevDay)}</strong>, hãy
              vào ngày trước bấm <strong>Kết sổ → đẩy tồn sang hôm nay</strong>,
              hoặc bấm <strong>+ Nhập thêm</strong>.
            </p>
            <div className="button-row">
              <Link
                href={"/kitchen/ingredients/" + prevDay}
                className="button secondary"
              >
                Mở ngày trước ({dateLabel(prevDay)})
              </Link>
              <button
                type="button"
                className="primary"
                onClick={() => openTopup()}
              >
                + Nhập thêm
              </button>
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="work-table">
              <thead>
                <tr>
                  <th>Nguyên liệu</th>
                  <th className="text-right">Tồn hôm trước</th>
                  <th className="text-right">Thực nhận</th>
                  <th className="text-right">Tổng có</th>
                  <th className="text-right">Đã dùng</th>
                  <th className="text-right">Còn lại</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((item) => (
                  <tr key={item.ingredientId}>
                    <td data-label="Nguyên liệu">
                      <strong>{item.name}</strong>
                    </td>
                    <td data-label="Tồn hôm trước" className="text-right">
                      {item.carryIn > 0
                        ? `${item.carryIn.toLocaleString("vi-VN")} ${item.unit}`
                        : "—"}
                    </td>
                    <td data-label="Thực nhận" className="text-right">
                      {item.received > 0 ? (
                        `${item.received.toLocaleString("vi-VN")} ${item.unit}`
                      ) : item.planned > 0 ? (
                        <span className="text-amber">
                          DK {item.planned.toLocaleString("vi-VN")} {item.unit}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="Tổng có" className="text-right">
                      <strong>
                        {item.totalAvailable.toLocaleString("vi-VN")} {item.unit}
                      </strong>
                    </td>
                    <td data-label="Đã dùng" className="text-right">
                      {item.deducted > 0
                        ? `${item.deducted.toLocaleString("vi-VN")} ${item.unit}`
                        : "0"}
                    </td>
                    <td data-label="Còn lại" className="text-right">
                      {isDayClosed && item.carriedOut > 0 ? (
                        <span className="text-muted">
                          → {dateLabel(nextDay)}:{" "}
                          <strong>
                            {item.carriedOut.toLocaleString("vi-VN")} {item.unit}
                          </strong>
                        </span>
                      ) : (
                        <strong className={item.remaining > 0 ? "text-green" : "text-amber"}>
                          {item.remaining.toLocaleString("vi-VN")} {item.unit}
                        </strong>
                      )}
                    </td>
                    <td data-label="Thao tác">
                      <button
                        type="button"
                        className="secondary mini-btn"
                        disabled={busy}
                        onClick={() => {
                          pricing.reset();
                          setItemTarget({
                            ingredientId: item.ingredientId,
                            name: item.name,
                            unit: item.unit,
                            remaining: item.remaining,
                          });
                          setItemMode(
                            canIssueToday && item.remaining > 0
                              ? "ISSUE"
                              : "TOPUP",
                          );
                          setItemQty("");
                          setItemReason("Xuất dùng trong ngày");
                          setError("");
                        }}
                      >
                        Xuất / thêm
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <details className="inventory-history">
        <summary>Báo hỏng &amp; kiểm kê ngày {dateLabel(day)}</summary>
        <StockOperations data={data} day={day} refresh={refresh} />
      </details>

      {topupOpen && (
        <Drawer
          title={`Nhập thêm vào ngày ${dateLabel(day)}`}
          onClose={() => {
            if (!busy) setTopupOpen(false);
          }}
        >
          <form onSubmit={(e) => void saveTopup(e)}>
            {error && <Notice error>{error}</Notice>}
            <p className="small">
              Số lượng nhập thêm được cộng trực tiếp vào{" "}
              <strong>Thực nhận</strong> của ngày {dateLabel(day)}.
            </p>
            {topupRows.map((r, idx) => {
              const ing = data.ingredients.find((i) => i.id === r.ingredientId);
              const unitOpts = receiptUnitOptions(ing);
              const activeUnit =
                unitOpts.find((o) => o.unit === r.unit) ?? unitOpts[0];
              return (
                <div className="inventory-receipt-group" key={r.key}>
                  <div className="inventory-receipt-row">
                    <Field label={"Nguyên liệu " + (idx + 1)}>
                      <select
                        required
                        disabled={busy}
                        value={r.ingredientId}
                        onChange={(e) => {
                          if (e.target.value === "__change__") {
                            setTopupRows(
                              topupRows.map((v) =>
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
                          setTopupRows(
                            topupRows.map((v) =>
                              v.key === r.key
                                ? {
                                    ...v,
                                    ingredientId: e.target.value,
                                    unit: nextIng?.unit ?? "",
                                  }
                                : v,
                            ),
                          );
                        }}
                      >
                        {!r.isNew && ing ? (
                          <>
                            <option value={ing.id}>
                              {ing.name} ({ing.unit})
                            </option>
                            <option value="__change__">Đổi nguyên liệu…</option>
                          </>
                        ) : (
                          <>
                            <option value="">Chọn nguyên liệu</option>
                            {data.ingredients.map((i) => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({i.unit}) · {i.category ?? "Chưa phân nhóm"}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                    </Field>
                    <Field label="Số lượng thêm">
                      <input
                        type="number"
                        min="0.001"
                        max="10000000"
                        step="0.001"
                        required
                        disabled={busy}
                        value={r.quantity}
                        onChange={(e) =>
                          setTopupRows(
                            topupRows.map((v) =>
                              v.key === r.key
                                ? { ...v, quantity: e.target.value }
                                : v,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Field label="Đơn vị">
                      <select
                        disabled={busy || !ing}
                        value={activeUnit?.unit ?? ""}
                        onChange={(e) =>
                          setTopupRows(
                            topupRows.map((v) =>
                              v.key === r.key ? { ...v, unit: e.target.value } : v,
                            ),
                          )
                        }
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
                      disabled={busy || topupRows.length === 1}
                      onClick={() =>
                        setTopupRows(topupRows.filter((v) => v.key !== r.key))
                      }
                    >
                      Bỏ
                    </button>
                  </div>
                  {ing && (
                    <IngredientPriceFields unit={ing.unit} value={pricing.display(ing.id, ing.unit)}
                      onChange={(value) => pricing.set(ing.id, value)} disabled={busy} />
                  )}
                </div>
              );
            })}
            <div className="button-row">
              <button
                type="button"
                className="secondary"
                disabled={busy || topupRows.length >= 50}
                onClick={() => setTopupRows([...topupRows, newReceiptRow()])}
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
                {busy ? "Đang lưu…" : "✓ Cộng vào kho"}
              </button>
            </div>
          </form>
        </Drawer>
      )}

      {editOpen && (
        <Drawer
          title={`Phiếu thực nhận ngày ${dateLabel(day)}`}
          onClose={() => {
            if (!busy) setEditOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveOpening();
            }}
          >
            {error && <Notice error>{error}</Notice>}
            {isConfirmed && (
              <Field label="Lý do chỉnh sửa / thêm (nếu có)">
                <textarea
                  placeholder="VD: Bổ sung thêm nguyên liệu..."
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                />
              </Field>
            )}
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
              Ngày này không nhập nguyên liệu nào
            </label>
            {!noReceipt && (
              <>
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
                    + Thêm nguyên liệu mới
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
                    {busy ? "Đang lưu…" : "✓ Lưu thực nhận"}
                  </button>
                </div>
                {receipt.length > 6 && (
                  <Field label="Tìm nhanh nguyên liệu trong phiếu">
                    <input
                      placeholder="Gõ tên nguyên liệu..."
                      value={receiptQuery}
                      onChange={(e) => setReceiptQuery(e.target.value)}
                    />
                  </Field>
                )}
                {receipt.map((r, idx) => {
                  const ing = data.ingredients.find((i) => i.id === r.ingredientId);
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
                  return (
                    <div className="inventory-receipt-group" key={r.key}>
                      <div className="inventory-receipt-row">
                        <Field label={"Nguyên liệu " + (idx + 1)}>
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
                                  {ing.name} ({ing.unit}) · {ing.category ?? "Chưa phân nhóm"}
                                </option>
                                <option value="__change__">Đổi nguyên liệu…</option>
                              </>
                            ) : (
                              <>
                                <option value="">Chọn nguyên liệu</option>
                                {data.ingredients.map((i) => (
                                  <option key={i.id} value={i.id}>
                                    {i.name} ({i.unit}) · {i.category ?? "Chưa phân nhóm"}
                                  </option>
                                ))}
                              </>
                            )}
                          </select>
                        </Field>
                        <Field label="Số lượng">
                          <input
                            type="number"
                            min="0"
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
                                  v.key === r.key ? { ...v, unit: e.target.value } : v,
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
                          disabled={busy || receipt.length === 1}
                          onClick={() => {
                            setReceipt(receipt.filter((v) => v.key !== r.key));
                            setRequestId(crypto.randomUUID());
                          }}
                        >
                          Bỏ
                        </button>
                      </div>
                      {ing && (
                        <IngredientPriceFields unit={ing.unit} value={pricing.display(ing.id, ing.unit)}
                          onChange={(value) => {
                            pricing.set(ing.id, value);
                            setRequestId(crypto.randomUUID());
                          }} disabled={busy} />
                      )}
                    </div>
                  );
                })}
              </>
            )}
            <div className="button-row">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? "Đang lưu…" : "✓ Lưu thực nhận"}
              </button>
            </div>
          </form>
        </Drawer>
      )}

      {itemTarget && (
        <Drawer
          title={`${itemTarget.name} · ${dateLabel(day)}`}
          onClose={() => {
            if (!busy) setItemTarget(null);
          }}
        >
          <form onSubmit={(e) => void submitItemAction(e)}>
            {error && <Notice error>{error}</Notice>}
            <p className="small">
              Hiện còn trong ngày:{" "}
              <strong>
                {itemTarget.remaining.toLocaleString("vi-VN")} {itemTarget.unit}
              </strong>
            </p>
            <Field label="Thao tác">
              <select
                value={itemMode}
                disabled={busy}
                onChange={(e) => {
                  const next = e.target.value as ItemActionMode;
                  setItemMode(next);
                  setItemReason(
                    next === "WASTE"
                      ? "Hao hụt / hư hỏng trong ngày"
                      : "Xuất dùng trong ngày",
                  );
                }}
              >
                {canIssueToday && itemTarget.remaining > 0 && (
                  <option value="ISSUE">Xuất dùng trong ngày (trừ tồn)</option>
                )}
                <option value="TOPUP">+ Nhập thêm vào kho</option>
                {canIssueToday && itemTarget.remaining > 0 && (
                  <option value="WASTE">Hao hụt / hư hỏng (bỏ)</option>
                )}
              </select>
            </Field>
            <Field label={`Số lượng (${itemTarget.unit})`}>
              <input
                type="number"
                min="0.001"
                max={itemMode === "TOPUP" ? 10000000 : itemTarget.remaining}
                step="0.001"
                required
                disabled={busy}
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
              />
            </Field>
            {itemMode === "TOPUP" && (
              <IngredientPriceFields
                unit={itemTarget.unit}
                value={pricing.display(itemTarget.ingredientId, itemTarget.unit)}
                onChange={(value) => pricing.set(itemTarget.ingredientId, value)}
                disabled={busy}
              />
            )}
            {itemMode === "WASTE" && (
              <Field label="Lý do">
                <input
                  required
                  minLength={5}
                  disabled={busy}
                  value={itemReason}
                  onChange={(e) => setItemReason(e.target.value)}
                />
              </Field>
            )}
            <div className="button-row">
              <button type="submit" className="primary" disabled={busy}>
                {busy
                  ? "Đang lưu…"
                  : itemMode === "TOPUP"
                    ? "✓ Cộng thêm vào kho"
                    : itemMode === "ISSUE"
                      ? "✓ Xác nhận xuất dùng"
                      : "✓ Ghi nhận hao hụt"}
              </button>
            </div>
          </form>
        </Drawer>
      )}
    </div>
  );
}
