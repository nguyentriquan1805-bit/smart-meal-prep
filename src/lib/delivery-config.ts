import type { DeliveryAddress, Meal } from "./types";

export const DEMO_CONFIG = {
  /** Mặc định luôn kiểm tra nguyên liệu thực nhập trong ngày cho thực đơn và Meal Planner (chỉ bỏ qua khi bật DEMO_BYPASS_ACTUAL_STOCK=true). */
  bypassActualStockForPurchase: process.env.DEMO_BYPASS_ACTUAL_STOCK === "true",
  /** Mặc định luôn giữ tồn kho khi xác nhận đơn và trừ kho thật khi bếp xuất sơ chế (chỉ bỏ qua khi bật DEMO_SKIP_STOCK_HOLD=true). */
  demoOrdersWithoutStockHold: process.env.DEMO_SKIP_STOCK_HOLD === "true",
  /** Mặc định bếp luôn đối chiếu và trừ tồn kho thật khi xử lý đơn (chỉ bỏ qua khi bật DEMO_KITCHEN_PROGRESS=true). */
  allowDemoKitchenProgressWithoutStock:
    process.env.DEMO_KITCHEN_PROGRESS === "true",
  /** Cho phép chọn ngày còn lại hoặc lịch nhận kế tiếp cho món đã công bố trên thực đơn tuần. */
  allowPastMenuItemsInDemo: process.env.DEMO_ALLOW_PAST_ITEMS !== "false",
} as const;

export const DELIVERY_TIMEZONE = "Asia/Ho_Chi_Minh";
export const DELIVERY_FEE_PER_LEG = 15000;

export const SUPPORTED_DISTRICTS = [
  "Quận 1",
  "Quận 3",
  "Bình Thạnh",
  "Phú Nhuận",
] as const;

export const OUT_OF_ZONE_DISTRICTS = [
  "TP. Thủ Đức",
  "Quận 4",
  "Quận 5",
  "Quận 7",
  "Quận 10",
  "Tân Bình",
  "Gò Vấp",
  "Khu vực khác",
] as const;

export const ALL_DISTRICT_CHOICES = [
  ...SUPPORTED_DISTRICTS,
  ...OUT_OF_ZONE_DISTRICTS,
] as const;

export const ADDRESS_PRESET_LABELS = ["Nhà", "Công ty", "Khác"] as const;

export type DeliveryWindowId =
  | "10:00-11:00"
  | "11:00-12:00"
  | "16:00-17:00"
  | "17:00-18:00";

export type DeliveryWindowSpec = {
  id: DeliveryWindowId;
  label: string;
  shift: "LUNCH" | "EVENING";
  startTime: string;
  endTime: string;
  cutoffTime: string;
  defaultCapacity: number;
};

/**
 * Cấu hình giờ giao mẫu và hạn chốt đổi lịch cho bản demo (múi giờ Asia/Ho_Chi_Minh).
 * Bữa trưa: 10:00–11:00 (chốt 09:00), 11:00–12:00 (chốt 10:00).
 * Bữa tối: 16:00–17:00 (chốt 15:00), 17:00–18:00 (chốt 16:00).
 */
export const DEMO_DELIVERY_WINDOWS: readonly DeliveryWindowSpec[] = [
  {
    id: "10:00-11:00",
    label: "10:00–11:00",
    shift: "LUNCH",
    startTime: "10:00",
    endTime: "11:00",
    cutoffTime: "09:00",
    defaultCapacity: 40,
  },
  {
    id: "11:00-12:00",
    label: "11:00–12:00",
    shift: "LUNCH",
    startTime: "11:00",
    endTime: "12:00",
    cutoffTime: "10:00",
    defaultCapacity: 40,
  },
  {
    id: "16:00-17:00",
    label: "16:00–17:00",
    shift: "EVENING",
    startTime: "16:00",
    endTime: "17:00",
    cutoffTime: "15:00",
    defaultCapacity: 40,
  },
  {
    id: "17:00-18:00",
    label: "17:00–18:00",
    shift: "EVENING",
    startTime: "17:00",
    endTime: "18:00",
    cutoffTime: "16:00",
    defaultCapacity: 40,
  },
] as const;

export const DEFAULT_LUNCH_WINDOW: DeliveryWindowId = "11:00-12:00";
export const DEFAULT_EVENING_WINDOW: DeliveryWindowId = "17:00-18:00";

