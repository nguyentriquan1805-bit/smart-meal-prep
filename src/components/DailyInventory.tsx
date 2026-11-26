"use client";
import { useState, useRef } from "react";
import { addDays, dateLabel, today, weekStart } from "@/lib/domain";
import { inventoryBudget } from "@/lib/inventory-budget";
import type { ViewData } from "@/lib/view";
import { api, Drawer, Field, Notice, errorText } from "./ui";
import StockImport from "./StockImport";
import IngredientCatalog from "./IngredientCatalog";
import StockOperations from "./StockOperations";
import { inventorySummary } from "@/lib/inventory-budget";

export default function DailyInventory({
  data,
  refresh,
  newIngredient,
}: {
  data: ViewData;
  refresh: () => Promise<void>;
  newIngredient: () => void;
}) {
  const [week, setWeek] = useState(weekStart(today())),
    [day, setDay] = useState(today());
  const [panel, setPanel] = useState<
      "receive" | "supplement" | "issue" | "clear" | null
    >(null),
    [importOpen, setImportOpen] = useState(false),
    [tab, setTab] = useState<"day" | "pantry" | "catalog">("day");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState([{ ingredientId: "", quantity: "" }]),
    [requestId, setRequestId] = useState(crypto.randomUUID());
  const [receiptRevision, setReceiptRevision] = useState(0),
    [noReceipt, setNoReceipt] = useState(false);
  const [correctionReason, setCorrectionReason] = useState("");
  const totals = inventorySummary(
    data.inventory ?? [],
    data.inventoryAllocations ?? [],
    day,
  );
  const manager = data.permissions?.includes("MANAGE");
  const [receiptFromForecast, setReceiptFromForecast] = useState(false);
  const proposalAttempt = useRef<{ key: string; id: string } | null>(null);
  const [target, setTarget] = useState("PLANS"),
    [scope, setScope] = useState("WEEK"),
    [confirmation, setConfirmation] = useState("");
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
  const rows = data.inventory ?? [],
    allocations = data.inventoryAllocations ?? [];
  const available = inventoryBudget(rows, allocations, day),
    forecast = inventoryBudget(rows, allocations, day, true);
  const plannedReceipt = rows.filter(
    (r) => r.day === day && Number(r.planned) > 0,
  );
  const hasProposal = !isConfirmed(day) && plannedReceipt.length > 0;
  const ingredients = data.ingredients.filter((i) =>
    tab === "pantry"
      ? i.inventory_mode === "PANTRY"
      : rows.some((r) => r.ingredient_id === i.id && r.day === day) ||
        (i.inventory_mode === "PANTRY" && (available.get(i.id) ?? 0) > 0),
  );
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
  function isConfirmed(d: string) {
    return (
      data.inventoryDays?.some((v) => v.day === d) ||
      rows.some((r) => r.day === d && r.actual_confirmed)
    );
  }
  async function confirmForecast() {
    if (!hasProposal) return;
    const proposed = plannedReceipt.map((r) => ({
      ingredientId: r.ingredient_id,
      quantity: Number(r.planned),
    }));
    const key = JSON.stringify([day, data.inventoryRevision, proposed]);
    if (proposalAttempt.current?.key !== key)
      proposalAttempt.current = { key, id: crypto.randomUUID() };
    await act(
      "kitchen/inventory-reconcile",
      {
        day,
        revision: data.inventoryRevision,
        requestId: proposalAttempt.current.id,
        rows: proposed,
      },
      "Đã nhập theo dự kiến ngày " +
        dateLabel(day) +
        ". Bạn vẫn có thể thêm/bớt nguyên liệu sau.",
    );
  }
  function open(p: typeof panel, receiptDay = day) {
    setPanel(p);
    setError("");
    setPreview(null);
    setConfirmation("");
    setCorrectionReason("");
    const existing = rows.filter((r) => r.day === receiptDay);
    const useActual =
      isConfirmed(receiptDay) || existing.some((r) => Number(r.received) > 0);
    const initial = existing
      .filter((r) => Number(useActual ? r.received : r.planned) > 0)
      .map((r) => ({
        ingredientId: r.ingredient_id,
        quantity: String(useActual ? r.received : r.planned),
      }));
    setReceiptFromForecast(p === "receive" && !useActual && initial.length > 0);
    setReceipt(
      p === "receive" && initial.length
        ? initial
        : [{ ingredientId: "", quantity: "" }],
    );
    setNoReceipt(
      p === "receive" && !!isConfirmed(receiptDay) && !initial.length,
    );
    setReceiptRevision(data.inventoryRevision ?? 0);
    setRequestId(crypto.randomUUID());
  }
  return (
    <div className="daily-inventory">
      <p className="inventory-intro">
        Tải dự kiến tuần để có sẵn phiếu nhập cho từng ngày. Đến ngày nhận hàng,
        xác nhận theo phiếu; bếp vẫn có thể thêm/bớt nguyên liệu trước hoặc sau
        khi nhập.
      </p>
      <div className="inventory-toolbar">
        <Field label="Tuần nhập hàng · bắt đầu thứ Hai">
          <input
            type="date"
            value={week}
            step={7}
            min={addDays(weekStart(today()), -28)}
            max={addDays(weekStart(today()), 56)}
            disabled={busy}
            onChange={(e) => selectWeek(weekStart(e.target.value || today()))}
          />
        </Field>
        <div className="button-row">
          <button
            onClick={() =>
              hasProposal ? void confirmForecast() : open("receive")
            }
            disabled={busy || day > today() || day < addDays(today(), -30)}
          >
            {hasProposal
              ? "Nhập theo dự kiến"
              : isConfirmed(day)
                ? "Sửa tổng thực nhập"
                : "Nhập nguyên liệu"}{" "}
            {dateLabel(day)}
          </button>
          {isConfirmed(day) && (
            <button
              disabled={busy || day > today()}
              onClick={() => open("supplement")}
            >
              Nhập bổ sung
            </button>
          )}
          <button
            className="secondary"
            onClick={() => setImportOpen(!importOpen)}
            aria-expanded={importOpen}
          >
            Tải dự kiến tuần
          </button>
        </div>
      </div>
      {error && !panel && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      <div className="inventory-calendar" aria-label="Lịch nguyên liệu tuần">
        {Array.from({ length: 7 }, (_, index) => addDays(week, index)).map(
          (d, index) => {
            const confirmed = isConfirmed(d);
            const listed = rows.filter(
              (r) =>
                r.day === d &&
                (confirmed
                  ? Number(r.received) > 0
                  : Number(r.planned) > 0 || Number(r.received) > 0),
            );
            return (
              <div key={d} className="inventory-day-cell">
                <button
                  disabled={busy}
                  className={
                    "inventory-day secondary " + (day === d ? "selected" : "")
                  }
                  aria-pressed={day === d}
                  onClick={() => {
                    setDay(d);
                    setPreview(null);
                  }}
                >
                  <span className="inventory-day-date">
                    {index === 6 ? "Chủ nhật" : "Thứ " + (index + 2)}
                    <strong>{d.slice(8) + "/" + d.slice(5, 7)}</strong>
                  </span>
                  <span className="inventory-day-content">
                    {listed.length ? (
                      <>
                        {listed.slice(0, 4).map((r) => (
                          <span key={r.ingredient_id}>
                            {r.name}
                            <small>
                              {Number(
                                confirmed ? r.received : r.planned,
                              ).toLocaleString("vi-VN")}{" "}
                              {r.unit} {confirmed ? "thực nhập" : "dự kiến"}
                            </small>
                          </span>
                        ))}
                        {listed.length > 4 && (
                          <small>+{listed.length - 4} nguyên liệu</small>
                        )}
                        <span className="inventory-received">
                          {confirmed
                            ? "Đã chốt thực nhập"
                            : d > today()
                              ? "Phiếu chờ đến ngày nhập"
                              : "Có phiếu nhập đề xuất"}
                        </span>
                      </>
                    ) : (
                      <span>
                        {confirmed
                          ? "Không nhận nguyên liệu"
                          : "Chưa có dự kiến"}
                        <small>
                          {confirmed
                            ? "Có thể sửa lại thực nhập"
                            : "Nhập thực tế tại ngày này"}
                        </small>
                      </span>
                    )}
                  </span>
                </button>
                <button
                  className="secondary inventory-day-action"
                  disabled={busy || d > today() || d < addDays(today(), -30)}
                  aria-label={
                    (confirmed ? "Sửa" : "Nhập") +
                    " thực nhập ngày " +
                    dateLabel(d)
                  }
                  onClick={() => {
                    setDay(d);
                    open("receive", d);
                  }}
                >
                  {confirmed ? "Sửa" : "Nhập"}
                </button>
              </div>
            );
          },
        )}
      </div>
      {importOpen && (
        <StockImport
          refresh={refresh}
          history={data.imports}
          week={week}
          setWeek={selectWeek}
        />
      )}
      <div className="section-head compact inventory-selected-head">
        <div>
          <h2>Kho ngày {dateLabel(day)}</h2>
          <p className="small">
            {isConfirmed(day)
              ? "Đã nhận hàng cho ngày này. Bếp vẫn có thể thêm/bớt nguyên liệu hoặc sửa số lượng."
              : hasProposal
                ? "Phiếu nhập được điền sẵn từ dự kiến tuần; bếp chỉ cần xác nhận khi nhận hàng."
                : "Chưa có phiếu dự kiến cho ngày này. Có thể nhập nguyên liệu phát sinh."}{" "}
            Thực phẩm tươi dùng đúng ngày; gia vị dùng dần giữ số dư.
          </p>
        </div>
        <button className="secondary" onClick={newIngredient}>
          Thêm tên nguyên liệu
        </button>
      </div>
      {hasProposal && (
        <section
          className="inventory-proposal"
          aria-label="Phiếu nhập từ dự kiến tuần"
        >
          <h3>
            {day === today()
              ? "Nguyên liệu đề xuất nhập hôm nay"
              : "Nguyên liệu đề xuất nhập ngày " + dateLabel(day)}
          </h3>
          <p>
            Đã lấy sẵn {plannedReceipt.length} nguyên liệu từ kế hoạch tuần. Giữ
            nguyên để nhập theo dự kiến; có thể thêm/bớt trước hoặc sau khi xác
            nhận.
          </p>
          <dl className="inventory-proposal-list">
            {plannedReceipt.map((r) => (
              <div key={r.ingredient_id}>
                <dt>{r.name}</dt>
                <dd>
                  {Number(r.planned).toLocaleString("vi-VN")} {r.unit}
                </dd>
              </div>
            ))}
          </dl>
          <div className="button-row">
            <button
              disabled={busy || day > today() || day < addDays(today(), -30)}
              onClick={() => void confirmForecast()}
            >
              {busy ? "Đang ghi nhận…" : "Xác nhận nhập theo dự kiến"}
            </button>
            <button
              className="secondary"
              disabled={busy || day > today() || day < addDays(today(), -30)}
              onClick={() => open("receive")}
            >
              Thêm/bớt trước khi nhập
            </button>
          </div>
          {day > today() && (
            <p className="small">
              Phiếu đã sẵn sàng. Đến ngày {dateLabel(day)} bếp mới xác nhận hàng
              thực nhận.
            </p>
          )}
          <p className="small">
            Menu nháp dùng dự kiến; mở bán chỉ dùng hàng đã xác nhận nhận được
            và gia vị còn tồn.
          </p>
        </section>
      )}
      <div className="kitchen-view-tabs" aria-label="Loại tồn kho">
        <button
          className={tab === "day" ? "" : "secondary"}
          aria-pressed={tab === "day"}
          onClick={() => setTab("day")}
        >
          Nguyên liệu trong ngày
        </button>
        <button
          className={tab === "pantry" ? "" : "secondary"}
          aria-pressed={tab === "pantry"}
          onClick={() => setTab("pantry")}
        >
          Gia vị & kho dùng dần
        </button>
        <button
          className={tab === "catalog" ? "" : "secondary"}
          aria-pressed={tab === "catalog"}
          onClick={() => setTab("catalog")}
        >
          Danh mục / hoàn thiện dữ liệu
        </button>
      </div>
      {tab === "catalog" ? (
        <IngredientCatalog ingredients={data.ingredients} refresh={refresh} />
      ) : !ingredients.length ? (
        <div className="kitchen-empty">
          <h3>Ngày này chưa có nguyên liệu</h3>
          <p>
            Tải dự kiến tuần để tách theo ngày, hoặc ghi nhận hàng đã nhận bằng
            nút Nhập hàng.
          </p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="inventory-table">
            <thead>
              <tr>
                <th>Nguyên liệu</th>
                <th>Dự kiến ngày</th>
                <th>Đã nhận ngày</th>
                <th>Đã xuất ngày</th>
                <th>Còn khả dụng</th>
                <th>Cách lưu kho</th>
              </tr>
            </thead>
            <tbody>
              {ingredients.map((i) => {
                const row = rows.find(
                  (r) => r.day === day && r.ingredient_id === i.id,
                );
                return (
                  <tr key={i.id}>
                    <th scope="row">
                      {i.name}
                      <small>
                        {i.unit}
                        {i.data_status !== "KNOWN"
                          ? " · chưa đủ dữ liệu nấu ăn"
                          : ""}
                      </small>
                    </th>
                    <td data-label="Dự kiến ngày">
                      {Number(row?.planned ?? 0).toLocaleString("vi-VN")}
                    </td>
                    <td data-label="Đã nhận ngày">
                      {Number(row?.received ?? 0).toLocaleString("vi-VN")}
                    </td>
                    <td data-label="Đã xuất ngày">
                      {Number(row?.consumed ?? 0).toLocaleString("vi-VN")}
                    </td>
                    <td data-label="Còn khả dụng">
                      <strong>
                        {Math.max(0, available.get(i.id) ?? 0).toLocaleString(
                          "vi-VN",
                        )}
                      </strong>
                      <small>
                        Vật lý:{" "}
                        {totals.find((r) => r.ingredientId === i.id)
                          ?.physical ?? 0}{" "}
                        {i.unit}
                        <br />
                        Bị chặn:{" "}
                        {totals.find((r) => r.ingredientId === i.id)?.blocked ??
                          0}
                        <br />
                        Đang giữ:{" "}
                        {totals.find((r) => r.ingredientId === i.id)
                          ?.reserved ?? 0}
                      </small>
                      <small>
                        {i.inventory_mode === "PANTRY"
                          ? "Tồn lũy kế sau giữ cho đơn"
                          : "Thực nhập sau giữ cho đơn"}
                        <br />
                        Nháp:{" "}
                        {Math.max(0, forecast.get(i.id) ?? 0).toLocaleString(
                          "vi-VN",
                        )}{" "}
                        {i.unit}
                      </small>
                    </td>
                    <td data-label="Cách lưu kho">
                      <span>
                        {i.inventory_mode === "PANTRY"
                          ? "Dùng dần"
                          : "Dùng đúng ngày"}
                      </span>
                      <button
                        className="text-button"
                        onClick={() => setTab("catalog")}
                      >
                        Sửa trong danh mục
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <StockOperations data={data} day={day} refresh={refresh} />
      <p className="small">
        Đơn xác nhận giữ nguyên liệu. Khi bếp xác nhận xuất để sơ chế, hệ thống
        trừ kho một lần; đóng gói không trừ lại. Ghi hỏng/hao hụt bằng phiếu xử
        lý ở trên.
      </p>
      <details className="inventory-history">
        <summary>Lịch sử nhập, xuất và xóa kho</summary>
        {(data.inventoryEvents ?? []).length ? (
          <ul>
            {data.inventoryEvents?.map((e) => (
              <li key={e.id}>
                <strong>
                  {e.kind.endsWith("reconcile")
                    ? "Chốt / sửa thực nhập"
                    : e.kind.endsWith("receive")
                      ? "Nhập bổ sung"
                      : e.kind.endsWith("issue")
                        ? "Xuất dùng"
                        : "Xóa kho"}
                </strong>{" "}
                · {e.actor_name} ·{" "}
                {new Date(e.created_at).toLocaleString("vi-VN")}{" "}
                {e.payload.day && " · " + dateLabel(e.payload.day)}
                <span>
                  {e.payload.rows
                    ?.map(
                      (r) =>
                        (data.ingredients.find((i) => i.id === r.ingredientId)
                          ?.name ?? r.ingredientId) +
                        ": " +
                        r.quantity,
                    )
                    .join("; ")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="small">Chưa có giao dịch thực nhập hoặc xuất dùng.</p>
        )}
      </details>
      <details className="inventory-clear">
        <summary>Khu vực quản lý · đặt lại dữ liệu kho</summary>
        <p>
          Xóa dữ liệu kho theo phạm vi bạn chọn. Công thức và lịch sử đơn vẫn
          được giữ.
        </p>
        <button className="secondary danger" onClick={() => open("clear")}>
          Xóa nguyên liệu…
        </button>
      </details>
      {panel && (
        <Drawer
          title={
            panel === "clear"
              ? "Chọn dữ liệu cần xóa"
              : panel === "supplement"
                ? "Nhận thêm chuyến hàng"
                : panel === "receive"
                  ? receiptFromForecast
                    ? "Phiếu nhập từ dự kiến tuần"
                    : isConfirmed(day)
                      ? "Sửa tổng thực nhập đã ghi sai"
                      : "Nhập nguyên liệu phát sinh"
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
              <p className="small">
                Xóa tồn thực tế sẽ thu hồi menu liên quan. Xóa danh mục sẽ ẩn
                toàn bộ tên nguyên liệu; vẫn giữ công thức và đơn cũ. Không thể
                xóa tồn đang giữ cho đơn chưa đóng gói.
              </p>
              <button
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
                    vị · đã xuất {preview.issued} · đang chặn{" "}
                    {preview.blockedQuantity} · vấn đề chưa xử lý{" "}
                    {preview.unresolvedIssues}
                    {target === "CATALOG"
                      ? " và " + preview.catalogCount + " tên nguyên liệu"
                      : ""}{" "}
                    bị ảnh hưởng.{" "}
                    {preview.blocked
                      ? "Đang giữ nguyên liệu cho " +
                        preview.reservations +
                        " dòng đơn; chưa thể xóa."
                      : "Kiểm tra lại phạm vi trước khi xác nhận."}
                  </Notice>
                  <Field label="Nhập XÓA để xác nhận">
                    <input
                      value={confirmation}
                      onChange={(e) => setConfirmation(e.target.value)}
                      autoComplete="off"
                    />
                  </Field>
                  <button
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
                void act(
                  panel === "receive"
                    ? "kitchen/inventory-reconcile"
                    : panel === "supplement"
                      ? "kitchen/inventory-receive"
                      : "kitchen/inventory-issue",
                  {
                    day,
                    requestId,
                    ...(panel === "receive" && isConfirmed(day)
                      ? { reason: correctionReason }
                      : {}),
                    revision: receiptRevision,
                    rows:
                      panel === "receive" && noReceipt
                        ? []
                        : receipt.map((r) => ({
                            ingredientId: r.ingredientId,
                            quantity: Number(r.quantity),
                          })),
                  },
                  panel === "receive"
                    ? isConfirmed(day)
                      ? "Đã cập nhật nguyên liệu trong ngày. Menu dùng số lượng thực tế mới; cần duyệt lại trước khi mở bán."
                      : "Đã xác nhận nhập nguyên liệu cho ngày này. Bạn vẫn có thể thêm/bớt sau."
                    : panel === "supplement"
                      ? "Đã ghi nhận chuyến giao bổ sung và cộng đúng lượng nhận thêm."
                      : "Đã trừ tồn thực tế.",
                );
              }}
            >
              <Field label="Ngày thực nhập / xuất dùng">
                <input
                  type="date"
                  value={day}
                  min={addDays(today(), -30)}
                  max={today()}
                  required
                  disabled={busy || panel === "receive"}
                  onChange={(e) => {
                    setDay(e.target.value);
                    setWeek(weekStart(e.target.value || today()));
                    setRequestId(crypto.randomUUID());
                  }}
                />
              </Field>
              {panel === "supplement" && (
                <Notice>
                  Chỉ nhập lượng vừa giao thêm. Ví dụ đã nhận 4kg, giao thêm
                  2kg: nhập 2kg, hệ thống ghi tổng 6kg. Không nhập lại tổng cũ.
                </Notice>
              )}
              {panel === "receive" && isConfirmed(day) && (
                <Field label="Lý do sửa sai tổng thực nhập">
                  <textarea
                    required
                    minLength={5}
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                  />
                </Field>
              )}
              <p className="small">
                {panel === "receive"
                  ? receiptFromForecast
                    ? "Danh sách đã điền sẵn từ dự kiến tuần. Giữ nguyên để nhập đủ theo kế hoạch, hoặc thêm/bớt nguyên liệu và sửa lượng thực nhận rồi xác nhận."
                    : "Đang hiển thị tổng nguyên liệu thực nhập đã lưu của ngày này. Thêm/bớt hoặc sửa tổng số lượng thực tế rồi lưu; hệ thống kiểm tra phần đã xuất và đang giữ cho đơn."
                  : "Nhập lượng cần xuất theo đơn vị chuẩn. Gia vị dùng dần được trừ từ tồn cũ trước."}
              </p>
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
              {(!noReceipt || panel !== "receive") &&
                receipt.map((r, index) => (
                  <div className="inventory-receipt-row" key={index}>
                    <Field label={"Nguyên liệu " + (index + 1)}>
                      <select
                        required
                        disabled={busy}
                        value={r.ingredientId}
                        onChange={(e) => {
                          setReceipt(
                            receipt.map((v, j) =>
                              j === index
                                ? { ...v, ingredientId: e.target.value }
                                : v,
                            ),
                          );
                          setRequestId(crypto.randomUUID());
                        }}
                      >
                        <option value="">Chọn nguyên liệu</option>
                        {data.ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field
                      label={
                        "Số lượng (" +
                        (data.ingredients.find((i) => i.id === r.ingredientId)
                          ?.unit ?? "đơn vị chuẩn") +
                        ")"
                      }
                    >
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
                            receipt.map((v, j) =>
                              j === index
                                ? { ...v, quantity: e.target.value }
                                : v,
                            ),
                          );
                          setRequestId(crypto.randomUUID());
                        }}
                      />
                    </Field>
                    <button
                      type="button"
                      className="secondary"
                      aria-label={"Bỏ dòng " + (index + 1)}
                      disabled={busy || receipt.length === 1}
                      onClick={() => {
                        setReceipt(receipt.filter((_, j) => j !== index));
                        setRequestId(crypto.randomUUID());
                      }}
                    >
                      Bỏ
                    </button>
                  </div>
                ))}
              <div className="button-row">
                <button
                  type="button"
                  className="secondary"
                  disabled={
                    busy ||
                    receipt.length >= 100 ||
                    (panel === "receive" && noReceipt)
                  }
                  onClick={() => {
                    setReceipt([
                      ...receipt,
                      { ingredientId: "", quantity: "" },
                    ]);
                    setRequestId(crypto.randomUUID());
                  }}
                >
                  Thêm dòng
                </button>
                <button disabled={busy}>
                  {busy
                    ? "Đang ghi nhận…"
                    : panel === "receive"
                      ? receiptFromForecast
                        ? "Xác nhận nhập"
                        : isConfirmed(day)
                          ? "Lưu điều chỉnh"
                          : "Lưu thực nhập"
                      : panel === "supplement"
                        ? "Ghi nhận lượng nhận thêm"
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
