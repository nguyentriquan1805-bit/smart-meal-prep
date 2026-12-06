"use client";
import {
  useEffect,
  useRef,
  useId,
  useSyncExternalStore,
  cloneElement,
  type ReactNode,
  type ReactElement,
  type KeyboardEvent,
} from "react";
import type { Meal } from "@/lib/types";
import { currency } from "@/lib/domain";
import { formatAllergenSources, mealAllergenSources } from "@/lib/recipe-components";

let pendingApiCount = 0;
const apiListeners = new Set<() => void>();
function notifyApiLoading() {
  for (const listener of apiListeners) listener();
}
function subscribeApiLoading(listener: () => void) {
  apiListeners.add(listener);
  return () => {
    apiListeners.delete(listener);
  };
}
function getApiLoadingSnapshot() {
  return pendingApiCount > 0;
}
export function useGlobalLoading() {
  return useSyncExternalStore(
    subscribeApiLoading,
    getApiLoadingSnapshot,
    () => false,
  );
}

const APOINT_CHARS = ["À", " ", "P", "O", "I", "N", "T", ".", ".", "."] as const;

export function APointLoader({
  size = "md",
  tone = "dark",
  overlay = false,
  label = "Đang tải…",
}: {
  size?: "sm" | "md" | "lg" | "header";
  tone?: "dark" | "cream" | "green";
  overlay?: boolean;
  label?: string;
}) {
  let animIndex = 0;
  const wordmark = (
    <span
      className={`ap-brand-loader ap-loader-${size} ap-loader-tone-${tone}`}
      role="status"
      aria-label={label}
    >
      {APOINT_CHARS.map((ch, idx) => {
        if (ch === " ") {
          return (
            <span key={idx} className="ap-loader-space" aria-hidden="true">
              &nbsp;
            </span>
          );
        }
        const order = animIndex++;
        const isDot = ch === ".";
        return (
          <span
            key={idx}
            className={`ap-loader-char${isDot ? " ap-loader-dot" : ""}`}
            style={{ ["--ap-i" as string]: order }}
            aria-hidden="true"
          >
            {ch}
          </span>
        );
      })}
    </span>
  );
  if (!overlay) return wordmark;
  return (
    <div className="ap-loading-backdrop" role="presentation">
      <div className="ap-loading-card">{wordmark}</div>
    </div>
  );
}

export async function api(path: string, body: unknown = {}) {
  pendingApiCount += 1;
  notifyApiLoading();
  try {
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
  } finally {
    pendingApiCount = Math.max(0, pendingApiCount - 1);
    notifyApiLoading();
  }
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
  className,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  const titleId = useId();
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
      className={className ? `drawer ${className}` : "drawer"}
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
      aria-labelledby={titleId}
    >
      <div className="drawer-inner">
        <div className="drawer-heading">
          <h2 id={titleId}>{title}</h2>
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
  const freshParts = meal.parts.filter((p) => p.inventory_mode !== "PANTRY");
  return (
    <>
      <img
        className="detail-image"
        src={meal.image}
        alt={`Thành phẩm ${meal.name.toLowerCase()} sau khi tự nấu`}
      />
      <p className="caption">Ảnh minh họa thành phẩm sau khi tự nấu.</p>
      {meal.kitCode && (
        <p className="small">
          <strong>Mã bao bì / QR:</strong>{" "}
          <span className="num">{meal.kitCode}</span> ·{" "}
          <a href={`/kit/${meal.kitCode}`} className="text-link">
            Mở liên kết QR hướng dẫn
          </a>
        </p>
      )}
      <div className="meal-facts">
        <span>{meal.servings} phần</span>
        <span>{meal.kcal} kcal / phần · ước tính</span>
        <span>{meal.minutes} phút</span>
      </div>
      <Notice>
        <strong>Bảo quản nguyên liệu:</strong>{" "}
        {freshParts.length
          ? `Ngăn mát 0–4°C cho ${freshParts
              .slice(0, 3)
              .map((p) => p.name)
              .join(", ")}${freshParts.length > 3 ? "…" : ""}; nấu trong ngày ${meal.deliveryDay || meal.day}. `
          : "Để ngăn mát 0–4°C ngay khi nhận. "}
        Các gói gia vị/sốt khô giữ nơi thoáng mát.
      </Notice>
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
                  {p.displayQuantity ?? (p.quantity > 0 ? Math.max(1, Math.round(p.quantity)) : 0)} {p.displayUnit ?? p.unit}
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
            .map((s) => `${s.name}: ${Math.max(1, Math.round(s.quantity))}${s.unit}`)
            .join(", ")}
          .
        </p>
      )}
      <p className="small">
        Thành phần cần lưu ý:{" "}
        {formatAllergenSources(mealAllergenSources(meal)) ||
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
