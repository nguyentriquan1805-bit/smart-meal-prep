"use client";

import { useState } from "react";
import { api, errorText } from "./ui";

export default function MenuNotifyForm({
  week,
  initialEmail = "",
  compact = false,
}: {
  week: string;
  initialEmail?: string;
  compact?: boolean;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const res = (await api("menu-notifications", {
        email,
        weekStart: week,
      })) as { message: string };
      setStatus(res.message);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className={`menu-notify-form${compact ? " menu-notify-form--compact" : ""}`}
      onSubmit={(event) => void handleSubmit(event)}
      aria-label="Đăng ký nhận thông báo khi có thực đơn mới"
    >
      <label className="menu-notify-label">
        <span>Để lại email để nhận thông báo ngay khi mở menu</span>
        <div className="menu-notify-row">
          <input
            type="email"
            required
            maxLength={180}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            disabled={busy}
          />
          <button type="submit" disabled={busy || !email.trim()}>
            {busy ? "Đang lưu…" : "Nhận thông báo"}
          </button>
        </div>
      </label>
      {status && (
        <p className="menu-notify-status" role="status">
          {status}
        </p>
      )}
      {error && (
        <p className="menu-notify-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
