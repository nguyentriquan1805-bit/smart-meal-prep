"use client";

import { useState } from "react";
import type { Session } from "@/lib/types";
import { api, errorText, Field, Notice, tabKeys } from "./ui";

const modes = [
  { id: "login", label: "Đăng nhập" },
  { id: "register", label: "Đăng ký" },
] as const;

export default function AuthForm({
  mode,
  onModeChange,
  onAuthenticated,
  customerOnly = false,
  showDemo = false,
  loginLabel = "Đăng nhập",
}: {
  mode: (typeof modes)[number]["id"];
  onModeChange: (mode: (typeof modes)[number]["id"]) => void;
  onAuthenticated: (user: NonNullable<Session["user"]>) => void;
  customerOnly?: boolean;
  showDemo?: boolean;
  loginLabel?: string;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [recovering, setRecovering] = useState(false);
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetNewPass, setResetNewPass] = useState("");
  const [resetRequested, setResetRequested] = useState(false);
  const [resetHint, setResetHint] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const registering = mode === "register";

  function fillDemo(role: "khach" | "bep") {
    onModeChange("login");
    setRecovering(false);
    setError("");
    setEmail(`${role}@mealprep.vn`);
    setPassword("Mealprep123!");
  }

  if (recovering) {
    return (
      <div>
        <h2>Khôi phục mật khẩu</h2>
        <p className="small">
          Nhập email hoặc số điện thoại đã đăng ký để nhận mã đặt lại mật khẩu.
        </p>
        {resetHint && <Notice>{resetHint}</Notice>}
        {error && <Notice error>{error}</Notice>}
        {!resetRequested ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                const res = await api("auth/forgot-password", {
                  identifier: resetIdentifier.trim(),
                });
                setResetRequested(true);
                setResetHint(res.demoHint || "Đã tạo mã khôi phục.");
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Email hoặc số điện thoại">
              <input
                required
                placeholder="khach@mealprep.vn hoặc 0901234567"
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
              />
            </Field>
            <button type="submit" className="full" disabled={busy}>
              {busy ? "Đang gửi mã…" : "Gửi mã khôi phục"}
            </button>
          </form>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api("auth/reset-password", {
                  identifier: resetIdentifier.trim(),
                  code: resetCode.trim(),
                  newPassword: resetNewPass,
                });
                setRecovering(false);
                setResetRequested(false);
                setResetHint("");
                setEmail(resetIdentifier.trim());
                setPassword("");
              } catch (err) {
                setError(errorText(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="Mã xác nhận 6 số">
              <input
                required
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value)}
              />
            </Field>
            <Field label="Mật khẩu mới" hint="Ít nhất 10 ký tự.">
              <input
                type="password"
                required
                minLength={10}
                value={resetNewPass}
                onChange={(e) => setResetNewPass(e.target.value)}
              />
            </Field>
            <button type="submit" className="full" disabled={busy}>
              {busy ? "Đang đặt lại…" : "Đặt lại mật khẩu"}
            </button>
          </form>
        )}
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setRecovering(false);
            setResetRequested(false);
            setError("");
          }}
        >
          ← Quay lại đăng nhập
        </button>
      </div>
    );
  }

  return (
    <>
      <div
        className="tabs"
        role="tablist"
        onKeyDown={tabKeys}
        aria-label="Xác thực"
      >
        {modes.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            tabIndex={mode === id ? 0 : -1}
            aria-selected={mode === id}
            disabled={busy}
            onClick={() => {
              onModeChange(id);
              setError("");
            }}
          >
            {id === "register" && !customerOnly ? "Tạo tài khoản" : label}
          </button>
        ))}
      </div>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          try {
            const result = await api(`auth/${mode}`, {
              email: email.trim(),
              password,
              name: registering ? name.trim() : undefined,
              customerOnly: customerOnly || undefined,
            });
            onAuthenticated(result.user);
          } catch (err) {
            setError(errorText(err));
            setBusy(false);
          }
        }}
      >
        {registering && (
          <Field label="Họ tên">
            <input
              required
              minLength={2}
              maxLength={100}
              autoComplete="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </Field>
        )}
        <Field label="Email">
          <input
            type="email"
            required
            maxLength={150}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Mật khẩu" hint="Ít nhất 10 ký tự.">
          <input
            type="password"
            required
            minLength={10}
            maxLength={100}
            autoComplete={registering ? "new-password" : "current-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        {error && <Notice error>{error}</Notice>}
        {!registering && (
          <p className="small">
            <button
              type="button"
              className="text-button"
              onClick={() => {
                setRecovering(true);
                setResetIdentifier(email);
                setError("");
              }}
            >
              Quên mật khẩu? Khôi phục bằng email hoặc SĐT
            </button>
          </p>
        )}
        <button type="submit" className="full" disabled={busy}>
          {busy ? "Đang xác thực…" : registering ? "Tạo tài khoản" : loginLabel}
        </button>
      </form>
      {showDemo && (
        <div className="demo-accounts">
          <h2>Dùng thử bản demo</h2>
          <p className="small">
            Chọn vai trò để điền tài khoản mẫu. Mật khẩu: Mealprep123!
          </p>
          <div className="button-row">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => fillDemo("khach")}
            >
              Khách hàng demo
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => fillDemo("bep")}
            >
              Nhân viên bếp
            </button>
          </div>
        </div>
      )}
    </>
  );
}
