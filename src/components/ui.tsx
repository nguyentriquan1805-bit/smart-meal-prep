"use client";
import {
  useEffect,
  useRef,
  useId,
  cloneElement,
  type ReactNode,
  type ReactElement,
  type KeyboardEvent,
} from "react";
import type { Meal } from "@/lib/types";
import { currency } from "@/lib/domain";
export async function api(path: string, body: unknown = {}) {
  const r = await fetch(`/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) {
    const e = new Error(
      data.error || "Không thể hoàn tất thao tác.",
    ) as Error & {
      fields?: { path: string; message: string }[];
      details?: { changed?: boolean };
    };
    e.fields = data.fields;
    e.details = data.details;
    throw e;
  }
  return data;
}
export const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "Có lỗi xảy ra, vui lòng thử lại.";
export function Leaf({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M26 5C12 3 3 11 8 21c8 8 19-1 18-16Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="m5 28 15-16M12 20l-1-7M16 16l7 1"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  );
}
export function Notice({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={`notice ${error ? "error" : ""}`}
      role={error ? "alert" : "status"}
    >
      {children}
    </div>
  );
}
export function Field({
  label,
  children,
  hint,
  error,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(
        children as ReactElement<{
          id: string;
          "aria-describedby"?: string;
          "aria-invalid"?: boolean;
        }>,
        {
          id,
          "aria-describedby":
            hint || error
              ? `${hint ? id + "-hint" : ""} ${error ? id + "-error" : ""}`.trim()
              : undefined,
          "aria-invalid": !!error,
        },
      )}
      {hint && <small id={id + "-hint"}>{hint}</small>}
      {error && (
        <small id={id + "-error"} className="error-text">
          {error}
        </small>
      )}
    </div>
  );
}
export function tabKeys(e: KeyboardEvent<HTMLElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
  const buttons = [
    ...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=tab]"),
  ];
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? buttons.length - 1
        : (index + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
          buttons.length;
  e.preventDefault();
  buttons[next]?.focus();
  buttons[next]?.click();
}
export function Drawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement;
    const el = dialog.current!;
    el.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      el.close();
      document.body.style.overflow = "";
      opener?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="drawer"
      onPointerDown={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        backdropDown.current =
          e.target === e.currentTarget &&
          (e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom);
      }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (backdropDown.current && e.target === e.currentTarget) onClose();
        backdropDown.current = false;
      }}
      aria-labelledby="drawer-title"
    >
      <div className="drawer-inner">
        <div className="drawer-heading">
          <h2 id="drawer-title">{title}</h2>
          <button
            className="icon-button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            autoFocus
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="m4 4 12 12M16 4 4 16"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function MealDetail({ meal }: { meal: Meal }) {
  return (
    <>
      <img
        className="detail-image"
        src={meal.image}
        alt={`Thành phẩm ${meal.name.toLowerCase()} sau khi tự nấu`}
      />
      <p className="caption">Ảnh minh họa thành phẩm sau khi tự nấu.</p>
      <div className="meal-facts">
        <span>{meal.servings} phần</span>
        <span>{meal.kcal} kcal / phần · ước tính</span>
        <span>{meal.minutes} phút</span>
      </div>
      <p>
        Tổng khối lượng kit: <strong>{meal.totalWeight} g</strong>
        {meal.parts.some((p) => p.unit === "ml")
          ? " + nước dùng tính riêng bên dưới"
          : ""}
        . Giá tiền kit: <strong>{currency(meal.price)}</strong>.
      </p>
      <h3>Nguyên liệu đã chia</h3>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Thành phần</th>
              <th>Lượng cả kit</th>
              <th>Sơ chế</th>
            </tr>
          </thead>
          <tbody>
            {meal.parts.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name}
                  {p.packet && <small>Gói {p.packet}</small>}
                </td>
                <td className="num">
                  {p.quantity} {p.unit}
                </td>
                <td>{p.prep}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!!meal.seasonings?.length && (
        <p className="small">
          <strong>Gia vị &amp; dầu ăn đã quy đổi theo Kcal:</strong>{" "}
          {meal.seasonings
            .map((s) => `${s.name}: ${s.quantity}${s.unit}`)
            .join(", ")}
          .
        </p>
      )}
      <p className="small">
        Thành phần cần lưu ý:{" "}
        {[...new Set(meal.parts.flatMap((p) => p.allergens))].join(", ") ||
          "Theo dữ liệu công thức hiện có"}
        . Sốt truy được thành phần:{" "}
        {meal.parts
          .filter((p) => p.constituents.length)
          .map((p) => `${p.name}: ${p.constituents.join(", ")}`)
          .join("; ")}
        .
      </p>
      <h3>Dụng cụ</h3>
      <p>{meal.tools.join(", ")}.</p>
      <h3>Hướng dẫn nấu</h3>
      <ol className="cooking-steps">
        {meal.steps.map((step, i) => (
          <li key={i}>{step}</li>
        ))}
      </ol>
      <small>
        Hướng dẫn phiên bản {meal.version}. Nguyên liệu và dinh dưỡng là dữ liệu
        demo; kcal được tính từ lượng đã làm tròn.
      </small>
    </>
  );
}
