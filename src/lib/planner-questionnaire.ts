import { z } from "zod";
import { addDays, normalizePlannerText, today } from "./domain";
import type { Profile } from "./types";
import { plannerMealBudgets, plannerTimeLimits } from "./planner-options";
import { isOrderingSlotOpen, isOrderingWeekOpen, orderingWeeks, UNPUBLISHED_WEEK_MESSAGE } from "./ordering-week";

export const plannerSteps = [
  {
    id: "personal",
    group: "Thông tin cá nhân",
    title: "Bạn vui lòng cung cấp thông tin cơ bản về bản thân nhé!",
    help: "Thu thập dữ liệu cơ bản để ước tính nhu cầu dinh dưỡng.",
  },
  {
    id: "goal",
    group: "Mục tiêu dinh dưỡng",
    title: "Bạn mong muốn đạt được mục tiêu dinh dưỡng nào?",
    help: "Xác định định hướng xây dựng thực đơn phù hợp.",
  },
  {
    id: "activity",
    group: "Mức độ vận động",
    title: "Bạn thường vận động ở mức độ nào trong ngày?",
    help: "Ước tính nhu cầu năng lượng hằng ngày.",
  },
  {
    id: "diet",
    group: "Chế độ ăn",
    title: "Bạn hiện đang áp dụng chế độ ăn uống nào?",
    help: "Lọc và đề xuất công thức phù hợp với chế độ ăn.",
  },
  {
    id: "allergies",
    group: "Dị ứng thực phẩm",
    title: "Bạn có bị dị ứng hoặc không dung nạp với thực phẩm nào không?",
    help: "Loại bỏ các nguyên liệu có nguy cơ gây dị ứng hoặc không dung nạp.",
  },
  {
    id: "dislikes",
    group: "Sở thích ăn uống",
    title:
      "Có nguyên liệu nào bạn không thích hoặc muốn loại khỏi thực đơn không?",
    help: "Cá nhân hóa thực đơn theo sở thích và hạn chế việc phải thay đổi món.",
  },
  {
    id: "meals",
    group: "Thói quen ăn uống",
    title: "Bạn muốn thiết kế thực đơn cho bao nhiêu bữa mỗi ngày?",
    help: "Phân bổ món ăn theo nhu cầu và thói quen ăn uống.",
  },
  {
    id: "time",
    group: "Thời gian chuẩn bị",
    title: "Bạn thường dành bao nhiêu thời gian để chuẩn bị một bữa ăn?",
    help: "Ưu tiên các công thức phù hợp với quỹ thời gian của bạn.",
  },
  {
    id: "budget",
    group: "Ngân sách",
    title: "Ngân sách dự kiến cho việc ăn uống của bạn là bao nhiêu?",
    help: "Đề xuất món ăn và nguyên liệu phù hợp với khả năng chi trả.",
  },
  {
    id: "skill",
    group: "Khả năng nấu nướng",
    title: "Bạn tự đánh giá khả năng nấu nướng của mình ở mức nào?",
    help: "Điều chỉnh độ phức tạp của công thức và mức độ chi tiết của hướng dẫn chế biến.",
  },
] as const;

export const weeklyPlannerSteps = plannerSteps.filter((step) => step.id !== "skill").map((step) => {
  switch (step.id) {
    case "diet":
      return {
        ...step,
        group: "Phong cách thực đơn",
        title: "Bạn muốn chọn gói hay gợi ý món lẻ?",
        help: "Chọn gói làm nền hoặc để À Point gợi ý từng bữa từ thực đơn của tuần.",
      };
    case "meals":
      return {
        ...step,
        group: "Lịch ăn",
        title: "Bạn muốn ăn những ngày và bữa nào?",
        help: "Chọn bữa trưa, bữa tối hoặc cả hai cho các ngày bạn muốn đặt.",
      };
    case "budget":
      return {
        ...step,
        title: "Bạn muốn chi tối đa bao nhiêu cho mỗi bữa?",
        help: "Chọn ngân sách cho một phần mỗi bữa. Bạn có thể đổi số phần khi kiểm tra đơn.",
      };
    case "time":
      return { ...step, title: "Bạn muốn chuẩn bị và nấu trong bao lâu?", help: "Tổng thời gian chuẩn bị và nấu phải nằm trong giới hạn bạn chọn." };
    default:
      return step;
  }
});

export type PlannerPackChoice = {
  id: string;
  name: string;
  description: string;
  weekStart: string;
  image?: string;
};