export function isSupportedDistrict(district?: string | null): boolean {
  return !!district && (SUPPORTED_DISTRICTS as readonly string[]).includes(district.trim());
}

export function outOfZoneMessage(district?: string): string {
  const prefix = district?.trim()
    ? `Khu vực "${district.trim()}" hiện ngoài vùng giao hàng của À POINT.`
    : "Địa chỉ này hiện ngoài vùng giao hàng của À POINT.";
  return `${prefix} Hiện chỉ giao tại ${SUPPORTED_DISTRICTS.join(", ")} (TP.HCM). Giỏ hàng của bạn vẫn được giữ nguyên.`;
}

export function detectOutOfZoneMention(text: string, selectedDistrict: string): string | null {
  const lower = text.toLocaleLowerCase("vi");
  const patterns: [RegExp, string][] = [
    [/\b(tp\.?\s*thủ đức|thủ đức|quận 2|q\.?\s*2|quận 9|q\.?\s*9)\b/i, "TP. Thủ Đức"],
    [/\b(quận 4|q\.?\s*4)\b/i, "Quận 4"],
    [/\b(quận 5|q\.?\s*5)\b/i, "Quận 5"],
    [/\b(quận 6|q\.?\s*6)\b/i, "Quận 6"],
    [/\b(quận 7|q\.?\s*7)\b/i, "Quận 7"],
    [/\b(quận 8|q\.?\s*8)\b/i, "Quận 8"],
    [/\b(quận 10|q\.?\s*10)\b/i, "Quận 10"],
    [/\b(quận 11|q\.?\s*11)\b/i, "Quận 11"],
    [/\b(quận 12|q\.?\s*12)\b/i, "Quận 12"],
    [/\b(tân bình|tân phú|gò vấp|bình tân|bình chánh|nhà bè|hóc môn|củ chi|cần giờ)\b/i, "ngoài vùng"],
  ];
  for (const [re, name] of patterns) {
    if (re.test(lower) && name !== selectedDistrict) {
      return name;
    }
  }
  return null;
}

export function defaultWindowForShift(shift?: string): DeliveryWindowId {
  return shift === "LUNCH" ? DEFAULT_LUNCH_WINDOW : DEFAULT_EVENING_WINDOW;
}

export function defaultWindowForMeal(meal?: "LUNCH" | "DINNER"): DeliveryWindowId {
  return meal === "LUNCH" ? DEFAULT_LUNCH_WINDOW : DEFAULT_EVENING_WINDOW;
}

export function findWindowSpec(windowId?: string | null): DeliveryWindowSpec | undefined {
  return DEMO_DELIVERY_WINDOWS.find((w) => w.id === windowId);
}

export function resolveWindow(
  windowId?: string | null,
  fallbackShift?: string,
): DeliveryWindowSpec {
  return (
    findWindowSpec(windowId) ??
    findWindowSpec(defaultWindowForShift(fallbackShift))!
  );
}

export function shiftForWindow(
  windowId?: string | null,
  fallbackShift: "LUNCH" | "EVENING" = "EVENING",
): "LUNCH" | "EVENING" {
  return findWindowSpec(windowId)?.shift ?? fallbackShift;
}

export function allowedWindowsForMeal(meal: "LUNCH" | "DINNER"): DeliveryWindowSpec[] {
  return meal === "LUNCH"
    ? DEMO_DELIVERY_WINDOWS.filter((w) => w.shift === "LUNCH")
    : [...DEMO_DELIVERY_WINDOWS];
}

export function windowLabel(windowId?: string | null, fallbackShift?: string): string {
  const spec = resolveWindow(windowId, fallbackShift);
  return `${spec.label} · ${spec.shift === "LUNCH" ? "Ca trưa" : "Ca tối"}`;
}

export function defaultCutoffIso(day: string, windowId: DeliveryWindowId): string {
  const spec = resolveWindow(windowId);
  return `${day}T${spec.cutoffTime}:00+07:00`;
}

export function vietnamNowParts(nowMs = Date.now()): { day: string; time: string } {
  const d = new Date(nowMs);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: DELIVERY_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: DELIVERY_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(d);
  return { day, time };
}

