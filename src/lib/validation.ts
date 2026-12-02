import { z } from "zod";
z.config(z.locales.vi());
import { today, addDays } from "./domain";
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
              z.string().max(80),
              z.number().finite().min(0).max(1000),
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
export const addressSchema = z.object({
  name: z.string().trim().min(2, "Nhập họ tên người nhận.").max(100),
  phone: z
    .string()
    .regex(/^0\d{9}$/, "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0."),
  address: z
    .string()
    .trim()
    .min(8, "Nhập số nhà và đường (ít nhất 8 ký tự).")
    .max(240),
  district: z.enum(["Quận 1", "Quận 3", "Bình Thạnh", "Phú Nhuận"]),
  note: z.string().max(300).default(""),
});
