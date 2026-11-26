import type { Recipe, Ingredient } from "./types";
import { addDays } from "./domain";

export type MenuEntry = {
  menuOrigin?: "CHEF" | "WEB";
  day: string;
  meal: "LUNCH" | "DINNER";
  recipeId: string;
  portions: number;
  option: number;
};
export type MenuCycle = {
  published_days?: string[];
  published_by?: string | null;
  published_at?: string | null;
  id: string;
  start_day: string;
  status: string;
  data: {
    version: 2;
    entries: MenuEntry[];
    aiStatus: string;
    optionsPerMeal: number;
    constraints: import("./weekly-menu").KitchenConstraints;
    chefSelections?: {
      day: string;
      meal: "LUNCH" | "DINNER";
      recipeId: string;
    }[];
  };
  created_at: string;
};
type Spec = [string, string, string, string[], string];
// Legacy synthetic QA fixtures only. Production menu generation must use
// reviewed HTTP-source recipes via webMenuCandidates, never this library.
const specs: Spec[] = [
  ["Bò xào bông cải, cơm trắng", "beef", "XAO", ["broccoli", "carrot"], "rice"],
  ["Cá hấp gừng cải thìa", "fish", "HAP", ["ginger", "greens"], "rice"],
  ["Gà kho cà chua và nấm", "chicken", "KHO", ["tomato", "mushroom"], "rice"],
  ["Bún đậu hũ xào rau củ", "tofu", "XAO", ["carrot", "greens"], "noodle"],
  [
    "Tôm áp chảo nấm, cơm trắng",
    "shrimp",
    "APCHAO",
    ["mushroom", "broccoli"],
    "rice",
  ],
  [
    "Canh gà cải thìa ăn cùng cơm",
    "chicken",
    "CANH",
    ["greens", "carrot"],
    "rice",
  ],
  ["Đậu hũ om cà chua bông cải", "tofu", "OM", ["tomato", "broccoli"], "rice"],
  ["Bún bò xào gừng cà rốt", "beef", "XAO", ["ginger", "carrot"], "noodle"],
  ["Cá kho nấm và gừng", "fish", "KHO", ["mushroom", "ginger"], "rice"],
  ["Gà hấp nấm cải thìa", "chicken", "HAP", ["mushroom", "greens"], "rice"],
  ["Bún tôm nước cà chua", "shrimp", "CANH", ["tomato", "greens"], "noodle"],
  ["Đậu hũ áp chảo cà rốt", "tofu", "APCHAO", ["carrot", "mushroom"], "rice"],
  ["Bò om cà chua cải thìa", "beef", "OM", ["tomato", "greens"], "rice"],
  [
    "Cá áp chảo bông cải cà rốt",
    "fish",
    "APCHAO",
    ["broccoli", "carrot"],
    "rice",
  ],
  ["Bún gà xào nấm", "chicken", "XAO", ["mushroom", "carrot"], "noodle"],
  ["Tôm hấp gừng bông cải", "shrimp", "HAP", ["ginger", "broccoli"], "rice"],
  ["Đậu hũ kho nấm cải thìa", "tofu", "KHO", ["mushroom", "greens"], "rice"],
  ["Bò áp chảo nấm cà rốt", "beef", "APCHAO", ["mushroom", "carrot"], "rice"],
  ["Bún cá nấu cải thìa", "fish", "CANH", ["greens", "ginger"], "noodle"],
  ["Gà om gừng bông cải", "chicken", "OM", ["ginger", "broccoli"], "rice"],
  [
    "Canh đậu hũ nấm ăn cùng cơm",
    "tofu",
    "CANH",
    ["mushroom", "carrot"],
    "rice",
  ],
  ["Tôm kho cà chua cải thìa", "shrimp", "KHO", ["tomato", "greens"], "rice"],
  ["Bún bò nước nấm", "beef", "CANH", ["mushroom", "greens"], "noodle"],
  ["Cá hấp cà chua cà rốt", "fish", "HAP", ["tomato", "carrot"], "rice"],
  ["Gà áp chảo bông cải", "chicken", "APCHAO", ["broccoli", "tomato"], "rice"],
  ["Bún đậu hũ om gừng", "tofu", "OM", ["ginger", "greens"], "noodle"],
  ["Tôm xào cải thìa cà rốt", "shrimp", "XAO", ["greens", "carrot"], "rice"],
  ["Bò kho gừng bông cải", "beef", "KHO", ["ginger", "broccoli"], "rice"],
  ["Cá om nấm cải thìa", "fish", "OM", ["mushroom", "greens"], "rice"],
  ["Bún gà nấu cà chua", "chicken", "CANH", ["tomato", "broccoli"], "noodle"],
  ["Đậu hũ hấp nấm gừng", "tofu", "HAP", ["mushroom", "ginger"], "rice"],
  [
    "Bún tôm áp chảo bông cải",
    "shrimp",
    "APCHAO",
    ["broccoli", "carrot"],
    "noodle",
  ],
  ["Bò xào cà chua nấm", "beef", "XAO", ["tomato", "mushroom"], "rice"],
  ["Cá kho cà rốt cải thìa", "fish", "KHO", ["carrot", "greens"], "rice"],
  ["Gà xào gừng cải thìa", "chicken", "XAO", ["ginger", "greens"], "rice"],
  ["Bún đậu hũ nước cà chua", "tofu", "CANH", ["tomato", "broccoli"], "noodle"],
  ["Tôm om nấm gừng", "shrimp", "OM", ["mushroom", "ginger"], "rice"],
  ["Bò hấp gừng cải thìa", "beef", "HAP", ["ginger", "greens"], "rice"],
  ["Bún cá áp chảo cà chua", "fish", "APCHAO", ["tomato", "carrot"], "noodle"],
  ["Gà kho nấm cà rốt", "chicken", "KHO", ["mushroom", "carrot"], "rice"],
  ["Đậu hũ xào bông cải gừng", "tofu", "XAO", ["broccoli", "ginger"], "rice"],
  [
    "Canh tôm nấm ăn cùng cơm",
    "shrimp",
    "CANH",
    ["mushroom", "broccoli"],
    "rice",
  ],
];
const methods: Record<
  string,
  { tools: string[]; step: string; minutes: number }