export function packPlannerSlots(pack: PlannerPackChoice, firstDay: string, now = Date.now()) {
  return Array.from({ length: 7 }, (_, index) =>
    addDays(pack.weekStart, index),
  ).filter((day) => day >= firstDay).flatMap((day) =>
    (["LUNCH", "DINNER"] as const)
      .filter((meal) => isOrderingSlotOpen(day, meal, now))
      .map((meal) => `${day}-${meal}`),
  );
}

export const mealNames = {
  BREAKFAST: "Bữa sáng",
  LUNCH: "Bữa trưa",
  DINNER: "Bữa tối",
  SNACK: "Bữa phụ",
} as const;
export const allergyNames = {
  DAIRY: "Sữa",
  SEAFOOD: "Hải sản",
  EGG: "Trứng",
  NUTS: "Các loại hạt",
  GLUTEN: "Gluten",
  SOY: "Đậu nành",
  OTHER: "Khác",
  NONE: "Không có",
} as const;
export const timeLimits = {
  UNDER15: 14,
  FROM15: 30,
  FROM30: 45,
  OVER45: 120,
  ...plannerTimeLimits,
} as const;

const optionalText = z.string().max(240).optional();
export const plannerAnswersSchema = z.object({
  menuWeek: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  individualMeals: z.boolean().optional(),
  weeklyPackId: z.string().min(1).max(200).optional(),
  selectedSlots: z
    .array(z.string().regex(/^\d{4}-\d{2}-\d{2}-(LUNCH|DINNER)$/))
    .max(14)
    .optional(),
  servings: z.enum(["1", "2"]).optional(),
  sex: z.enum(["male", "female", "other"]).optional(),
  age: optionalText,
  height: optionalText,
  weight: optionalText,
  goal: z.enum(["BALANCED", "MAINTAIN", "GAIN", "LOSE", "HEALTH"]).optional(),
  activity: z.enum(["1.2", "1.375", "1.55", "1.725"]).optional(),
  diet: z
    .enum([
      "TRADITIONAL",
      "VEGETARIAN",
      "VEGAN",
      "KETO",
      "PALEO",
      "MEDITERRANEAN",
      "OTHER",
    ])
    .optional(),
  otherDiet: z.string().max(80).default(""),
  allergies: z
    .array(
      z.enum([
        "DAIRY",
        "SEAFOOD",
        "EGG",
        "NUTS",
        "GLUTEN",
        "SOY",
        "OTHER",
        "NONE",
      ]),
    )
    .max(8)
    .default([]),
  otherAllergies: z.string().max(200).default(""),
  dislikes: z.array(z.string().max(60)).max(8).default([]),
  mealsPerDay: z.enum(["2", "3", "4", "5"]).optional(),
  meals: z
    .array(z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]))
    .max(4)
    .default([]),
  time: z.enum(["UNDER30", "UNDER45", "UNDER60", "UNDER15", "FROM15", "FROM30", "OVER45"]).optional(),
  budgetUnit: z.enum(["MEAL", "DAY", "WEEK"]).default("WEEK"),
  amount: z.string().max(12).regex(/^\d*$/).default(""),
  skill: z.enum(["BEGINNER", "BASIC", "CONFIDENT"]).optional(),
  saveProfile: z.boolean().default(false),
});

export type PlannerAnswers = z.infer<typeof plannerAnswersSchema>;
export type MealChoice = keyof typeof mealNames;
export const lastPlannerStep = weeklyPlannerSteps.length - 1;

export function suggestedMeals(
  count: NonNullable<PlannerAnswers["mealsPerDay"]>,
): MealChoice[] {
  if (count === "2") return ["LUNCH", "DINNER"];
  if (count === "3") return ["BREAKFAST", "LUNCH", "DINNER"];
  return ["BREAKFAST", "LUNCH", "DINNER", "SNACK"];
}

export const mealKitChoices = (answers: PlannerAnswers) =>
  answers.meals.filter((meal) => meal === "LUNCH" || meal === "DINNER");

export function plannerDays(days: string[], previousSlots?: Profile["slots"]) {
  const firstDay = today();
  const upcoming = days.filter(
    (day) => day >= firstDay && day <= addDays(firstDay, 28),
  );
  const previous = [
    ...new Set(previousSlots?.map(({ day }) => day) ?? []),
  ].filter((day) => day >= firstDay && day <= addDays(firstDay, 28));
  const source = [...new Set(previous.length ? previous : upcoming)].sort();
  return source.length
    ? source.filter((day) => day <= addDays(source[0], 6))
    : Array.from({ length: 7 }, (_, index) => addDays(firstDay, index + 1));
}

