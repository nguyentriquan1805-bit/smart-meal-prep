import type { Ingredient } from "./types";

export type CategoryMeta = {
  stt: number;
  name: string;
  subGroup: string;
  examples: string;
  defaultDietaryClass: NonNullable<Ingredient["dietary_class"]>;
  defaultInventoryMode: "DAILY" | "PANTRY";
};

export const CATEGORY_TAXONOMY: readonly CategoryMeta[] = [
  {
    stt: 1,
    name: "Thịt",
    subGroup: "Thịt gia súc",
    examples: "Heo, bò, dê, cừu",
    defaultDietaryClass: "MEAT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 2,
    name: "Gia cầm",
    subGroup: "Thịt gia cầm",
    examples: "Gà, vịt, ngan, chim cút",
    defaultDietaryClass: "MEAT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 3,
    name: "Cá",
    subGroup: "Cá nước ngọt, cá biển",
    examples: "Cá rô phi, cá lóc, cá hồi, cá thu",
    defaultDietaryClass: "FISH",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 4,
    name: "Hải sản",
    subGroup: "Giáp xác, thân mềm",
    examples: "Tôm, cua, ghẹ, mực, bạch tuộc, nghêu",
    defaultDietaryClass: "SEAFOOD",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 5,
    name: "Trứng",
    subGroup: "Trứng gia cầm",
    examples: "Trứng gà, trứng vịt, trứng cút",
    defaultDietaryClass: "EGG",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 6,
    name: "Đạm thực vật",
    subGroup: "Sản phẩm làm món đạm",
    examples: "Đậu hũ, tàu hũ ky, tempeh",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 7,
    name: "Rau",
    subGroup: "Rau ăn lá, thân, hoa",
    examples: "Cải thìa, rau muống, cải bó xôi, bông cải, măng tây",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 8,
    name: "Củ, rễ",
    subGroup: "Củ và rễ dùng nấu ăn",
    examples: "Cà rốt, củ cải, củ dền, su hào",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 9,
    name: "Quả dùng nấu ăn",
    subGroup: "Rau ăn quả",
    examples: "Cà chua, bí đỏ, bí xanh, cà tím, đậu bắp",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 10,
    name: "Nấm",
    subGroup: "Nấm ăn",
    examples: "Nấm hương, nấm bào ngư, nấm kim châm",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 11,
    name: "Ngũ cốc và tinh bột",
    subGroup: "Gạo, hạt ngũ cốc, củ giàu tinh bột",
    examples: "Gạo, yến mạch, ngô, khoai tây, khoai lang",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "PANTRY",
  },
  {
    stt: 12,
    name: "Bún, mì và bánh",
    subGroup: "Sản phẩm tinh bột đã chế biến",
    examples: "Bún, phở, mì, miến, nui, bánh mì, bánh tráng",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 13,
    name: "Các loại đậu, hạt",
    subGroup: "Đậu nguyên hạt, hạt và quả hạch",
    examples: "Đậu xanh, đậu đỏ, đậu gà, đậu phộng, mè, hạt điều",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "PANTRY",
  },
  {
    stt: 14,
    name: "Sữa và sản phẩm từ sữa",
    subGroup: "Nguyên liệu từ sữa động vật",
    examples: "Sữa, sữa chua, phô mai, bơ sữa, kem",
    defaultDietaryClass: "DAIRY",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 15,
    name: "Trái cây",
    subGroup: "Trái cây dùng ăn hoặc chế biến",
    examples: "Chuối, táo, xoài, dứa, cam, chanh",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 16,
    name: "Rau thơm và gia vị tươi",
    subGroup: "Nguyên liệu tạo mùi, vị",
    examples: "Hành, tỏi, gừng, sả, ớt, ngò, húng quế",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 17,
    name: "Gia vị khô",
    subGroup: "Gia vị dạng hạt, bột hoặc khô",
    examples: "Muối, đường, tiêu, quế, hồi, bột nghệ",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "PANTRY",
  },
  {
    stt: 18,
    name: "Gia vị lỏng và chất nêm",
    subGroup: "Nguyên liệu nêm dạng lỏng, sệt",
    examples: "Nước mắm, nước tương, giấm, dầu hào, tương ớt",
    defaultDietaryClass: "UNKNOWN",
    defaultInventoryMode: "PANTRY",
  },
  {
    stt: 19,
    name: "Dầu và chất béo",
    subGroup: "Dầu, mỡ dùng chế biến",
    examples: "Dầu ăn, dầu olive, dầu mè, mỡ heo",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "PANTRY",
  },
  {
    stt: 20,
    name: "Sốt và nước dùng",
    subGroup: "Hỗn hợp có công thức/thành phần",
    examples: "Sốt ướp, sốt salad, nước dùng gà, nước dùng bò",
    defaultDietaryClass: "UNKNOWN",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 21,
    name: "Thực phẩm chế biến, bảo quản",
    subGroup: "Nguyên liệu đã chế biến thành sản phẩm",
    examples: "Xúc xích, chả, giò, cá hộp, dưa chua",
    defaultDietaryClass: "UNKNOWN",
    defaultInventoryMode: "DAILY",
  },
  {
    stt: 22,
    name: "Bột và nguyên liệu làm bánh",
    subGroup: "Bột, chất tạo nở, tạo cấu trúc",
    examples: "Bột mì, bột năng, bột bắp, men, bột nở",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "PANTRY",
  },
  {
    stt: 23,
    name: "Nguyên liệu bổ trợ",
    subGroup: "Nguyên liệu khác tham gia công thức",
    examples: "Nước, rong biển, nước cốt dừa",
    defaultDietaryClass: "PLANT",
    defaultInventoryMode: "PANTRY",
  },
] as const;