> = {
  XAO: {
    tools: ["Chảo", "Nồi"],
    minutes: 25,
    step: "Làm nóng chảo với gói B. Cho nguyên liệu chính vào đảo chín, sau đó cho rau củ và gói A vào xào 3–5 phút, đảo đều đến khi chín hoàn toàn.",
  },
  HAP: {
    tools: ["Nồi hấp", "Nồi"],
    minutes: 30,
    step: "Trộn nguyên liệu chính với gói A và gừng nếu có. Xếp vào đĩa cùng rau củ, hấp trong nồi đã sôi khoảng 15–20 phút đến khi chín hoàn toàn. Thêm gói B trước khi dùng.",
  },
  KHO: {
    tools: ["Nồi có nắp", "Nồi cơm"],
    minutes: 35,
    step: "Đảo nguyên liệu chính với gói B 3 phút. Thêm gói A, rau củ và 100 ml nước, đậy nắp kho nhỏ lửa 15–20 phút đến chín hoàn toàn; mở nắp cho sốt sánh lại.",
  },
  OM: {
    tools: ["Nồi có nắp", "Nồi cơm"],
    minutes: 35,
    step: "Làm nóng gói B, đảo nguyên liệu chính 3 phút. Thêm rau củ, gói A và 150 ml nước, đậy nắp om nhỏ lửa 15–20 phút đến chín hoàn toàn, còn một ít sốt.",
  },
  APCHAO: {
    tools: ["Chảo chống dính", "Nồi"],
    minutes: 30,
    step: "Lau ráo nguyên liệu chính. Áp chảo với gói B, lật mặt đến chín hoàn toàn. Gắp ra, xào rau củ với gói A và 30 ml nước 3–5 phút rồi dùng cùng nguyên liệu chính.",
  },
  CANH: {
    tools: ["Nồi", "Muôi"],
    minutes: 30,
    step: "Đun sôi 350 ml nước mỗi phần. Cho nguyên liệu chính và gói A vào nấu chín hoàn toàn, thêm rau củ nấu thêm 3–5 phút. Cho gói B vào cuối; giữ canh nóng đến khi dùng.",
  },
};
export function menuDraftLibrary(
  ingredients: Ingredient[],
  start: string,
): Recipe[] {
  return specs
    .map<Recipe>(([name, protein, method, vegs, base], index) => {
      const quantities: [string, number][] = [
        [base, base === "rice" ? 75 : 180],
        [protein, protein === "tofu" ? 200 : 150],
        ...vegs.map(
          (id) => [id, id === "ginger" ? 10 : 80] as [string, number],
        ),
        ["sauce", 25],
        ["spice", 5],
      ];
      const parts = quantities.map(([ingredientId, quantity]) => {
        const prep =
          ingredientId === "rice"
            ? "Cân gạo khô, đóng riêng"
            : ingredientId === "noodle"
              ? "Bún gạo đã chín, giữ lạnh"
              : ingredientId === "ginger"
                ? "Rửa sạch, thái sợi"
                : ingredientId === "sauce"
                  ? "Đóng sốt riêng, gói A"
                  : ingredientId === "spice"
                    ? "Đóng dầu mè riêng, gói B"
                    : ingredientId === protein
                      ? "Sơ chế sạch, cắt miếng vừa ăn và giữ lạnh riêng"
                      : "Rửa sạch, cắt miếng và để ráo";
        return {
          ingredientId,
          quantity,
          min: ingredientId === "rice" ? 60 : quantity,
          max: ingredientId === "rice" ? 100 : quantity,
          prep,
          ...(["sauce", "spice"].includes(ingredientId)
            ? { packet: ingredientId === "sauce" ? "A" : "B" }
            : {}),
        };
      });
      return {
        id: "menu-library-" + (index + 1),
        name,
        status: "DRAFT",
        version: 1,
        data: {
          image: "/images/kit-open.png",
          description:
            name +
            ". Nguyên liệu được chia theo từng phần; xem định lượng và cách nấu trong hướng dẫn.",
          price: protein === "beef" ? 85000 : 75000,
          minutes: methods[method].minutes,
          difficulty: "MEDIUM",
          tools: methods[method].tools,
          parts,
          steps: [
            "Đối chiếu nhãn nguyên liệu và dị ứng; tách riêng thực phẩm sống với rau củ. Rửa tay và dụng cụ trước khi nấu.",
            base === "rice"
              ? "Vo gạo, thêm nước theo hướng dẫn của nồi và nấu chín."
              : "Đun nước sôi, trụng bún gạo đã chín khoảng 1 phút rồi để ráo.",
            methods[method].step,
            "Kiểm tra toàn bộ nguyên liệu đã chín, chia đúng số phần, dùng ngay sau khi nấu. Không dùng chung dụng cụ của thực phẩm sống cho thành phẩm.",
          ],
          tags: [
            base === "rice" ? "Cơm" : "Bún",
            protein === "tofu" ? "Chay" : "Món Việt",
          ],
          openDays: [addDays(start, Math.floor(index / 2))],
        },
      };
    })
    .filter((r) =>
      r.data.parts.every((p) =>
        ingredients.some(
          (i) => i.id === p.ingredientId && i.data_status === "KNOWN",
        ),
      ),
    );
}

