import type { Profile } from "./types";
export function toggleQuizValue(current: string[], value: string) {
  if (value === "NONE") return current.includes(value) ? [] : [value];
  const clean = current.filter((x) => x !== "NONE");
  return clean.includes(value)
    ? clean.filter((x) => x !== value)
    : [...clean, value];
}
const allergyNames: Record<string, string[]> = {
  GLUTEN: ["Lúa mì", "Gluten"],
  EGG: ["Trứng"],
  NUTS: ["Các loại hạt", "Đậu phộng", "Hạt điều"],
  DAIRY: ["Sữa"],
  SEAFOOD: ["Giáp xác", "Hải sản"],
  FISH: ["Cá"],
  SOY: ["Đậu nành"],
  SESAME: ["Mè"],
};
export function applyQuizAnswer(
  p: Profile,
  id: string,
  value: string | number | string[],
): Profile {
  const n: Profile = {
    ...p,
    survey: {
      version: 1,
      units: p.survey?.units || "METRIC",
      answers: { ...p.survey?.answers, [id]: value },
    },
  };
  const list = Array.isArray(value) ? value : [];
  if (id === "sex") n.sex = value as Profile["sex"];
  if (id === "ageRange") {
    const [lo, hi] = String(value).split("-").map(Number);
    n.age = Math.max(lo, Math.min(hi, p.age));
  }
  if (id === "goals")
    n.goal = list.includes("GAIN")
      ? "gain"
      : list.includes("LOSE")
        ? "lose"
        : "healthy";
  if (id === "cookingSkill")
    n.cookingSkill =
      value === "EXPERT" ? "CONFIDENT" : (value as Profile["cookingSkill"]);
  if (id === "cookingTime")
    n.minutes =
      value === "UNDER30"
        ? 30
        : value === "30_60"
          ? 60
          : value === "OVER60"
            ? 90
            : 15;
  if (id === "activity") n.activity = Number(value);
  if (id === "workSchedule")
    n.workSchedule =
      value === "RETIRED" ? "FLEXIBLE" : (value as Profile["workSchedule"]);
  if (id === "diet") {
    n.diet = ["DAIRY_FREE", "GLUTEN_FREE"].includes(String(value))
      ? "TRADITIONAL"
      : (value as Profile["diet"]);
    const selected = (n.survey!.answers.avoid as string[] | undefined) || [];
    n.avoid = restrictions(selected, String(value));
  }
  if (id === "avoid")
    n.avoid = restrictions(list, String(n.survey?.answers.diet || n.diet));
  if (id === "dislikes") n.dislikes = list.filter((x) => x !== "NONE");
  if (id === "cuisines") n.cuisines = list;
  if (id === "dishTypes") {
    n.dishTypes = list;
    n.mealStyles = [
      ...(list.includes("RICE") ? ["RICE" as const] : []),
      ...(list.includes("NOODLES") ? ["NOODLES" as const] : []),
    ];
    n.likes = [
      ...(list.includes("CHICKEN") ? ["Thịt gà"] : []),
      ...(list.includes("TOFU") ? ["Đậu hũ"] : []),
      ...(list.includes("NOODLES") ? ["Bún"] : []),
      ...(list.includes("SEAFOOD") ? ["Tôm", "Cá"] : []),
    ];
  }
  return n;
}
function restrictions(values: string[], diet: string) {
  return [
    ...new Set([
      ...values.flatMap((v) => allergyNames[v] || []),
      ...(diet === "DAIRY_FREE" ? ["Sữa"] : []),
      ...(diet === "GLUTEN_FREE" ? ["Lúa mì", "Gluten"] : []),
    ]),
  ];
}
export function mealEnergyShare(p: Profile) {
  const count = Number(p.survey?.answers.mealsPerDay || 3);
  if (p.survey?.answers.flow === "stitch-10" && [2, 3, 4, 5].includes(count))
    return 1 / count;
  return count === 2 ? 0.5 : count === 4 ? 0.3 : count === 5 ? 0.25 : 0.35;
}
export function quizPlanNotes(p: Profile): string[] {
  const a = p.survey?.answers;
  if (!a) return [];
  if (a.flow === "stitch-10") {
    const extraMeals =
      Array.isArray(a.meals) &&
      a.meals.some((meal) => meal === "BREAKFAST" || meal === "SNACK");
    return extraMeals
      ? [
          "Số bữa mỗi ngày được dùng để chia mục tiêu năng lượng. Thực đơn Meal Kit bao gồm các bữa trưa và tối đã chọn.",
        ]
      : [];
  }
  const notes: string[] = [];
  if (a.eatingPlace === "WORK")
    notes.push(
      "Bạn thường ăn ở văn phòng / trường học: xem hướng dẫn bảo quản và hâm lại của từng kit trước khi mang theo.",
    );
  if (
    Array.isArray(a.difficultHabits) &&
    a.difficultHabits.includes("SKIP_MEALS")
  )
    notes.push(
      "Bạn muốn hạn chế bỏ bữa: lịch đã chọn giúp chuẩn bị trước đúng những bữa bạn thường bận.",
    );
  if (a.calorieTracking === "DIFFICULT" || a.calorieTracking === "NONE")
    notes.push(
      "Không cần tự cộng từng thành phần: mỗi bữa có kcal / phần ước tính và lượng nguyên liệu đã chia.",
    );
  if (a.cookingTime === "NO_COOK")
    notes.push(
      "Bạn cần nấu thật nhanh: chỉ chọn công thức tối đa 15 phút; bộ kit vẫn cần tự nấu theo hướng dẫn.",
    );
  if (a.energy === "AFTER_LUNCH" || a.sleep === "UNDER5" || a.sleep === "5_6")
    notes.push(
      "Câu trả lời về năng lượng và giấc ngủ được dùng để nhắc bạn theo dõi nhịp sinh hoạt; chúng không tự làm giảm khẩu phần.",
    );
  if (a.water === "COFFEE_TEA" || a.water === "TWO")
    notes.push(
      "Bạn ghi nhận uống ít nước lọc: có thể đặt nước cạnh nơi ăn để dễ nhớ thói quen này.",
    );
  if (Array.isArray(a.cravings) && !a.cravings.includes("NONE"))
    notes.push(
      "Sở thích đồ ngọt / ăn nhanh đã được ghi nhận. Thực đơn vẫn giữ các bữa chính bạn chọn, không tự thêm món hoặc phí ngoài kế hoạch.",
    );
  return notes.slice(0, 4);
}