export function budgetForPlan(answers: PlannerAnswers, days: number) {
  if (answers.budgetUnit === "MEAL")
    return Number(answers.amount) * (answers.weeklyPackId || answers.individualMeals
      ? weeklyPlannerSlots(answers).length
      : days * mealKitChoices(answers).length);
  return Number(answers.amount) * (answers.budgetUnit === "DAY" ? days : 1);
}

export function normalizeWeeklyPlannerAnswers(answers: PlannerAnswers): PlannerAnswers {
  return {
    ...answers,
    servings: undefined,
    time: answers.time && answers.time in plannerTimeLimits ? answers.time : undefined,
    budgetUnit: "MEAL",
    amount: answers.budgetUnit === "MEAL" && plannerMealBudgets.some((budget) => budget === Number(answers.amount)) ? answers.amount : "",
  };
}

export function weeklyPlannerValidation(
  index: number,
  answers: PlannerAnswers,
  packs: PlannerPackChoice[],
  firstDay: string,
  now = Date.now(),
  menuSlots: string[] = [],
) {
  const pack = packs.find((option) => option.id === answers.weeklyPackId);
  const available = plannerOrderingSlots(answers, pack, firstDay, menuSlots, now);
  const selected = weeklyPlannerSlots(answers);
  const id = weeklyPlannerSteps[index].id;
  switch (id) {
    case "diet":
      return available.length ? "" : "Chọn một gói hoặc món lẻ đang có lịch phục vụ.";
    case "meals":
      if (!selected.length || selected.some(({ day, meal }) => !available.includes(`${day}-${meal}`)))
        return available.length ? "Chọn ít nhất một bữa còn phục vụ." : UNPUBLISHED_WEEK_MESSAGE;
      return "";
    case "time":
      return answers.time && answers.time in plannerTimeLimits ? "" : "Chọn dưới 30, 45 hoặc 60 phút.";
    case "budget":
      return answers.budgetUnit === "MEAL" && plannerMealBudgets.some((budget) => budget === Number(answers.amount))
        ? "" : "Chọn một mức ngân sách cho mỗi bữa.";
    default:
      return plannerValidation(
        plannerSteps.findIndex((step) => step.id === id),
        answers,
        new Set(selected.map((slot) => slot.day)).size,
      );
  }
}

export function plannerOrderingSlots(
  answers: PlannerAnswers,
  pack: PlannerPackChoice | undefined,
  firstDay: string,
  menuSlots: string[],
  now = Date.now(),
) {
  const requested = answers.menuWeek ?? pack?.weekStart;
  const week = requested && isOrderingWeekOpen(requested, now)
    ? requested : orderingWeeks(now).defaultWeek;
  if (pack) return pack.weekStart === week ? packPlannerSlots(pack, firstDay, now) : [];
  if (!answers.individualMeals) return [];
  return menuSlots.filter((key) => {
    const day = key.slice(0, 10);
    const meal = key.endsWith("-LUNCH") ? "LUNCH" : "DINNER";
    return day >= firstDay && day >= week && day <= addDays(week, 6) && isOrderingSlotOpen(day, meal, now);
  });
}

export function weeklyPlannerSlots(answers: PlannerAnswers): Profile["slots"] {
  return [...new Set(answers.selectedSlots ?? [])]
    .sort(
      (a, b) =>
        a.slice(0, 10).localeCompare(b.slice(0, 10)) ||
        Number(a.endsWith("-DINNER")) - Number(b.endsWith("-DINNER")),
    )
    .map((slot) => ({
      day: slot.slice(0, 10),
      meal: slot.endsWith("-LUNCH") ? "LUNCH" : "DINNER",
    }));
}

export function restoreWeeklySchedule(
  answers: PlannerAnswers,
  packs: PlannerPackChoice[],
  firstDay: string,
  now = Date.now(),
  menuSlots: string[] = [],
): PlannerAnswers {
  const pack = packs.find((option) => option.id === answers.weeklyPackId);
  const available = new Set(plannerOrderingSlots(answers, pack, firstDay, menuSlots, now));
  return {
    ...normalizeWeeklyPlannerAnswers(answers),
    weeklyPackId: available.size && pack ? pack.id : undefined,
    selectedSlots: answers.selectedSlots?.filter((slot) => available.has(slot)),
  };
}

function allergyTerms(value: string) {
  return value
    .split(/[,;\n]/)
    .map((word) => word.trim())
    .filter(Boolean);
}