export type MenuStock = {
  day: string;
  ingredient_id: string;
  actual: string | null;
  expected: string;
  reserved: string;
};
export function menuPortions(
  entries: MenuEntry[],
  recipes: Recipe[],
  stock: MenuStock[],
  ingredients: Ingredient[],
) {
  const remaining = new Map(
    stock.map((s) => [
      s.day + "|" + s.ingredient_id,
      Number(s.actual ?? s.expected) - Number(s.reserved),
    ]),
  );
  return entries.map((entry) => {
    const recipe = recipes.find((r) => r.id === entry.recipeId);
    const possible = recipe
      ? Math.max(
          0,
          Math.floor(
            Math.min(
              ...recipe.data.parts.map(
                (p) =>
                  (remaining.get(entry.day + "|" + p.ingredientId) ?? 0) /
                  p.quantity,
              ),
            ),
          ),
        )
      : 0;
    const parts = (recipe?.data.parts ?? []).map((p) => {
      const key = entry.day + "|" + p.ingredientId,
        available = remaining.get(key) ?? 0,
        required = p.quantity * entry.portions;
      remaining.set(key, available - required);
      const ingredient = ingredients.find((i) => i.id === p.ingredientId);
      return {
        ...p,
        name: ingredient?.name ?? p.ingredientId,
        unit: ingredient?.unit ?? "",
        required,
        shortage: Math.max(0, required - Math.max(0, available)),
      };
    });
    return {
      ...entry,
      suggestedPortions: Math.min(entry.portions, possible),
      parts,
    };
  });
}