export const CATEGORY_PRESETS = CATEGORY_TAXONOMY.map((c) => c.name);

export function categoryOrderIndex(category?: string): number {
  const idx = CATEGORY_TAXONOMY.findIndex((c) => c.name === category);
  return idx === -1 ? 999 : idx;
}

export function categoryBadgeLabel(category?: string): string {
  const found = CATEGORY_TAXONOMY.find((c) => c.name === category);
  return found ? `${found.stt}. ${found.name}` : category || "Chưa phân nhóm";
}

function normCat(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/^\d+\.\s*/, "")
    .trim();
}

export function findCategoryMeta(category?: string): CategoryMeta | undefined {
  const clean = String(category ?? "").trim();
  if (!clean) return undefined;
  const target = normCat(clean);
  return CATEGORY_TAXONOMY.find(
    (c) => c.name === clean || normCat(c.name) === target,
  );
}

export const DISCRETE_UNIT_PRESETS = [
  "gói",
  "quả",
  "củ",
  "trái",
  "bó",
  "hộp",
  "chai",
  "lon",
  "túi",
  "miếng",
] as const;

export const UNIT_PRESETS = ["g", "ml", ...DISCRETE_UNIT_PRESETS] as const;

export const DIETARY_CLASS_OPTIONS = [
  ["UNKNOWN", "Chưa xác định"],
  ["PLANT", "Thực vật"],
  ["MEAT", "Thịt / gia cầm"],
  ["FISH", "Cá / nước dùng có cá"],
  ["SEAFOOD", "Hải sản khác"],
  ["EGG", "Trứng"],
  ["DAIRY", "Sữa"],
] as const;

export function isMassOrVolumeUnit(unit: string) {
  return unit === "g" || unit === "ml";
}

export function categoryOptions(ingredients: Pick<Ingredient, "category">[]) {
  const existing = ingredients
    .map((i) => i.category?.trim())
    .filter(
      (c): c is string =>
        Boolean(c && c !== "Chưa phân nhóm" && c !== "Mới thêm từ Excel"),
    );
  return [...new Set([...CATEGORY_PRESETS, ...existing])];
}

export type ReceiptUnitOption = {
  unit: string;
  factor: number;
  label: string;
};