function fitsRange(
  value: string | undefined,
  min: number,
  max: number,
  integer = false,
) {
  const amount = Number(value);
  return (
    amount >= min && amount <= max && (!integer || Number.isInteger(amount))
  );
}

export function plannerValidation(
  index: number,
  answers: PlannerAnswers,
  dayCount: number,
) {
  switch (plannerSteps[index].id) {
    case "personal":
      if (!answers.sex) return "Chọn giới tính để tiếp tục.";
      if (!fitsRange(answers.age, 18, 80, true))
        return "Nhập tuổi từ 18 đến 80.";
      if (!fitsRange(answers.height, 120, 220))
        return "Nhập chiều cao từ 120 đến 220 cm.";
      if (!fitsRange(answers.weight, 35, 200))
        return "Nhập cân nặng từ 35 đến 200 kg.";
      return "";
    case "goal":
      return answers.goal ? "" : "Chọn một mục tiêu dinh dưỡng.";
    case "activity":
      return answers.activity ? "" : "Chọn một mức độ vận động.";
    case "diet":
      if (!answers.diet) return "Chọn một chế độ ăn.";
      if (answers.diet === "OTHER" && !answers.otherDiet.trim())
        return "Nhập tên chế độ ăn của bạn.";
      return "";
    case "allergies": {
      if (!answers.allergies.length)
        return "Chọn mục phù hợp hoặc chọn Không có.";
      if (answers.allergies.includes("NONE") && answers.allergies.length > 1)
        return "Chỉ chọn Không có khi không có dị ứng.";
      if (!answers.allergies.includes("OTHER")) return "";
      const foods = allergyTerms(answers.otherAllergies);
      return foods.length > 0 &&
        foods.length <= 6 &&
        foods.every((name) => name.length <= 40 && normalizePlannerText(name))
        ? ""
        : "Nhập từ 1 đến 6 tên thực phẩm, mỗi tên tối đa 40 ký tự, cách nhau bằng dấu phẩy.";
    }
    case "dislikes":
      return "";
    case "meals":
      if (!answers.mealsPerDay) return "Chọn số bữa mỗi ngày.";
      if (!answers.meals.length) return "Chọn ít nhất một loại bữa.";
      if (answers.meals.length > Number(answers.mealsPerDay))
        return "Số loại bữa đã chọn đang vượt quá số bữa mỗi ngày.";
      if (!mealKitChoices(answers).length)
        return "Chọn thêm Bữa trưa hoặc Bữa tối để tạo thực đơn Meal Kit.";
      return "";
    case "time":
      return answers.time ? "" : "Chọn khoảng thời gian chuẩn bị.";
    case "budget": {
      const total = budgetForPlan(answers, dayCount);
      if (Number.isSafeInteger(total) && total >= 50000 && total <= 3000000)
        return "";
      return "Nhập ngân sách tương ứng từ 50.000 đến 3.000.000 ₫ cho cả lịch đã chọn.";
    }
    case "skill":
      return answers.skill ? "" : "Chọn khả năng nấu nướng của bạn.";
  }
}

const customDiets: Record<string, NonNullable<Profile["diet"]>> = {
  "an chay": "VEGETARIAN",
  "thuan chay": "VEGAN",
  keto: "KETO",
  paleo: "PALEO",
  "dia trung hai": "MEDITERRANEAN",
  pescatarian: "PESCATARIAN",
  "an ca khong thit": "PESCATARIAN",
};