export function isWindowExpired(
  day: string,
  windowId: DeliveryWindowId,
  cutoffOverrideIso?: string | null,
  nowMs = Date.now(),
): boolean {
  const cutoffIso = cutoffOverrideIso || defaultCutoffIso(day, windowId);
  const cutoffMs = Date.parse(cutoffIso);
  if (Number.isFinite(cutoffMs)) return nowMs >= cutoffMs;
  const { day: currentDay, time } = vietnamNowParts(nowMs);
  if (day < currentDay) return true;
  if (day > currentDay) return false;
  return time >= resolveWindow(windowId).cutoffTime;
}

export function hasOpenWindowForMeal(
  day: string,
  meal: "LUNCH" | "DINNER",
  nowMs = Date.now(),
): boolean {
  return allowedWindowsForMeal(meal).some(
    (w) => !isWindowExpired(day, w.id, undefined, nowMs),
  );
}

export function earliestBookableDayForMeal(
  requestedDay: string,
  meal: "LUNCH" | "DINNER",
  nowMs = Date.now(),
): string {
  const { day: currentDay } = vietnamNowParts(nowMs);
  let candidate = requestedDay >= currentDay ? requestedDay : currentDay;
  for (let i = 0; i < 7; i++) {
    if (hasOpenWindowForMeal(candidate, meal, nowMs)) return candidate;
    const d = new Date(`${candidate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    candidate = d.toISOString().slice(0, 10);
  }
  return candidate;
}

/**
 * Nếu khung giờ dự kiến đã qua hạn chốt đơn, tự động dời sang buổi/khung còn mở kế tiếp trong ngày
 * hoặc sang ngày kế tiếp (khi tất cả khung hợp lệ của ngày đó đều đã hết hạn).
 */
export function resolveBookableSlot(
  requestedDay: string,
  meal: "LUNCH" | "DINNER",
  preferredWindowId?: string | null,
  nowMs = Date.now(),
): {
  day: string;
  deliveryWindow: DeliveryWindowId;
  shift: "LUNCH" | "EVENING";
} {
  const { day: currentDay } = vietnamNowParts(nowMs);
  const allowed = allowedWindowsForMeal(meal);
  const defaultSpec = resolveWindow(defaultWindowForMeal(meal));
  const preferredSpec =
    (preferredWindowId
      ? allowed.find((w) => w.id === preferredWindowId)
      : undefined) ?? defaultSpec;

  const findOpenOnDay = (day: string): DeliveryWindowSpec | undefined => {
    if (day < currentDay) return undefined;
    if (!isWindowExpired(day, preferredSpec.id, undefined, nowMs)) {
      return preferredSpec;
    }
    const sameShiftOpen = allowed.find(
      (w) =>
        w.shift === preferredSpec.shift &&
        !isWindowExpired(day, w.id, undefined, nowMs),
    );
    if (sameShiftOpen) return sameShiftOpen;
    if (meal === "DINNER") {
      const eveningOpen =
        allowed.find(
          (w) =>
            w.id === defaultSpec.id &&
            !isWindowExpired(day, w.id, undefined, nowMs),
        ) ??
        allowed.find(
          (w) =>
            w.shift === "EVENING" &&
            !isWindowExpired(day, w.id, undefined, nowMs),
        );
      if (eveningOpen) return eveningOpen;
    }
    return undefined;
  };

  let candidate = requestedDay >= currentDay ? requestedDay : currentDay;
  for (let i = 0; i < 14; i++) {
    const open = findOpenOnDay(candidate);
    if (open) {
      return {
        day: candidate,
        deliveryWindow: open.id,
        shift: open.shift,
      };
    }
    const d = new Date(`${candidate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    candidate = d.toISOString().slice(0, 10);
  }
  return {
    day: candidate,
    deliveryWindow: preferredSpec.id,
    shift: preferredSpec.shift,
  };
}

/**
 * Nếu một thứ trong gói tuần (VD: Thứ 2 đầu tuần) đã qua so với ngày hiện tại,
 * giữ đúng thứ đó và dời sang tuần kế tiếp (+7 ngày) để khách vẫn đặt được trong demo.
 */
export function nextWeekdayOccurrence(
  day: string,
  nowMs = Date.now(),
): string {
  const { day: currentDay } = vietnamNowParts(nowMs);
  let candidate = day;
  let guard = 0;
  while (
    (candidate < currentDay || !hasOpenWindowForMeal(candidate, "LUNCH", nowMs)) &&
    guard < 4
  ) {
    const d = new Date(`${candidate}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 7);
    candidate = d.toISOString().slice(0, 10);
    guard += 1;
  }
  return candidate;
}

export function normalizeAddressPart(value?: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

export function addressFingerprint(addr?: Partial<DeliveryAddress> | null): string {
  if (!addr) return "default";
  const street = normalizeAddressPart(addr.street || addr.address);
  const district = normalizeAddressPart(addr.district);
  if (!street && !district) return "default";
  return [
    normalizeAddressPart(addr.label),
    normalizeAddressPart(addr.name),
    normalizeAddressPart(addr.phone),
    district,
    street,
    normalizeAddressPart(addr.apartment),
    normalizeAddressPart(addr.floor),
    normalizeAddressPart(addr.gate),
  ].join("|");
}

export function formatAddressLine(addr?: Partial<DeliveryAddress> | null): string {
  if (!addr) return "";
  const base = (addr.street || addr.address || "").trim();
  const apt = addr.apartment?.trim() ?? "";
  const flr = addr.floor?.trim() ?? "";
  const gt = addr.gate?.trim() ?? "";
  const extra = [
    apt ? (/^căn\b/i.test(apt) ? apt : `Căn ${apt}`) : "",
    flr ? (/^tầng\b/i.test(flr) ? flr : `Tầng ${flr}`) : "",
    gt ? (/^cổng\b/i.test(gt) ? gt : `Cổng ${gt}`) : "",
  ].filter(Boolean);
  return [base, ...extra, addr.district?.trim(), "TP.HCM"]
    .filter(Boolean)
    .join(", ");
}

export function sameDeliveryAddress(
  a?: Partial<DeliveryAddress> | null,
  b?: Partial<DeliveryAddress> | null,
): boolean {
  return addressFingerprint(a) === addressFingerprint(b);
}

export type GroupedDeliveryLeg = {
  key: string;
  day: string;
  deliveryWindow: DeliveryWindowId;
  shift: "LUNCH" | "EVENING";
  address: DeliveryAddress | undefined;
  addressKey: string;
  meals: Meal[];
  totalServings: number;
  isMergedLunchDinner: boolean;
};

export function groupDeliveryLegs(
  meals: Meal[],
  defaultAddress?: DeliveryAddress | null,
): GroupedDeliveryLeg[] {
  const map = new Map<string, GroupedDeliveryLeg>();
  for (const meal of meals) {
    const day = meal.deliveryDay || meal.day;
    const requestedSpec = findWindowSpec(meal.deliveryWindow);
    const spec =
      requestedSpec && requestedSpec.shift === meal.shift
        ? requestedSpec
        : resolveWindow(defaultWindowForShift(meal.shift), meal.shift);
    const addr = meal.deliveryAddress ?? defaultAddress ?? undefined;
    const addrKey = addr ? addressFingerprint(addr) : "default";
    const key = `${day}|${spec.id}|${addrKey}`;
    const existing = map.get(key);
    if (existing) {
      existing.meals.push(meal);
      existing.totalServings += meal.servings;
      existing.isMergedLunchDinner =
        existing.meals.some((m) => m.meal === "LUNCH") &&
        existing.meals.some((m) => m.meal === "DINNER");
    } else {
      map.set(key, {
        key,
        day,
        deliveryWindow: spec.id,
        shift: spec.shift,
        address: addr,
        addressKey: addrKey,
        meals: [meal],
        totalServings: meal.servings,
        isMergedLunchDinner: false,
      });
    }
  }
  return [...map.values()].sort((a, b) => {
    const byDay = a.day.localeCompare(b.day);
    if (byDay !== 0) return byDay;
    const timeA = resolveWindow(a.deliveryWindow, a.shift).startTime;
    const timeB = resolveWindow(b.deliveryWindow, b.shift).startTime;
    if (timeA !== timeB) return timeA.localeCompare(timeB);
    return a.addressKey.localeCompare(b.addressKey);
  });
}

export type SlotStateView = {
  day: string;
  deliveryWindow: DeliveryWindowId;
  label: string;
  shift: "LUNCH" | "EVENING";
  startTime: string;
  endTime: string;
  cutoffAt: string;
  capacity: number;
  booked: number;
  remaining: number;
  expired: boolean;
  full: boolean;
  available: boolean;
  reason: string;
};
