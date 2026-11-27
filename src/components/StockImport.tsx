"use client";
import { useState, useRef } from "react";
import { Notice, Field } from "./ui";
import { dateLabel, weekStart, today, addDays } from "@/lib/domain";
import { CATEGORY_PRESETS, DIETARY_CLASS_OPTIONS } from "@/lib/ingredient-meta";
import type { ImportRow, MissingFood, PlanChange } from "@/lib/stock-import";
import type { ViewData } from "@/lib/view";
type Preview = {
  revision: number;
  changes: PlanChange[];
  rows: ImportRow[];
  errors: { row: number; message: string }[];
  missingFoods?: MissingFood[];
  createdIngredients?: {
    id: string;
    name: string;
    unit: string;
    kcal100?: number;
    webVerified?: boolean;
  }[];
  alreadyImported: boolean;
};
export default function StockImport({
  refresh,
  history,
  week,
  setWeek,
}: {
  refresh: () => Promise<void>;
  history: ViewData["imports"];
  week: string;
  setWeek: (week: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null),
    [preview, setPreview] = useState<Preview | null>(null),
    [missingDrafts, setMissingDrafts] = useState<MissingFood[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  async function upload(mode: string, autoCreateMissing = false) {
    if (!file) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("mode", mode);
      form.set("weekStart", week);
      if (autoCreateMissing) {
        form.set("autoCreateMissing", "true");
        if (missingDrafts.length) {
          form.set("missingOverrides", JSON.stringify(missingDrafts));
        }
      }
      if (mode === "commit" && preview)
        form.set("revision", String(preview.revision));
      const response = await fetch("/api/kitchen/import", {
        method: "POST",
        body: form,
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      if (mode === "preview") {
        setPreview(value);
        setMissingDrafts(value.missingFoods ?? []);
        if (value.createdIngredients?.length) {
          setMessage(
            `Đã thêm nhanh ${value.createdIngredients.length} nguyên liệu kèm phân loại 23 nhóm. Bấm "Lưu dự kiến" ngay bên dưới.`,
          );
          await refresh();
        }
      } else {
        const createdList =
          (value.createdIngredients as { id: string }[] | undefined) ?? [];
        setMessage(
          value.alreadyImported
            ? "File này đang là dự kiến của tuần. Không thay đổi dữ liệu."
            : createdList.length > 0
              ? `Đã thêm nhanh ${createdList.length} nguyên liệu mới và lưu ${value.count} dòng dự kiến theo ngày.`
              : "Đã lưu & tách " +
                  value.count +
                  " dòng dự kiến theo ngày. Thực nhập không thay đổi.",
        );
        setPreview(null);
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
        await refresh();
      }
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="stock-import" aria-labelledby="import-title">
      <div className="section-head compact">
        <div>
          <h2 id="import-title">Nhập kho từ file Excel</h2>
          <p className="small">
            Tải mẫu, điền số lượng thực phẩm vào ngày nhận hàng (thường là ngày
            đầu tuần). Sau khi cắt tồn dùng trong ngày và bấm <strong>Kết sổ ngày</strong>,
            phần còn dư tự động được đẩy sang ngày tiếp theo.
          </p>
        </div>
        <a
          className="button secondary"
          href={"/api/kitchen/template?week=" + week}
          download
        >
          Tải mẫu Excel
        </a>
      </div>
      <Field label="Tuần dự kiến nhập hàng · bắt đầu thứ Hai">
        <input
          type="date"
          required
          min={weekStart(today())}
          max={addDays(weekStart(today()), 56)}
          step={7}
          value={week}
          onChange={(e) => {
            setWeek(e.target.value);
            setPreview(null);
            setError("");
          }}
        />
      </Field>
      <form
        className="import-upload"
        onSubmit={(e) => {
          e.preventDefault();
          void upload("preview");
        }}
      >
        <label>
          File dự kiến (.xlsx)
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx"
            disabled={busy}
            required
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setPreview(null);
              setError("");
              setMessage("");
            }}
          />
        </label>
        <div className="button-row">
          <button
            type="button"
            disabled={!file || busy}
            onClick={() => void upload("quick-commit")}
          >
            {busy ? "Đang nhập dự kiến…" : "⚡ Nhập & lưu dự kiến luôn"}
          </button>
          <button type="submit" className="secondary" disabled={!file || busy}>
            {busy ? "Đang đọc file…" : "Xem trước dữ liệu"}
          </button>
        </div>
      </form>
      <p className="small">
        4 cột bắt buộc: Thực phẩm · Ngày nhập · Đơn vị · Số lượng (+ tùy chọn cột{" "}
        <strong>Nhóm nguyên liệu</strong>, <strong>Cách lưu kho</strong> &amp;{" "}
        <strong>Kcal / 100g</strong> trong mẫu để tự điền thẳng không cần chờ AI).
        Tối đa 500 dòng, 2 MB.
      </p>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {preview && (
        <div className="import-preview">
          <div className="section-head compact">
            <div>
              <h3>Đối chiếu kế hoạch tuần</h3>
              <p className="small">
                Thay thế dự kiến tuần {dateLabel(week)} –{" "}
                {dateLabel(addDays(week, 6))}, tách theo Ngày nhập. Các dòng
                cùng ngày và nguyên liệu được cộng lại. Giữ nguyên thực nhập và
                lịch sử đơn.
              </p>
            </div>
            {preview.errors.length === 0 && !preview.alreadyImported && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void upload("commit")}
              >
                {busy
                  ? "Đang lưu dự kiến…"
                  : `Lưu dự kiến ${preview.rows.length} dòng`}
              </button>
            )}
          </div>
          {preview.alreadyImported && (
            <Notice>File này đang được dùng làm dự kiến của tuần.</Notice>
          )}
          {preview.errors.length > 0 && (
            <Notice error>
              <strong>
                Cần xử lý {preview.errors.length} dòng trong Excel trước khi lưu.
              </strong>
              {!!missingDrafts.length && (
                <div className="missing-foods-box">
                  <p>
                    Phát hiện{" "}
                    <strong>{missingDrafts.length} thực phẩm mới</strong> chưa có
                    trong danh mục. Hệ thống đã{" "}
                    <strong>tự nhận diện nhóm (Thịt / Cá / Rau / Gia vị)</strong>{" "}
                    — kiểm tra hoặc đổi nhanh bên dưới trước khi thêm:
                  </p>
                  <div className="table-wrap">
                    <table className="missing-foods-table">
                      <thead>
                        <tr>
                          <th>Thực phẩm (Đơn vị)</th>
                          <th>Nhóm nguyên liệu</th>
                          <th>Nguồn gốc lọc ăn kiêng</th>
                          <th>Cách lưu kho</th>
                        </tr>
                      </thead>
                      <tbody>
                        {missingDrafts.map((item, idx) => (
                          <tr key={item.name}>
                            <td>
                              <strong>{item.name}</strong>{" "}
                              <small>({item.unit})</small>
                            </td>
                            <td>
                              <select
                                value={item.category}
                                disabled={busy}
                                onChange={(e) =>
                                  setMissingDrafts((prev) =>
                                    prev.map((x, j) =>
                                      j === idx
                                        ? { ...x, category: e.target.value }
                                        : x,
                                    ),
                                  )
                                }
                              >
                                {CATEGORY_PRESETS.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                                <option value="Chưa phân nhóm">
                                  Chưa phân nhóm
                                </option>
                              </select>
                            </td>
                            <td>
                              <select
                                value={item.dietaryClass}
                                disabled={busy}
                                onChange={(e) =>
                                  setMissingDrafts((prev) =>
                                    prev.map((x, j) =>
                                      j === idx
                                        ? {
                                            ...x,
                                            dietaryClass: e.target
                                              .value as MissingFood["dietaryClass"],
                                          }
                                        : x,
                                    ),
                                  )
                                }
                              >
                                {DIETARY_CLASS_OPTIONS.map(([id, label]) => (
                                  <option key={id} value={id}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <select
                                value={item.inventoryMode}
                                disabled={busy}
                                onChange={(e) =>
                                  setMissingDrafts((prev) =>
                                    prev.map((x, j) =>
                                      j === idx
                                        ? {
                                            ...x,
                                            inventoryMode: e.target.value as
                                              | "DAILY"
                                              | "PANTRY",
                                          }
                                        : x,
                                    ),
                                  )
                                }
                              >
                                <option value="DAILY">Theo ngày · kết sổ đẩy sang hôm sau</option>
                                <option value="PANTRY">Dùng dần tự động (gia vị/khô)</option>
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void upload("preview", true)}
                  >
                    {busy
                      ? "Đang thêm nguyên liệu…"
                      : `Tự động thêm ${missingDrafts.length} nguyên liệu trên & xem trước lại`}
                  </button>
                </div>
              )}
              <ul>
                {preview.errors.slice(0, 30).map((e) => (
                  <li key={e.row}>
                    Dòng {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </Notice>
          )}
          <div className="table-wrap">
            <table aria-label="Chênh lệch dự kiến theo ngày">
              <thead>
                <tr>
                  <th>Ngày / nguyên liệu</th>
                  <th>Dự kiến cũ</th>
                  <th>Dự kiến mới</th>
                  <th>Thay đổi</th>
                </tr>
              </thead>
              <tbody>
                {preview.changes.map((r) => (
                  <tr key={r.day + r.ingredientId}>
                    <td>
                      {dateLabel(r.day)} · {r.name}
                    </td>
                    <td>
                      {r.before} {r.unit}
                    </td>
                    <td>
                      {r.after} {r.unit}
                    </td>
                    <td>
                      {
                        {
                          ADD: "Thêm",
                          REMOVE: "Bỏ",
                          INCREASE: "Tăng",
                          DECREASE: "Giảm",
                          UNCHANGED: "Giữ nguyên",
                        }[r.kind]
                      }{" "}
                      · {r.delta > 0 ? "+" : ""}
                      {r.delta} {r.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details>
            <summary>Các dòng và quy đổi trong file</summary>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Dòng</th>
                    <th>Thực phẩm</th>
                    <th>Ngày nhập</th>
                    <th>Trong file</th>
                    <th>Dự kiến theo ngày</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row) => (
                    <tr key={row.row}>
                      <td>{row.row}</td>
                      <td>{row.name}</td>
                      <td>{dateLabel(row.day)}</td>
                      <td>
                        {row.originalQuantity} {row.originalUnit}
                      </td>
                      <td>
                        <strong>
                          {row.quantity} {row.unit}
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <div className="button-row">
            <button
              disabled={
                busy || preview.errors.length > 0 || preview.alreadyImported
              }
              onClick={() => void upload("commit")}
            >
              {busy
                ? "Đang lưu dự kiến…"
                : `Lưu dự kiến ${preview.rows.length} dòng`}
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setPreview(null)}
            >
              Đóng xem trước
            </button>
          </div>
        </div>
      )}
      {!!history?.length && (
        <details>
          <summary>Lịch sử nhập gần đây ({history.length})</summary>
          <ul className="import-history">
            {history.map((h) => (
              <li key={h.id}>
                <strong>{h.filename}</strong> · {h.count} dòng ·{" "}
                {new Date(h.created_at).toLocaleString("vi-VN", {
                  timeZone: "Asia/Ho_Chi_Minh",
                })}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