export function receiptUnitOptions(
  ingredient?: Pick<Ingredient, "unit" | "conversions">,
): ReceiptUnitOption[] {
  if (!ingredient)
    return [{ unit: "đơn vị chuẩn", factor: 1, label: "đơn vị chuẩn" }];
  const list: ReceiptUnitOption[] = [
    { unit: ingredient.unit, factor: 1, label: ingredient.unit },
  ];
  if (ingredient.unit === "g") {
    list.push({ unit: "kg", factor: 1000, label: "kg (= 1.000 g)" });
  } else if (ingredient.unit === "ml") {
    list.push({ unit: "lít", factor: 1000, label: "lít (= 1.000 ml)" });
  }
  for (const c of ingredient.conversions ?? []) {
    const u = c.unit?.trim();
    if (
      u &&
      c.factor > 0 &&
      !list.some((x) => x.unit.toLowerCase() === u.toLowerCase())
    ) {
      list.push({
        unit: u,
        factor: c.factor,
        label: `${u} (= ${c.factor.toLocaleString("vi-VN")} ${ingredient.unit})`,
      });
    }
  }
  return list;
}

export type InferredIngredientDefaults = {
  category: string;
  dietaryClass: NonNullable<Ingredient["dietary_class"]>;
  inventoryMode: "DAILY" | "PANTRY";
  allergens: string[];
};

