export type DeliverySpeedId = "PRIORITY" | "STANDARD" | "SAVER";

export type DeliverySpeedOption = {
  id: DeliverySpeedId;
  name: string;
  eta: string;
  fee: number;
};

export const DELIVERY_SPEED_OPTIONS: readonly DeliverySpeedOption[] = [
  { id: "PRIORITY", name: "Ưu tiên", eta: "15–20 phút", fee: 25000 },
  { id: "STANDARD", name: "Tiêu chuẩn", eta: "25–35 phút", fee: 15000 },
  { id: "SAVER", name: "Tiết kiệm", eta: "40–50 phút", fee: 10000 },
] as const;

export function getDeliverySpeedOption(id?: DeliverySpeedId | null): DeliverySpeedOption {
  return (
    DELIVERY_SPEED_OPTIONS.find((item) => item.id === id) ??
    DELIVERY_SPEED_OPTIONS[1]
  );
}

export type PaymentGroupId =
  | "cod"
  | "vietqr"
  | "ewallet"
  | "card"
  | "atm";

export type EWalletProviderId = "momo" | "zalopay" | "vnpay" | "shopeepay";
export type DemoOutcomeMode = "SUCCESS" | "FAIL" | "TIMEOUT";

export type EWalletSpec = {
  id: EWalletProviderId;
  name: string;
  badge: string;
  accent: string;
};

export const EWALLET_PROVIDERS: readonly EWalletSpec[] = [
  { id: "momo", name: "MoMo", badge: "M", accent: "#a50064" },
  { id: "zalopay", name: "ZaloPay", badge: "ZP", accent: "#0068ff" },
  { id: "vnpay", name: "VNPay-QR", badge: "VN", accent: "#005baa" },
  { id: "shopeepay", name: "ShopeePay", badge: "SP", accent: "#ee4d2d" },
] as const;

export type NapasBankSpec = {
  id: string;
  shortName: string;
  name: string;
  accent: string;
};

export const NAPAS_BANKS: readonly NapasBankSpec[] = [
  { id: "VCB", shortName: "VCB", name: "Vietcombank", accent: "#007a3e" },
  { id: "TCB", shortName: "TCB", name: "Techcombank", accent: "#d3160c" },
  { id: "MB", shortName: "MB", name: "MB Bank", accent: "#141ed2" },
  { id: "BIDV", shortName: "BIDV", name: "BIDV", accent: "#006a5b" },
  { id: "ACB", shortName: "ACB", name: "ACB", accent: "#0055a5" },
  { id: "TPB", shortName: "TPB", name: "TPBank", accent: "#6d28d9" },
] as const;

export type InternationalCardDraft = {
  mode: "saved" | "new";
  savedLast4: string;
  savedBrand: "Visa" | "Mastercard" | "JCB";
  number: string;
  expiry: string;
  cvv: string;
};

export type PaymentSelection = {
  group: PaymentGroupId;
  ewalletId: EWalletProviderId;
  card: InternationalCardDraft;
  atmBankId: string;
  atmCardNumber: string;
};

export const DEFAULT_PAYMENT_SELECTION: PaymentSelection = {
  group: "cod",
  ewalletId: "momo",
  card: {
    mode: "saved",
    savedLast4: "4242",
    savedBrand: "Visa",
    number: "",
    expiry: "",
    cvv: "",
  },
  atmBankId: "VCB",
  atmCardNumber: "",
};

export function detectCardBrand(
  digitsInput: string,
): "Visa" | "Mastercard" | "JCB" | "Thẻ quốc tế" {
  const digits = digitsInput.replace(/\D/g, "");
  if (digits.startsWith("4")) return "Visa";
  if (/^(5[1-5]|222[1-9]|22[3-9]|2[3-6]|27[01]|2720)/.test(digits))
    return "Mastercard";
  if (/^35(2[89]|[3-8])/.test(digits)) return "JCB";
  return "Thẻ quốc tế";
}

