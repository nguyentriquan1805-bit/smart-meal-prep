import { resolveWindow } from "./delivery-config";
import { addDays, currency, dateLabel, today } from "./domain";
import { mealAllergenSources } from "./recipe-components";
import type { Meal } from "./types";

export type PromoRule = {
  code: string;
  label: string;
  description: string;
  minSubtotal: number;
  kind: "PERCENT_FOOD" | "FIXED_FOOD" | "SHIPPING";
  value: number;
  maxDiscount?: number;
};

export const DEMO_PROMO_CODES: readonly PromoRule[] = [
  {
    code: "GIAM20K",
    label: "Giảm 20.000 ₫",
    description: "Áp dụng cho đơn từ 80.000 ₫",
    minSubtotal: 80000,
    kind: "FIXED_FOOD",
    value: 20000,
  },
  {
    code: "FREESHIP",
    label: "Miễn phí giao hàng",
    description: "Giảm tối đa 50.000 ₫ phí giao hàng",
    minSubtotal: 0,
    kind: "SHIPPING",
    value: 50000,
  },
  {
    code: "APOINT10",
    label: "Giảm 10% tiền món",
    description: "Áp dụng cho đơn từ 150.000 ₫ (tối đa 50.000 ₫)",
    minSubtotal: 150000,
    kind: "PERCENT_FOOD",
    value: 10,
    maxDiscount: 50000,
  },
  {
    code: "BEPNHA25",
    label: "Giảm 25.000 ₫",
    description: "Ưu đãi bữa nhà cho đơn từ 200.000 ₫",
    minSubtotal: 200000,
    kind: "FIXED_FOOD",
    value: 25000,
  },
  {
    code: "FREESHIP15",
    label: "Miễn 1 lượt giao (15.000 ₫)",
    description: "Hỗ trợ phí giao 15.000 ₫ cho đơn từ 120.000 ₫",
    minSubtotal: 120000,
    kind: "SHIPPING",
    value: 15000,
  },
] as const;

export type BundleTierStatus = {
  totalMealUnits: number;
  individualDishUnits: number;
  tier: "RETAIL" | "PACK_3" | "PACK_5";
  progressPercent: number;
  nextMilestone: 3 | 5 | null;
  mealsNeededForNext: number;
  discountRate: number;
  bundleDiscount: number;
  label: string;
  message: string;
};

/**
 * Tính trạng thái gói tuần dựa trên tổng số bữa trong giỏ (món lẻ + gói tuần).
 * Chiết khấu gói tự động (5% cho >= 3 bữa, 10% cho >= 5 bữa) áp dụng trên phần tiền món lẻ
 * để không giảm chồng lên giá gói tuần vốn đã ưu đãi sẵn.
 */
export function evaluateBundleProgress(
  individualFoodSubtotal: number,
  individualMealUnits: number,
  weeklyPackMealUnits: number,
): BundleTierStatus {
  const totalMealUnits = individualMealUnits + weeklyPackMealUnits;
  if (totalMealUnits >= 5) {
    const rate = 0.1;
    const discount = Math.round(individualFoodSubtotal * rate);
    return {
      totalMealUnits,
      individualDishUnits: individualMealUnits,
      tier: "PACK_5",
      progressPercent: 100,
      nextMilestone: null,
      mealsNeededForNext: 0,
      discountRate: rate,
      bundleDiscount: discount,
      label: "Ưu đãi gói 5+ bữa (-10% món lẻ)",
      message: `Đã chọn ${totalMealUnits}/5 bữa — Đạt mốc gói 5 bữa${discount > 0 ? ` (tự động giảm ${currency(discount)} tiền món lẻ)` : ""}.`,
    };
  }
  if (totalMealUnits >= 3) {
    const rate = 0.05;
    const discount = Math.round(individualFoodSubtotal * rate);
    const needed = 5 - totalMealUnits;
    return {
      totalMealUnits,
      individualDishUnits: individualMealUnits,
      tier: "PACK_3",
      progressPercent: Math.round((totalMealUnits / 5) * 100),
      nextMilestone: 5,
      mealsNeededForNext: needed,
      discountRate: rate,
      bundleDiscount: discount,
      label: "Ưu đãi gói 3 bữa (-5% món lẻ)",
      message: `Đã chọn ${totalMealUnits}/3 bữa — Đủ điều kiện gói 3 bữa${discount > 0 ? ` (giảm ${currency(discount)} món lẻ)` : ""}, thêm ${needed} bữa để nâng lên gói 5 bữa (-10%).`,
    };
  }
  const needed = Math.max(0, 3 - totalMealUnits);
  return {
    totalMealUnits,
    individualDishUnits: individualMealUnits,
    tier: "RETAIL",
    progressPercent: Math.round((totalMealUnits / 5) * 100),
    nextMilestone: 3,
    mealsNeededForNext: needed,
    discountRate: 0,
    bundleDiscount: 0,
    label: "Giá mua lẻ",
    message:
      totalMealUnits === 0
        ? "Chọn ít nhất 3 bữa để mở khóa ưu đãi gói 3 bữa (-5%) hoặc 5 bữa (-10%)."
        : `Đang tính theo giá mua lẻ (${totalMealUnits}/3 bữa) — thêm ${needed} bữa nữa để đạt gói 3 bữa (-5% món lẻ).`,
  };
}

