import { test } from "node:test";
import assert from "node:assert/strict";
import {
  demands,
  calculateMeal,
  totals,
  tdee,
  energyEstimate,
  recipeMatches,
  today,
  addDays,
} from "../src/lib/domain";
import { callAI, validSelections, planOutputSchema } from "../src/lib/ai";
import { profileSchema } from "../src/lib/validation";
import {
  plannerAnswersSchema,
  plannerProfile,
  plannerSteps,
  plannerValidation,
  restorePlannerAnswers,
  suggestedMeals,
} from "../src/lib/planner-questionnaire";
import type { Meal, Recipe, Ingredient, Profile } from "../src/lib/types";
import {
  applyQuizAnswer,
  toggleQuizValue,
  mealEnergyShare,
  quizPlanNotes,
} from "../src/lib/quiz";
const profile: Profile = {
  age: 28,
  sex: "female",
  height: 160,
  weight: 55,
  activity: 1.375,
  goal: "healthy",
  servings: 1,
  likes: [],
  dislikes: [],
  avoid: [],
  minutes: 30,
  budget: 400000,
  save: false,
  slots: [
    { day: addDays(today(), 1), meal: "DINNER" },
    { day: addDays(today(), 2), meal: "LUNCH" },
    { day: addDays(today(), 2), meal: "DINNER" },
    { day: addDays(today(), 3), meal: "DINNER" },
  ],
};
const ingredients: Ingredient[] = [
  {
    id: "rice",
    name: "Gạo",
    unit: "g",
    kcal_100: 360,
    step: 5,
    allergens: [],
    constituents: [],
    source: "fixture",
    data_status: "KNOWN",
  },
  {
    id: "beef",
    name: "Bò",
    unit: "g",
    kcal_100: 200,
    step: 5,
    allergens: [],
    constituents: [],
    source: "fixture",
    data_status: "KNOWN",
  },
];
const recipe: Recipe = {
  id: "beef",
  name: "Cơm bò",
  status: "SELLING",
  version: 1,
  data: {
    image: "",
    minutes: 20,
    price: 70000,
    parts: [
      { ingredientId: "rice", quantity: 85, min: 60, max: 100, prep: "cân" },
      { ingredientId: "beef", quantity: 130, min: 130, max: 130, prep: "thái" },
    ],
    tools: ["Chảo"],
    steps: ["Nấu", "Xào", "Ăn"],
    tags: [],
    openDays: [],
    description: "",
  },
};

test("Không có và đáp án nhiều lựa chọn loại trừ nhau", () => {
  assert.deepEqual(toggleQuizValue(["EGG", "SOY"], "NONE"), ["NONE"]);
  assert.deepEqual(toggleQuizValue(["NONE"], "EGG"), ["EGG"]);
  assert.deepEqual(toggleQuizValue(["EGG"], "EGG"), []);
});
test("Planner 10 bước giữ dữ liệu qua draft và chỉ gửi ca trưa/tối vào Meal Kit", () => {
  const answers = plannerAnswersSchema.parse({
    sex: "other",
    age: "32",
    height: "175.5",
    weight: "68",
    goal: "GAIN",
    activity: "1.55",
    diet: "OTHER",
    otherDiet: "Không sữa",
    allergies: ["SEAFOOD", "OTHER"],
    otherAllergies: "Mè, mù tạt",
    dislikes: ["Ngò rí"],
    mealsPerDay: "5",
    meals: suggestedMeals("5"),
    time: "UNDER15",
    budgetUnit: "DAY",
    amount: "150000",
    skill: "BEGINNER",
    saveProfile: true,
  });
  const days = [addDays(today(), 1), addDays(today(), 2)];
  for (const index of plannerSteps.keys())
    assert.equal(plannerValidation(index, answers, days.length), "");
  const parsed = profileSchema.parse(plannerProfile(answers, days));
  assert.deepEqual(parsed.avoid, ["Hải sản", "Mè", "mù tạt", "Sữa"]);
  assert.deepEqual(
    parsed.slots.map(({ meal }) => meal),
    ["LUNCH", "DINNER", "LUNCH", "DINNER"],
  );
  assert.equal(parsed.budget, 300000);
  assert.equal(parsed.minutes, 14);
  assert.equal(mealEnergyShare(parsed), 0.2);
  assert.deepEqual(restorePlannerAnswers(parsed), answers);
});

