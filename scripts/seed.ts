import nextEnv from "@next/env";
const { loadEnvConfig } = nextEnv;
import { hashPassword } from "../src/lib/password";
import { today, addDays, calculateMeal, totals } from "../src/lib/domain";
import type { Recipe, Ingredient } from "../src/lib/types";
loadEnvConfig(process.cwd());
const { pool, transaction } = await import("../src/lib/db");
const days = Array.from({ length: 28 }, (_, i) => addDays(today(), i + 1));
const ingredients = [
  ["rice", "Gạo tẻ", "g", 360, [], [], 5],
  ["beef", "Thịt bò", "g", 200, [], [], 5],
  ["chicken", "Thịt gà", "g", 165, [], [], 5],
  ["fish", "Phi lê cá", "g", 120, ["Cá"], [], 5],
  ["shrimp", "Tôm bóc vỏ", "g", 99, ["Giáp xác"], [], 5],
  ["tofu", "Đậu hũ", "g", 76, ["Đậu nành"], [], 5],
  ["noodle", "Bún gạo", "g", 110, [], [], 10],
  ["mushroom", "Nấm bào ngư", "g", 33, [], [], 5],
  ["greens", "Cải thìa", "g", 13, [], [], 5],
  ["broccoli", "Bông cải xanh", "g", 34, [], [], 5],
  ["carrot", "Cà rốt", "g", 41, [], [], 5],
  ["tomato", "Cà chua", "g", 18, [], [], 5],
  ["ginger", "Gừng", "g", 80, [], [], 5],
  [
    "sauce",
    "Sốt A · nước tương",
    "g",
    90,
    ["Đậu nành", "Lúa mì"],
    ["Nước tương", "Đường", "Tỏi"],
    25,
  ],
  ["spice", "Gia vị B · dầu mè", "g", 884, ["Mè"], ["Dầu mè"], 5],
  ["broth", "Nước dùng sả", "ml", 12, ["Cá"], ["Nước", "Sả", "Nước mắm"], 50],
] as const;
type PartSeed = [string, number, string, string?];
function recipe(
  id: string,
  name: string,
  image: string,
  price: number,
  minutes: number,
  parts: PartSeed[],
  tags: string[],
  description: string,
): Recipe {
  return {
    id,
    name,
    status: "DRAFT",
    version: 1,
    data: {
      image: `/images/${image}.png`,
      price,
      minutes,
      difficulty: minutes <= 20 ? "EASY" : "MEDIUM",
      tools: ["Chảo chống dính", "Nồi cơm", "Đũa và muỗng"],
      parts: parts.map(([ingredientId, quantity, prep, packet]) => ({
        ingredientId,
        quantity,
        min: ingredientId === "rice" ? 60 : quantity,
        max: ingredientId === "rice" ? 100 : quantity,
        prep,
        packet,
      })),
      steps: [
        `Kiểm tra các hộp nguyên liệu của ${name.toLowerCase()}. Bảo quản lạnh và dùng trong ngày dự kiến nấu.`,
        parts.some((p) => p[0] === "rice")
          ? "Vo gạo đã chia và nấu cùng nước theo mức của nồi cơm."
          : "Đun nước dùng trong nồi đến sôi, cho bún vào làm nóng.",
        `Làm nóng chảo với gói B. Cho ${parts[0][0] === "beef" ? "thịt bò" : parts[0][0] === "chicken" ? "thịt gà" : "nguyên liệu chính"} vào, đảo chín rồi thêm rau củ. Thực phẩm phải được nấu chín hoàn toàn.`,
        `Thêm toàn bộ gói sốt A, đảo đều 2–3 phút. Chia thành ${"số phần đã đặt"} và thưởng thức ngay.`,
      ],
      tags,
      openDays: days,
      description,
    },
  };
}
const recipes = [
  recipe(
    "bo-xao-nam-standard",
    "Cơm bò xào nấm",
    "bo-nam",
    79000,
    20,
    [
      ["beef", 130, "Thái lát mỏng"],
      ["rice", 85, "Gạo khô đã cân"],
      ["mushroom", 90, "Tách sợi"],
      ["greens", 100, "Rửa sạch, cắt khúc"],
      ["carrot", 30, "Thái lát"],
      ["sauce", 25, "Gói sốt kín", "A"],
      ["spice", 5, "Gói dầu kín", "B"],
    ],
    ["Món Việt", "Thịt bò"],
    "Thịt bò mềm, nấm bào ngư và cải thìa. Một bữa cơm quen, vừa đủ cho buổi tối.",
  ),
  recipe(
    "bun-bo-hue",
    "Bún bò Huế",
    "bun-bo",
    85000,
    25,
    [
      ["beef", 130, "Thái lát"],
      ["noodle", 220, "Bún tươi đã chia"],
      ["greens", 80, "Rửa sạch"],
      ["broth", 400, "Nước dùng đóng túi", "A"],
      ["spice", 5, "Dầu mè đóng gói", "B"],
    ],
    ["Món Việt", "Thịt bò"],
    "Bún bò cùng nước dùng sả. Bộ kit đã chia riêng nước dùng và phần bún.",
  ),
  recipe(
    "ga-kho-gung",
    "Cơm gà kho gừng",
    "ga-gung",
    72000,
    25,
    [
      ["chicken", 160, "Cắt miếng"],
      ["rice", 85, "Gạo khô"],
      ["ginger", 15, "Thái sợi"],
      ["greens", 130, "Rửa sạch"],
      ["sauce", 25, "Sốt kho", "A"],
      ["spice", 5, "Dầu mè", "B"],
    ],
    ["Món Việt", "Thịt gà"],
    "Gà kho thơm gừng, cải thìa và cơm trắng. Dễ nấu trong một chiếc chảo.",
  ),
  recipe(
    "ca-sot-ca",
    "Cơm cá sốt cà chua",
    "ca-chua",
    79000,
    20,
    [
      ["fish", 160, "Phi lê sạch"],
      ["rice", 85, "Gạo khô"],
      ["tomato", 130, "Cắt hạt lựu"],
      ["broccoli", 100, "Tách bông"],
      ["sauce", 25, "Sốt nền", "A"],
      ["spice", 5, "Dầu mè", "B"],
    ],
    ["Món Việt", "Cá"],
    "Cá phi lê áp chảo với sốt cà chua và bông cải xanh.",
  ),
  recipe(
    "dau-hu-nam",
    "Cơm đậu hũ om nấm",
    "dau-hu",
    65000,
    15,
    [
      ["tofu", 180, "Cắt vuông"],
      ["rice", 85, "Gạo khô"],
      ["mushroom", 100, "Tách sợi"],
      ["greens", 120, "Rửa sạch"],
      ["sauce", 25, "Nước tương", "A"],
      ["spice", 5, "Dầu mè", "B"],
    ],
    ["Món chay"],
    "Đậu hũ, nấm bào ngư và cải thìa trong sốt nước tương dịu.",
  ),
  recipe(
    "tom-rau-cu",
    "Cơm tôm xào rau củ",
    "tom",
    89000,
    20,
    [
      ["shrimp", 150, "Bóc vỏ, bỏ chỉ"],
      ["rice", 85, "Gạo khô"],
      ["broccoli", 120, "Tách bông"],
      ["carrot", 70, "Thái lát"],
      ["sauce", 25, "Sốt xào", "A"],
      ["spice", 5, "Dầu mè", "B"],
    ],
    ["Món Việt", "Hải sản"],
    "Tôm bóc vỏ cùng rau củ nhiều màu. Sẵn sàng cho một bữa tối nhẹ nhàng.",
  ),
  recipe(
    "bo-xao-nam-it-com",
    "Cơm bò xào nấm · ít cơm",
    "bo-nam",
    76000,
    20,
    [
      ["beef", 130, "Thái lát"],
      ["rice", 60, "Gạo khô"],
      ["mushroom", 120, "Tách sợi"],
      ["greens", 140, "Cắt khúc"],
      ["sauce", 25, "Sốt xào", "A"],
      ["spice", 5, "Dầu mè", "B"],
    ],
    ["Món Việt", "Thịt bò"],
    "Biến thể đã duyệt với nhiều rau và phần gạo nhỏ hơn.",
  ),
  recipe(
    "ga-gung-it-cay",
    "Cơm gà kho gừng · dịu vị",
    "ga-gung",
    74000,
    25,
    [
      ["chicken", 160, "Cắt miếng"],
      ["rice", 85, "Gạo khô"],
      ["ginger", 5, "Gừng ít hơn"],
      ["greens", 150, "Rửa sạch"],
      ["sauce", 25, "Sốt kho dịu", "A"],
      ["spice", 5, "Dầu mè", "B"],
    ],
    ["Món Việt", "Thịt gà"],
    "Biến thể ít gừng được bếp duyệt sẵn, cùng rau xanh thêm phần.",
  ),
  recipe(
    "ca-demo-ngung-ban",
    "Cơm cá · mẫu đã ngừng bán",
    "ca-chua",
    81000,
    20,
    [
      ["fish", 160, "Phi lê"],
      ["rice", 85, "Gạo khô"],
      ["tomato", 130, "Cắt nhỏ"],
      ["sauce", 25, "Sốt", "A"],
      ["spice", 5, "Dầu", "B"],
    ],
    ["Cá"],
    "Mẫu kiểm thử ngừng bán, chỉ xuất hiện trong plan demo cũ.",
  ),
];
await transaction(async (db) => {
  for (const [id, email, name, role] of [
    ["demo-customer", "khach@mealprep.vn", "An Nguyễn", "CUSTOMER"],
    ["demo-kitchen", "bep@mealprep.vn", "Bếp Smart Meal-Prep", "KITCHEN"],
    ["demo-other", "khac@mealprep.vn", "Khách khác", "CUSTOMER"],
  ])
    await db.query(
      "INSERT INTO users(id,email,name,password_hash,role,kitchen_permissions) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO NOTHING",
      [id, email, name, hashPassword("Mealprep123!"), role, role==='KITCHEN'?['RECEIVE','RECIPE','MENU','PREP','DISPATCH','MANAGE']:[]],
    );
  for (const [
    id,
    name,
    unit,
    kcal,
    allergens,
    constituents,
    step,
  ] of ingredients) {
    const categoryMap: Record<string, string> = {
      beef: "Thịt",
      chicken: "Gia cầm",
      fish: "Cá",
      shrimp: "Hải sản",
      tofu: "Đạm thực vật",
      mushroom: "Nấm",
      greens: "Rau",
      broccoli: "Rau",
      carrot: "Củ, rễ",
      tomato: "Quả dùng nấu ăn",
      ginger: "Rau thơm và gia vị tươi",
      rice: "Ngũ cốc và tinh bột",
      noodle: "Bún, mì và bánh",
      broth: "Sốt và nước dùng",
      sauce: "Gia vị lỏng và chất nêm",
      spice: "Dầu và chất béo",
    };
    const category = categoryMap[id] ?? "Nguyên liệu bổ trợ";
    await db.query(
      "INSERT INTO ingredients(id,name,category,unit,kcal_100,allergens,constituents,source,step,dietary_class) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(id) DO UPDATE SET archived_at=NULL, category=CASE WHEN ingredients.category IN ('Chưa phân nhóm','Thịt & Gia cầm','Cá & Hải sản','Rau củ & Thảo mộc','Tinh bột & Bún/Gạo','Đậu & Nấm','Nước dùng & Sốt','Gia vị & Dầu','Mới thêm từ Excel') THEN EXCLUDED.category ELSE ingredients.category END",
      [
        id,
        name,
        category,
        unit,
        kcal,
        allergens,
        constituents,
        "Dữ liệu demo tham chiếu USDA FoodData Central; chưa thay thế phân tích thành phẩm.",
        step,
        ["beef", "chicken"].includes(id)
          ? "MEAT"
          : ["fish", "broth"].includes(id)
            ? "FISH"
            : id === "shrimp"
              ? "SEAFOOD"
              : "PLANT",
      ],
    );
  }
  for (const userId of ["demo-customer", "demo-other"]) {
    await db.query(
      "INSERT INTO personalization_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING",
      [userId],
    );
    const first = !(
      await db.query(
        "SELECT 1 FROM personalization_ledger WHERE user_id=$1 AND request_id='seed-demo'",
        [userId],
      )
    ).rowCount;
    if (first) {
      await db.query(
        "UPDATE personalization_wallets SET plan_credits=plan_credits+20,swap_credits=swap_credits+40 WHERE user_id=$1",
        [userId],
      );
      await db.query(
        "INSERT INTO personalization_ledger(id,user_id,request_id,kind,plan_delta,swap_delta,description) VALUES($1,$2,'seed-demo','REDEEM',20,40,'Lượt mẫu dành riêng cho tài khoản demo')",
        [`seed-${userId}`, userId],
      );
    }
  }
  for (const day of days) {
    for (const [id] of ingredients)
      await db.query(
        "INSERT INTO ingredient_stock(day,ingredient_id,expected,actual) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [
          day,
          id,
          id === "spice" ? 5000 : 50000,
          day === days[5] && id === "beef" ? 250 : null,
        ],
      );
    for (const shift of ["LUNCH", "EVENING"])
      await db.query(
        "INSERT INTO delivery_shifts(day,shift,capacity) VALUES($1,$2,40) ON CONFLICT DO NOTHING",
        [day, shift],
      );
  }
  for (const r of recipes)
    await db.query(
      "INSERT INTO recipes(id,name,status,version,data) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO UPDATE SET data=jsonb_set(recipes.data,'{openDays}',$6::jsonb)",
      [r.id, r.name, r.status, r.version, r.data, JSON.stringify(days)],
    );
  for (const [id, name, rs, p1, p2, image, description] of [
    [
      "ba-bua-toi",
      "Ba bữa tối món Việt",
      ["bo-xao-nam-standard", "ga-kho-gung", "ca-sot-ca"],
      219000,
      399000,
      "kit-three",
      "Ba bữa tối quen nhà: bò xào nấm, gà kho gừng và cá sốt cà chua.",
    ],
    [
      "nam-bua-toi",
      "Năm bữa tối trong tuần",
      [
        "ga-kho-gung",
        "bo-xao-nam-standard",
        "ca-sot-ca",
        "dau-hu-nam",
        "tom-rau-cu",
      ],
      369000,
      689000,
      "kit-five",
      "Trọn năm bữa tối luân phiên thịt, cá, đậu hũ và tôm.",
    ],
  ])
    await db.query(
      "INSERT INTO meal_kits(id,name,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=jsonb_set(meal_kits.data,'{openDays}',$4::jsonb)",
      [
        id,
        name,
        {
          recipes: rs,
          price1: p1,
          price2: p2,
          image: `/images/${image}.png`,
          description,
          openDays: days.slice(0, 21),
        },
        JSON.stringify(days.slice(0, 21)),
      ],
    );
  const ing = (await db.query("SELECT * FROM ingredients"))
    .rows as Ingredient[];
  await db.query(
    "INSERT INTO sessions(token_hash,expires_at,user_id) VALUES('seed-session',now()+interval '365 days','demo-customer') ON CONFLICT DO NOTHING",
  );
  const stale = totals({
    source: "PERSONALIZED",
    title: "Plan mẫu · món ngừng bán",
    servings: 1,
    meals: [
      calculateMeal(recipes[8], ing, 1, { day: days[0], meal: "DINNER" }),
    ],
    subtotal: 0,
    shipping: 0,
    total: 0,
    aiStatus: "Gợi ý theo tiêu chí",
  });
  await db.query(
    "INSERT INTO plans(id,session_hash,user_id,data,expires_at) VALUES('demo-ngung-ban','seed-session','demo-customer',$1,now()+interval '28 days') ON CONFLICT(id) DO UPDATE SET data=excluded.data,expires_at=excluded.expires_at",
    [stale],
  );
  await db.query(
    "UPDATE recipes SET status='APPROVED' WHERE id='ca-demo-ngung-ban'",
  );
});
console.log(
  `Seed ready, 8 selling recipes, 2 kits, 28 days from ${days[0]}. Shortage: beef 250 g on ${days[5]}. Stale plan: /plan/demo-ngung-ban. Demo password: Mealprep123!`,
);
await pool.end();
