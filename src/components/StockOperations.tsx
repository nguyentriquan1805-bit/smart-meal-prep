"use client";
import Link from "next/link";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import { dateLabel, today } from "@/lib/domain";
import { api, Drawer, Notice, Field, errorText } from "./ui";

const MOVEMENT_LABELS: Record<string, string> = {
  WASTE: "Hỏng / loại bỏ",
  COUNT_LOSS: "Kiểm kê thiếu",
  RETURN_SUPPLIER: "Trả nhà cung cấp",
  BLOCK: "Chặn dùng",
  UNBLOCK: "Bỏ chặn",
  COUNT_GAIN: "Kiểm kê thừa",
  RETURN_KIT: "Hoàn trả từ đơn",
};

function formatTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function StockOperations({
  data,
  day,
  refresh,
}: {
  data: ViewData;
  day: string;
  refresh: () => Promise<void>;
}) {
  const [panelOpen, setPanelOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [ingredientId, setIngredientId] = useState("");
  const [kind, setKind] = useState("WASTE");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [orderId, setOrderId] = useState("");
  const [requestId, setRequestId] = useState("");

  const manager = data.permissions?.includes("MANAGE");
  const shortages = data.inventoryShortages ?? [];
  const movements = (data.inventoryMovements ?? []).filter(
    (m) => m.day === day && m.kind in MOVEMENT_LABELS,
  );

  function openDrawer() {
    setPanelOpen(true);
    setError("");
    setKind("WASTE");
    setIngredientId("");
    setQuantity("");
    setReason("");
    setOrderId("");
    setRequestId(crypto.randomUUID());
  }

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await api("kitchen/inventory-movement", {
        day,
        requestId,
        revision: data.inventoryRevision,
        reason,
        ingredientId,
        kind,
        quantity: Number(quantity),
        orderId: orderId || undefined,
      });
      await refresh();
      setPanelOpen(false);
      setMessage("Đã ghi nhận báo hỏng / kiểm kê.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="stock-operations">
      <div className="day-toolbar">
        <h2>Báo hỏng &amp; kiểm kê ngày {dateLabel(day)}</h2>
        <button
          type="button"
          className="secondary"
          disabled={day > today()}
          onClick={openDrawer}
        >
          + Báo hỏng / kiểm kê
        </button>
      </div>

      {message && <Notice>{message}</Notice>}

      {shortages.length > 0 && (
        <Notice error>
          <strong>Thiếu nguyên liệu cho nghĩa vụ đã nhận</strong>
          <ul>
            {shortages.map((s) => (
              <li key={s.day + s.ingredientId}>
                {s.name}: thiếu{" "}
                <strong>
                  {s.shortage} {s.unit}
                </strong>{" "}
                (Đơn: {s.orders.join(", ")})
              </li>
            ))}
          </ul>
          <Link href="/kitchen/orders">Mở đơn cần xử lý</Link>
        </Notice>
      )}

      {!movements.length ? (
        <p className="text-muted">
          Chưa có nguyên liệu nào báo hỏng / kiểm kê trong ngày {dateLabel(day)}.
        </p>
      ) : (
        <div className="table-wrap">
          <table className="work-table">
            <thead>
              <tr>
                <th>Nguyên liệu</th>
                <th>Loại</th>
                <th className="text-right">Số lượng</th>
                <th>Giờ kiểm kê</th>
                <th>Lý do</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((m) => (
                <tr key={m.id}>
                  <td data-label="Nguyên liệu">
                    <strong>{m.name}</strong>
                  </td>
                  <td data-label="Loại">
                    {MOVEMENT_LABELS[m.kind] ?? m.kind}
                  </td>
                  <td data-label="Số lượng" className="text-right">
                    {Number(m.quantity).toLocaleString("vi-VN")} {m.unit}
                  </td>
                  <td data-label="Giờ kiểm kê">{formatTime(m.created_at)}</td>
                  <td data-label="Lý do">{m.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {panelOpen && (
        <Drawer
          title={`Báo hỏng / kiểm kê ngày ${dateLabel(day)}`}
          onClose={() => {
            if (!busy) setPanelOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {error && <Notice error>{error}</Notice>}
            <Field label="Nguyên liệu">
              <select
                required
                value={ingredientId}
                onChange={(e) => setIngredientId(e.target.value)}
              >
                <option value="">Chọn nguyên liệu</option>
                {data.ingredients.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.unit})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Loại kiểm kê">
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                {[
                  ["WASTE", "Hỏng / loại bỏ"],
                  ["COUNT_LOSS", "Kiểm kê thiếu"],
                  ["RETURN_SUPPLIER", "Trả nhà cung cấp"],
                  ["BLOCK", "Chặn dùng"],
                  ["UNBLOCK", "Bỏ chặn"],
                  ["COUNT_GAIN", "Kiểm kê thừa"],
                  ...(manager
                    ? [["RETURN_KIT", "Hoàn trả từ đơn đã xuất"]]
                    : []),
                ].map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Số lượng theo đơn vị chuẩn">
              <input
                required
                type="number"
                min="0.001"
                step="0.001"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </Field>
            {kind === "RETURN_KIT" && (
              <Field label="Mã đơn đã xuất">
                <input
                  required
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                />
              </Field>
            )}
            <Field label="Lý do">
              <textarea
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <button disabled={busy}>
              {busy ? "Đang lưu…" : "Xác nhận ghi nhận"}
            </button>
          </form>
        </Drawer>
      )}
    </section>
  );
}
