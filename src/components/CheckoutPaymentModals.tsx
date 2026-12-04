"use client";

import { useEffect, useState } from "react";
import { currency } from "@/lib/domain";
import {
  DEMO_PROMO_CODES,
  evaluatePromoCode,
} from "@/lib/cart-promotions";
import {
  EWALLET_PROVIDERS,
  NAPAS_BANKS,
  buildMockQrMatrix,
  detectCardBrand,
  formatCardExpiry,
  formatCardNumber,
  validateAtmCard,
  validateInternationalCard,
  type DemoOutcomeMode,
  type EWalletProviderId,
  type PaymentGroupId,
  type PaymentSelection,
} from "@/lib/checkout-payment";
import { Drawer, Notice } from "./ui";

export function QrSvg({
  seed,
  label,
}: {
  seed: string;
  label: string;
}) {
  const matrix = buildMockQrMatrix(seed, 21);
  return (
    <svg
      className="ap-qr-svg"
      viewBox="0 0 21 21"
      width="180"
      height="180"
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width="21" height="21" fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? (
            <rect
              key={`${r}-${c}`}
              x={c}
              y={r}
              width="1"
              height="1"
              fill="#231a09"
            />
          ) : null,
        ),
      )}
    </svg>
  );
}

function formatCountdown(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mm = String(Math.floor(safe / 60)).padStart(2, "0");
  const ss = String(safe % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export function VoucherPickerModal({
  open,
  activeCode,
  foodSubtotalAfterBundle,
  shippingFee,
  busy,
  onApply,
  onClear,
  onClose,
}: {
  open: boolean;
  activeCode?: string;
  foodSubtotalAfterBundle: number;
  shippingFee: number;
  busy: boolean;
  onApply: (code: string) => Promise<void>;
  onClear: () => Promise<void>;
  onClose: () => void;
}) {
  const [manual, setManual] = useState(activeCode ?? "");
  const [err, setErr] = useState("");

  if (!open) return null;

  async function submitCode(raw: string) {
    const trimmed = raw.trim().toUpperCase();
    if (!trimmed) {
      setErr("Nhập mã giảm giá.");
      return;
    }
    const check = evaluatePromoCode(
      trimmed,
      foodSubtotalAfterBundle,
      shippingFee || 15000,
    );
    if (!check.valid) {
      setErr(check.error ?? "Mã chưa hợp lệ.");
      return;
    }
    setErr("");
    try {
      await onApply(trimmed);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Không thể áp dụng mã.");
    }
  }

  return (
    <Drawer
      title="Mã giảm giá / Voucher"
      onClose={onClose}
      className="drawer ap-sheet-drawer"
    >
      <div className="ap-voucher-input-row">
        <input
          type="text"
          value={manual}
          onChange={(e) => {
            setManual(e.target.value.toUpperCase());
            setErr("");
          }}
          placeholder="Nhập mã (VD: GIAM20K, FREESHIP)"
          aria-label="Nhập mã giảm giá"
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void submitCode(manual)}
        >
          Áp dụng
        </button>
      </div>
      {err && <Notice error>{err}</Notice>}

      <div className="ap-voucher-list">
        {DEMO_PROMO_CODES.map((rule) => {
          const evalRes = evaluatePromoCode(
            rule.code,
            foodSubtotalAfterBundle,
            shippingFee || 15000,
          );
          const selected = activeCode === rule.code;
          return (
            <button
              key={rule.code}
              type="button"
              className={`ap-voucher-card ${selected ? "selected" : ""}`}
              disabled={!evalRes.valid || busy}
              onClick={() => void submitCode(rule.code)}
            >
              <div>
                <strong className="ap-voucher-code">{rule.code}</strong>
                <span>{rule.label}</span>
              </div>
              <span className="ap-voucher-state">
                {selected
                  ? "Đang dùng"
                  : evalRes.valid
                    ? `-${currency(evalRes.discount)}`
                    : `Từ ${currency(rule.minSubtotal)}`}
              </span>
            </button>
          );
        })}
      </div>

      {activeCode && (
        <div className="ap-drawer-actions">
          <button
            type="button"
            className="secondary full"
            disabled={busy}
            onClick={async () => {
              await onClear();
              onClose();
            }}
          >
            Bỏ mã {activeCode}
          </button>
        </div>
      )}
    </Drawer>
  );
}

export function PaymentMethodModal({
  open,
  value,
  onConfirm,
  onClose,
}: {
  open: boolean;
  value: PaymentSelection;
  totalAmount?: number;
  onConfirm: (next: PaymentSelection) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<PaymentSelection>(value);
  const [cardErrors, setCardErrors] = useState<{
    number?: string;
    expiry?: string;
    cvv?: string;
  }>({});
  const [atmError, setAtmError] = useState<string | undefined>(undefined);

  if (!open) return null;

  function setGroup(group: PaymentGroupId) {
    setDraft((prev) => ({ ...prev, group }));
    setCardErrors({});
    setAtmError(undefined);
  }

  function handleSave() {
    if (draft.group === "card" && draft.card.mode === "new") {
      const errs = validateInternationalCard(draft.card);
      if (errs.number || errs.expiry || errs.cvv) {
        setCardErrors(errs);
        return;
      }
    }
    if (draft.group === "atm") {
      const err = validateAtmCard(draft.atmCardNumber);
      if (err) {
        setAtmError(err);
        return;
      }
    }
    onConfirm(draft);
    onClose();
  }

  const cardBrand = detectCardBrand(draft.card.number);

  return (
    <Drawer
      title="Phương thức thanh toán"
      onClose={onClose}
      className="drawer ap-sheet-drawer ap-payment-drawer"
    >
      <div className="ap-pay-groups" role="radiogroup" aria-label="Chọn phương thức thanh toán">
        {/* 1. Tiền mặt (COD) */}
        <div className={`ap-pay-group ${draft.group === "cod" ? "active" : ""}`}>
          <label className="ap-pay-row">
            <input
              type="radio"
              name="pay-group"
              checked={draft.group === "cod"}
              onChange={() => setGroup("cod")}
            />
            <span className="ap-pay-badge" style={{ background: "#0e8223" }}>
              COD
            </span>
            <span className="ap-pay-title">Tiền mặt (COD)</span>
          </label>
        </div>

        {/* 2. Chuyển khoản nhanh VietQR */}
        <div className={`ap-pay-group ${draft.group === "vietqr" ? "active" : ""}`}>
          <label className="ap-pay-row">
            <input
              type="radio"
              name="pay-group"
              checked={draft.group === "vietqr"}
              onChange={() => setGroup("vietqr")}
            />
            <span className="ap-pay-badge" style={{ background: "#005baa" }}>
              QR
            </span>
            <span className="ap-pay-title">Chuyển khoản nhanh VietQR (Napas 247)</span>
          </label>
        </div>

        {/* 3. Ví điện tử */}
        <div className={`ap-pay-group ${draft.group === "ewallet" ? "active" : ""}`}>
          <label className="ap-pay-row">
            <input
              type="radio"
              name="pay-group"
              checked={draft.group === "ewallet"}
              onChange={() => setGroup("ewallet")}
            />
            <span className="ap-pay-badge" style={{ background: "#a50064" }}>
              VÍ
            </span>
            <span className="ap-pay-title">Ví điện tử</span>
          </label>
          {draft.group === "ewallet" && (
            <div className="ap-pay-subgrid">
              {EWALLET_PROVIDERS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  className={`ap-pay-chip ${draft.ewalletId === w.id ? "selected" : ""}`}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      group: "ewallet",
                      ewalletId: w.id as EWalletProviderId,
                    }))
                  }
                >
                  <span className="ap-chip-dot" style={{ background: w.accent }}>
                    {w.badge}
                  </span>
                  <span>{w.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 4. Thẻ quốc tế */}
        <div className={`ap-pay-group ${draft.group === "card" ? "active" : ""}`}>
          <label className="ap-pay-row">
            <input
              type="radio"
              name="pay-group"
              checked={draft.group === "card"}
              onChange={() => setGroup("card")}
            />
            <span className="ap-pay-badge" style={{ background: "#1a1f71" }}>
              VISA
            </span>
            <span className="ap-pay-title">Thẻ quốc tế (Visa, Mastercard, JCB)</span>
          </label>
          {draft.group === "card" && (
            <div className="ap-pay-subpanel">
              <div className="ap-card-mode-tabs">
                <button
                  type="button"
                  className={`ap-pay-chip ${draft.card.mode === "saved" ? "selected" : ""}`}
                  onClick={() => {
                    setCardErrors({});
                    setDraft((prev) => ({
                      ...prev,
                      card: { ...prev.card, mode: "saved" },
                    }));
                  }}
                >
                  {draft.card.savedBrand} •••• {draft.card.savedLast4}
                </button>
                <button
                  type="button"
                  className={`ap-pay-chip ${draft.card.mode === "new" ? "selected" : ""}`}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      card: { ...prev.card, mode: "new" },
                    }))
                  }
                >
                  + Thêm thẻ mới
                </button>
              </div>
              {draft.card.mode === "new" && (
                <div className="ap-card-form">
                  <div className="field">
                    <div className="ap-card-label-row">
                      <label htmlFor="ap-intl-card-num">Số thẻ</label>
                      <span className="ap-detected-brand">{cardBrand}</span>
                    </div>
                    <input
                      id="ap-intl-card-num"
                      type="text"
                      inputMode="numeric"
                      value={draft.card.number}
                      onChange={(e) => {
                        setCardErrors((prev) => ({ ...prev, number: undefined }));
                        setDraft((prev) => ({
                          ...prev,
                          card: {
                            ...prev.card,
                            number: formatCardNumber(e.target.value),
                          },
                        }));
                      }}
                      placeholder="4242 4242 4242 4242"
                    />
                    {cardErrors.number && (
                      <span className="field-error" role="alert">
                        {cardErrors.number}
                      </span>
                    )}
                  </div>
                  <div className="ap-card-row-2">
                    <div className="field">
                      <label htmlFor="ap-intl-card-exp">MM/YY</label>
                      <input
                        id="ap-intl-card-exp"
                        type="text"
                        inputMode="numeric"
                        value={draft.card.expiry}
                        onChange={(e) => {
                          setCardErrors((prev) => ({
                            ...prev,
                            expiry: undefined,
                          }));
                          setDraft((prev) => ({
                            ...prev,
                            card: {
                              ...prev.card,
                              expiry: formatCardExpiry(e.target.value),
                            },
                          }));
                        }}
                        placeholder="12/28"
                      />
                      {cardErrors.expiry && (
                        <span className="field-error" role="alert">
                          {cardErrors.expiry}
                        </span>
                      )}
                    </div>
                    <div className="field">
                      <label htmlFor="ap-intl-card-cvv">CVV</label>
                      <input
                        id="ap-intl-card-cvv"
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={draft.card.cvv}
                        onChange={(e) => {
                          setCardErrors((prev) => ({ ...prev, cvv: undefined }));
                          setDraft((prev) => ({
                            ...prev,
                            card: {
                              ...prev.card,
                              cvv: e.target.value.replace(/\D/g, "").slice(0, 4),
                            },
                          }));
                        }}
                        placeholder="123"
                      />
                      {cardErrors.cvv && (
                        <span className="field-error" role="alert">
                          {cardErrors.cvv}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5. Thẻ ATM nội địa (Napas) */}
        <div className={`ap-pay-group ${draft.group === "atm" ? "active" : ""}`}>
          <label className="ap-pay-row">
            <input
              type="radio"
              name="pay-group"
              checked={draft.group === "atm"}
              onChange={() => setGroup("atm")}
            />
            <span className="ap-pay-badge" style={{ background: "#006a5b" }}>
              ATM
            </span>
            <span className="ap-pay-title">Thẻ ATM nội địa (Napas)</span>
          </label>
          {draft.group === "atm" && (
            <div className="ap-pay-subpanel">
              <div className="ap-pay-subgrid banks">
                {NAPAS_BANKS.map((bank) => (
                  <button
                    key={bank.id}
                    type="button"
                    className={`ap-pay-chip ${draft.atmBankId === bank.id ? "selected" : ""}`}
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, atmBankId: bank.id }))
                    }
                  >
                    <span
                      className="ap-chip-dot"
                      style={{ background: bank.accent }}
                    >
                      {bank.shortName}
                    </span>
                    <span>{bank.name}</span>
                  </button>
                ))}
              </div>
              <div className="field" style={{ marginTop: 10 }}>
                <label htmlFor="ap-atm-card-num">Số thẻ ATM</label>
                <input
                  id="ap-atm-card-num"
                  type="text"
                  inputMode="numeric"
                  value={draft.atmCardNumber}
                  onChange={(e) => {
                    setAtmError(undefined);
                    setDraft((prev) => ({
                      ...prev,
                      atmCardNumber: formatCardNumber(
                        e.target.value.replace(/\D/g, "").slice(0, 19),
                      ),
                    }));
                  }}
                  placeholder="9704 0000 0000 0000"
                />
                {atmError && (
                  <span className="field-error" role="alert">
                    {atmError}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="ap-drawer-actions">
        <button type="button" className="full" onClick={handleSave}>
          Xác nhận phương thức
        </button>
      </div>
    </Drawer>
  );
}

export function VietQrModal({
  open,
  qrSeed,
  amount,
  referenceCode,
  demoMode,
  busy,
  onDemoModeChange,
  onConfirmPaid,
  onClose,
}: {
  open: boolean;
  qrSeed: string;
  amount: number;
  referenceCode: string;
  demoMode: DemoOutcomeMode;
  busy: boolean;
  onDemoModeChange: (next: DemoOutcomeMode) => void;
  onConfirmPaid: () => void;
  onClose: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, qrSeed]);

  if (!open) return null;

  const accountNo = "190388682026";
  function copyText(key: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedField(key);
    window.setTimeout(() => setCopiedField((cur) => (cur === key ? null : cur)), 1500);
  }

  return (
    <Drawer
      title="Chuyển khoản nhanh VietQR"
      onClose={onClose}
      className="drawer ap-sheet-drawer"
    >
      <div className="ap-qr-modal-body">
        <div className="ap-qr-timer">
          <span>Hiệu lực mã QR</span>
          <strong className="num">{formatCountdown(secondsLeft)}</strong>
        </div>

        <div className="ap-qr-box">
          <QrSvg seed={`${qrSeed}-${amount}`} label="Mã VietQR thanh toán đơn hàng" />
        </div>

        <div className="ap-qr-details">
          <div className="ap-qr-line">
            <span>Ngân hàng</span>
            <strong>Techcombank (Napas 247)</strong>
          </div>
          <div className="ap-qr-line">
            <span>Số tài khoản</span>
            <div>
              <strong className="num">{accountNo}</strong>
              <button
                type="button"
                className="text-button"
                onClick={() => copyText("stk", accountNo)}
              >
                {copiedField === "stk" ? "Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>
          <div className="ap-qr-line">
            <span>Số tiền</span>
            <div>
              <strong className="num">{currency(amount)}</strong>
              <button
                type="button"
                className="text-button"
                onClick={() => copyText("amt", String(amount))}
              >
                {copiedField === "amt" ? "Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>
          <div className="ap-qr-line">
            <span>Nội dung</span>
            <div>
              <strong className="num">{referenceCode}</strong>
              <button
                type="button"
                className="text-button"
                onClick={() => copyText("ref", referenceCode)}
              >
                {copiedField === "ref" ? "Đã chép" : "Sao chép"}
              </button>
            </div>
          </div>
        </div>

        <DemoOutcomePills value={demoMode} onChange={onDemoModeChange} />

        <button
          type="button"
          className="full"
          disabled={busy}
          onClick={onConfirmPaid}
        >
          {busy ? "Đang kiểm tra giao dịch…" : "Tôi đã chuyển khoản"}
        </button>
      </div>
    </Drawer>
  );
}

export function EWalletModal({
  open,
  walletId,
  amount,
  referenceCode,
  demoMode,
  busy,
  onDemoModeChange,
  onConfirm,
  onClose,
}: {
  open: boolean;
  walletId: EWalletProviderId;
  amount: number;
  referenceCode: string;
  demoMode: DemoOutcomeMode;
  busy: boolean;
  onDemoModeChange: (next: DemoOutcomeMode) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, walletId]);

  if (!open) return null;

  const spec =
    EWALLET_PROVIDERS.find((w) => w.id === walletId) ?? EWALLET_PROVIDERS[0];

  return (
    <Drawer
      title={`Thanh toán qua ${spec.name}`}
      onClose={onClose}
      className="drawer ap-sheet-drawer"
    >
      <div className="ap-qr-modal-body">
        <div className="ap-qr-timer">
          <span className="ap-pay-badge" style={{ background: spec.accent }}>
            {spec.badge}
          </span>
          <strong className="num">{formatCountdown(secondsLeft)}</strong>
        </div>

        <div className="ap-qr-box">
          <QrSvg
            seed={`${walletId}-${referenceCode}-${amount}`}
            label={`Mã QR ${spec.name}`}
          />
        </div>

        <div className="ap-qr-details">
          <div className="ap-qr-line">
            <span>Ví thanh toán</span>
            <strong>{spec.name}</strong>
          </div>
          <div className="ap-qr-line">
            <span>Số tiền</span>
            <strong className="num">{currency(amount)}</strong>
          </div>
          <div className="ap-qr-line">
            <span>Mã giao dịch</span>
            <strong className="num">{referenceCode}</strong>
          </div>
        </div>

        <DemoOutcomePills value={demoMode} onChange={onDemoModeChange} />

        <button
          type="button"
          className="full"
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? `Đang xác nhận ${spec.name}…` : `Xác nhận thanh toán ${spec.name}`}
        </button>
      </div>
    </Drawer>
  );
}

export function OtpModal({
  open,
  title,
  cardLabel,
  amount,
  demoMode,
  busy,
  onDemoModeChange,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  cardLabel: string;
  amount: number;
  demoMode: DemoOutcomeMode;
  busy: boolean;
  onDemoModeChange: (next: DemoOutcomeMode) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [otp, setOtp] = useState("123456");
  const [otpErr, setOtpErr] = useState("");

  if (!open) return null;

  function submit() {
    if (!/^\d{6}$/.test(otp.trim())) {
      setOtpErr("Nhập đủ 6 chữ số OTP.");
      return;
    }
    setOtpErr("");
    onConfirm();
  }

  return (
    <Drawer
      title={title}
      onClose={onClose}
      className="drawer ap-sheet-drawer"
    >
      <div className="ap-qr-modal-body">
        <div className="ap-qr-details">
          <div className="ap-qr-line">
            <span>Thẻ</span>
            <strong>{cardLabel}</strong>
          </div>
          <div className="ap-qr-line">
            <span>Số tiền</span>
            <strong className="num">{currency(amount)}</strong>
          </div>
        </div>

        <div className="field">
          <label htmlFor="ap-otp-input">Mã OTP 6 số</label>
          <input
            id="ap-otp-input"
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => {
              setOtpErr("");
              setOtp(e.target.value.replace(/\D/g, "").slice(0, 6));
            }}
            placeholder="123456"
          />
          {otpErr && (
            <span className="field-error" role="alert">
              {otpErr}
            </span>
          )}
        </div>

        <DemoOutcomePills value={demoMode} onChange={onDemoModeChange} />

        <button
          type="button"
          className="full"
          disabled={busy}
          onClick={submit}
        >
          {busy ? "Đang xác thực OTP…" : "Xác nhận OTP"}
        </button>
      </div>
    </Drawer>
  );
}

export function DemoOutcomePills({
  value,
  onChange,
}: {
  value: DemoOutcomeMode;
  onChange: (next: DemoOutcomeMode) => void;
}) {
  return (
    <div className="ap-demo-pills" role="group" aria-label="Giả lập kết quả thanh toán">
      {(
        [
          { id: "SUCCESS", label: "Thành công" },
          { id: "FAIL", label: "Thất bại" },
          { id: "TIMEOUT", label: "Hết thời gian" },
        ] as const
      ).map((opt) => (
        <button
          key={opt.id}
          type="button"
          className={`ap-demo-pill ${value === opt.id ? "active" : ""}`}
          onClick={() => onChange(opt.id)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