export function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

export function formatCardExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function validateInternationalCard(card: InternationalCardDraft): {
  number?: string;
  expiry?: string;
  cvv?: string;
} {
  if (card.mode === "saved") return {};
  const errors: { number?: string; expiry?: string; cvv?: string } = {};
  const digits = card.number.replace(/\D/g, "");
  if (digits.length < 15 || digits.length > 16) {
    errors.number = "Số thẻ gồm 15–16 chữ số.";
  }
  const expMatch = /^(\d{2})\/(\d{2})$/.exec(card.expiry.trim());
  if (!expMatch) {
    errors.expiry = "Nhập đúng MM/YY.";
  } else {
    const mm = Number(expMatch[1]);
    if (mm < 1 || mm > 12) errors.expiry = "Tháng từ 01 đến 12.";
  }
  const cvvDigits = card.cvv.replace(/\D/g, "");
  if (cvvDigits.length < 3 || cvvDigits.length > 4) {
    errors.cvv = "CVV gồm 3–4 chữ số.";
  }
  return errors;
}

export function validateAtmCard(cardNumber: string): string | undefined {
  const digits = cardNumber.replace(/\D/g, "");
  if (digits.length < 16 || digits.length > 19) {
    return "Nhập số thẻ ATM từ 16–19 chữ số.";
  }
  return undefined;
}

export function paymentDisplaySummary(selection: PaymentSelection): {
  badge: string;
  label: string;
  detail?: string;
} {
  switch (selection.group) {
    case "cod":
      return { badge: "COD", label: "Tiền mặt (COD)" };
    case "vietqr":
      return { badge: "QR", label: "Chuyển khoản nhanh VietQR" };
    case "ewallet": {
      const w =
        EWALLET_PROVIDERS.find((item) => item.id === selection.ewalletId) ??
        EWALLET_PROVIDERS[0];
      return { badge: w.badge, label: `Ví ${w.name}` };
    }
    case "card": {
      if (selection.card.mode === "saved") {
        return {
          badge: selection.card.savedBrand.slice(0, 4).toUpperCase(),
          label: `${selection.card.savedBrand} •••• ${selection.card.savedLast4}`,
        };
      }
      const digits = selection.card.number.replace(/\D/g, "");
      const brand = detectCardBrand(digits);
      const last4 = digits.length >= 4 ? digits.slice(-4) : "";
      return {
        badge: "CARD",
        label: last4 ? `${brand} •••• ${last4}` : "Thẻ quốc tế mới",
      };
    }
    case "atm": {
      const bank =
        NAPAS_BANKS.find((b) => b.id === selection.atmBankId) ?? NAPAS_BANKS[0];
      const digits = selection.atmCardNumber.replace(/\D/g, "");
      return {
        badge: bank.shortName,
        label: `ATM ${bank.name}`,
        detail: digits.length >= 4 ? `•••• ${digits.slice(-4)}` : undefined,
      };
    }
  }
}

export function paymentCtaLabel(selection: PaymentSelection): string {
  switch (selection.group) {
    case "vietqr":
      return "Tạo mã VietQR";
    case "ewallet": {
      const w =
        EWALLET_PROVIDERS.find((item) => item.id === selection.ewalletId) ??
        EWALLET_PROVIDERS[0];
      return `Thanh toán qua ${w.name}`;
    }
    default:
      return "Đặt hàng";
  }
}

export function buildMockQrMatrix(seed: string, size = 21): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) ||
    (r < 7 && c >= size - 7) ||
    (r >= size - 7 && c < 7);

  const finderCell = (r: number, c: number) => {
    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  return Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => {
      if (isFinder(r, c)) return finderCell(r, c);
      if (r === 7 || c === 7) return false;
      hash = Math.imul(hash ^ (r * 31 + c * 17), 16777619);
      return (hash >>> 0) % 10 < 5;
    }),
  );
}
