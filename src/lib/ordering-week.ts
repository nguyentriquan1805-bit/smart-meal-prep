import { hasOpenWindowForMeal, vietnamNowParts, weeklyPackDayIsBookable } from "./delivery-config";
import { addDays, weekStart } from "./domain";

export const UNPUBLISHED_WEEK_MESSAGE =
  "Chưa có thực đơn cho tuần này. À Point đang chuẩn bị menu mới — bạn quay lại vào Thứ 7 hoặc để lại email bên dưới để nhận thông báo ngay khi mở menu nhé!";
export const CLOSED_ORDER_WEEK_MESSAGE =
  "Tuần này đã hết thời gian đặt hàng. Hãy chọn món hoặc gói của tuần còn mở.";
export const MIXED_ORDER_WEEKS_MESSAGE =
  "Mỗi đơn chỉ áp dụng cho một tuần. Hãy chọn tuần cần thanh toán trong giỏ hàng.";

export function orderingWeeks(now = Date.now()) {
  const { day, time } = vietnamNowParts(now);
  const current = weekStart(day);
  const next = addDays(current, 7);
  const sunday = day === addDays(current, 6);
  const currentOpen = !sunday || time < "18:00";
  const nextOpen = day >= addDays(current, 5);
  return {
    current,
    next,
    currentOpen,
    nextOpen,
    defaultWeek: currentOpen ? current : next,
  };
}

export function isOrderingWeekOpen(week: string, now = Date.now()) {
  const { current, currentOpen, next, nextOpen } = orderingWeeks(now);
  return (current === week && currentOpen) || (next === week && nextOpen);
}

export function isOrderingSlotOpen(day: string, meal: "LUNCH" | "DINNER", now = Date.now()) {
  return isOrderingWeekOpen(weekStart(day), now) && hasOpenWindowForMeal(day, meal, now);
}

export function isOrderingPackDayOpen(day: string, now = Date.now()) {
  return isOrderingWeekOpen(weekStart(day), now) && weeklyPackDayIsBookable(day, now);
}