function foldVi(text: string) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Deterministic fallback classifier mapping Vietnamese ingredient names into the 23 categories. */
export function inferIngredientDefaults(
  name: string,
): InferredIngredientDefaults {
  const n = foldVi(name);
  const nfcLower = name.normalize("NFC").toLowerCase();

  // 20. Sốt và nước dùng
  if (/\b(nuoc dung|nuoc ham|cot lau|cot pho|sot uop|sot salad|nuoc sot|sot )\b/.test(n) || /^sot\b/.test(n)) {
    return {
      category: "Sốt và nước dùng",
      dietaryClass: /\b(ga|bo|heo|xuong)\b/.test(n)
        ? "MEAT"
        : /\bca\b/.test(n)
          ? "FISH"
          : "UNKNOWN",
      inventoryMode: /\b(nuoc dung|nuoc ham)\b/.test(n) ? "DAILY" : "PANTRY",
      allergens: /\b(nuoc tuong|dau nanh)\b/.test(n) ? ["Đậu nành"] : [],
    };
  }

  // 19. Dầu và chất béo
  if (/\b(dau an|dau me|dau o liu|dau olive|dau phong|dau thuc vat|mo heo|mo ga)\b/.test(n)) {
    return {
      category: "Dầu và chất béo",
      dietaryClass: /\bmo (heo|ga)\b/.test(n) ? "MEAT" : "PLANT",
      inventoryMode: "PANTRY",
      allergens: /\bdau me\b/.test(n) ? ["Mè"] : /\bdau phong\b/.test(n) ? ["Đậu phộng"] : [],
    };
  }

  // 18. Gia vị lỏng và chất nêm
  if (/\b(nuoc mam|mam tom|mam nem|mam ruoc|mam tep)\b/.test(n)) {
    return {
      category: "Gia vị lỏng và chất nêm",
      dietaryClass: "FISH",
      inventoryMode: "PANTRY",
      allergens: ["Cá"],
    };
  }
  if (/\b(nuoc tuong|xi dau|giam|dau hao|tuong ot|tuong ca|tuong den|tuong ban|sa te|mayonnaise|mat ong)\b/.test(n)) {
    return {
      category: "Gia vị lỏng và chất nêm",
      dietaryClass: /\b(nuoc tuong|xi dau|giam|tuong ca)\b/.test(n) ? "PLANT" : "UNKNOWN",
      inventoryMode: "PANTRY",
      allergens: /\b(nuoc tuong|xi dau)\b/.test(n) ? ["Đậu nành"] : [],
    };
  }

  // 17. Gia vị khô
  if (
    /^(tieu|que|hoi)$/.test(n) ||
    /\b(muoi|duong|hat tieu|tieu xay|bot tieu|tieu den|tieu trang|tieu xanh|tieu so|hoa hoi|vo que|bot que|thao qua|bot nghe|ngu vi huong|ot bot|toi bot|bot ngot|mi chinh|hat nem)\b/.test(
      n,
    )
  ) {
    return {
      category: "Gia vị khô",
      dietaryClass: /\bhat nem\b/.test(n) ? "UNKNOWN" : "PLANT",
      inventoryMode: "PANTRY",
      allergens: [],
    };
  }

  // 22. Bột và nguyên liệu làm bánh
  if (/\b(bot mi|bot nang|bot bap|bot gao|bot nep|bot chien|bot no|men no|banking)\b/.test(n)) {
    return {
      category: "Bột và nguyên liệu làm bánh",
      dietaryClass: "PLANT",
      inventoryMode: "PANTRY",
      allergens: /\bbot mi\b/.test(n) ? ["Lúa mì"] : [],
    };
  }

  // 21. Thực phẩm chế biến, bảo quản
  if (/\b(xuc xich|cha lua|gio lua|gio thu|lap xuong|pate|thit hop|ca hop|dua chua|dua cai|kim chi|cha ca|bo vien|ca vien)\b/.test(n)) {
    return {
      category: "Thực phẩm chế biến, bảo quản",
      dietaryClass: /\b(dua chua|dua cai|kim chi)\b/.test(n)
        ? "PLANT"
        : /\b(cha ca|ca vien|ca hop)\b/.test(n)
          ? "FISH"
          : "MEAT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 5. Trứng
  if (/\btrung\b/.test(n) && !/\btrung ca\b/.test(n)) {
    return {
      category: "Trứng",
      dietaryClass: "EGG",
      inventoryMode: "DAILY",
      allergens: ["Trứng"],
    };
  }

  // 14. Sữa và sản phẩm từ sữa
  const isButter = /\bbơ\b/i.test(nfcLower) && !/\b(bơ sáp|quả bơ|trái bơ)\b/i.test(nfcLower);
  if (
    /\b(sua tuoi|sua chua|sua dac|pho mai|cheese|whipping|kem tuoi|bo sua|bo lat)\b/.test(n) ||
    (isButter && /\b(sua|lat|phap|tuong an)\b/.test(n))
  ) {
    return {
      category: "Sữa và sản phẩm từ sữa",
      dietaryClass: "DAIRY",
      inventoryMode: "DAILY",
      allergens: ["Sữa"],
    };
  }

  // 2. Gia cầm
  if (/\b(ga|uc ga|dui ga|canh ga|vit|ngan|ngong|chim cut|bo cau)\b/.test(n) && !/\bdau ga\b/.test(n)) {
    return {
      category: "Gia cầm",
      dietaryClass: "MEAT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 1. Thịt (gia súc)
  const isAvocado = /(?:^|[\s,./-])bơ(?:$|[\s,./-])/.test(nfcLower) && !/\b(thit|sua)\b/.test(n);
  const isBeef =
    /(?:^|[\s,./-])bò(?:$|[\s,./-])/.test(nfcLower) ||
    /\b(thit bo|ba chi bo|bap bo|gau bo|nam bo|than bo)\b/.test(n);
  if (
    !isAvocado &&
    (isBeef ||
      /\b(thit|heo|lon|ba roi|ba chi|suon|nac dam|nac vai|mong gio|chan gio|de|cuu)\b/.test(
        n,
      ))
  ) {
    return {
      category: "Thịt",
      dietaryClass: "MEAT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 3. Cá
  const hasFishAccent = /(?:^|[\s,./-])cá(?:$|[\s,./-])/.test(nfcLower);
  if (
    hasFishAccent ||
    /\b(ca ro phi|ca loc|ca hoi|ca thu|ca basa|ca dieu hong|ca ngu|ca nuc|ca tre|ca chep|ca ro|ca bong|luon)\b/.test(
      n,
    )
  ) {
    return {
      category: "Cá",
      dietaryClass: "FISH",
      inventoryMode: "DAILY",
      allergens: ["Cá"],
    };
  }

  // 4. Hải sản
  if (
    /\b(tom|muc|bach tuoc|cua|ghe|ngheu|ngao|so|oc|hau|hai san)\b/.test(n)
  ) {
    return {
      category: "Hải sản",
      dietaryClass: "SEAFOOD",
      inventoryMode: "DAILY",
      allergens: ["Giáp xác"],
    };
  }

  // 6. Đạm thực vật
  if (/\b(dau hu|dau phu|tau hu|tempeh|suon non chay)\b/.test(n)) {
    return {
      category: "Đạm thực vật",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: ["Đậu nành"],
    };
  }

  // 10. Nấm
  if (/\bnam\b/.test(n) && !/\bnuoc mam\b/.test(n)) {
    return {
      category: "Nấm",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 12. Bún, mì và bánh
  if (/\b(bun|pho|mi|mien|nui|banh mi|banh trang|banh canh|hu tieu)\b/.test(n)) {
    return {
      category: "Bún, mì và bánh",
      dietaryClass: "PLANT",
      inventoryMode: /\b(kho|goi)\b/.test(n) ? "PANTRY" : "DAILY",
      allergens: /\b(banh mi|mi goi|mi trung)\b/.test(n) ? ["Lúa mì"] : [],
    };
  }

  // 11. Ngũ cốc và tinh bột
  if (/\b(gao|yen mach|ngo|bap my|bap nep|khoai tay|khoai lang|khoai mon|hat sen)\b/.test(n)) {
    return {
      category: "Ngũ cốc và tinh bột",
      dietaryClass: "PLANT",
      inventoryMode: /\b(gao|yen mach)\b/.test(n) ? "PANTRY" : "DAILY",
      allergens: [],
    };
  }

  // 13. Các loại đậu, hạt
  if (/\b(dau xanh|dau do|dau den|dau ga|dau phong|lac|me|vung|hat dieu|hanh nhan|oc cho|hat chia)\b/.test(n)) {
    return {
      category: "Các loại đậu, hạt",
      dietaryClass: "PLANT",
      inventoryMode: "PANTRY",
      allergens: /\b(dau phong|lac)\b/.test(n)
        ? ["Đậu phộng"]
        : /\b(me|vung)\b/.test(n)
          ? ["Mè"]
          : [],
    };
  }

  // 16. Rau thơm và gia vị tươi
  if (/\b(hanh la|hanh tim|hanh tay|toi|gung|sa|ot|ngo|mui|hung que|hung lui|rau ram|tia to|la lot|kinh gioi|thi la|rieng|nghe tuoi)\b/.test(n)) {
    return {
      category: "Rau thơm và gia vị tươi",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 8. Củ, rễ
  if (/\b(ca rot|cu cai|cu den|su hao|cu san|cu nang|mang)\b/.test(n)) {
    return {
      category: "Củ, rễ",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 9. Quả dùng nấu ăn
  if (/\b(ca chua|bi do|bi xanh|bi dao|bi ngoi|bau|muop|kho qua|ca tim|dau bap|dua leo|dua chuot|su su|ot chuong|dau que|dau co ve)\b/.test(n)) {
    return {
      category: "Quả dùng nấu ăn",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 15. Trái cây
  if (isAvocado || /\b(chuoi|tao|xoai|dua|thom|khom|cam|chanh|tac|quat|buoi|thanh long|oi|du du|man|le)\b/.test(n)) {
    return {
      category: "Trái cây",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 7. Rau (lá, thân, hoa)
  if (/\b(rau|cai|xa lach|bong cai|sup lo|bap cai|mang tay|gia do|rau muong|mong toi|rau den|tan o|he)\b/.test(n)) {
    return {
      category: "Rau",
      dietaryClass: "PLANT",
      inventoryMode: "DAILY",
      allergens: [],
    };
  }

  // 23. Nguyên liệu bổ trợ
  if (/\b(nuoc loc|nuoc dua|nuoc cot dua|rong bien|tao bien|moc nhi|nam meo)\b/.test(n)) {
    return {
      category: "Nguyên liệu bổ trợ",
      dietaryClass: "PLANT",
      inventoryMode: "PANTRY",
      allergens: [],
    };
  }

  return {
    category: "Chưa phân nhóm",
    dietaryClass: "UNKNOWN",
    inventoryMode: "DAILY",
    allergens: [],
  };
}
