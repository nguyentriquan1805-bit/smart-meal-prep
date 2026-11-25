import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSourceIngredient,
  parseSourceRecipe,
  sourceUrl,
  sourceSearchLinks,
  suggestSourceMappings,
  recipeFromSource,
  webMenuCandidates,
  fetchSourceText,
} from "../src/lib/recipe-source";
import type { Ingredient, Recipe } from "../src/lib/types";
import { proteinSearchTerms } from "../src/lib/recipe-discovery";
import {
  sealSourcePreview,
  openSourcePreview,
} from "../src/lib/source-preview";
import { recipeMatches } from "../src/lib/domain";
import {
  sourceIngredientIssues,
  ingredientNamesMatch,
} from "../src/lib/ingredient-match";
// Synthetic contract fixtures; no copied publisher instructions.
const inventory: Ingredient[] = [
  {
    id: "rice",
    name: "Gạo",
    unit: "g",
    kcal_100: 350,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "QA",
    step: 5,
  },
  {
    id: "carrot",
    name: "Cà rốt",
    unit: "g",
    kcal_100: 30,
    allergens: [],
    constituents: [],
    data_status: "KNOWN",
    source: "QA",
    step: 5,
  },
];
const schema = {
  "@type": "Recipe",
  name: "Món kiểm thử",
  recipeYield: "4 người",
  totalTime: "PT1H5M",
  recipeIngredient: ["Gạo 300g", "Cà rốt 100g"],
  recipeInstructions: [
    { text: "Bước kiểm thử sơ chế." },
    { text: "Bước kiểm thử nấu chín." },
    { text: "Bước kiểm thử chia phần." },
  ],
};
const html = `<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
const address = "https://monngonmoingay.com/mon-kiem-thu/";
test("Khớp nguyên liệu giữ dấu tiếng Việt: bơ khác bò, cà khác cá", () => {
  assert.equal(ingredientNamesMatch("Bơ", "Bò"), false);
  assert.equal(ingredientNamesMatch("Cà", "Cá"), false);
  assert.equal(ingredientNamesMatch("  CÀ RỐT ", "Cà rốt"), true);
});
test("Chọn nhóm đạm trước; cà rốt không bị hiểu nhầm thành cá; preview chỉ dùng đúng chủ phiên", () => {
  assert.deepEqual(
    proteinSearchTerms([
      { ...inventory[0], name: "Thịt heo", dietary_class: "MEAT" },
      { ...inventory[0], name: "Ức gà", dietary_class: "MEAT" },
      { ...inventory[0], name: "Thịt bò", dietary_class: "MEAT" },
      { ...inventory[0], name: "Cá phi lê", dietary_class: "FISH" },
      { ...inventory[1], dietary_class: "PLANT" },
    ]),
    ["heo", "gà", "bò", "cá"],
  );
  const source = parseSourceRecipe(html, address),
    token = sealSourcePreview(source, "one");
  assert.equal(openSourcePreview(token, "one").id, source.id);
  assert.throws(() => openSourcePreview(token, "other"));
  assert.throws(() => openSourcePreview(token.slice(0, -3) + "xxx", "one"));
});
test("Thời gian khách trả lời là điều kiện bắt buộc, gồm tổng chuẩn bị và nấu của nguồn", () => {
  const source = parseSourceRecipe(html, address);
  assert.equal(source.minutes, 65);
  const data = recipeFromSource(
    source,
    suggestSourceMappings(source, inventory),
    4,
    inventory,
    {
      price: 70000,
      minutes: 65,
      tools: ["Nồi"],
      steps: ["Sơ chế món.", "Nấu món chín.", "Chia đủ phần."],
      day: "2099-01-01",
    },
  );
  const recipe: Recipe = {
    id: "slow",
    name: source.name,
    status: "SELLING",
    version: 1,
    data,
  };
  assert.equal(
    recipeMatches(
      recipe,
      {
        servings: 1,
        likes: [],
        dislikes: [],
        avoid: [],
        minutes: 30,
        budget: 100000,
      },
      inventory,
    ),
    false,
  );
});
test("HTTP source chỉ cho host cố định, không redirect/URL nội bộ hoặc query tùy ý", async () => {
  for (const bad of [
    "http://monngonmoingay.com/mon/",
    "https://127.0.0.1/mon/",
    "https://monngonmoingay.com.evil.test/mon/",
    "https://u:p@monngonmoingay.com/mon/",
    address + "?next=http://localhost",
    "https://monngonmoingay.com/wp-admin/",
  ])
    assert.throws(() => sourceUrl(bad));
  assert.equal(sourceUrl("/?s=g%C3%A0", true).searchParams.get("s"), "gà");
  let redirect: RequestRedirect | undefined;
  await assert.rejects(
    fetchSourceText(sourceUrl(address), async (_url, options) => {
      redirect = options?.redirect;
      return new Response("oops", { status: 503 });
    }),
  );
  assert.equal(redirect, "manual");
  const requests: string[] = [];
  assert.equal(
    await fetchSourceText(sourceUrl("/?s=ga", true), async (input) => {
      requests.push(String(input));
      return requests.length === 1
        ? new Response(null, {
            status: 302,
            headers: { location: "/tim-kiem-mon-ngon/?tim=1&keyword=ga" },
          })
        : new Response("ok", { headers: { "content-type": "text/html" } });
    }),
    "ok",
  );
  assert.equal(requests.length, 2);
  await assert.rejects(
    fetchSourceText(
      sourceUrl(address),
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1/" },
        }),
    ),
  );
});
test("Giữ khẩu phần gốc; đổi kg/l và phân số metric, không đoán muỗng/củ hoặc bỏ gia vị", () => {
  assert.equal(parseSourceIngredient("Gạo 0,3kg").amount, 300);
  assert.equal(parseSourceIngredient("Nước 1/2l").amount, 500);
  assert.equal(parseSourceIngredient("Cà rốt 2 củ").amount, null);
  assert.equal(parseSourceIngredient("Đường 1M").amount, null);
  const source = parseSourceRecipe(html, address);
  assert.equal(source.servings, 4);
  assert.equal(source.minutes, 65);
  const visible =
    html +
    '<div id="section-nguyenlieu"><div id="tab-gram"><ul><li>Gạo 300g</li><li>Gia vị: đường, dầu ăn</li><li>Hạt nêm</li></ul></div></div><div id="section-soche">';
  assert.deepEqual(
    parseSourceRecipe(visible, address).ingredients.map((i) => i.name),
    ["Gạo", "đường", "dầu ăn", "Hạt nêm"],
  );
});
test("Đọc JSON-LD lỗi tab trong chuỗi mà không chạy mã; thay đổi cấu trúc trả lỗi rõ ràng", () => {
  const malformed = html.replace("Gạo 300g", "Gạo\t 300g");
  assert.equal(
    parseSourceRecipe(malformed, address).ingredients[0].amount,
    300,
  );
  assert.throws(() => parseSourceRecipe("<h1>Không có Recipe</h1>", address));
  const cards =
    '<div class="flex flex-recipe"><a href="/mon-mot/">Một</a></div><div class="flex-recipe"><a href="https://evil.test/x/">X</a><a href="/mon-hai/">Hai</a></div>';
  assert.deepEqual(sourceSearchLinks(cards), [
    "https://monngonmoingay.com/mon-mot/",
    "https://monngonmoingay.com/mon-hai/",
  ]);
});
test("Khớp tên chính xác và chia một lần theo số người, làm tròn bước cân; mọi dòng đều phải có mapping", () => {
  const source = parseSourceRecipe(html, address),
    mappings = suggestSourceMappings(source, inventory);
  assert.equal(mappings[0].ingredientId, "rice");
  const details = {
    price: 70000,
    minutes: 30,
    tools: ["Nồi"],
    steps: schema.recipeInstructions.map((s) => s.text),
    day: "2099-01-01",
  };
  const data = recipeFromSource(source, mappings, 4, inventory, details);
  assert.equal(data.parts[0].quantity, 75);
  assert.equal(data.parts[1].quantity, 25);
  assert.equal(data.source?.ingredients[0].batchQuantity, 300);
  assert.throws(() =>
    recipeFromSource(source, mappings.slice(1), 4, inventory, details),
  );
  assert.throws(() =>
    recipeFromSource(
      source,
      [
        { ingredientId: "rice", batchQuantity: 300 },
        { ingredientId: "invented", batchQuantity: 100 },
      ],
      4,
      inventory,
      details,
    ),
  );
  const rawRice = { ...inventory[0], name: "Gạo khô" };
  assert.throws(
    () =>
      recipeFromSource(
        source,
        [mappings[0], { ingredientId: "rice", batchQuantity: 100 }],
        4,
        inventory,
        details,
      ),
    /không được thay/,
  );
  const validRecipe: Recipe = {
    id: "strict",
    name: source.name,
    status: "DRAFT",
    version: 1,
    data,
  };
  assert.equal(sourceIngredientIssues(validRecipe, inventory).length, 0);
  assert(
    sourceIngredientIssues(
      { ...validRecipe, data: { ...data, parts: data.parts.slice(0, 1) } },
      inventory,
    ).length > 0,
  );
  assert(
    sourceIngredientIssues(
      {
        ...validRecipe,
        data: { ...data, parts: [...data.parts, { ...data.parts[0] }] },
      },
      inventory,
    ).length > 0,
  );
  assert.equal(parseSourceIngredient("Cà rốt 2 củ").name, "Cà rốt");
  assert.equal(parseSourceIngredient("Đường 1M").amount, null);
  assert.equal(suggestSourceMappings(source, [rawRice])[0].ingredientId, "");
  assert.equal(
    suggestSourceMappings(source, [{ ...inventory[0], unit: "ml" }])[0]
      .batchQuantity,
    0,
  );
  const base: Recipe = {
    id: "one",
    name: source.name,
    status: "APPROVED",
    version: 1,
    reviewed_at: new Date().toISOString(),
    data,
  };
  assert.equal(
    webMenuCandidates([
      base,
      { ...base, id: "draft", status: "DRAFT" },
      { ...base, id: "no-source", data: { ...data, source: undefined } },
    ]).length,
    1,
  );
});
