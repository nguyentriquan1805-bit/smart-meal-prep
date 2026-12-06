import { z } from "zod";
z.config(z.locales.vi());
import { today, addDays } from "./domain";
import { plannerMealBudgets } from "./planner-options";
import {
  SUPPORTED_DISTRICTS,
  detectOutOfZoneMention,
  isSupportedDistrict,
  outOfZoneMessage,
} from "./delivery-config";
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) => d >= today() && d <= addDays(today(), 28),
    "Chọn ngày từ hôm nay trong 28 ngày tới.",
  );
export const profileSchema = z
  .object({
    age: z.number().int().min(18).max(80),
    weeklyPackId: z.string().trim().min(1).max(200).optional(),
    sex: z.enum(["male", "female", "other"]),
    height: z.number().min(120).max(220),
    weight: z.number().min(35).max(200),
    activity: z.union([
      z.literal(1.2),
      z.literal(1.375),
      z.literal(1.55),
      z.literal(1.725),
      z.literal(1.9),
    ]),
    goal: z.enum(["healthy", "lose", "gain"]),
    servings: z.union([z.literal(1), z.literal(2)]),
    likes: z.array(z.string().max(60)).max(8),
    dislikes: z.array(z.string().max(60)).max(8),
    avoid: z.array(z.string().max(40)).max(14),
    minutes: z.number().int().min(5).max(120),
    budget: z.number().int().min(50000).max(3000000),
    dailyBudget: z.number().int().positive().max(3000000).optional(),
    mealBudget: z.number().refine((value) => plannerMealBudgets.some((budget) => budget === value), "Chọn mức 55, 65, 75, 85 hoặc 90 nghìn đồng mỗi bữa.").optional(),
    save: z.boolean(),
    diet: z
      .enum([
        "TRADITIONAL",
        "VEGETARIAN",
        "VEGAN",
        "PESCATARIAN",
        "KETO",
        "PALEO",
        "MEDITERRANEAN",
      ])
      .default("TRADITIONAL"),
    cookingSkill: z
      .enum(["BEGINNER", "BASIC", "CONFIDENT"])
      .default("CONFIDENT"),
    workSchedule: z.enum(["DAY", "NIGHT", "FLEXIBLE"]).default("DAY"),
    mealStyles: z
      .array(z.enum(["RICE", "NOODLES"]))
      .max(2)
      .default(["RICE", "NOODLES"]),
    targetWeight: z.number().min(35).max(200).optional(),
    cuisines: z.array(z.string().max(40)).max(16).optional(),
    dishTypes: z.array(z.string().max(40)).max(18).optional(),
    survey: z
      .object({
        version: z.literal(1),
        units: z.enum(["METRIC", "IMPERIAL"]),
        answers: z
          .record(
            z.string().max(40),
            z.union([
              z.string().max(200),
              z.number().finite().min(0).max(1000),
              z.boolean(),
              z.array(z.string().max(80)).max(18),
            ]),
          )
          .refine((v) => Object.keys(v).length <= 45, "Quá nhiều câu trả lời."),
        resumeStep: z.string().max(40).optional(),
      })
      .optional(),
    slots: z
      .array(z.object({ day: date, meal: z.enum(["LUNCH", "DINNER"]) }))
      .min(1)
      .max(14),
  })
  .superRefine((p, ctx) => {
    const days = new Set(p.slots.map((s) => s.day));
    if (p.mealBudget !== undefined && p.mealBudget * p.slots.length !== p.budget)
      ctx.addIssue({ code: "custom", path: ["mealBudget"], message: "Tổng ngân sách phải bằng ngân sách mỗi bữa nhân số bữa đã chọn." });
    if (p.dailyBudget !== undefined && p.dailyBudget * days.size !== p.budget)
      ctx.addIssue({
        code: "custom",
        path: ["dailyBudget"],
        message: "Ngân sách ngày phải khớp với tổng ngân sách cho các ngày đã chọn.",
      });
    const sorted = [...days].sort();
    if (
      sorted.length &&
      new Date(sorted.at(-1)!).getTime() - new Date(sorted[0]).getTime() >
        6 * 86400000
    )
      ctx.addIssue({
        code: "custom",
        path: ["slots"],
        message: "Các ngày cần nằm trong một khoảng 7 ngày.",
      });
    if (days.size < 1 || days.size > 7)
      ctx.addIssue({
        code: "custom",
        path: ["slots"],
        message: "Chọn từ 1 đến 7 ngày, mỗi ngày ít nhất một bữa.",
      });
    if (
      new Set(p.slots.map((s) => `${s.day}-${s.meal}`)).size !== p.slots.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["slots"],
        message: "Bữa ăn bị trùng.",
      });
  });
export const standardSchema = z.object({
  kitId: z.string().max(100),
  servings: z.union([z.literal(1), z.literal(2)]),
  startDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  selections: z.array(z.string().max(100)).min(1).max(14).optional(),
});
export const addressSchema = z
  .object({
    id: z.string().max(120).optional(),
    label: z.string().trim().min(1).max(40).default("Nhà"),
    name: z.string().trim().min(2, "Nhập họ tên người nhận.").max(100),
    phone: z
      .string()
      .trim()
      .regex(/^0\d{9}$/, "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0."),
    street: z.string().trim().max(240).optional(),
    address: z.string().trim().max(240).optional(),
    district: z.string().trim().min(1, "Chọn khu vực giao hàng."),
    apartment: z.string().trim().max(80).default(""),
    floor: z.string().trim().max(40).default(""),
    gate: z.string().trim().max(80).default(""),
    note: z.string().trim().max(300).default(""),
    preferred_window: z.string().trim().max(30).optional(),
    is_default: z.boolean().optional(),
    saveToBook: z.boolean().optional(),
  })
  .transform((val) => {
    const line = (val.street || val.address || "").trim();
    return {
      ...val,
      label: val.label.trim() || "Nhà",
      street: line,
      address: line,
    };
  })
  .superRefine((val, ctx) => {
    if (!val.address) {
      ctx.addIssue({
        code: "custom",
        path: ["address"],
        message: "Nhập số nhà và tên đường.",
      });
    }
    if (!isSupportedDistrict(val.district)) {
      ctx.addIssue({
        code: "custom",
        path: ["district"],
        message: outOfZoneMessage(val.district),
      });
    } else {
      const mentioned = detectOutOfZoneMention(val.address, val.district);
      if (mentioned) {
        ctx.addIssue({
          code: "custom",
          path: ["address"],
          message: `Địa chỉ có nhắc tới ${mentioned}. ${outOfZoneMessage(mentioned)}`,
        });
      }
    }
  });
export { SUPPORTED_DISTRICTS };
