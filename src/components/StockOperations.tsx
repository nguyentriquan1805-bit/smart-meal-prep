"use client";
import Link from "next/link";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import { inventorySummary } from "@/lib/inventory-budget";
import { dateLabel, today } from "@/lib/domain";
import { api, Drawer, Notice, Field, errorText } from "./ui";
export default function StockOperations({
  data,
  day,
  refresh,
}: {
  data: ViewData;
  day: string;
  refresh: () => Promise<void>;
}) {
  const [panel, setPanel] = useState<"movement" | "close" | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [ingredientId, setIngredientId] = useState(""),
    [kind, setKind] = useState("BLOCK"),
    [quantity, setQuantity] = useState(""),
    [reason, setReason] = useState(""),
    [orderId, setOrderId] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [decisions, setDecisions] = useState<Record<string, string>>({}),
    [requestId, setRequestId] = useState("");
  const summary = inventorySummary(
      data.inventory ?? [],
      data.inventoryAllocations ?? [],
      day,
    ),
    shortages = data.inventoryShortages ?? [];
  const manager = data.permissions?.includes("MANAGE");
  function open(p: typeof panel) {
    setPanel(p);
    setError("");
    setReason("");
    setConfirmed(false);
    setDecisions(
      Object.fromEntries(
        summary
          .filter((r) => r.mode === "PANTRY")
          .map((r) => [r.ingredientId, "KEEP"]),
      ),
    );
    setRequestId(crypto.randomUUID());
  }
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await api(
        panel === "close"
          ? "kitchen/inventory-close"
          : "kitchen/inventory-movement",
        {
          day,
          requestId,
          revision: data.inventoryRevision,
          reason,
          ...(panel === "close"
            ? {
                confirmed,
                decisions: summary
                  .filter((r) => r.physical > 0)
                  .map((r) => ({
                    ingredientId: r.ingredientId,
                    action: decisions[r.ingredientId],
                    quantity: r.physical,
                  })),
              }
            : {
                ingredientId,
                kind,
                quantity: Number(quantity),
                orderId: orderId || undefined,
              }),
        },
      );
      await refresh();
      setPanel(null);
      setMessage("Đã lưu kết quả và cập nhật những đơn/bữa bị ảnh hưởng.");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="stock-operations">
      <h2>Đối chiếu và xử lý kho</h2>
      <div className="operations-summary">
        <p>
          <strong>
            {
              new Set(
                (data.orders ?? [])
                  .filter((o) => o.deliveries.some((d) => d.day === day))
                  .map((o) => o.id),
              ).size
            }
          </strong>{" "}
          đơn trong ngày
        </p>
        <p>
          <strong>
            {
              (data.kitchenKits ?? []).filter(
                (k) => k.meal_data.deliveryDay === day,
              ).length
            }
          </strong>{" "}
          kit
        </p>
        <p>
          <strong>
            {
              (data.orders ?? [])
                .flatMap((o) => o.deliveries)
                .filter(
                  (d) =>
                    d.day === day &&
                    ["HANDED_OFF", "DELIVERED"].includes(d.status),
                ).length
            }
          </strong>{" "}
          lượt đã bàn giao
        </p>
        <p>
          <strong>
            {
              (data.kitchenIssues ?? []).filter((i) => !i.day || i.day === day)
                .length
            }
          </strong>{" "}
          vấn đề chưa xử lý
        </p>
      </div>
      <p className="small">
        Đang giữ{" "}
        {(data.kitchenKits ?? [])
          .filter((k) => k.meal_data.day === day && k.status === "WAITING")
          .reduce((n, k) => n + k.meal_data.servings, 0)}{" "}
        phần · đã chuẩn bị{" "}
        {(data.kitchenKits ?? [])
          .filter(
            (k) =>
              k.meal_data.day === day &&
              ["PREPARED", "PACKED", "HANDED_OFF", "DELIVERED"].includes(
                k.status,
              ),
          )
          .reduce((n, k) => n + k.meal_data.servings, 0)}{" "}
        phần ·{" "}
        {
          (data.kitchenKits ?? []).filter(
            (k) =>
              k.meal_data.day === day &&
              ["PACKED", "HANDED_OFF", "DELIVERED"].includes(k.status),
          ).length
        }{" "}
        kit hoàn tất ·{" "}
        {
          (data.kitchenKits ?? []).filter(
            (k) => k.meal_data.day === day && k.status === "DELIVERED",
          ).length
        }{" "}
        kit đã giao.
      </p>
      <div className="table-wrap">
        <table className="work-table">
          <thead>
            <tr>
              <th>Nguyên liệu</th>
              <th>Vật lý còn</th>
              <th>Đang chặn</th>
              <th>Đang giữ</th>
              <th>Khả dụng</th>
              <th>Đã xuất trong ngày</th>
              <th>Hỏng/loại bỏ trong ngày</th>
            </tr>
          </thead>
          <tbody>
            {summary.map((r) => (
              <tr key={r.ingredientId}>
                <td data-label="Nguyên liệu">{r.name}</td>
                <td data-label="Vật lý còn">
                  {r.physical} {r.unit}
                </td>
                <td data-label="Đang chặn">
                  {r.blocked} {r.unit}
                </td>
                <td data-label="Đang giữ">
                  {r.reserved} {r.unit}
                </td>
                <td data-label="Khả dụng">
                  {r.available} {r.unit}
                </td>
                <td data-label="Đã xuất trong ngày">
                  {(data.inventoryMovements ?? [])
                    .filter(
                      (m) =>
                        m.day === day &&
                        m.name === r.name &&
                        m.kind === "ISSUE_PREP",
                    )
                    .reduce((n, m) => n + Number(m.quantity), 0)}{" "}
                  {r.unit}
                </td>
                <td data-label="Hỏng/loại bỏ trong ngày">
                  {(data.inventoryMovements ?? [])
                    .filter(
                      (m) =>
                        m.day === day &&
                        m.name === r.name &&
                        ["WASTE", "COUNT_LOSS"].includes(m.kind),
                    )
                    .reduce((n, m) => n + Number(m.quantity), 0)}{" "}
                  {r.unit}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {message && <Notice>{message}</Notice>}
      {shortages.length > 0 && (
        <Notice error>
          <strong>Thiếu nguyên liệu cho nghĩa vụ đã nhận</strong>
          <ul>
            {shortages.map((s) => (
              <li key={s.day + s.ingredientId}>
                {s.name}: vật lý {s.physical} {s.unit}, hợp lệ {s.usable}, đã
                giữ {s.reserved}, thiếu{" "}
                <strong>
                  {s.shortage} {s.unit}
                </strong>
                . Đơn: {s.orders.join(", ")}.
              </li>
            ))}
          </ul>
          <Link href="/kitchen/orders">Mở đơn cần xử lý</Link>
        </Notice>
      )}
      <div className="button-row">
        <button
          className="secondary"
          disabled={day > today()}
          onClick={() => open("movement")}
        >
          Hàng hỏng / kiểm kê / hoàn trả
        </button>
        {manager && (
          <button
            className="secondary"
            disabled={day > today()}
            onClick={() => open("close")}
          >
            Chốt đối chiếu ngày
          </button>
        )}
      </div>
      {data.inventoryClosures?.some((c) => c.day === day) && (
        <Notice>
          Đã ghi đối chiếu ngày {dateLabel(day)}. Thay đổi tiếp theo vẫn được
          ghi lịch sử riêng.
        </Notice>
      )}
      <details>
        <summary>
          Phiếu nhận ngày (
          {data.inventoryReceipts?.filter((r) => r.day === day).length ?? 0})
        </summary>
        {data.inventoryReceipts
          ?.filter((r) => r.day === day)
          .map((r) => (
            <article className="stock-journal" key={r.id}>
              <h3>
                {
                  (
                    {
                      INITIAL: "Nhận ban đầu",
                      SUPPLEMENT: "Nhận bổ sung",
                      CORRECTION: "Sửa số liệu",
                      BASELINE: "Số dư chuyển đổi",
                    } as Record<string, string>
                  )[r.kind]
                }
              </h3>
              <p className="small">
                {r.actor_name ?? "Chuyển đổi dữ liệu"} ·{" "}
                {new Date(r.created_at).toLocaleString("vi-VN")} · {r.reason}
              </p>
              <ul>
                {r.lines.map((l) => (
                  <li key={l.ingredient_id}>
                    {l.name}:{" "}
                    {r.kind === "CORRECTION"
                      ? l.before_quantity + " → " + l.after_quantity
                      : "+" + l.quantity}{" "}
                    {l.unit}
                  </li>
                ))}
              </ul>
            </article>
          ))}
      </details>
      <details>
        <summary>Hao hụt và xử lý vật lý</summary>
        <ul>
          {data.inventoryMovements
            ?.filter((m) => m.day === day)
            .map((m) => (
              <li key={m.id}>
                {m.name} ·{" "}
                {(
                  {
                    BLOCK: "Chặn dùng",
                    UNBLOCK: "Bỏ chặn",
                    WASTE: "Loại bỏ",
                    RETURN_SUPPLIER: "Trả nhà cung cấp",
                    COUNT_LOSS: "Kiểm kê thiếu",
                    COUNT_GAIN: "Kiểm kê thừa",
                    RETURN_KIT: "Hoàn trả từ đơn",
                  } as Record<string, string>
                )[m.kind] ?? m.kind}{" "}
                · {m.quantity} {m.unit} · {m.reason} · {m.actor_name}
              </li>
            ))}
        </ul>
      </details>
      {panel && (
        <Drawer
          title={
            panel === "close"
              ? "Chốt đối chiếu " + dateLabel(day)
              : "Ghi nhận xử lý kho"
          }
          onClose={() => {
            if (!busy) setPanel(null);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            {error && <Notice error>{error}</Notice>}
            {panel === "movement" ? (
              <>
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
                <Field label="Nghiệp vụ">
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {[
                      ["BLOCK", "Chặn / cách ly hàng chưa được dùng"],
                      ["UNBLOCK", "Xác nhận hàng được dùng lại"],
                      ["WASTE", "Loại bỏ hàng hỏng"],
                      ["RETURN_SUPPLIER", "Trả nhà cung cấp"],
                      ["COUNT_LOSS", "Kiểm kê thiếu thực tế"],
                      ["COUNT_GAIN", "Kiểm kê thừa đã xác nhận"],
                      ...(manager
                        ? [["RETURN_KIT", "Hoàn phần thu hồi từ đơn đã xuất"]]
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
                <p className="small">
                  Chênh lệch vật lý được ghi đúng thực tế, kể cả khi làm thiếu
                  nguyên liệu đang giữ cho đơn. Hệ thống cảnh báo nghĩa vụ và
                  dừng bán, không tự đổi món của khách.
                </p>
              </>
            ) : (
              <>
                {summary
                  .filter((r) => r.physical > 0)
                  .map((r) => (
                    <Field
                      label={r.name + " · còn " + r.physical + " " + r.unit}
                      key={r.ingredientId}
                    >
                      <select
                        required
                        value={decisions[r.ingredientId] ?? ""}
                        onChange={(e) =>
                          setDecisions({
                            ...decisions,
                            [r.ingredientId]: e.target.value,
                          })
                        }
                      >
                        <option value="">Chọn kết quả</option>
                        {r.mode === "PANTRY" && (
                          <option value="KEEP">Tiếp tục tồn dùng dần</option>
                        )}
                        <option value="RETURN_SUPPLIER">
                          Trả nhà cung cấp
                        </option>
                        <option value="WASTE">Loại bỏ</option>
                        <option value="OTHER_EXIT">
                          Đưa khỏi tồn theo quy trình khác đã xác nhận · ghi rõ
                          lý do
                        </option>
                      </select>
                    </Field>
                  ))}
                <label className="check-line">
                  <input
                    type="checkbox"
                    required
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Đã đối chiếu toàn bộ lượng còn lại và công việc chưa hoàn tất
                </label>
              </>
            )}
            <Field label="Lý do / kết quả kiểm tra">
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
