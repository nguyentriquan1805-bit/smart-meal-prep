"use client";

import { useRef, useState } from "react";
import {
  knowledgeImagePattern,
  knowledgeMaxImageBytes,
  knowledgeMaxImages,
  knowledgeMaxWorkbookBytes,
  type ImportReview,
  type KnowledgeSummary,
} from "@/lib/knowledge";
import {
  knowledgeError,
  knowledgeRequest,
  uploadKnowledgeImage,
} from "./knowledge-client";
import { Notice } from "./ui";
import styles from "./Knowledge.module.css";

async function correctImage(file: File) {
  if (
    file.size < 12 ||
    file.size > knowledgeMaxImageBytes ||
    !knowledgeImagePattern.test(file.name)
  )
    return false;
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const start = String.fromCharCode(...bytes);
  if (/\.(jpg|jpeg)$/i.test(file.name))
    return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (/\.png$/i.test(file.name))
    return [137, 80, 78, 71, 13, 10, 26, 10].every(
      (byte, index) => bytes[index] === byte,
    );
  return start.startsWith("RIFF") && start.slice(8) === "WEBP";
}

export default function KnowledgeImport({
  onDone,
  onClose,
}: {
  onDone: (created: number, articles: KnowledgeSummary[]) => void;
  onClose: () => void;
}) {
  const [workbook, setWorkbook] = useState<File | null>(null);
  const [photos, setPhotos] = useState<File[]>([]);
  const [review, setReview] = useState<ImportReview>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const uploaded = useRef(new Map<File, string>());
  const ready =
    review &&
    review.rows.length > 0 &&
    !review.errors.length &&
    review.rows.every((row) => !row.errors.length);

  function changePhotos(next: File[]) {
    setPhotos(next.filter((file) => !file.name.startsWith(".")));
    setReview(undefined);
    setMessage("");
    uploaded.current.clear();
  }

  async function run(commit: boolean) {
    if (
      !workbook ||
      !/\.xlsx?$/i.test(workbook.name) ||
      workbook.size > knowledgeMaxWorkbookBytes
    ) {
      setMessage("Chọn file .xlsx hoặc .xls hợp lệ, tối đa 2 MB.");
      return;
    }
    if (photos.length > knowledgeMaxImages) {
      setMessage("Mỗi lượt nhận tối đa 500 ảnh.");
      return;
    }
    const form = new FormData();
    form.set("workbook", workbook);
    setBusy(true);
    setMessage(commit ? "Đang tải ảnh và nhập bài viết…" : "");
    try {
      if (!commit) {
        const manifest = await Promise.all(
          photos.map(async (file) => ({
            name: file.name,
            size: file.size,
            valid: await correctImage(file),
          })),
        );
        form.set("photos", JSON.stringify(manifest));
        setReview(await knowledgeRequest<ImportReview>("review", form));
        return;
      }
      if (!ready) return;
      const selected = new Set(
        review.rows.flatMap((row) => [row.cover, ...row.images]),
      );
      const toUpload = photos.filter((file) => selected.has(file.name));
      for (let position = 0; position < toUpload.length; position += 3) {
        await Promise.all(
          toUpload.slice(position, position + 3).map(async (file) => {
            if (!uploaded.current.has(file))
              uploaded.current.set(file, (await uploadKnowledgeImage(file)).id);
          }),
        );
      }
      form.set(
        "ids",
        JSON.stringify(toUpload.map((file) => uploaded.current.get(file))),
      );
      const result = await knowledgeRequest<{
        created: number;
        articles: KnowledgeSummary[];
      }>("import", form);
      onDone(result.created, result.articles);
    } catch (error) {
      if (error instanceof Error && "review" in error && error.review)
        setReview(error.review as ImportReview);
      setMessage(knowledgeError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={styles.adminPanel}
      aria-labelledby="knowledge-import-title"
    >
      <div className={styles.toolbar}>
        <div>
          <h2 id="knowledge-import-title">Nhập bài viết hàng loạt</h2>
          <p>
            Tải file Excel và thư mục hình ảnh để thêm nhiều bài viết vào hệ
            thống cùng lúc.
          </p>
        </div>
        <button
          type="button"
          className={styles.pill}
          disabled={busy}
          onClick={onClose}
        >
          Đóng
        </button>
      </div>
      {!review && (
        <div className={styles.importSteps}>
          <div>
            <h3>1. Tải file Excel</h3>
            <a
              className={styles.textLink}
              href="/api/knowledge/template"
              download
            >
              Tải file Excel mẫu
            </a>
            <label>
              Chọn file .xlsx hoặc .xls
              <input
                type="file"
                accept=".xlsx,.xls"
                disabled={busy}
                onChange={(event) => {
                  setWorkbook(event.target.files?.[0] ?? null);
                  setMessage("");
                }}
              />
            </label>
            {workbook && <p>{workbook.name}</p>}
          </div>
          <div>
            <h3>2. Tải ảnh minh họa</h3>
            <p>
              Ảnh cover dùng tên mã bài. Đặt hậu tố _01, _02 cho ảnh trong nội
              dung.
            </p>
            <label>
              Chọn nhiều ảnh
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                multiple
                disabled={busy}
                onChange={(event) =>
                  changePhotos(Array.from(event.target.files ?? []))
                }
              />
            </label>
            <label>
              Hoặc chọn thư mục
              <input
                type="file"
                multiple
                ref={(input) => {
                  input?.setAttribute("webkitdirectory", "");
                }}
                disabled={busy}
                onChange={(event) =>
                  changePhotos(Array.from(event.target.files ?? []))
                }
              />
            </label>
            <details>
              <summary>{photos.length} ảnh đã chọn</summary>
              <ul className={styles.fileList}>
                {photos.map((file, index) => (
                  <li key={index}>{file.name}</li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      )}
      {message && <Notice error={!busy}>{message}</Notice>}
      {!review && (
        <button
          type="button"
          className={styles.action}
          disabled={busy || !workbook}
          onClick={() => void run(false)}
        >
          {busy ? "Đang đối chiếu…" : "3. Kiểm tra và đối chiếu"}
        </button>
      )}
      {review && (
        <>
          <h3>3. Kiểm tra và đối chiếu</h3>
          {review.errors.length > 0 && (
            <Notice error>
              <ul>
                {review.errors.map((error, index) => (
                  <li key={index}>{error}</li>
                ))}
              </ul>
            </Notice>
          )}
          {review.warnings.length > 0 && (
            <details>
              <summary>{review.warnings.length} cảnh báo</summary>
              <ul>
                {review.warnings.map((warning, index) => (
                  <li key={index}>{warning}</li>
                ))}
              </ul>
            </details>
          )}
          {review.rows.length > 0 && (
            <div className={styles.tableScroll}>
              <table>
                <thead>
                  <tr>
                    <th>Dòng / Mã</th>
                    <th>Tiêu đề và nội dung</th>
                    <th>Chuyên mục</th>
                    <th>Tags</th>
                    <th>Ảnh ghép</th>
                    <th>Kiểm tra</th>
                  </tr>
                </thead>
                <tbody>
                  {review.rows.map((row) => (
                    <tr key={row.row}>
                      <td>
                        {row.row} · {row.articleCode || "Chưa có mã"}
                      </td>
                      <td>
                        <strong>{row.title || "Chưa có tiêu đề"}</strong>
                        {row.content && (
                          <details>
                            <summary>Xem nội dung</summary>
                            <p className={styles.rawContent}>{row.content}</p>
                          </details>
                        )}
                      </td>
                      <td>{row.category}</td>
                      <td>{row.tags.join(", ")}</td>
                      <td>
                        {[row.cover, ...row.images]
                          .filter(Boolean)
                          .join(", ") || "Chưa ghép ảnh"}
                      </td>
                      <td>
                        {row.errors.length ? (
                          <ul className={styles.errors}>
                            {row.errors.map((error) => (
                              <li key={error}>{error}</li>
                            ))}
                          </ul>
                        ) : (
                          "Hợp lệ"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <h3>4. Xác nhận nhập</h3>
          <p>Bài nhập vào sẽ được lưu dưới dạng bản nháp.</p>
          <div className={styles.filters}>
            <button
              type="button"
              className={styles.pill}
              disabled={busy}
              onClick={() => {
                setReview(undefined);
                setMessage("");
              }}
            >
              Quay lại chỉnh sửa
            </button>
            <button
              type="button"
              className={styles.action}
              disabled={busy || !ready}
              onClick={() => void run(true)}
            >
              Xác nhận nhập bài viết
            </button>
          </div>
        </>
      )}
    </section>
  );
}