export type PromoEvaluation = {
  valid: boolean;
  code: string;
  discount: number;
  label: string;
  error?: string;
};

export function evaluatePromoCode(
  rawCode: string | undefined | null,
  foodSubtotalAfterBundle: number,
  estimatedShipping = 15000,
): PromoEvaluation {
  const code = (rawCode ?? "").trim().toUpperCase();
  if (!code) {
    return { valid: false, code: "", discount: 0, label: "" };
  }
  const rule = DEMO_PROMO_CODES.find((r) => r.code === code);
  if (!rule) {
    return {
      valid: false,
      code,
      discount: 0,
      label: "",
      error: `Mã "${code}" chưa hợp lệ. Thử mã mẫu: APOINT10, BEPNHA25 hoặc FREESHIP15.`,
    };
  }
  if (foodSubtotalAfterBundle < rule.minSubtotal) {
    return {
      valid: false,
      code,
      discount: 0,
      label: rule.label,
      error: `Mã ${rule.code} áp dụng cho đơn từ ${currency(rule.minSubtotal)} (còn thiếu ${currency(rule.minSubtotal - foodSubtotalAfterBundle)}).`,
    };
  }
  let discount = 0;
  if (rule.kind === "PERCENT_FOOD") {
    discount = Math.round((foodSubtotalAfterBundle * rule.value) / 100);
    if (rule.maxDiscount) discount = Math.min(discount, rule.maxDiscount);
  } else if (rule.kind === "FIXED_FOOD") {
    discount = Math.min(foodSubtotalAfterBundle, rule.value);
  } else if (rule.kind === "SHIPPING") {
    discount = Math.min(Math.max(15000, estimatedShipping), rule.value);
  }
  return {
    valid: true,
    code: rule.code,
    discount,
    label: `${rule.code} · ${rule.label}`,
  };
}

export function describeOrderCutoff(cookDay: string, meal: "LUNCH" | "DINNER"): string {
  const win = resolveWindow(undefined, meal === "LUNCH" ? "LUNCH" : "EVENING");
  const current = today();
  if (cookDay === current) {
    return `Đặt trước ${win.cutoffTime} hôm nay để bếp kịp sơ chế ${meal === "LUNCH" ? "bữa trưa" : "bữa tối"}.`;
  }
  if (cookDay === addDays(current, 1)) {
    return meal === "LUNCH"
      ? "Đặt trước 20:00 hôm nay (hoặc trước 09:00 sáng mai) để nhận hàng kịp bữa trưa mai."
      : `Đặt trước ${win.cutoffTime} ${dateLabel(cookDay)} để bếp kịp sơ chế tối mai.`;
  }
  return `Chốt đơn trước ${win.cutoffTime} ${dateLabel(cookDay)} (giờ Việt Nam).`;
}

export type CartDeliveryBatchItem = {
  id: string;
  name: string;
  cookDay: string;
  cookMeal: "LUNCH" | "DINNER";
  deliveryWindow?: string;
  servings: number;
  quantity: number;
  origin: string;
  hasFreshIngredients: boolean;
};

export type CartDeliveryBatch = {
  key: string;
  batchNumber: number;
  deliveryDay: string;
  shift: "LUNCH" | "EVENING";
  deliveryWindowLabel: string;
  cutoffNote: string;
  freshRuleNote: string;
  items: CartDeliveryBatchItem[];
};

/**
 * Gom các món trong giỏ thành từng đợt giao hàng dựa theo ngày & khung giờ muốn giao.
 */
export function buildCartDeliveryBatches(
  items: CartDeliveryBatchItem[],
): CartDeliveryBatch[] {
  const map = new Map<string, CartDeliveryBatchItem[]>();
  for (const item of items) {
    const win = resolveWindow(
      item.deliveryWindow,
      item.cookMeal === "LUNCH" ? "LUNCH" : "EVENING",
    );
    const key = `${item.cookDay}|${win.id}`;
    const list = map.get(key) ?? [];
    list.push(item);
    map.set(key, list);
  }
  const sortedKeys = [...map.keys()].sort((a, b) => a.localeCompare(b));

  return sortedKeys.map((key, idx) => {
    const [deliveryDay, winId] = key.split("|");
    const win = resolveWindow(winId);
    const shift = win.shift;
    const batchItems = map.get(key)!;
    const anyFresh = batchItems.some((i) => i.hasFreshIngredients);
    const cookDaysText = [...new Set(batchItems.map((i) => dateLabel(i.cookDay)))].join(", ");
    return {
      key,
      batchNumber: idx + 1,
      deliveryDay,
      shift,
      deliveryWindowLabel: `${win.label} (${shift === "LUNCH" ? "Ca trưa" : "Ca tối"})`,
      cutoffNote: describeOrderCutoff(deliveryDay, shift === "LUNCH" ? "LUNCH" : "DINNER"),
      freshRuleNote: anyFresh
        ? `Chứa nguyên liệu tươi hạn dùng 24h — giao đúng ngày nấu (${cookDaysText}) để đảm bảo độ tươi.`
        : `Phù hợp nấu trong ngày ${cookDaysText}.`,
      items: batchItems,
    };
  });
}

export function extractMealAllergens(meal: Pick<Meal, "parts" | "seasonings">): string[] {
  return mealAllergenSources(meal).map(({ label }) => label);
}