export function plannerProfile(
  answers: PlannerAnswers,
  days: string[],
  initial?: Profile,
): Profile {
  const customDiet =
    answers.diet === "OTHER" ? normalizePlannerText(answers.otherDiet) : "";
  const avoid = [
    ...answers.allergies
      .filter((value) => value !== "NONE" && value !== "OTHER")
      .map((value) => allergyNames[value]),
    ...(answers.allergies.includes("OTHER")
      ? allergyTerms(answers.otherAllergies)
      : []),
    ...(/^(khong sua|dairy free)$/.test(customDiet) ? ["Sữa"] : []),
    ...(/^(khong gluten|gluten free)$/.test(customDiet) ? ["Gluten"] : []),
  ];
  const { otherDiet, otherAllergies, saveProfile, ...fields } = answers;
  return {
    ...(answers.weeklyPackId ? { weeklyPackId: answers.weeklyPackId } : {}),
    age: Number(answers.age),
    sex: answers.sex!,
    height: Number(answers.height),
    weight: Number(answers.weight),
    goal: answers.goal === "GAIN" ? "gain" : answers.goal === "LOSE" ? "lose" : "healthy",
    activity: Number(answers.activity),
    diet: answers.weeklyPackId
      ? "TRADITIONAL"
      : answers.diet === "OTHER"
        ? (customDiets[customDiet] ?? "TRADITIONAL")
        : answers.diet,
    cookingSkill: answers.weeklyPackId ? undefined : answers.skill,
    minutes: timeLimits[answers.time!],
    budget: budgetForPlan(answers, days.length),
    ...(answers.budgetUnit === "DAY" ? { dailyBudget: Number(answers.amount) } : {}),
    ...(answers.budgetUnit === "MEAL" ? { mealBudget: Number(answers.amount) } : {}),
    likes: [],
    dislikes: answers.dislikes,
    avoid: [...new Set(avoid)],
    servings: answers.weeklyPackId || answers.individualMeals ? 1 : (initial?.servings ?? 1),
    save: saveProfile,
    slots: answers.weeklyPackId || answers.individualMeals
      ? weeklyPlannerSlots(answers)
      : days.flatMap((day) =>
          mealKitChoices(answers).map((meal) => ({ day, meal })),
        ),
    survey: {
      version: 1,
      units: "METRIC",
      resumeStep: "stitch-10",
      answers: {
        ...Object.fromEntries(
          Object.entries(fields).filter(([, value]) => value !== undefined),
        ),
        ...(answers.diet === "OTHER" ? { otherDiet: otherDiet.trim() } : {}),
        ...(answers.allergies.includes("OTHER")
          ? { otherAllergies: allergyTerms(otherAllergies) }
          : {}),
        flow: "stitch-10",
      },
    },
  };
}

export function restorePlannerAnswers(profile?: Profile): PlannerAnswers {
  if (!profile) return plannerAnswersSchema.parse({});
  const old = profile.survey?.answers ?? {};
  if (old.flow === "stitch-10") {
    const restored = plannerAnswersSchema.safeParse({
      ...old,
      ...(profile.weeklyPackId ? { weeklyPackId: profile.weeklyPackId } : {}),
      saveProfile: profile.save,
      otherAllergies: Array.isArray(old.otherAllergies)
        ? old.otherAllergies.join(", ")
        : old.otherAllergies,
    });
    if (restored.success) return restored.data;
  }
  const splits = [...new Set(profile.slots.map((slot) => slot.meal))];
  const oldCount = String(old.mealsPerDay ?? "2");
  const count = /^[2345]$/.test(oldCount)
    ? (oldCount as "2" | "3" | "4" | "5")
    : "2";
  const choices = Object.keys(allergyNames);
  const allergies = Array.isArray(old.avoid)
    ? old.avoid.filter(
        (value): value is keyof typeof allergyNames =>
          choices.includes(value) && value !== "NONE" && value !== "OTHER",
      )
    : [];
  const remaining = profile.avoid.filter(
    (item) => !allergies.some((value) => allergyNames[value] === item),
  );
  return plannerAnswersSchema.parse({
    sex: profile.sex,
    age: String(profile.age),
    height: String(profile.height),
    weight: String(profile.weight),
    goal: profile.goal === "gain" ? "GAIN" : profile.goal === "lose" ? "LOSE" : "BALANCED",
    activity: String(Math.min(profile.activity, 1.725)),
    diet:
      profile.diet === "PESCATARIAN"
        ? "OTHER"
        : (profile.diet ?? "TRADITIONAL"),
    otherDiet: profile.diet === "PESCATARIAN" ? "Ăn cá, không thịt" : "",
    allergies: remaining.length
      ? [...allergies, "OTHER"]
      : allergies.length
        ? allergies
        : ["NONE"],
    otherAllergies: remaining.join(", ").slice(0, 200),
    dislikes: profile.dislikes,
    mealsPerDay: count,
    meals: splits.length ? splits : suggestedMeals(count),
    time:
      profile.minutes < 15
        ? "UNDER15"
        : profile.minutes <= 30
          ? "FROM15"
          : profile.minutes <= 45
            ? "FROM30"
            : "OVER45",
    budgetUnit: profile.mealBudget !== undefined ? "MEAL" : profile.dailyBudget === undefined ? "WEEK" : "DAY",
    amount: String(profile.mealBudget ?? profile.dailyBudget ?? profile.budget),
    skill: profile.cookingSkill ?? "CONFIDENT",
  });
}