test("Bộ lọc Planner xét tên nguyên liệu, gia vị và hạn chế Keto", () => {
  const known = ingredients.map(
    (i): Ingredient => ({
      ...i,
      dietary_class: i.id === "rice" ? "PLANT" : "MEAT",
    }),
  );
  assert.equal(
    recipeMatches(recipe, { ...profile, dislikes: ["gao"] }, known),
    false,
  );
  assert.equal(
    recipeMatches(recipe, { ...profile, diet: "KETO" }, known),
    false,
  );
  const withSauce = {
    ...recipe,
    data: {
      ...recipe.data,
      seasonings: [{ name: "Nước mắm cá cơm", quantity: 5, unit: "ml" }],
    },
  };
  assert.equal(
    recipeMatches(withSauce, { ...profile, avoid: ["Hải sản"] }, known),
    false,
  );
  const withCarrot = {
    ...recipe,
    data: {
      ...recipe.data,
      seasonings: [{ name: "Cà rốt", quantity: 5, unit: "g" }],
    },
  };
  assert.equal(
    recipeMatches(withCarrot, { ...profile, avoid: ["Hải sản"] }, known),
    false,
  );
  assert.equal(
    recipeMatches(withCarrot, { ...profile, avoid: ["Hải sản"] }, [...known, {
      ...known[0], id: "carrot", name: "Cà rốt", dietary_class: "PLANT", allergens: [], constituents: [],
    }]),
    true,
  );
});
test("Đổi kiểu ăn vẫn giữ dị ứng và không bỏ restriction bắt buộc khi chọn không có", () => {
  let p = applyQuizAnswer(profile, "avoid", ["EGG"]);
  p = applyQuizAnswer(p, "diet", "DAIRY_FREE");
  assert.deepEqual(p.avoid, ["Trứng", "Sữa"]);
  p = applyQuizAnswer(p, "avoid", ["NONE"]);
  assert.deepEqual(p.avoid, ["Sữa"]);
  p = applyQuizAnswer(p, "diet", "GLUTEN_FREE");
  assert.deepEqual(p.avoid, ["Lúa mì", "Gluten"]);
});
test("Câu kỹ năng, ca làm, loại món chuyển thành ràng buộc thật", () => {
  let p = applyQuizAnswer(profile, "cookingSkill", "BEGINNER");
  p = applyQuizAnswer(p, "cookingTime", "NO_COOK");
  p = applyQuizAnswer(p, "workSchedule", "RETIRED");
  p = applyQuizAnswer(p, "dishTypes", ["NOODLES", "TOFU"]);
  assert.equal(p.cookingSkill, "BEGINNER");
  assert.equal(p.minutes, 15);
  assert.equal(p.workSchedule, "FLEXIBLE");
  assert.deepEqual(p.mealStyles, ["NOODLES"]);
  assert.deepEqual(p.likes, ["Đậu hũ", "Bún"]);
});
test("Số bữa phân bổ năng lượng, giấc ngủ và cảm xúc không tự giảm khẩu phần", () => {
  const p = applyQuizAnswer(profile, "mealsPerDay", "4");
  assert.equal(mealEnergyShare(p), 0.3);
  const tired = applyQuizAnswer(
    applyQuizAnswer(p, "sleep", "UNDER5"),
    "lifeEvents",
    ["WORK_STRESS"],
  );
  assert.equal(tdee(tired), tdee(p));
  assert.equal(mealEnergyShare(tired), mealEnergyShare(p));
  assert.ok(
    quizPlanNotes(tired).some((n) => n.includes("không tự làm giảm khẩu phần")),
  );
});
test("Paleo loại ngũ cốc và sốt có đậu, kể cả khi phân loại nguồn là thực vật", () => {
  const known = ingredients.map((i) => ({
    ...i,
    dietary_class: i.id === "rice" ? "PLANT" : "MEAT",
  })) as Ingredient[];
  assert.equal(
    recipeMatches(recipe, { ...profile, diet: "PALEO" }, known),
    false,
  );
  const grainFree = {
    ...recipe,
    data: {
      ...recipe.data,
      parts: recipe.data.parts.filter((p) => p.ingredientId !== "rice"),
    },
  };
  assert.equal(
    recipeMatches(grainFree, { ...profile, diet: "PALEO" }, known),
    true,
  );
  known[1] = { ...known[1], constituents: ["Đậu nành"] };
  assert.equal(
    recipeMatches(grainFree, { ...profile, diet: "PALEO" }, known),
    false,
  );
});
test("Survey có kiểm tra kích thước và giữ câu trả lời khi lưu draft", () => {
  const p = applyQuizAnswer(profile, "cuisines", ["VIETNAMESE", "ASIAN"]);
  assert.deepEqual(profileSchema.parse(p).survey?.answers.cuisines, [
    "VIETNAMESE",
    "ASIAN",
  ]);
  assert.equal(
    profileSchema.safeParse({
      ...p,
      survey: { ...p.survey, answers: { notes: "x".repeat(1000) } },
    }).success,
    false,
  );
  assert.equal(profileSchema.safeParse({ ...p, activity: 1.9 }).success, true);
});
test("3 ngày / 4 bữa giữ chính xác bốn ô; chặn ngày vượt một tuần", () => {
  assert.equal(profileSchema.parse(profile).slots.length, 4);
  assert.equal(
    profileSchema.safeParse({
      ...profile,
      slots: [...profile.slots, { day: addDays(today(), 9), meal: "DINNER" }],
    }).success,
    false,
  );
});
test("TDEE áp dụng hệ số và mỗi bữa là phần phân bổ", () => {
  assert.equal(tdee(profile), 1717);
  assert.equal(Math.round(tdee(profile) * 0.35), 601);
});
test("TDEE gốc tách khỏi năng lượng mục tiêu tăng/giảm cân", () => {
  const keep = energyEstimate(profile);
  const lose = energyEstimate({ ...profile, goal: "lose" });
  const gain = energyEstimate({ ...profile, goal: "gain" });
  assert.equal(keep.tdee, lose.tdee);
  assert.equal(keep.tdee, gain.tdee);
  assert.ok(lose.goalCalories < keep.goalCalories);
  assert.ok(gain.goalCalories > keep.goalCalories);
});
test("Kiểu ăn xét cả sốt/nước dùng; người mới chỉ nhận độ khó dễ đã duyệt", () => {
  const plant = { ...ingredients[0], dietary_class: "PLANT" as const };
  const fishBroth = {
    ...ingredients[1],
    id: "broth",
    name: "Nước dùng có cá",
    dietary_class: "FISH" as const,
  };
  const r = {
    ...recipe,
    data: {
      ...recipe.data,
      difficulty: "EASY" as const,
      parts: [
        { ingredientId: "rice", quantity: 60, min: 60, max: 60, prep: "Cân" },
        {
          ingredientId: "broth",
          quantity: 200,
          min: 200,
          max: 200,
          prep: "Đóng gói",
        },
      ],
    },
  };
  assert.equal(
    recipeMatches(r, { ...profile, diet: "VEGAN" }, [plant, fishBroth]),
    false,
  );
  assert.equal(
    recipeMatches(r, { ...profile, diet: "VEGETARIAN" }, [plant, fishBroth]),
    false,
  );
  assert.equal(
    recipeMatches(r, { ...profile, diet: "PESCATARIAN" }, [plant, fishBroth]),
    true,
  );
  assert.equal(
    recipeMatches(
      { ...r, data: { ...r.data, difficulty: "MEDIUM" } },
      { ...profile, cookingSkill: "BEGINNER" },
      [plant, fishBroth],
    ),
    false,
  );
  assert.equal(
    recipeMatches(r, { ...profile, cookingSkill: "BEGINNER" }, [
      plant,
      fishBroth,
    ]),
    true,
  );
  assert.equal(
    recipeMatches(r, { ...profile, diet: "VEGAN" }, [
      plant,
      { ...fishBroth, dietary_class: "UNKNOWN" },
    ]),
    false,
  );
});
test("Kit 2 phần giữ gói chuẩn, làm tròn gram trước khi tính kcal mỗi phần", () => {
  const m = calculateMeal(
    recipe,
    ingredients,
    2,
    { day: "2026-12-01", meal: "DINNER" },
    601,
  );
  assert.equal(m.parts.find((p) => p.id === "beef")!.quantity, 260);
  assert.equal(m.parts.find((p) => p.id === "rice")!.quantity % 5, 0);
  assert.equal(
    m.kcal,
    Math.round(
      m.parts.reduce((s, p) => s + (p.quantity * p.kcal_100) / 100, 0) / 2,
    ),
  );
  assert.equal(m.price, 140000);
});
test("Nguyên liệu tính theo gói dùng đúng cỡ khai báo để tính gram và kcal", () => {
  const packet = {
    ...ingredients[1],
    id: "packet",
    name: "Sốt",
    unit: "gói",
    step: 1,
    pack_size: 25,
    pack_unit: "g",
    kcal_100: 100,
  };
  const r = {
    ...recipe,
    data: {
      ...recipe.data,
      parts: [
        {
          ingredientId: "packet",
          quantity: 1,
          min: 1,
          max: 1,
          prep: "Gói kín",
        },
        { ingredientId: "rice", quantity: 60, min: 60, max: 60, prep: "Gạo" },
      ],
    },
  };
  const m = calculateMeal(r, [ingredients[0], packet], 2, {
    day: "2026-12-01",
    meal: "DINNER",
  });
  assert.equal(m.parts.find((p) => p.id === "packet")!.quantity, 2);
  assert.equal(m.totalWeight, 170);
  assert.equal(m.kcal, 241);
});
test("Cộng nhu cầu nguyên liệu của mọi bữa cùng ngày", () => {
  const a = calculateMeal(recipe, ingredients, 1, {
    day: "2026-12-01",
    meal: "LUNCH",
  });
  const b = calculateMeal(recipe, ingredients, 1, {
    day: "2026-12-01",
    meal: "DINNER",
  });
  assert.equal(
    demands([a, b]).find((d) => d.ingredientId === "beef")!.quantity,
    260,
  );
});
test("Phí giao tính theo lượt thực tế, ghép ca giảm đúng phí", () => {
  const a = calculateMeal(recipe, ingredients, 1, {
    day: "2026-12-01",
    meal: "LUNCH",
  });
  const b = {
    ...calculateMeal(recipe, ingredients, 1, {
      day: "2026-12-01",
      meal: "DINNER",
    }),
    shift: "LUNCH",
  } as Meal;
  assert.equal(
    totals({
      source: "PERSONALIZED",
      title: "x",
      servings: 1,
      meals: [a, b],
      subtotal: 0,
      shipping: 0,
      total: 0,
    }).shipping,
    15000,
  );
});
test("AI output từ chối mã món lạ, bữa trùng và thiếu ô", () => {
  const c = [{ slotId: "a", recipes: [{ id: "r" }] }];
  assert.equal(
    validSelections(
      { selections: [{ slotId: "a", recipeVariantId: "wrong", reason: "x" }] },
      c,
    ),
    null,
  );
  assert.equal(validSelections({ selections: [] }, c), null);
  assert.equal(
    validSelections(
      {
        selections: [
          { slotId: "a", recipeVariantId: "r", reason: "x" },
          { slotId: "a", recipeVariantId: "r", reason: "x" },
        ],
      },
      c,
    ),
    null,
  );
});
test("Adapter: thiếu key, timeout, lỗi provider và phản hồi chuẩn có trạng thái rõ", async () => {
  const old = {
    key: process.env.AI_API_KEY,
    model: process.env.AI_MODEL,
    timeout: process.env.AI_TIMEOUT_MS,
  };
  try {
    delete process.env.AI_API_KEY;
    assert.match(
      (await callAI("test", {}, planOutputSchema)).status,
      /chưa cấu hình/,
    );
    process.env.AI_API_KEY = "test-only-not-a-key";
    process.env.AI_MODEL = "configured-test-model";
    process.env.AI_TIMEOUT_MS = "1";
    const throwing = async () => {
      throw new DOMException("timeout", "TimeoutError");
    };
    assert.match(
      (await callAI("test", {}, planOutputSchema, throwing as typeof fetch))
        .status,
      /không phản hồi/,
    );
    const response = async () =>
      new Response(
        JSON.stringify({
          status: "completed",
          output: [
            { content: [{ type: "output_text", text: '{"selections":[]}' }] },
          ],
        }),
        { status: 200 },
      );
    assert.equal(
      (await callAI("test", {}, planOutputSchema, response as typeof fetch))
        .status,
      "Gợi ý bằng AI API",
    );
    const bad = async () => new Response("{}", { status: 429 });
    assert.equal(
      (await callAI("test", {}, planOutputSchema, bad as typeof fetch)).value,
      null,
    );
  } finally {
    if (old.key) process.env.AI_API_KEY = old.key;
    else delete process.env.AI_API_KEY;
    if (old.model) process.env.AI_MODEL = old.model;
    else delete process.env.AI_MODEL;
    if (old.timeout) process.env.AI_TIMEOUT_MS = old.timeout;
    else delete process.env.AI_TIMEOUT_MS;
  }
});
