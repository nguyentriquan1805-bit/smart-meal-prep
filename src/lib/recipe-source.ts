import { createHash } from "node:crypto";
import type { Ingredient, Recipe, RecipeData } from "./types";
import { AppError } from "./errors";
import {
  normalizeFood,
  parseSourceIngredient,
  ingredientNamesMatch,
  type SourceIngredient,
} from "./ingredient-match";
export { normalizeFood, parseSourceIngredient } from "./ingredient-match";
export type { SourceIngredient } from "./ingredient-match";

export const recipeSourceOrigin = "https://monngonmoingay.com";
export type SourceRecipe = {
  id: string;
  url: string;
  provider: "Món Ngon Mỗi Ngày · Ajinomoto Việt Nam";
  name: string;
  servings: number | null;
  minutes: number | null;
  ingredients: SourceIngredient[];
  steps: string[];
  instructionsComplete: boolean;
  fetchedAt: string;
  hash: string;
};
export type SourceMapping = { ingredientId: string; batchQuantity: number };
export function sourceUrl(value: string, search = false) {
  const url = new URL(value, recipeSourceOrigin);
  if (
    url.origin !== recipeSourceOrigin ||
    url.username ||
    url.password ||
    url.hash ||
    (search
      ? !["/", "/tim-kiem-mon-ngon/"].includes(url.pathname) ||
        [...url.searchParams.keys()].some(
          (k) => !["s", "tim", "keyword"].includes(k),
        )
      : !!url.search ||
        !/^\/[a-z0-9-]+\/$/.test(url.pathname) ||
        ["/wp-admin/", "/wp-json/", "/xmlrpc-php/"].includes(url.pathname))
  )
    throw new AppError(
      "Chỉ nhận link món từ https://monngonmoingay.com/ten-mon/.",
      422,
    );
  return url;
}
// Redirects must stay on the same allowlisted host and public path shapes.
export async function fetchSourceText(
  url: URL,
  request: typeof fetch = fetch,
  redirects = 0,
): Promise<string> {
  let response: Response;
  try {
    response = await request(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(10000),
      headers: {
        "User-Agent": "SmartMealPrep/1.0 recipe-reference",
        Accept: "text/html",
      },
    });
  } catch {
    throw new AppError(
      "Không kết nối được nguồn công thức. Thử lại sau hoặc dùng link món đã lưu.",
      502,
    );
  }
  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location || redirects >= 2)
      throw new AppError("Nguồn chuyển hướng quá nhiều lần.", 502);
    const target = new URL(location, url);
    const isSearch =
      url.pathname === "/" || url.pathname === "/tim-kiem-mon-ngon/";
    return fetchSourceText(
      sourceUrl(target.href, isSearch),
      request,
      redirects + 1,
    );
  }
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("text/html")
  )
    throw new AppError(
      "Nguồn công thức chưa phản hồi. Thử lại sau; menu cũ vẫn được giữ.",
      502,
    );
  const reader = response.body?.getReader();
  if (!reader) throw new AppError("Nguồn không có nội dung.", 502);
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1500000)
        throw new AppError("Trang công thức vượt giới hạn tải.", 502);
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(chunks).toString("utf8");
}
function plain(html: string) {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, n: string) => {
      const code =
        n[0].toLowerCase() === "x" ? parseInt(n.slice(1), 16) : Number(n);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
    })
    .replace(
      /&(?:nbsp|amp|quot|apos|lt|gt);/g,
      (s) =>
        ({
          "&nbsp;": " ",
          "&amp;": "&",
          "&quot;": '"',
          "&apos;": "'",
          "&lt;": "<",
          "&gt;": ">",
        })[s]!,
    )
    .replace(/\s+/g, " ")
    .trim();
}
// The publisher currently emits literal tabs/newlines inside JSON strings.
// Escape those characters only; never evaluate or repair missing recipe fields.
function parseJsonLd(input: string): unknown {
  let quoted = false,
    escaped = false,
    output = "";
  for (const char of input) {
    if (quoted && char.charCodeAt(0) < 32) {
      output += "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0");
      continue;
    }
    output += char;
    if (escaped) escaped = false;
    else if (quoted && char === "\\") escaped = true;
    else if (char === '"') quoted = !quoted;
  }
  return JSON.parse(output);
}
function findRecipe(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) return value.map(findRecipe).find(Boolean);
  if (!value || typeof value !== "object") return;
  const object = value as Record<string, unknown>;
  if ([object["@type"]].flat().includes("Recipe")) return object;
  return findRecipe(object["@graph"]);
}
export function parseSourceRecipe(html: string, address: string): SourceRecipe {
  const url = sourceUrl(address).href;
  const scripts = [
    ...html.matchAll(
      /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
    ),
  ];
  let recipe: Record<string, unknown> | undefined;
  for (const script of scripts) {
    try {
      recipe = findRecipe(parseJsonLd(script[1]));
    } catch {
      continue;
    }
    if (recipe) break;
  }
  if (!recipe || typeof recipe.name !== "string")
    throw new AppError(
      "Trang chưa có dữ liệu Recipe đọc được; không tự tạo công thức thay thế.",
      422,
    );
  // The visible list includes branded seasonings omitted by some JSON-LD.
  const ingredientSection = html
    .split(/id=["']section-nguyenlieu["']/i)[1]
    ?.split(/id=["']section-soche["']/i)[0];
  const gram = ingredientSection
    ?.split(/id=["']tab-gram["']/i)[1]
    ?.split(/<\/ul>/i)[0];
  const spoon = ingredientSection
    ?.split(/id=["']tab-muong["']/i)[1]
    ?.split(/<\/ul>/i)[0];
  const list = gram || spoon;
  const lines = list
    ? [...list.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map((m) =>
        plain(m[1]),
      )
    : Array.isArray(recipe.recipeIngredient)
      ? recipe.recipeIngredient
          .filter((s): s is string => typeof s === "string")
          .map(plain)
      : [];
  const expanded = lines.flatMap((line) =>
    /^gia vị\s*:/i.test(line)
      ? line
          .replace(/^gia vị\s*:/i, "")
          .split(/[,;]/)
          .map((s) => s.trim())
      : [line],
  );
  if (
    !expanded.length ||
    expanded.length > 40 ||
    expanded.some((s) => !s || s.length > 300)
  )
    throw new AppError(
      "Danh sách nguyên liệu nguồn không đầy đủ hoặc quá dài.",
      422,
    );
  const yieldText = String(recipe.recipeYield ?? "");
  const yieldMatch = yieldText.match(
    /^\s*(\d+)\s*(?:người|phần|servings?)\s*$/i,
  );
  const time =
    typeof recipe.totalTime === "string"
      ? recipe.totalTime.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/)
      : null;
  const steps = (
    Array.isArray(recipe.recipeInstructions) ? recipe.recipeInstructions : []
  )
    .flatMap((item) => {
      if (
        !item ||
        typeof item !== "object" ||
        !("text" in item) ||
        typeof item.text !== "string"
      )
        return [];
      if (
        "url" in item &&
        typeof item.url === "string" &&
        item.url.includes("section-tips")
      )
        return [];
      return [plain(item.text)];
    })
    .filter(Boolean);
  // Keep only a short functional excerpt; source link remains authoritative.
  // Longer directions must be rewritten/verified by the kitchen before use.
  let remainingWords = 160;
  const excerpt = steps
    .map((step) => {
      const words = step.split(/\s+/),
        kept = words.slice(0, Math.max(0, remainingWords));
      remainingWords -= words.length;
      return kept.join(" ");
    })
    .filter(Boolean)
    .slice(0, 12);
  return {
    id: createHash("sha256").update(url).digest("hex").slice(0, 32),
    url,
    provider: "Món Ngon Mỗi Ngày · Ajinomoto Việt Nam",
    name: plain(recipe.name).slice(0, 100),
    servings:
      yieldMatch && Number(yieldMatch[1]) > 0 ? Number(yieldMatch[1]) : null,
    minutes: time
      ? Number(time[1] || 0) * 60 + Number(time[2] || 0) || null
      : null,
    ingredients: expanded.map(parseSourceIngredient),
    steps: excerpt,
    instructionsComplete:
      remainingWords >= 0 && steps.length <= 12 && steps.length >= 3,
    fetchedAt: new Date().toISOString(),
    hash: createHash("sha256")
      .update(
        JSON.stringify({
          name: plain(recipe.name),
          yieldText,
          time: recipe.totalTime,
          ingredients: expanded,
          steps,
        }),
      )
      .digest("hex"),
  };
}
export function suggestSourceMappings(
  source: SourceRecipe,
  ingredients: Ingredient[],
) {
  return source.ingredients.map((line) => {
    const matches = ingredients.filter(
      (i) =>
        i.data_status === "KNOWN" && ingredientNamesMatch(line.name, i.name),
    );
    const ingredient = matches.length === 1 ? matches[0] : undefined;
    return {
      ingredientId: ingredient?.id ?? "",
      batchQuantity: ingredient?.unit === line.unit ? (line.amount ?? 0) : 0,
    };
  });
}
export function recipeFromSource(
  source: SourceRecipe,
  mappings: SourceMapping[],
  servings: number,
  ingredients: Ingredient[],
  details: {
    price: number;
    minutes: number;
    tools: string[];
    steps: string[];
    day: string;
  },
): RecipeData {
  if (
    mappings.length !== source.ingredients.length ||
    !Number.isFinite(servings) ||
    servings < 1 ||
    servings > 100
  )
    throw new AppError(
      "Phải khớp tất cả nguyên liệu và xác nhận số người của công thức gốc.",
      422,
    );
  const totals = new Map<string, number>();
  const lines = mappings.map((mapping, index) => {
    const i = ingredients.find(
      (i) => i.id === mapping.ingredientId && i.data_status === "KNOWN",
    );
    if (
      !i ||
      !ingredientNamesMatch(source.ingredients[index].name, i.name) ||
      !Number.isFinite(mapping.batchQuantity) ||
      mapping.batchQuantity <= 0
    )
      throw new AppError(
        `Dòng ${index + 1}: phải chọn đúng nguyên liệu của công thức nguồn và nhập lượng theo đơn vị kho; không được thay bằng nguyên liệu khác.`,
        422,
      );
    const quantity = mapping.batchQuantity / servings;
    totals.set(i.id, (totals.get(i.id) ?? 0) + quantity);
    return { text: source.ingredients[index].text, ...mapping, unit: i.unit };
  });
  return {
    proteinGroup:
      ingredients
        .filter(
          (i) =>
            totals.has(i.id) &&
            ["MEAT", "FISH", "SEAFOOD"].includes(i.dietary_class ?? ""),
        )
        .map((i) =>
          i.dietary_class === "FISH"
            ? "cá"
            : (normalizeFood(i.name).match(/\b(heo|lon|bo|ga|tom)\b/)?.[1] ??
              i.id),
        )
        .sort()
        .join("+") || "thực vật",
    cookingMethod:
      normalizeFood(source.name).match(
        /\b(xao|kho|hap|nuong|om|chien|pho|bun|canh|sup|salad)\b/,
      )?.[1] ?? "",
    image: "/images/kit-open.png",
    description:
      source.name + ". Công thức bếp đối chiếu nguồn và chia theo từng phần.",
    price: details.price,
    minutes: details.minutes,
    difficulty: "MEDIUM",
    tools: details.tools,
    parts: [...totals].map(([ingredientId, q]) => {
      const i = ingredients.find((i) => i.id === ingredientId)!;
      const quantity = Math.ceil((q - 1e-8) / Number(i.step)) * Number(i.step);
      return {
        ingredientId,
        quantity,
        min: quantity,
        max: quantity,
        prep: "Sơ chế theo công thức đã đối chiếu; cân theo lượng mỗi phần.",
      };
    }),
    steps: details.steps,
    tags: ["Nguồn công thức", "Món Việt"],
    openDays: [details.day],
    source: {
      id: source.id,
      url: source.url,
      provider: source.provider,
      fetchedAt: source.fetchedAt,
      hash: source.hash,
      servings,
      ingredients: lines,
    },
  };
}
export function sourceSearchLinks(html: string) {
  const cards = html
    .split(/class=["'][^"']*\bflex-recipe\b[^"']*["']/i)
    .slice(1);
  const urls: string[] = [];
  for (const card of cards) {
    const hrefs = [...card.matchAll(/href=["']([^"']+)["']/gi)];
    for (const href of hrefs) {
      try {
        const url = sourceUrl(href[1]).href;
        if (!urls.includes(url)) urls.push(url);
        break;
      } catch {
        /* Not a recipe link. */
      }
    }
  }
  return urls.slice(0, 8);
}
export function webMenuCandidates(recipes: Recipe[]) {
  return recipes.filter(
    (r) =>
      !r.data.menuSlot &&
      r.data.source &&
      r.reviewed_at &&
      r.status !== "DRAFT",
  );
}
