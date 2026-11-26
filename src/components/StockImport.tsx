"use client";
import { useState, useRef } from "react";
import { Notice, Field } from "./ui";
import { dateLabel, weekStart, today, addDays } from "@/lib/domain";
import type { ImportRow, PlanChange } from "@/lib/stock-import";
import type { ViewData } from "@/lib/view";
type Preview = {
  revision: number;
  changes: PlanChange[];
  rows: ImportRow[];
  errors: { row: number; message: string }[];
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
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  async function upload(mode: string) {
    if (!file) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("mode", mode);
      form.set("weekStart", week);
      if (mode === "commit" && preview)
        form.set("revision", String(preview.revision));
      const response = await fetch("/api/kitchen/import", {
        method: "POST",
        body: form,
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      if (mode === "preview") setPreview(value);
      else {
        setMessage(
          value.alreadyImported
            ? "File này đang là dự kiến của tuần. Không thay đổi dữ liệu."
            : "Đã tách " +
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
          <h2 id="import-title">Dự kiến nhập hàng theo tuần</h2>
          <p className="small">
            Tải mẫu, điền ngày dự kiến nhận hàng cho từng thực phẩm. Hệ thống
            tách vào lịch từng ngày. File này chỉ dùng soạn menu nháp, không ghi
            nhận hàng thực tế.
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
        <button disabled={!file || busy}>
          {busy ? "Đang đọc file…" : "Xem trước dữ liệu"}
        </button>
      </form>
      <p className="small">
        4 cột: Thực phẩm · Ngày nhập · Đơn vị · Số lượng. Tối đa 500 dòng, 2 MB.
        Dùng tên hoặc mã trong danh mục của mẫu; kg đổi sang g, l đổi sang ml.
      </p>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {preview && (
        <div className="import-preview">
          <h3>Đối chiếu kế hoạch tuần</h3>
          <p className="small">
            Thay thế dự kiến tuần {dateLabel(week)} –{" "}
            {dateLabel(addDays(week, 6))}, tách theo Ngày nhập. Các dòng cùng
            ngày và nguyên liệu được cộng lại. Giữ nguyên thực nhập và lịch sử
            đơn.
          </p>
          {preview.alreadyImported && (
            <Notice>File này đang được dùng làm dự kiến của tuần.</Notice>
          )}
          {preview.errors.length > 0 && (
            <Notice error>
              <strong>
                Cần sửa {preview.errors.length} dòng trong Excel rồi tải lại.
              </strong>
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
              Lưu dự kiến {preview.rows.length} dòng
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
