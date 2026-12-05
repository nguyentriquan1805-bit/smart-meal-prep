"use client";
import { useId, useState, type ReactNode } from "react";
import {
  ADDRESS_PRESET_LABELS,
  ALL_DISTRICT_CHOICES,
  DEMO_DELIVERY_WINDOWS,
  type DeliveryWindowId,
  type SlotStateView,
  detectOutOfZoneMention,
  formatAddressLine,
  isSupportedDistrict,
  outOfZoneMessage,
  resolveWindow,
} from "@/lib/delivery-config";
import { currency, dateLabel } from "@/lib/domain";
import type { DeliveryAddress, Order, Session } from "@/lib/types";
import { api, Drawer, errorText, Field, Notice } from "./ui";
import checkoutStyles from "./Checkout.module.css";

function DeliveryPickerPanel({
  title,
  inline,
  busy,
  onClose,
  children,
}: {
  title: string;
  inline: boolean;
  busy: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const headingId = useId();
  if (!inline)
    return (
      <Drawer title={title} className="ap-sheet-drawer" onClose={onClose}>
        {children}
      </Drawer>
    );

  return (
    <section className={checkoutStyles.picker} aria-labelledby={headingId}>
      <div className={checkoutStyles.pickerHeading}>
        <h4 id={headingId}>{title}</h4>
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={onClose}
        >
          Hủy
        </button>
      </div>
      {children}
    </section>
  );
}

type AddressFormState = {
  id?: string;
  labelMode: "Nhà" | "Công ty" | "Khác";
  customLabel: string;
  name: string;
  phone: string;
  district: string;
  street: string;
  apartment: string;
  floor: string;
  gate: string;
  note: string;
  preferredWindow: string;
};

function toFormState(
  addr: Partial<DeliveryAddress> | null | undefined,
  user: Session["user"],
): AddressFormState {
  const label = addr?.label?.trim() || "Nhà";
  const labelMode =
    label === "Nhà" ? "Nhà" : label === "Công ty" ? "Công ty" : "Khác";
  return {
    id: addr?.id,
    labelMode,
    customLabel: labelMode === "Khác" ? label : "",
    name: addr?.name || user?.name || "",
    phone: addr?.phone || user?.phone || "",
    district: addr?.district || "Quận 1",
    street: addr?.street || addr?.address || "",
    apartment: addr?.apartment || "",
    floor: addr?.floor || "",
    gate: addr?.gate || "",
    note: addr?.note || "",
    preferredWindow: addr?.preferred_window || "",
  };
}

function validateAddressForm(form: AddressFormState): {
  valid: DeliveryAddress | null;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  const label =
    form.labelMode === "Khác"
      ? form.customLabel.trim() || "Địa chỉ khác"
      : form.labelMode;
  const name = form.name.trim();
  const phone = form.phone.trim();
  const street = form.street.trim();
  const district = form.district.trim();

  if (name.length < 2) errors.name = "Nhập họ tên người nhận (từ 2 ký tự).";
  if (!/^0\d{9}$/.test(phone))
    errors.phone = "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.";
  if (!street) errors.street = "Nhập số nhà và tên đường.";

  if (!isSupportedDistrict(district)) {
    errors.district = outOfZoneMessage(district);
  } else {
    const mentioned = detectOutOfZoneMention(street, district);
    if (mentioned) {
      errors.street = `Địa chỉ có nhắc tới ${mentioned}. ${outOfZoneMessage(mentioned)}`;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: null, errors };
  }
  return {
    valid: {
      id: form.id,
      label,
      name,
      phone,
      district,
      street,
      address: street,
      apartment: form.apartment.trim(),
      floor: form.floor.trim(),
      gate: form.gate.trim(),
      note: form.note.trim(),
      preferred_window: form.preferredWindow || undefined,
    },
    errors: {},
  };
}

export function AddressFormFields({
  form,
  errors,
  onChange,
}: {
  form: AddressFormState;
  errors: Record<string, string>;
  onChange: (next: AddressFormState) => void;
}) {
  return (
    <div className="ap-addr-form">
      <fieldset className="ap-label-fieldset">
        <legend>Nhãn địa chỉ</legend>
        <div className="ap-chip-row" role="group" aria-label="Chọn nhãn địa chỉ">
          {ADDRESS_PRESET_LABELS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={form.labelMode === preset}
              className={`ap-choice-chip ${form.labelMode === preset ? "active" : ""}`}
              onClick={() => onChange({ ...form, labelMode: preset })}
            >
              {preset}
            </button>
          ))}
        </div>
        {form.labelMode === "Khác" && (
          <Field label="Tên nhãn tự nhập" error={errors.customLabel}>
            <input
              maxLength={40}
              placeholder="Ví dụ: Nhà ba mẹ, Phòng tập"
              value={form.customLabel}
              onChange={(e) =>
                onChange({ ...form, customLabel: e.target.value })
              }
            />
          </Field>
        )}
      </fieldset>

      <div className="form-grid">
        <Field label="Họ tên người nhận" error={errors.name}>
          <input
            required
            autoComplete="name"
            value={form.name}
            onChange={(e) => onChange({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Số điện thoại" error={errors.phone}>
          <input
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0901234567"
            value={form.phone}
            onChange={(e) => onChange({ ...form, phone: e.target.value })}
          />
        </Field>
      </div>

      <Field label="Khu vực tại TP.HCM" error={errors.district}>
        <select
          value={form.district}
          onChange={(e) => onChange({ ...form, district: e.target.value })}
        >
          {ALL_DISTRICT_CHOICES.map((d) => (
            <option key={d} value={d}>
              {d}
              {!isSupportedDistrict(d) ? " (Ngoài vùng giao)" : ""}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Số nhà và tên đường" error={errors.street}>
        <input
          required
          autoComplete="street-address"
          placeholder="Ví dụ: 128 Lê Lợi, Phường Bến Thành"
          value={form.street}
          onChange={(e) => onChange({ ...form, street: e.target.value })}
        />
      </Field>

      <div className="ap-addr-optional-grid">
        <Field label="Căn hộ (tùy chọn)">
          <input
            maxLength={80}
            placeholder="P.1204"
            value={form.apartment}
            onChange={(e) => onChange({ ...form, apartment: e.target.value })}
          />
        </Field>
        <Field label="Tầng (tùy chọn)">
          <input
            maxLength={40}
            placeholder="Tầng 12"
            value={form.floor}
            onChange={(e) => onChange({ ...form, floor: e.target.value })}
          />
        </Field>
        <Field label="Cổng vào (tùy chọn)">
          <input
            maxLength={80}
            placeholder="Cổng B"
            value={form.gate}
            onChange={(e) => onChange({ ...form, gate: e.target.value })}
          />
        </Field>
      </div>

      <Field label="Khung giờ nhận hàng ưu tiên (tùy chọn)">
        <select
          value={form.preferredWindow}
          onChange={(e) =>
            onChange({ ...form, preferredWindow: e.target.value })
          }
        >
          <option value="">Theo mặc định hệ thống</option>
          {DEMO_DELIVERY_WINDOWS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label} ({w.shift === "LUNCH" ? "Ca trưa" : "Ca tối"})
            </option>
          ))}
        </select>
      </Field>

      <Field label="Ghi chú giao hàng (không bắt buộc)">
        <textarea
          maxLength={300}
          placeholder="Ví dụ: Gọi trước 10 phút, gửi bàn bảo vệ"
          value={form.note}
          onChange={(e) => onChange({ ...form, note: e.target.value })}
        />
      </Field>
    </div>
  );
}

export function AddressPickerDrawer({
  title,
  savedAddresses,
  currentAddress,
  user,
  allowApplyFollowing = false,
  initialMode,
  inline = false,
  onApply,
  onDeleteSaved,
  onClose,
}: {
  title: string;
  savedAddresses: DeliveryAddress[];
  currentAddress?: DeliveryAddress | null;
  user: Session["user"];
  allowApplyFollowing?: boolean;
  initialMode?: "SAVED" | "NEW";
  inline?: boolean;
  onApply: (
    address: DeliveryAddress,
    options: { saveToBook: boolean; applyFollowing: boolean },
  ) => Promise<void>;
  onDeleteSaved?: (id: string) => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"SAVED" | "NEW">(
    initialMode ?? (savedAddresses.length > 0 ? "SAVED" : "NEW"),
  );
  const [selectedId, setSelectedId] = useState<string>(
    savedAddresses.find(
      (a) =>
        isSupportedDistrict(a.district) &&
        (a.id === currentAddress?.id ||
          formatAddressLine(a) === formatAddressLine(currentAddress)),
    )?.id ??
      savedAddresses.find((a) => isSupportedDistrict(a.district))?.id ??
      "",
  );
  const [form, setForm] = useState<AddressFormState>(() =>
    toFormState(currentAddress, user),
  );
  const [saveToBook, setSaveToBook] = useState(true);
  const [applyFollowing, setApplyFollowing] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitSaved() {
    const picked = savedAddresses.find((a) => a.id === selectedId);
    if (!picked) {
      setSubmitError("Chọn một địa chỉ hoặc thêm địa chỉ mới.");
      return;
    }
    if (!isSupportedDistrict(picked.district)) {
      setSubmitError(outOfZoneMessage(picked.district));
      return;
    }
    setBusy(true);
    setSubmitError("");
    try {
      await onApply(picked, { saveToBook: false, applyFollowing });
      onClose();
    } catch (err) {
      setSubmitError(errorText(err));
      setBusy(false);
    }
  }

  async function submitNew(e: React.FormEvent) {
    e.preventDefault();
    const checked = validateAddressForm(form);
    if (!checked.valid) {
      setErrors(checked.errors);
      setSubmitError("Kiểm tra lại thông tin địa chỉ bên trên.");
      return;
    }
    setErrors({});
    setSubmitError("");
    setBusy(true);
    try {
      await onApply(checked.valid, {
        saveToBook: !!user && saveToBook,
        applyFollowing,
      });
      onClose();
    } catch (err) {
      setSubmitError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <DeliveryPickerPanel
      title={title}
      inline={inline}
      busy={busy}
      onClose={onClose}
    >
      {savedAddresses.length > 0 && (
        <div className="ap-picker-mode-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === "SAVED"}
            className={`ap-choice-chip ${mode === "SAVED" ? "active" : ""}`}
            onClick={() => {
              setMode("SAVED");
              setSubmitError("");
            }}
          >
            Địa chỉ đã lưu ({savedAddresses.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "NEW"}
            className={`ap-choice-chip ${mode === "NEW" ? "active" : ""}`}
            onClick={() => {
              setMode("NEW");
              setForm(toFormState(null, user));
              setErrors({});
              setSubmitError("");
            }}
          >
            + Nhập địa chỉ mới
          </button>
        </div>
      )}

      {submitError && <Notice error>{submitError}</Notice>}

      {mode === "SAVED" && savedAddresses.length > 0 ? (
        <div className="ap-saved-address-list">
          {savedAddresses.map((addr) => {
            const checked = addr.id === selectedId;
            const outsideZone = !isSupportedDistrict(addr.district);
            return (
              <div
                key={addr.id}
                className={`ap-saved-address-row ${checked ? "selected" : ""}`}
              >
                <label className="ap-saved-address-radio">
                  <input
                    type="radio"
                    name="saved-address"
                    checked={checked}
                    disabled={outsideZone}
                    onChange={() => setSelectedId(addr.id!)}
                  />
                  <div>
                    <p className="ap-addr-title-line">
                      <strong>{addr.label || "Nhà"}</strong> · {addr.name} ·{" "}
                      <span>{addr.phone}</span>
                      {checked && (
                        <span className="ap-selected-tag">Đang chọn</span>
                      )}
                    </p>
                    <p className="small">{formatAddressLine(addr)}</p>
                    {outsideZone && (
                      <p className="small">{outOfZoneMessage(addr.district)}</p>
                    )}
                    {addr.note && <p className="small">Ghi chú: {addr.note}</p>}
                  </div>
                </label>
                {onDeleteSaved && addr.id && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setSubmitError("");
                      try {
                        await onDeleteSaved(addr.id!);
                        if (checked)
                          setSelectedId(
                            savedAddresses.find(
                              (candidate) =>
                                candidate.id !== addr.id &&
                                isSupportedDistrict(candidate.district),
                            )?.id ?? "",
                          );
                      } catch (err) {
                        setSubmitError(errorText(err));
                      } finally {
                        setBusy(false);
                      }
                    }}
                    aria-label={`Xóa địa chỉ ${addr.label || addr.street}`}
                  >
                    Xóa
                  </button>
                )}
              </div>
            );
          })}

          {allowApplyFollowing && (
            <label className="check-line ap-drawer-check">
              <input
                type="checkbox"
                checked={applyFollowing}
                onChange={(e) => setApplyFollowing(e.target.checked)}
              />
              Áp dụng địa chỉ này cho các lượt sau
            </label>
          )}

          <div className="ap-drawer-actions">
            <button
              type="button"
              className="full"
              disabled={busy || !selectedId}
              onClick={() => void submitSaved()}
            >
              {busy ? "Đang cập nhật…" : "Giao tới địa chỉ này"}
            </button>
          </div>
        </div>
      ) : (
        <form noValidate onSubmit={(e) => void submitNew(e)}>
          <AddressFormFields
            form={form}
            errors={errors}
            onChange={(next) => {
              setForm(next);
              if (Object.keys(errors).length) setErrors({});
            }}
          />

          {user && (
            <label className="check-line ap-drawer-check">
              <input
                type="checkbox"
                checked={saveToBook}
                onChange={(e) => setSaveToBook(e.target.checked)}
              />
              Lưu vào sổ địa chỉ để dùng cho lần sau
            </label>
          )}

          {allowApplyFollowing && (
            <label className="check-line ap-drawer-check">
              <input
                type="checkbox"
                checked={applyFollowing}
                onChange={(e) => setApplyFollowing(e.target.checked)}
              />
              Áp dụng địa chỉ này cho các lượt sau
            </label>
          )}

          <div className="ap-drawer-actions">
            <button type="submit" className="full" disabled={busy}>
              {busy ? "Đang kiểm tra…" : "Xác nhận địa chỉ"}
            </button>
          </div>
        </form>
      )}
    </DeliveryPickerPanel>
  );
}

function windowsForDeliveryLeg(
  mealTypes: ("LUNCH" | "DINNER")[],
  keptWindow?: DeliveryWindowId,
) {
  const shift = mealTypes.includes("LUNCH") ? "LUNCH" : "EVENING";
  return DEMO_DELIVERY_WINDOWS.filter(
    (window) => window.shift === shift || window.id === keptWindow,
  );
}

export function TimeWindowPickerDrawer({
  title,
  day,
  mealTypes,
  currentWindow,
  slotStates,
  canBatchApply = false,
  batchApplyLabel = "",
  inline = false,
  onApply,
  onClose,
}: {
  title: string;
  day: string;
  mealTypes: ("LUNCH" | "DINNER")[];
  currentWindow: DeliveryWindowId;
  slotStates: SlotStateView[];
  canBatchApply?: boolean;
  batchApplyLabel?: string;
  inline?: boolean;
  onApply: (
    windowId: DeliveryWindowId,
    applyFollowing: boolean,
  ) => Promise<void>;
  onClose: () => void;
}) {
  const allowed = windowsForDeliveryLeg(mealTypes);

  const [selectedWindow, setSelectedWindow] = useState<DeliveryWindowId>(() =>
    allowed.find((window) => window.id === currentWindow)?.id ?? allowed[0].id,
  );
  const [applyFollowing, setApplyFollowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const currentState = slotStates.find(
    (slot) => slot.day === day && slot.deliveryWindow === selectedWindow,
  );

  async function save() {
    setBusy(true);
    setError("");
    try {
      await onApply(selectedWindow, applyFollowing);
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <DeliveryPickerPanel
      title={title}
      inline={inline}
      busy={busy}
      onClose={onClose}
    >
      {error && <Notice error>{error}</Notice>}
      <fieldset className="ap-slot-fieldset">
        <legend>
          {mealTypes.includes("LUNCH") ? "Khung giờ ca trưa" : "Khung giờ ca tối"}
        </legend>
        <div className="ap-slot-list">
          {allowed.map((spec) => {
            const state = slotStates.find(
              (s) => s.day === day && s.deliveryWindow === spec.id,
            );
            const expired = state?.expired ?? false;
            const full = state?.full ?? false;
            const disabled = expired || full;
            const checked = selectedWindow === spec.id;
            const statusText = expired
              ? "Đã qua giờ chốt"
              : full
                ? "Đã kín lịch"
                : checked ? "Đang chọn" : "";
            return (
              <label
                key={spec.id}
                className={`ap-slot-option ${checked ? "selected" : ""} ${disabled ? "disabled" : ""}`}
              >
                <input
                  type="radio"
                  name="delivery-window"
                  value={spec.id}
                  disabled={disabled}
                  checked={checked}
                  onChange={() => setSelectedWindow(spec.id)}
                />
                <span className="ap-slot-time">{spec.label}</span>
                {statusText && (
                  <span className={`ap-slot-status ${disabled ? "unavailable" : ""}`}>
                    {statusText}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      {canBatchApply && batchApplyLabel && (
        <label className="check-line ap-drawer-check">
          <input
            type="checkbox"
            checked={applyFollowing}
            onChange={(e) => setApplyFollowing(e.target.checked)}
          />
          {batchApplyLabel}
        </label>
      )}

      <div className="ap-drawer-actions">
        <button
          type="button"
          className="full"
          disabled={
            busy ||
            currentState?.expired ||
            currentState?.full ||
            !allowed.some((spec) => spec.id === selectedWindow)
          }
          onClick={() => void save()}
        >
          {busy ? "Đang cập nhật…" : "Xác nhận khung giờ"}
        </button>
      </div>
    </DeliveryPickerPanel>
  );
}

export function RescheduleOrderDrawer({
  order,
  leg,
  savedAddresses,
  slotStates,
  user,
  onSaved,
  onClose,
}: {
  order: Order;
  leg: Order["deliveries"][number];
  savedAddresses: DeliveryAddress[];
  slotStates: SlotStateView[];
  user: Session["user"];
  onSaved: () => void;
  onClose: () => void;
}) {
  const legMeals = order.snapshot.meals.filter((m) =>
    m.deliveryId
      ? m.deliveryId === leg.id
      : m.deliveryDay === leg.day && m.shift === leg.shift,
  );
  const currentSpec = resolveWindow(leg.delivery_window, leg.shift);
  const mealTypes = [...new Set(legMeals.map((m) => m.meal))];
  const allowed = windowsForDeliveryLeg(mealTypes, currentSpec.id);

  const [newWindow, setNewWindow] = useState<DeliveryWindowId>(currentSpec.id);
  const [addressMode, setAddressMode] = useState<"KEEP" | "SAVED" | "NEW">(
    "KEEP",
  );
  const [selectedSavedId, setSelectedSavedId] = useState(
    savedAddresses[0]?.id ?? "",
  );
  const [form, setForm] = useState<AddressFormState>(() =>
    toFormState(leg.address ?? order.address, user),
  );
  const [applyFollowing, setApplyFollowing] = useState(false);
  const [preview, setPreview] = useState<{
    oldShipping: number;
    newShipping: number;
    shippingDelta: number;
    oldLegs: { day: string; label: string; address: DeliveryAddress; meals: string[] }[];
    newLegs: { day: string; label: string; address: DeliveryAddress; meals: string[] }[];
    skippedLegs: { day: string; reason: string }[];
  } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function resolveNewAddress(): DeliveryAddress | undefined | null {
    if (addressMode === "KEEP") return undefined;
    if (addressMode === "SAVED") {
      const picked = savedAddresses.find((a) => a.id === selectedSavedId);
      if (!picked) {
        setError("Chọn một địa chỉ đã lưu.");
        return null;
      }
      return picked;
    }
    const checked = validateAddressForm(form);
    if (!checked.valid) {
      setErrors(checked.errors);
      setError("Kiểm tra lại thông tin địa chỉ mới.");
      return null;
    }
    setErrors({});
    return checked.valid;
  }

  async function runPreview() {
    const addr = resolveNewAddress();
    if (addr === null) return;
    setBusy(true);
    setError("");
    try {
      const res = await api(`orders/${order.id}/reschedule-preview`, {
        legId: leg.id,
        newWindow,
        newAddress: addr,
        applyFollowing,
      });
      setPreview(res);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function saveReschedule() {
    const addr = resolveNewAddress();
    if (addr === null) return;
    setBusy(true);
    setError("");
    try {
      await api(`orders/${order.id}/reschedule`, {
        legId: leg.id,
        newWindow,
        newAddress: addr,
        applyFollowing,
      });
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const hasFollowing = order.deliveries.some(
    (d) =>
      d.id !== leg.id &&
      d.day > leg.day &&
      d.status === "CONFIRMED",
  );

  return (
    <Drawer
      title={`Đổi giờ / địa chỉ · ${dateLabel(leg.day)}`}
      className="ap-sheet-drawer"
      onClose={onClose}
    >
      <p className="small">
        Các món trong lượt: {legMeals.map((m) => m.name).join(", ")}.
      </p>
      {error && <Notice error>{error}</Notice>}

      <fieldset className="ap-slot-fieldset">
        <legend>Khung giờ mới</legend>
        <div className="ap-slot-list">
          {allowed.map((spec) => {
            const state = slotStates.find(
              (s) => s.day === leg.day && s.deliveryWindow === spec.id,
            );
            const isCurrent = spec.id === currentSpec.id;
            const expired = state?.expired ?? false;
            const full = !isCurrent && (state?.full ?? false);
            const disabled = expired || full;
            const statusText = expired
              ? "Đã qua giờ chốt"
              : full
                ? "Đã kín lịch"
                : isCurrent ? "Giờ hiện tại" : "";
            return (
              <label
                key={spec.id}
                className={`ap-slot-option ${newWindow === spec.id ? "selected" : ""} ${disabled ? "disabled" : ""}`}
              >
                <input
                  type="radio"
                  name="reschedule-window"
                  disabled={disabled}
                  checked={newWindow === spec.id}
                  onChange={() => {
                    setNewWindow(spec.id);
                    setPreview(null);
                  }}
                />
                <span className="ap-slot-time">{spec.label}</span>
                {statusText && (
                  <span className={`ap-slot-status ${disabled ? "unavailable" : ""}`}>
                    {statusText}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="ap-label-fieldset">
        <legend>Địa chỉ nhận</legend>
        <div className="ap-chip-row">
          <button
            type="button"
            className={`ap-choice-chip ${addressMode === "KEEP" ? "active" : ""}`}
            aria-pressed={addressMode === "KEEP"}
            onClick={() => {
              setAddressMode("KEEP");
              setPreview(null);
            }}
          >
            Giữ địa chỉ hiện tại
          </button>
          {savedAddresses.length > 0 && (
            <button
              type="button"
              className={`ap-choice-chip ${addressMode === "SAVED" ? "active" : ""}`}
              aria-pressed={addressMode === "SAVED"}
              onClick={() => {
                setAddressMode("SAVED");
                setPreview(null);
              }}
            >
              Chọn từ sổ địa chỉ
            </button>
          )}
          <button
            type="button"
            className={`ap-choice-chip ${addressMode === "NEW" ? "active" : ""}`}
            aria-pressed={addressMode === "NEW"}
            onClick={() => {
              setAddressMode("NEW");
              setPreview(null);
            }}
          >
            Nhập địa chỉ mới
          </button>
        </div>

        {addressMode === "KEEP" && (
          <p className="small">
            {formatAddressLine(leg.address ?? order.address)}
          </p>
        )}

        {addressMode === "SAVED" && (
          <div className="ap-saved-address-list">
            {savedAddresses.map((a) => (
              <div
                key={a.id}
                className={`ap-saved-address-row ${selectedSavedId === a.id ? "selected" : ""}`}
              >
                <label className="ap-saved-address-radio">
                  <input
                    type="radio"
                    name="reschedule-saved"
                    checked={selectedSavedId === a.id}
                    onChange={() => {
                      setSelectedSavedId(a.id!);
                      setPreview(null);
                    }}
                  />
                  <div>
                    <p className="ap-addr-title-line">
                      <strong>{a.label || "Nhà"}</strong> · {a.name}
                    </p>
                    <p className="small">{formatAddressLine(a)}</p>
                  </div>
                </label>
              </div>
            ))}
          </div>
        )}

        {addressMode === "NEW" && (
          <AddressFormFields
            form={form}
            errors={errors}
            onChange={(next) => {
              setForm(next);
              setPreview(null);
              if (Object.keys(errors).length) setErrors({});
            }}
          />
        )}
      </fieldset>

      {hasFollowing && (
        <label className="check-line ap-drawer-check">
          <input
            type="checkbox"
            checked={applyFollowing}
            onChange={(e) => {
              setApplyFollowing(e.target.checked);
              setPreview(null);
            }}
          />
          Áp dụng thay đổi cho các lượt tương thích sau đó
        </label>
      )}

      {!preview ? (
        <div className="ap-drawer-actions">
          <button
            type="button"
            className="full secondary"
            disabled={busy}
            onClick={() => void runPreview()}
          >
            {busy ? "Đang tính chênh lệch…" : "Xem trước lịch mới & phí chênh lệch"}
          </button>
        </div>
      ) : (
        <div className="ap-reschedule-preview">
          <h3>Đối chiếu trước khi lưu</h3>
          <div className="ap-preview-compare">
            <div>
              <strong>Lịch cũ ({preview.oldLegs.length} lượt · {currency(preview.oldShipping)})</strong>
              <ul>
                {preview.oldLegs.map((l, i) => (
                  <li key={i}>
                    {dateLabel(l.day)} · {l.label} — {l.address.label || "Địa chỉ"} ({l.address.district})
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <strong>Lịch mới ({preview.newLegs.length} lượt · {currency(preview.newShipping)})</strong>
              <ul>
                {preview.newLegs.map((l, i) => (
                  <li key={i}>
                    {dateLabel(l.day)} · {l.label} — {l.address.label || "Địa chỉ"} ({l.address.district})
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <p className="ap-delta-line">
            Chênh lệch phí giao:{" "}
            <strong>
              {preview.shippingDelta > 0 ? "+" : ""}
              {currency(preview.shippingDelta)}
            </strong>
          </p>
          {preview.skippedLegs.length > 0 && (
            <Notice>
              Một số ngày sau giữ nguyên lịch cũ:{" "}
              {preview.skippedLegs
                .map((s) => `${dateLabel(s.day)} (${s.reason})`)
                .join("; ")}
            </Notice>
          )}
          <div className="ap-drawer-actions">
            <button
              type="button"
              className="full"
              disabled={busy}
              onClick={() => void saveReschedule()}
            >
              {busy ? "Đang lưu lịch mới…" : "Xác nhận lưu lịch mới"}
            </button>
          </div>
        </div>
      )}
    </Drawer>
  );
}
