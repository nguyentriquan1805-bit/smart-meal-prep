import type { Profile } from "./types";
export type QuizOption = {
  value: string;
  label: string;
  icon?: string;
  art?: number;
};
export type QuizQuestion = {
  id: string;
  group: number;
  title: string;
  help?: string;
  kind:
    | "single"
    | "multi"
    | "age"
    | "height"
    | "weight"
    | "targetWeight"
    | "scale"
    | "bridge"
    | "setup"
    | "schedule"
    | "review";
  options?: QuizOption[];
  columns?: boolean;
  optional?: boolean;
  art?: "portrait" | "body";
};
const opts = (...rows: [string, string, string?][]): QuizOption[] =>
  rows.map(([value, label, icon]) => ({ value, label, icon }));
export const quizGroups = [
  "Về bạn",
  "Thói quen ăn uống",
  "Lối sống & vận động",
  "Sở thích của bạn",
  "Kế hoạch của bạn",
];
export const quizQuestions: QuizQuestion[] = [
  {
    id: "sex",
    group: 0,
    title: "Giới tính của bạn là gì?",
    help: "Tạo thực đơn cá nhân hóa cho bạn",
    kind: "single",
    columns: true,
    art: "portrait",
    options: [
      { value: "male", label: "Nam", art: 0 },
      { value: "female", label: "Nữ", art: 1 },
    ],
  },
  {
    id: "ageRange",
    group: 0,
    title: "Bạn thuộc nhóm tuổi nào?",
    kind: "age",
    columns: true,
    art: "portrait",
    options: [
      { value: "18-29", label: "18–29", art: 2 },
      { value: "30-39", label: "30–39", art: 3 },
      { value: "40-49", label: "40–49", art: 4 },
      { value: "50-80", label: "50+", art: 5 },
    ],
  },
  {
    id: "goals",
    group: 0,
    title: "Mục tiêu của bạn là gì?",
    help: "Bạn có thể chọn nhiều mục tiêu",
    kind: "multi",
    options: opts(
      ["SHAPE", "Cải thiện vóc dáng", "💪"],
      ["LOSE", "Giảm cân", "⚖️"],
      ["GAIN", "Tăng cân / tăng cơ", "🏋️"],
      ["HEALTHY", "Ăn uống lành mạnh hơn", "🍎"],
      ["WELLBEING", "Cải thiện sức khỏe tổng thể", "🌿"],
    ),
  },
  {
    id: "currentShape",
    group: 0,
    title: "Bạn mô tả vóc dáng hiện tại thế nào?",
    help: "Cảm nhận của riêng bạn, không dùng để chẩn đoán hay tính phần trăm mỡ.",
    kind: "single",
    optional: true,
    columns: true,
    art: "body",
    options: [
      { value: "SLIM", label: "Thon gọn", art: 0 },
      { value: "AVERAGE", label: "Trung bình", art: 1 },
      { value: "FULLER", label: "Đầy đặn", art: 2 },
      { value: "BROAD", label: "To người", art: 3 },
    ],
  },
  {
    id: "targetShape",
    group: 0,
    title: "Bạn muốn hướng đến vóc dáng nào?",
    kind: "single",
    optional: true,
    columns: true,
    art: "body",
    options: [
      { value: "SLIM", label: "Thon gọn", art: 0 },
      { value: "TONED", label: "Săn chắc", art: 1 },
      { value: "BALANCED", label: "Cân đối", art: 2 },
      { value: "STRONG", label: "Khỏe khoắn", art: 3 },
    ],
  },
  {
    id: "height",
    group: 0,
    title: "Bạn cao bao nhiêu?",
    help: "Chọn đơn vị bạn muốn dùng. Thông tin này giúp ước tính nhu cầu năng lượng.",
    kind: "height",
  },
  {
    id: "weight",
    group: 0,
    title: "Cân nặng hiện tại của bạn?",
    kind: "weight",
  },
  {
    id: "targetWeight",
    group: 0,
    title: "Cân nặng mong muốn của bạn?",
    help: "Bạn có thể bỏ qua nếu muốn tập trung vào thói quen ăn uống.",
    kind: "targetWeight",
    optional: true,
  },
  {
    id: "weightTrend",
    group: 0,
    title: "Cân nặng của bạn thường thay đổi ra sao?",
    kind: "single",
    optional: true,
    options: opts(
      ["SLOW_LOSS", "Tôi dễ tăng cân nhưng giảm lại chậm", "🐢"],
      ["EASY_CHANGE", "Tôi dễ tăng và giảm cân", "⚖️"],
      ["HARD_GAIN", "Tôi khó tăng cân hoặc tăng cơ", "🏋️"],
    ),
  },
  {
    id: "lifeEvents",
    group: 0,
    title: "Điều gì gần đây ảnh hưởng đến việc ăn uống của bạn?",
    help: "Chọn những điều bạn thấy phù hợp. Đây là phần không bắt buộc.",
    kind: "multi",
    optional: true,
    options: opts(
      ["WORK_STRESS", "Áp lực công việc", "💼"],
      ["LIFE_CHANGE", "Thay đổi trong cuộc sống / mối quan hệ", "🌱"],
      ["SCHEDULE_CHANGE", "Thay đổi tuổi tác hoặc nhịp sinh hoạt", "🕰️"],
      ["FINANCIAL_STRESS", "Căng thẳng tài chính", "💰"],
      ["NONE", "Không có điều nào ở trên", "✓"],
    ),
  },
  {
    id: "bestShape",
    group: 0,
    title: "Lần gần nhất bạn hài lòng với vóc dáng là khi nào?",
    kind: "single",
    optional: true,
    options: opts(
      ["RECENT", "Dưới 1 năm trước", "⌛"],
      ["ONE_TWO", "1–2 năm trước", "📅"],
      ["THREE_PLUS", "Hơn 3 năm trước", "🕰️"],
      ["NEVER", "Tôi đang bắt đầu hành trình của mình", "🌱"],
    ),
  },
  {
    id: "mealsPerDay",
    group: 1,
    title: "Bạn thường có bao nhiêu bữa mỗi ngày?",
    help: "Tính cả bữa chính và bữa ăn nhẹ.",
    kind: "single",
    columns: true,
    options: opts(
      ["5", "5 bữa", "🥗"],
      ["4", "4 bữa", "🍱"],
      ["3", "3 bữa", "🍽️"],
      ["2", "2 bữa", "🥣"],
    ),
  },
  {
    id: "lunchHabits",
    group: 1,
    title: "Bạn thường ăn gì vào bữa trưa hoặc bữa tối?",
    help: "Chọn tất cả những gì phù hợp",
    kind: "multi",
    options: opts(
      ["RICE", "Cơm và món mặn", "🍚"],
      ["WRAP", "Sandwich hoặc món cuốn", "🥪"],
      ["FAST_FOOD", "Đồ ăn nhanh", "🍔"],
      ["OTHER", "Món khác", "🍱"],
      ["VARIES", "Tùy hôm", "🎲"],
    ),
  },
  {
    id: "cookingSkill",
    group: 1,
    title: "Bạn nấu ăn giỏi đến đâu?",
    kind: "single",
    options: opts(
      ["BEGINNER", "Mới bắt đầu", "🥪"],
      ["BASIC", "Cơ bản", "🥗"],
      ["CONFIDENT", "Khá", "🍗"],
      ["EXPERT", "Thành thạo", "🍱"],
    ),
  },
  {
    id: "cookingTime",
    group: 1,
    title: "Bạn có bao nhiêu thời gian để nấu ăn mỗi ngày?",
    kind: "single",
    options: opts(
      ["UNDER30", "Dưới 30 phút", "⏰"],
      ["30_60", "30–60 phút", "🕒"],
      ["OVER60", "Hơn 1 giờ", "🕰️"],
      ["NO_COOK", "Tôi quá bận, cần món thật nhanh", "🥣"],
    ),
  },
  {
    id: "quickRecipe",
    group: 1,
    title: "Công thức nhanh, ngon, hợp lịch của bạn",
    help: "Nguyên liệu đã sơ chế, hướng dẫn từng bước để bạn tự nấu.",
    kind: "bridge",
  },
  {
    id: "eatingQuality",
    group: 1,
    title: "Bạn ăn uống như thế nào?",
    kind: "single",
    options: opts(
      ["IMPROVE", "Tôi cần ăn uống lành mạnh hơn", "🍟"],
      ["SOME_GOOD", "Tôi đã có vài thói quen tốt", "🍎"],
      ["HEALTHY", "Tôi thường ăn uống lành mạnh", "🥗"],
    ),
  },
  {
    id: "cravings",
    group: 1,
    title: "Bạn thường thèm món nào nhất?",
    help: "Chọn tất cả những gì phù hợp",
    kind: "multi",
    options: opts(
      ["SWEET", "Đồ ngọt, món tráng miệng", "🍰"],
      ["FAST_FOOD", "Đồ ăn nhanh", "🍔"],
      ["SODA", "Nước ngọt", "🥤"],
      ["NONE", "Không có món nào ở trên", "✓"],
    ),
  },
  {
    id: "calorieTracking",
    group: 1,
    title: "Bạn có theo dõi calo hoặc chỉ số dinh dưỡng không?",
    kind: "single",
    options: opts(
      ["APP", "Có, bằng ứng dụng", "📱"],
      ["MANUAL", "Tôi tự tính", "📝"],
      ["DIFFICULT", "Tôi đã thử, nhưng thấy khó", "📊"],
      ["NONE", "Tôi không theo dõi", "🍽️"],
    ),
  },
  {
    id: "eatingPlace",
    group: 1,
    title: "Bạn thường ăn ở đâu?",
    kind: "single",
    options: opts(
      ["HOME", "Ở nhà", "🏠"],
      ["RESTAURANT", "Ở nhà hàng / quán ăn", "🍽️"],
      ["WORK", "Ở văn phòng hoặc trường học", "🏢"],
      ["OTHER", "Tùy lịch mỗi ngày", "📅"],
    ),
  },
  {
    id: "difficultHabits",
    group: 1,
    title: "Bạn khó kiểm soát thói quen nào nhất?",
    help: "Chọn tất cả những gì phù hợp. Có thể bỏ qua.",
    kind: "multi",
    optional: true,
    options: opts(
      ["EMOTIONAL", "Ăn theo cảm xúc", "💭"],
      ["BORED", "Ăn khi buồn chán", "🛋️"],
      ["LATE_NIGHT", "Ăn vặt đêm muộn", "🌙"],
      ["SKIP_MEALS", "Bỏ bữa", "⌛"],
      ["NONE", "Không có điều nào ở trên", "✓"],
    ),
  },
  {
    id: "dietCycle",
    group: 1,
    title: "Bạn thấy mình giống câu này đến mức nào?",
    help: "“Tôi từng thử nhiều chế độ ăn. Ban đầu có hiệu quả, nhưng cân nặng lại quay về.”",
    kind: "scale",
    optional: true,
  },
  {
    id: "hunger",
    group: 1,
    title: "Bạn thấy mình giống câu này đến mức nào?",
    help: "“Tôi từng nghĩ chỉ cần ăn ít hơn, nhưng dù cố gắng thế nào, tôi vẫn thường thấy đói.”",
    kind: "scale",
    optional: true,
  },
  {
    id: "activity",
    group: 2,
    title: "Bạn vận động nhiều đến đâu?",
    kind: "single",
    options: opts(
      ["1.2", "Ít vận động, không tập thể dục", "🛋️"],
      ["1.375", "Tập nhẹ 1–3 ngày/tuần", "🚶"],
      ["1.55", "Tập vừa 3–5 ngày/tuần", "🚲"],
      ["1.725", "Tập mỗi ngày hoặc làm việc thể lực", "💪"],
      ["1.9", "Vận động viên hoặc làm việc rất nặng", "🏃"],
    ),
  },
  {
    id: "stairs",
    group: 2,
    title: "Bạn cảm thấy thế nào sau khi đi cầu thang?",
    kind: "single",
    optional: true,
    options: opts(
      ["BREATHLESS", "Rất hụt hơi", "😮‍💨"],
      ["SOME", "Hơi hụt hơi", "🙂"],
      ["ONE_FLOOR", "Tôi ổn sau một tầng", "😊"],
      ["MANY_FLOORS", "Tôi đi được vài tầng", "🏃"],
    ),
  },
  {
    id: "workSchedule",
    group: 2,
    title: "Lịch làm việc của bạn thường như thế nào?",
    kind: "single",
    options: opts(
      ["DAY", "Làm việc ban ngày, khoảng 9 đến 5", "🏢"],
      ["NIGHT", "Ca đêm", "🌙"],
      ["FLEXIBLE", "Giờ làm linh hoạt", "📅"],
      ["RETIRED", "Đã nghỉ hưu / hiện không làm việc", "🌿"],
    ),
  },
  {
    id: "typicalDay",
    group: 2,
    title: "Một ngày điển hình của bạn như thế nào?",
    kind: "single",
    options: opts(
      ["SITTING", "Chủ yếu ngồi", "🪑"],
      ["MOVING", "Thường xuyên đứng / đi lại", "👟"],
      ["BALANCED", "Cân bằng giữa ngồi và vận động", "⚖️"],
      ["VARIES", "Mức hoạt động thay đổi mỗi ngày", "📅"],
    ),
  },
  {
    id: "energy",
    group: 2,
    title: "Năng lượng của bạn trong ngày thế nào?",
    kind: "single",
    options: opts(
      ["TIRED", "Mệt mỏi cả ngày", "😴"],
      ["AFTER_LUNCH", "Tụt năng lượng sau bữa trưa", "🛋️"],
      ["BEFORE_MEALS", "Uể oải trước các bữa ăn", "🍽️"],
      ["STABLE", "Cao và ổn định", "⚡"],
    ),
  },
  {
    id: "sleep",
    group: 2,
    title: "Bạn thường ngủ bao nhiêu mỗi đêm?",
    kind: "single",
    columns: true,
    options: opts(
      ["UNDER5", "Dưới 5 giờ", "😴"],
      ["5_6", "5–6 giờ", "🛏️"],
      ["7_8", "7–8 giờ", "💤"],
      ["OVER8", "Hơn 8 giờ", "🌙"],
    ),
  },
  {
    id: "water",
    group: 2,
    title: "Bạn uống bao nhiêu nước mỗi ngày?",
    kind: "single",
    columns: true,
    options: opts(
      ["COFFEE_TEA", "Chủ yếu cà phê hoặc trà", "☕"],
      ["TWO", "Khoảng 2 ly", "🥤"],
      ["2_6", "2–6 ly", "💧"],
      ["OVER6", "Hơn 6 ly", "🌊"],
    ),
  },
  {
    id: "diet",
    group: 3,
    title: "Bạn muốn theo kiểu ăn uống nào?",
    kind: "single",
    options: opts(
      ["TRADITIONAL", "Truyền thống / đa dạng", "🍲"],
      ["PALEO", "Paleo", "🥩"],
      ["VEGETARIAN", "Ăn chay", "🥦"],
      ["VEGAN", "Thuần chay", "🌱"],
      ["MEDITERRANEAN", "Kiểu Địa Trung Hải", "🥗"],
      ["PESCATARIAN", "Ăn cá, không ăn thịt", "🐟"],
      ["DAIRY_FREE", "Không dùng sữa", "🥛"],
      ["GLUTEN_FREE", "Không gluten / lúa mì", "🌾"],
    ),
  },
  {
    id: "avoid",
    group: 3,
    title: "Bạn cần tránh thực phẩm nào?",
    help: "Chọn tất cả thành phần bạn cần tránh, kể cả trong sốt và nước dùng.",
    kind: "multi",
    options: opts(
      ["GLUTEN", "Gluten / lúa mì", "🌾"],
      ["EGG", "Trứng", "🍳"],
      ["NUTS", "Các loại hạt / đậu phộng", "🥜"],
      ["DAIRY", "Sữa", "🥛"],
      ["SEAFOOD", "Hải sản", "🦐"],
      ["FISH", "Cá", "🐟"],
      ["SOY", "Đậu nành", "🫘"],
      ["SESAME", "Mè", "🌱"],
      ["NONE", "Không có", "✓"],
    ),
  },
  {
    id: "dislikes",
    group: 3,
    title: "Có nguyên liệu nào bạn không thích?",
    help: "Sở thích khác với dị ứng. Các lựa chọn cần tránh ở câu trước luôn được giữ.",
    kind: "multi",
    optional: true,
    columns: true,
    options: opts(
      ["Thịt bò", "Thịt bò", "🥩"],
      ["Thịt gà", "Thịt gà", "🍗"],
      ["Cá", "Cá", "🐟"],
      ["Tôm", "Tôm", "🦐"],
      ["Đậu hũ", "Đậu hũ", "🫘"],
      ["Nấm", "Nấm", "🍄"],
      ["NONE", "Không có", "✓"],
    ),
  },
  {
    id: "cuisines",
    group: 3,
    title: "Bạn thích nền ẩm thực nào?",
    help: "Chọn bao nhiêu tùy thích. Kho kit hiện ưu tiên món Việt và châu Á.",
    kind: "multi",
    columns: true,
    options: opts(
      ["VIETNAMESE", "Việt Nam", "🍜"],
      ["ASIAN", "Châu Á", "🍚"],
      ["AMERICAN", "Mỹ", "🍔"],
      ["ITALIAN", "Ý", "🍝"],
      ["MEXICAN", "Mexico", "🌮"],
      ["BRITISH", "Anh", "🥧"],
      ["GREEK", "Hy Lạp", "🥙"],
      ["FRENCH", "Pháp", "🥖"],
      ["JAPANESE", "Nhật Bản", "🍣"],
      ["INDIAN", "Ấn Độ", "🍛"],
      ["THAI", "Thái Lan", "🍲"],
      ["SPANISH", "Tây Ban Nha", "🥘"],
      ["MIDDLE_EASTERN", "Trung Đông", "🧆"],
    ),
  },
  {
    id: "dishTypes",
    group: 3,
    title: "Bạn thích những loại món nào?",
    help: "Chọn bao nhiêu tùy thích. Meal-kit hiện phục vụ bữa trưa và bữa tối.",
    kind: "multi",
    columns: true,
    options: opts(
      ["DINNER", "Bữa tối", "🍱"],
      ["BREAKFAST", "Bữa sáng", "🥞"],
      ["LUNCH", "Bữa trưa", "🥪"],
      ["SNACK", "Đồ ăn nhẹ", "🍿"],
      ["SALAD", "Salad", "🥗"],
      ["SIDE", "Món ăn phụ", "🥕"],
      ["CHICKEN", "Gà", "🍗"],
      ["PASTA", "Mì Ý", "🍝"],
      ["SOUP", "Súp", "🥣"],
      ["TACOS", "Tacos", "🌮"],
      ["BURGER", "Burger", "🍔"],
      ["SEAFOOD", "Hải sản", "🦐"],
      ["DESSERT", "Tráng miệng", "🍰"],
      ["RICE", "Món cơm", "🍚"],
      ["NOODLES", "Bún / phở", "🍜"],
      ["TOFU", "Món đậu hũ", "🫘"],
    ),
  },
  {
    id: "setup",
    group: 4,
    title: "Bữa ăn sẽ dành cho ai?",
    help: "Chốt số phần và ngân sách cho toàn bộ kit trong tuần.",
    kind: "setup",
  },
  {
    id: "schedule",
    group: 4,
    title: "Bạn muốn chuẩn bị những bữa nào?",
    help: "Tối đa 7 ngày. Chọn bữa trưa, bữa tối hoặc cả hai mỗi ngày.",
    kind: "schedule",
  },
  {
    id: "review",
    group: 4,
    title: "Kế hoạch phù hợp, bắt đầu từ bạn.",
    help: "Kiểm tra lại trước khi tạo thực đơn đầu tiên.",
    kind: "review",
  },
];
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
  return count === 2 ? 0.5 : count === 4 ? 0.3 : count === 5 ? 0.25 : 0.35;
}
export function quizPlanNotes(p: Profile): string[] {
  const a = p.survey?.answers;
  if (!a) return [];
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
