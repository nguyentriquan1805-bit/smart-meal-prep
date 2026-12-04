"use client";
import Link from "next/link";
import { ServiceForm } from "./MenuMealPanel";
import { useState } from "react";
import type { ViewData } from "@/lib/view";
import type { Order } from "@/lib/types";
import { kitChecks } from "@/lib/kitchen-checks";
import {
  currency,
  dateLabel,
  shiftLabel,
  statusLabels,
  demands,
} from "@/lib/domain";
import {
  formatAddressLine,
  resolveWindow,
  windowLabel,
} from "@/lib/delivery-config";
import { api, errorText, Notice, Field, Drawer } from "./ui";
type Leg = Order["deliveries"][number] & { order: Order };
export default function KitchenOperations({
  data,
  day,
  shift,
  refresh,
  orders = false,
}: {
  data: ViewData;
  day: string;
  shift: string;
  refresh: () => Promise<void>;
  orders?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [status, setStatus] = useState("ALL"),
    [source, setSource] = useState("ALL"),
    [issueOnly, setIssueOnly] = useState(false),
    [issueConfirm, setIssueConfirm] = useState<Record<string, boolean>>({}),
    [change, setChange] = useState<{
      leg: Leg;
      mode: "CANCEL" | "SWAP";
    } | null>(null);
  const [serviceShift, setServiceShift] = useState<"LUNCH" | "EVENING" | null>(
    null,
  );
  const [checkNotes, setCheckNotes] = useState<Record<string, string>>({});
  const [pendingChecks, setPendingChecks] = useState<Record<string, boolean>>(
    {},
  );
  const legs = data.orders
    .flatMap((order) => order.deliveries.map((d) => ({ ...d, order })))
    .filter(
      (d) =>
        d.day === day &&
        (shift === "ALL" || d.shift === shift) &&
        (status === "ALL" || d.status === status) &&
        (source === "ALL" || d.order.source === source) &&
        (!issueOnly ||
          data.kitchenIssues?.some(
            (i) => i.order_id === d.order.id && (!i.day || i.day === day),
          )),
    )
    .sort((a, b) =>
      resolveWindow(a.delivery_window, a.shift).startTime.localeCompare(
        resolveWindow(b.delivery_window, b.shift).startTime,
      ),
    );
  const meals = legs
    .filter((d) => d.status !== "CANCELLED")
    .flatMap((d) =>
      d.order.snapshot.meals.filter((m) =>
        m.deliveryId
          ? m.deliveryId === d.id
          : m.deliveryDay === d.day && m.shift === d.shift,
      ),
    );
  async function act(path: string, body: object) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api(path, { ...body, requestId: crypto.randomUUID() });
      await refresh();
      setMessage("Đã lưu thao tác trên server.");
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const labels: Record<string, string> = {
    PREPARING: "Xác nhận xuất để sơ chế",
    PACKED: "Xác nhận đóng gói",
    HANDED_OFF: "Bàn giao lượt này",
    DELIVERED: "Đã giao · mô phỏng",
  };
  return (
    <section className="kitchen-operations">
      <div className="button-row no-print">
        <Field label="Trạng thái">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="ALL">Tất cả</option>
            {Object.entries(statusLabels).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Nguồn đơn">
          <select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="ALL">Tất cả</option>
            <option value="STANDARD">Gói có sẵn</option>
            <option value="PERSONALIZED">Cá nhân hóa</option>
          </select>
        </Field>
        <label className="check-line">
          <input
            type="checkbox"
            checked={issueOnly}
            onChange={(e) => setIssueOnly(e.target.checked)}
          />
          Chỉ đơn có vấn đề
        </label>
        <button className="secondary" onClick={() => window.print()}>
          In {orders ? "danh sách đơn" : "phiếu ca, nhãn kit và hướng dẫn"}
        </button>
      </div>
      {data.permissions?.includes("MANAGE") && (
        <div className="button-row no-print">
          <button
            className="secondary"
            onClick={() => setServiceShift("LUNCH")}
          >
            Cấu hình ca trưa
          </button>
          <button
            className="secondary"
            onClick={() => setServiceShift("EVENING")}
          >
            Cấu hình ca tối
          </button>
        </div>
      )}
      {serviceShift && (
        <Drawer
          title={`Cấu hình ${shiftLabel(serviceShift)} · ${dateLabel(day)}`}
          onClose={() => setServiceShift(null)}
        >
          <ServiceForm
            day={day}
            shift={serviceShift}
            service={data.shifts.find(
              (s) => s.day === day && s.shift === serviceShift,
            )}
            save={async (body) => {
              await api("kitchen/service-configure", body);
              await refresh();
              setServiceShift(null);
            }}
          />
        </Drawer>
      )}
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {data.permissions?.includes("MANAGE") &&
        (data.kitchenIssues ?? [])
          .filter((i) => i.kind !== "SHORTAGE" && (!i.day || i.day === day))
          .map((issue) => (
            <details key={issue.id} className="no-print">
              <summary>
                Quản lý xử lý vấn đề · {issue.order_id} ·{" "}
                {issue.kind === "ISSUED_CANCEL"
                  ? "Hàng đã xuất của lượt bị hủy"
                  : "Thông tin nguyên liệu đã đổi"}
              </summary>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  await act("kitchen/resolve-issue", {
                    issueId: issue.id,
                    version: 0,
                    note: String(f.get("note")),
                    confirmed: true,
                    ...(issue.kind === "ISSUED_CANCEL"
                      ? { disposition: String(f.get("disposition")) }
                      : {}),
                  });
                }}
              >
                {issue.kind === "ISSUED_CANCEL" && (
                  <Field label="Kết quả hàng đã xuất">
                    <select required name="disposition">
                      <option value="">Chọn kết quả thực tế</option>
                      <option value="DISCARDED">
                        Đã loại bỏ toàn bộ, không hoàn kho
                      </option>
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
                <label className="check-line">
                  <input type="checkbox" required />
                  Tôi đã kiểm tra thực tế và chịu trách nhiệm xác nhận kết quả.
                </label>
                <button disabled={busy}>Lưu kết quả xử lý</button>
              </form>
            </details>
          ))}
      {!orders && (
        <>
          <h2>
            Phiếu chuẩn bị · {dateLabel(day)} ·{" "}
            {shift === "ALL" ? "Cả ngày" : shiftLabel(shift)}
          </h2>
          <p>
            {legs.length} lượt giao · {meals.length} kit ·{" "}
            {meals.reduce((n, m) => n + m.servings, 0)} phần. Định lượng lấy từ
            phiên bản khách đã xác nhận.
          </p>
          <div className="table-wrap">
            <table className="work-table">
              <thead>
                <tr>
                  <th>Nguyên liệu</th>
                  <th>Tổng cần cân</th>
                  <th>Cơ sở cân</th>
                  <th>Món sử dụng</th>
                </tr>
              </thead>
              <tbody>
                {demands(meals).map((d) => {
                  const p = meals
                    .flatMap((m) => m.parts)
                    .find((p) => p.id === d.ingredientId)!;
                  return (
                    <tr key={d.day + d.ingredientId}>
                      <td data-label="Nguyên liệu">{p.name}</td>
                      <td data-label="Tổng cần cân">
                        {d.quantity} {p.unit}
                      </td>
                      <td data-label="Cơ sở cân">
                        {p.weight_basis === "RAW"
                          ? "Trước sơ chế"
                          : p.weight_basis === "PREPPED"
                            ? "Sau sơ chế"
                            : "Chưa xác nhận"}
                      </td>
                      <td data-label="Món sử dụng">{d.names.join(", ")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!legs.length && <Notice>Không có lượt giao khớp bộ lọc.</Notice>}
      {legs.map((leg) => {
        const legMeals = leg.order.snapshot.meals.filter((m) =>
          m.deliveryId
            ? m.deliveryId === leg.id
            : m.deliveryDay === leg.day && m.shift === leg.shift,
        );
        const legPortions = legMeals.reduce((sum, m) => sum + m.servings, 0);
        const legAddr = leg.address ?? leg.order.address;
        const isDemoOrder = !!leg.order.snapshot.demoMode;
        const kits =
          data.kitchenKits?.filter((k) => k.delivery_id === leg.id) ?? [];
        const issues =
          data.kitchenIssues?.filter(
            (i) => i.order_id === leg.order.id && (!i.day || i.day === leg.day),
          ) ?? [];
        const completed = kits.reduce(
            (n, k) =>
              n +
              Object.keys(kitChecks).filter(
                (check) => k.checklist[check]?.checked,
              ).length,
            0,
          ),
          total = kits.length * Object.keys(kitChecks).length;
        const readyToPack = !!leg.issued_at && total > 0 && completed === total;
        const next = {
          CONFIRMED: "PREPARING",
          PREPARING: "PACKED",
          PACKED: "HANDED_OFF",
          HANDED_OFF: "DELIVERED",
        }[leg.status] as string | undefined;
        return (
          <article className="prep-ticket" key={leg.id}>
            <div className="section-head">
              <div>
                <h2>
                  {leg.order.id} · {windowLabel(leg.delivery_window, leg.shift)}
                </h2>
                <p>
                  <strong>{legAddr.label || "Địa chỉ"}</strong> · {legAddr.name}{" "}
                  · {legAddr.phone} ·{" "}
                  <span className="status">
                    {statusLabels[leg.status] ?? leg.status}
                  </span>
                </p>
                <p className="small">
                  {legPortions} phần ({legMeals.length} kit) ·{" "}
                  {leg.order.source === "STANDARD"
                    ? "Gói & thực đơn"
                    : "Cá nhân hóa"} ·{" "}
                  {formatAddressLine(legAddr)}
                  {legAddr.note ? ` · Ghi chú: ${legAddr.note}` : ""}
                </p>
              </div>
              <div className="button-row no-print">
                {next && (
                  <button
                    disabled={
                      busy ||
                      (!isDemoOrder && !!issues.length) ||
                      (next === "PREPARING" && !issueConfirm[leg.id]) ||
                      (next === "PACKED" && !readyToPack) ||
                      (next === "HANDED_OFF" &&
                        kits.some((k) => k.status !== "PACKED"))
                    }
                    onClick={() =>
                      void act("kitchen/delivery-status", {
                        deliveryId: leg.id,
                        version: leg.version,
                        status: next,
                        confirmed: !!issueConfirm[leg.id],
                      })
                    }
                  >
                    {labels[next]}
                  </button>
                )}
                {leg.status === "CONFIRMED" && (
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() => setChange({ leg, mode: "SWAP" })}
                  >
                    Đổi món theo cung ứng
                  </button>
                )}
                {data.permissions?.includes("MANAGE") &&
                  !["HANDED_OFF", "DELIVERED", "CANCELLED"].includes(
                    leg.status,
                  ) && (
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => setChange({ leg, mode: "CANCEL" })}
                    >
                      Hủy lượt giao
                    </button>
                  )}
              </div>
            </div>
            <p className="small">
              Đã kiểm tra {completed}/{total} mục · còn{" "}
              {Math.max(0, total - completed)} mục.{" "}
              {leg.issued_at
                ? "Đã xuất nguyên liệu."
                : "Chưa xuất nguyên liệu."}
            </p>
            {!!issues.length && (
              <Notice error>
                <strong>Còn {issues.length} vấn đề cần xử lý</strong>
                <ul>
                  {issues.map((i) => (
                    <li key={i.id}>
                      {i.kind === "SHORTAGE"
                        ? `Thiếu ${String(i.details.name ?? i.details.ingredientId)}: ${String(i.details.shortage)} ${String(i.details.unit ?? "")}`
                        : i.kind === "ISSUED_CANCEL"
                          ? "Nguyên liệu đã xuất cần xác nhận thu hồi hoặc loại bỏ"
                          : "Thay đổi thông tin nguyên liệu cần kiểm tra"}{" "}
                      · <Link href="/kitchen/ingredients">Mở kho</Link>
                    </li>
                  ))}
                </ul>
              </Notice>
            )}
            {leg.status === "CONFIRMED" && (
              <label className="check-line no-print">
                <input
                  type="checkbox"
                  checked={!!issueConfirm[leg.id]}
                  disabled={busy}
                  onChange={(e) =>
                    setIssueConfirm({
                      ...issueConfirm,
                      [leg.id]: e.target.checked,
                    })
                  }
                />
                Tôi đã đối chiếu phiếu và lấy đúng nguyên liệu thực tế để sơ chế. Xác nhận sẽ trừ kho một lần.
              </label>
            )}
            {leg.issued_at && (
              <p className="small">
                Đã xuất:{" "}
                {new Date(leg.issued_at).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })}{" "}
                · {leg.issued_by ?? "chuyển đổi từ lịch sử"}
              </p>
            )}
            {kits.map((kit) => (
              <section className="prep-kit" key={kit.id}>
                <h3>
                  {kit.meal_data.name} · {kit.meal_data.servings} phần
                </h3>
                <p>
                  <strong>{kit.code}</strong>
                </p>
                <p className="small">
                  {dateLabel(leg.day)} · {shiftLabel(leg.shift)} ·{" "}
                  {kit.recipient.name} ·{" "}
                  <strong>{kit.meal_data.kcal} kcal / phần</strong> · Công
                  thức v{kit.meal_data.version}
                </p>
                <div className="table-wrap">
                  <table className="work-table">
                    <thead>
                      <tr>
                        <th>Thành phần</th>
                        <th>Một phần</th>
                        <th>Cả kit</th>
                        <th>Sơ chế / gói</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kit.meal_data.parts.map((p) => (
                        <tr key={p.id}>
                          <td data-label="Thành phần">
                            {p.name}
                            <small>
                              {p.weight_basis === "RAW"
                                ? " · cân trước sơ chế"
                                : p.weight_basis === "PREPPED"
                                  ? " · cân sau sơ chế"
                                  : " · cơ sở cân chưa xác nhận"}
                            </small>
                          </td>
                          <td data-label="Một phần">
                            {Math.max(
                              1,
                              Math.round(p.quantity / kit.meal_data.servings),
                            )}{" "}
                            {p.unit}
                          </td>
                          <td data-label="Cả kit">
                            <strong>
                              {Math.max(1, Math.round(p.quantity))} {p.unit}
                            </strong>
                          </td>
                          <td data-label="Sơ chế / gói">
                            {p.prep}
                            {p.packet ? ` · GÓI ${p.packet}` : ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!!kit.meal_data.seasonings?.length && (
                  <p className="small">
                    <strong>Gia vị &amp; chi tiết đã quy đổi theo Kcal:</strong>{" "}
                    {kit.meal_data.seasonings
                      .map(
                        (s) =>
                          `${s.name}: ${Math.max(1, Math.round(s.quantity))}${s.unit}${s.note ? ` (${s.note})` : ""}`,
                      )
                      .join(", ")}
                  </p>
                )}
                <p>
                  <strong>Dị ứng:</strong>{" "}
                  {[
                    ...new Set(kit.meal_data.parts.flatMap((p) => p.allergens)),
                  ].join(", ") ||
                    "Không có theo dữ liệu nguyên liệu đã xác nhận"}
                </p>
                {leg.status === "PREPARING" && (
                  <div className="no-print">
                    <Field label={"Ghi chú kiểm tra kit " + kit.code}>
                      <input
                        value={checkNotes[kit.id] ?? ""}
                        maxLength={1000}
                        onChange={(e) =>
                          setCheckNotes({
                            ...checkNotes,
                            [kit.id]: e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                )}
                <div className="prep-checks">
                  {Object.entries(kitChecks).map(([key, label]) => (
                    <label className="check-line" key={key}>
                      <input
                        type="checkbox"
                        checked={
                          pendingChecks[kit.id + "|" + key] ??
                          kit.checklist[key]?.checked ??
                          false
                        }
                        disabled={busy || leg.status !== "PREPARING"}
                        onChange={async (e) => {
                          const pendingKey = kit.id + "|" + key,
                            checked = e.target.checked;
                          setPendingChecks((previous) => ({
                            ...previous,
                            [pendingKey]: checked,
                          }));
                          await act("kitchen/kit-check", {
                            kitId: kit.id,
                            version: kit.version,
                            check: key,
                            checked,
                            note: checkNotes[kit.id] ?? "",
                          });
                          setPendingChecks((previous) => {
                            const next = { ...previous };
                            delete next[pendingKey];
                            return next;
                          });
                        }}
                      />
                      <span>
                        {label}
                        {kit.checklist[key] && (
                          <small>
                            {kit.checklist[key].note} {kit.checklist[key].actor}{" "}
                            ·{" "}
                            {new Date(kit.checklist[key].at).toLocaleTimeString(
                              "vi-VN",
                              { timeZone: "Asia/Ho_Chi_Minh" },
                            )}
                          </small>
                        )}
                      </span>
                    </label>
                  ))}
                </div>
                <details className="kit-instructions">
                  <summary>
                    Hướng dẫn khách hoàn thiện tại nhà · v
                    {kit.meal_data.version}
                  </summary>
                  <p>
                    Dụng cụ: {kit.meal_data.tools.join(", ")} · Tổng chuẩn bị +
                    nấu: {kit.meal_data.minutes} phút
                  </p>
                  <ol>
                    {kit.meal_data.steps.map((step, i) => (
                      <li key={i}>{step}</li>
                    ))}
                  </ol>
                </details>
              </section>
            ))}
          </article>
        );
      })}
      {change && (
        <Drawer
          title={
            change.mode === "CANCEL"
              ? "Hủy lượt giao"
              : "Đổi món đã thống nhất với khách"
          }
          onClose={() => setChange(null)}
        >
          <OrderChange
            leg={change.leg}
            mode={change.mode}
            data={data}
            save={async (body) => {
              if (
                await act(
                  change.mode === "CANCEL"
                    ? "kitchen/delivery-status"
                    : "kitchen/order-swap",
                  {
                    deliveryId: change.leg.id,
                    version: change.leg.version,
                    ...body,
                  },
                )
              )
                setChange(null);
            }}
          />
        </Drawer>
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
  const meals = leg.order.snapshot.meals.filter(
    (m) => m.deliveryDay === leg.day && m.shift === leg.shift,
  );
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
            : "Hủy trước sơ chế sẽ trả lượng đang giữ và năng lực ca."}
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
