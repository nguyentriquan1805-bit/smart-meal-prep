import { z } from "zod";
import { callAI, type AIResult } from "./ai";
import {
  CATEGORY_PRESETS,
  CATEGORY_TAXONOMY,
  inferIngredientDefaults,
  isMassOrVolumeUnit,
  type InferredIngredientDefaults,
} from "./ingredient-meta";

export const NUTRITION_TRUSTED_ORIGINS = [
  "https://api.nal.usda.gov",
  "https://food-nutrition.canada.ca",
  "https://www.matvaretabellen.no",
  "https://search.openfoodfacts.org",
] as const;

export type NutritionProvider = "USDA" | "CANADA_CNF" | "MATVARE" | "OFF";

export type NutritionWebCandidate = {
  provider: NutritionProvider;
  refId: string;
  title: string;
  kcal100: number;
  url: string;
};

export type EnrichedIngredientNutrition = InferredIngredientDefaults & {
  key: string;
  name: string;
  unit: string;
  kcal100: number;
  weightBasis: "RAW" | "PREPPED";
  source: string;
  webVerified: boolean;
  suggestedDataStatus: "KNOWN" | "UNKNOWN";
  candidates: NutritionWebCandidate[];
  aiSource: "AI_WEB" | "AI_ESTIMATE" | "RULE";
};

type FetchLike = typeof fetch;
type CallAILike = (
  task: string,
  input: unknown,
  schema: Record<string, unknown>,
  request?: FetchLike,
) => Promise<AIResult>;

type MatvareFood = {
  foodId: string;
  foodName: string;
  kcal100: number;
  url: string;
};

type CanadaFood = {
  foodCode: number;
  foodDescription: string;
};

const candidateCache = new Map<string, NutritionWebCandidate[]>();
const canadaNutrientCache = new Map<number, number | null>();
let matvareCache: { at: number; foods: MatvareFood[] } | null = null;
let canadaIndexCache: { at: number; foods: CanadaFood[] } | null = null;
let usdaCooldownUntil = 0;

const MODIFIER_WORDS = new Set([
  "raw",
  "fresh",
  "uncooked",
  "whole",
  "white",
  "red",
  "green",
  "yellow",
  "black",
  "dried",
  "dry",
  "frozen",
  "cooked",
  "boiled",
  "steamed",
  "unsweetened",
  "plain",
  "meat",
  "cut",
  "slice",
  "sliced",
  "fillet",
  "leaf",
  "leaves",
  "and",
  "with",
  "without",
]);

function scoreFoodTitleMatch(title: string, query: string): number {
  if (/[^\x20-\x7E]/.test(query)) return -1;
  const lower = title.toLowerCase();
  const titleWords = new Set(lower.split(/[^a-z0-9]+/).filter(Boolean));
  const qTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  if (!qTokens.length) return -1;

  const coreTokens = qTokens.filter((t) => !MODIFIER_WORDS.has(t));
  const required = coreTokens.length ? coreTokens : qTokens;

  let coreHits = 0;
  let exactWordHits = 0;
  for (const t of required) {
    if (titleWords.has(t)) {
      coreHits++;
      exactWordHits++;
    } else if (t.length >= 4 && lower.includes(t)) {
      coreHits++;
    }
  }
  if (coreHits === 0) return -1;

  let score = coreHits * 25 + exactWordHits * 20;
  if (coreHits === required.length) score += 45;
  else if (required.length >= 2) score += 5;

  const wantsCookedOrProcessed = qTokens.some((t) =>
    ["sauce", "paste", "powder", "fried", "cooked", "boiled", "canned", "dried", "noodle", "bread", "flour"].includes(t),
  );
  if (!wantsCookedOrProcessed) {
    if (/\braw\b|uncooked/.test(lower)) score += 16;
    if (
      /baby food|dried|powder|fried|chips|juice|pie|soup|sauce|cake|snack|instant|candy|peel|skin only|fat, raw/.test(
        lower,
      )
    ) {
      score -= 22;
    }
  }
  if (lower.startsWith(required[0])) score += 10;
  score -= Math.min(20, lower.length * 0.08);
  return score;
}

function extractUsdaKcal(nutrients: unknown): number | null {
  if (!Array.isArray(nutrients)) return null;
  for (const item of nutrients) {
    if (!item || typeof item !== "object") continue;
    const n = item as Record<string, unknown>;
    const unit = String(n.unitName ?? "").toUpperCase();
    const num = String(n.nutrientNumber ?? "");
    const id = Number(n.nutrientId ?? 0);
    const name = String(n.nutrientName ?? "").toLowerCase();
    if (
      unit === "KCAL" &&
      (num === "208" || num === "957" || id === 1008 || name.startsWith("energy"))
    ) {
      const val = Number(n.value);
      if (Number.isFinite(val) && val >= 0 && val <= 1000) {
        return Math.round(val * 10) / 10;
      }
    }
  }
  return null;
}

async function fetchJsonSafely(
  url: string,
  request: FetchLike,
  timeoutMs = 8000,
): Promise<{ status: number; data: unknown }> {
  const parsed = new URL(url);
  if (
    !(NUTRITION_TRUSTED_ORIGINS as readonly string[]).includes(parsed.origin)
  ) {
    throw new Error("Untrusted nutrition origin");
  }
  const response = await request(url, {
    redirect: "manual",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "User-Agent": "SmartMealPrep/1.0 nutrition-lookup",
      Accept: "application/json",
    },
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.toLowerCase().includes("json")
  ) {
    await response.body?.cancel();
    return { status: response.status, data: null };
  }
  const data = await response.json();
  return { status: response.status, data };
}

async function loadMatvareFoods(request: FetchLike): Promise<MatvareFood[]> {
  const useCache = request === fetch;
  if (
    useCache &&
    matvareCache &&
    Date.now() - matvareCache.at < 6 * 3600_000
  ) {
    return matvareCache.foods;
  }
  try {
    const res = await fetchJsonSafely(
      "https://www.matvaretabellen.no/api/en/foods.json",
      request,
      12000,
    );
    const rawFoods = (res.data as { foods?: unknown[] } | null)?.foods;
    if (!Array.isArray(rawFoods)) return [];
    const foods: MatvareFood[] = [];
    for (const item of rawFoods) {
      if (!item || typeof item !== "object") continue;
      const f = item as Record<string, unknown>;
      const foodId = String(f.foodId ?? "").trim();
      const foodName = String(f.foodName ?? "").trim();
      const calObj = f.calories as Record<string, unknown> | undefined;
      const kcal = Number(calObj?.quantity);
      if (
        !foodId ||
        !foodName ||
        !Number.isFinite(kcal) ||
        kcal < 0 ||
        kcal > 1000
      ) {
        continue;
      }
      foods.push({
        foodId,
        foodName: foodName.slice(0, 120),
        kcal100: Math.round(kcal * 10) / 10,
        url: `https://www.matvaretabellen.no/en/foods/${encodeURIComponent(foodId)}/`,
      });
    }
    if (useCache && foods.length > 0) {
      matvareCache = { at: Date.now(), foods };
    }
    return foods;
  } catch {
    return [];
  }
}

async function loadCanadaIndex(request: FetchLike): Promise<CanadaFood[]> {
  const useCache = request === fetch;
  if (
    useCache &&
    canadaIndexCache &&
    Date.now() - canadaIndexCache.at < 6 * 3600_000
  ) {
    return canadaIndexCache.foods;
  }
  try {
    const res = await fetchJsonSafely(
      "https://food-nutrition.canada.ca/api/canadian-nutrient-file/food/?lang=en&type=json",
      request,
      12000,
    );
    if (!Array.isArray(res.data)) return [];
    const foods: CanadaFood[] = [];
    for (const item of res.data) {
      if (!item || typeof item !== "object") continue;
      const f = item as Record<string, unknown>;
      const foodCode = Number(f.food_code);
      const foodDescription = String(f.food_description ?? "").trim();
      if (!Number.isInteger(foodCode) || foodCode <= 0 || !foodDescription)
        continue;
      foods.push({
        foodCode,
        foodDescription: foodDescription.slice(0, 120),
      });
    }
    if (useCache && foods.length > 0) {
      canadaIndexCache = { at: Date.now(), foods };
    }
    return foods;
  } catch {
    return [];
  }
}

async function fetchCanadaKcal(
  foodCode: number,
  request: FetchLike,
): Promise<number | null> {
  const useCache = request === fetch;
  if (useCache && canadaNutrientCache.has(foodCode)) {
    return canadaNutrientCache.get(foodCode) ?? null;
  }
  try {
    const res = await fetchJsonSafely(
      `https://food-nutrition.canada.ca/api/canadian-nutrient-file/nutrientamount/?id=${foodCode}&lang=en&type=json`,
      request,
      6000,
    );
    if (!Array.isArray(res.data)) return null;
    for (const row of res.data) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      if (
        Number(r.nutrient_name_id) === 208 ||
        String(r.nutrient_web_name ?? "") === "Energy (kcal)"
      ) {
        const val = Number(r.nutrient_value);
        if (Number.isFinite(val) && val >= 0 && val <= 1000) {
          const rounded = Math.round(val * 10) / 10;
          if (useCache) canadaNutrientCache.set(foodCode, rounded);
          return rounded;
        }
      }
    }
    if (useCache) canadaNutrientCache.set(foodCode, null);
    return null;
  } catch {
    return null;
  }
}

async function searchMatvareCandidates(
  query: string,
  request: FetchLike,
): Promise<NutritionWebCandidate[]> {
  const foods = await loadMatvareFoods(request);
  if (!foods.length) return [];
  return foods
    .map((f) => ({ f, score: scoreFoodTitleMatch(f.foodName, query) }))
    .filter((x) => x.score > 15)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ f }) => ({
      provider: "MATVARE" as const,
      refId: f.foodId,
      title: f.foodName,
      kcal100: f.kcal100,
      url: f.url,
    }));
}

async function searchCanadaCandidates(
  query: string,
  request: FetchLike,
): Promise<NutritionWebCandidate[]> {
  const foods = await loadCanadaIndex(request);
  if (!foods.length) return [];
  const top = foods
    .map((f) => ({ f, score: scoreFoodTitleMatch(f.foodDescription, query) }))
    .filter((x) => x.score > 15)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  if (!top.length) return [];
  const results = await Promise.all(
    top.map(async ({ f }) => {
      const kcal100 = await fetchCanadaKcal(f.foodCode, request);
      if (kcal100 === null) return null;
      return {
        provider: "CANADA_CNF" as const,
        refId: String(f.foodCode),
        title: f.foodDescription,
        kcal100,
        url: `https://food-nutrition.canada.ca/cnf-fce/serving-portion.do?id=${f.foodCode}`,
      };
    }),
  );
  return results.filter((x): x is NonNullable<typeof x> => x !== null);
}

/**
 * Crawl 4 trusted external nutrition databases over allowlisted HTTPS endpoints:
 * - USDA FoodData Central (USA)
 * - Health Canada Canadian Nutrient File (Canada)
 * - Matvaretabellen / Norwegian Food Safety Authority (Norway)
 * - Open Food Facts (International)
 */
export async function fetchNutritionCandidates(
  query: string,
  request: FetchLike = fetch,
): Promise<NutritionWebCandidate[]> {
  const clean = query.trim().replace(/\s+/g, " ");
  if (!clean || clean.length < 2) return [];
  const useCache = request === fetch;
  const cacheKey = clean.toLowerCase();
  if (useCache) {
    const cached = candidateCache.get(cacheKey);
    if (cached) return cached;
  }

  const apiKey = process.env.USDA_API_KEY?.trim() || "DEMO_KEY";
  const usdaUrl =
    "https://api.nal.usda.gov/fdc/v1/foods/search?query=" +
    encodeURIComponent(clean) +
    "&dataType=" +
    encodeURIComponent("Foundation,SR Legacy,Survey (FNDDS)") +
    "&pageSize=3&api_key=" +
    encodeURIComponent(apiKey);
  const offUrl =
    "https://search.openfoodfacts.org/search?q=" +
    encodeURIComponent(clean) +
    "&page_size=3";

  const skipUsda = useCache && Date.now() < usdaCooldownUntil;
  const [usdaSettled, canadaSettled, matvareSettled, offSettled] =
    await Promise.allSettled([
      skipUsda
        ? Promise.resolve({ status: 429, data: null })
        : fetchJsonSafely(usdaUrl, request),
      searchCanadaCandidates(clean, request),
      searchMatvareCandidates(clean, request),
      fetchJsonSafely(offUrl, request),
    ]);

  const candidates: NutritionWebCandidate[] = [];

  if (usdaSettled.status === "fulfilled") {
    if (useCache && usdaSettled.value.status === 429) {
      usdaCooldownUntil = Date.now() + 5 * 60_000;
    }
    const foods = (usdaSettled.value.data as { foods?: unknown[] } | null)?.foods;
    if (Array.isArray(foods)) {
      for (const f of foods) {
        if (!f || typeof f !== "object") continue;
        const food = f as Record<string, unknown>;
        const kcal100 = extractUsdaKcal(food.foodNutrients);
        const fdcId = String(food.fdcId ?? "").trim();
        const title = String(food.description ?? "").trim();
        if (!fdcId || !title || kcal100 === null) continue;
        candidates.push({
          provider: "USDA",
          refId: fdcId,
          title: title.slice(0, 120),
          kcal100,
          url: `https://fdc.nal.usda.gov/fdc-app.html#/food-details/${encodeURIComponent(fdcId)}`,
        });
      }
    }
  }

  if (canadaSettled.status === "fulfilled") {
    candidates.push(...canadaSettled.value);
  }

  if (matvareSettled.status === "fulfilled") {
    candidates.push(...matvareSettled.value);
  }

  if (offSettled.status === "fulfilled") {
    const hits = (offSettled.value.data as { hits?: unknown[] } | null)?.hits;
    if (Array.isArray(hits)) {
      for (const h of hits) {
        if (!h || typeof h !== "object") continue;
        const hit = h as Record<string, unknown>;
        const nut = hit.nutriments as Record<string, unknown> | undefined;
        const rawKcal = Number(nut?.["energy-kcal_100g"]);
        const code = String(hit.code ?? "").trim();
        const title = String(hit.product_name ?? "").trim();
        if (
          !code ||
          !title ||
          !Number.isFinite(rawKcal) ||
          rawKcal < 0 ||
          rawKcal > 1000
        ) {
          continue;
        }
        candidates.push({
          provider: "OFF",
          refId: code,
          title: title.slice(0, 120),
          kcal100: Math.round(rawKcal * 10) / 10,
          url: `https://world.openfoodfacts.org/product/${encodeURIComponent(code)}`,
        });
      }
    }
  }

  const deduped = candidates
    .sort(
      (a, b) =>
        scoreFoodTitleMatch(b.title, clean) -
        scoreFoodTitleMatch(a.title, clean),
    )
    .slice(0, 10);
  if (useCache && deduped.length > 0) {
    if (candidateCache.size >= 500) candidateCache.clear();
    candidateCache.set(cacheKey, deduped);
  }
  return deduped;
}

const queryItemSchema = z.object({
  key: z.string(),
  englishQuery: z.string().min(1).max(80),
  altQuery: z.string().max(80),
  category: z.enum(CATEGORY_PRESETS as [string, ...string[]]),
  dietaryClass: z.enum([
    "PLANT",
    "MEAT",
    "FISH",
    "SEAFOOD",
    "EGG",
    "DAIRY",
    "UNKNOWN",
  ]),
  inventoryMode: z.enum(["DAILY", "PANTRY"]),
  weightBasis: z.enum(["RAW", "PREPPED"]),
  allergens: z.array(z.string().max(40)).max(8),
  aiEstimateKcal: z.number().min(0).max(1000),
});

const queryJsonSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          englishQuery: { type: "string" },
          altQuery: { type: "string" },
          category: { type: "string", enum: [...CATEGORY_PRESETS] },
          dietaryClass: {
            type: "string",
            enum: ["PLANT", "MEAT", "FISH", "SEAFOOD", "EGG", "DAIRY", "UNKNOWN"],
          },
          inventoryMode: { type: "string", enum: ["DAILY", "PANTRY"] },
          weightBasis: { type: "string", enum: ["RAW", "PREPPED"] },
          allergens: { type: "array", items: { type: "string" } },
          aiEstimateKcal: { type: "number" },
        },
        required: [
          "key",
          "englishQuery",
          "altQuery",
          "category",
          "dietaryClass",
          "inventoryMode",
          "weightBasis",
          "allergens",
          "aiEstimateKcal",
        ],
      },
    },
  },
  required: ["items"],
};

const pickItemSchema = z.object({
  key: z.string(),
  pickedCandidateIndex: z.number().int().min(-1).max(15),
  weightBasis: z.enum(["RAW", "PREPPED"]),
  fallbackKcal100: z.number().min(0).max(1000),
});

const pickJsonSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          pickedCandidateIndex: { type: "integer" },
          weightBasis: { type: "string", enum: ["RAW", "PREPPED"] },
          fallbackKcal100: { type: "number" },
        },
        required: [
          "key",
          "pickedCandidateIndex",
          "weightBasis",
          "fallbackKcal100",
        ],
      },
    },
  },
  required: ["items"],
};

async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
) {
  let index = 0;
  const workers = Array.from(
    { length: Math.min(limit, Math.max(1, items.length)) },
    async () => {
      while (index < items.length) {
        const current = items[index++];
        await worker(current);
      }
    },
  );
  await Promise.all(workers);
}

function providerDisplayName(provider: NutritionProvider) {
  switch (provider) {
    case "USDA":
      return "USDA FDC";
    case "CANADA_CNF":
      return "Canada CNF";
    case "MATVARE":
      return "Matvaretabellen NO";
    case "OFF":
      return "Open Food Facts";
  }
}

/**
 * Enrich ingredients by:
 * 1) Translating Vietnamese food names & classifying into 23 groups via AI API
 * 2) Crawling USDA FDC, Health Canada CNF, Matvaretabellen NO, and Open Food Facts over HTTPS
 * 3) Picking the authoritative candidate & filling kcal_100 + source via AI API
 */
export async function enrichIngredientsNutritionWithAI(
  inputs: { key: string; name: string; unit?: string }[],
  deps: { request?: FetchLike; aiFn?: CallAILike } = {},
): Promise<{ items: EnrichedIngredientNutrition[]; status: string }> {
  if (!inputs.length) return { items: [], status: "Không có nguyên liệu" };
  const request = deps.request ?? fetch;
  const aiFn = deps.aiFn ?? callAI;

  const taxonomyGuide = CATEGORY_TAXONOMY.map(
    (c) => `${c.stt}. ${c.name} (${c.subGroup})`,
  );

  // Warm shared national tables once before concurrent ingredient queries
  await Promise.allSettled([
    loadMatvareFoods(request),
    loadCanadaIndex(request),
  ]);

  // Step 1: AI query translation + classification + fallback estimate (sequential to respect RPM limits)
  const queryMap = new Map<string, z.infer<typeof queryItemSchema>>();
  let aiStatus = "";
  const queryBatches: (typeof inputs)[] = [];
  for (let i = 0; i < inputs.length; i += 15) {
    queryBatches.push(inputs.slice(i, i + 15));
  }

  for (const batch of queryBatches) {
    const res = await aiFn(
      "ingredient_nutrition_query",
      {
        categories: taxonomyGuide,
        ingredients: batch.map((x) => ({
          key: x.key,
          name: x.name,
          unit: x.unit ?? "g",
        })),
      },
      queryJsonSchema,
      request,
    );
    if (res.status) aiStatus = res.status;
    const parsed = z
      .object({ items: z.array(queryItemSchema) })
      .safeParse(res.value);
    if (parsed.success) {
      for (const row of parsed.data.items) {
        queryMap.set(row.key, row);
      }
    }
  }

  // Step 2: HTTPS crawl across all 4 trusted nutrition sources
  const candidateMap = new Map<string, NutritionWebCandidate[]>();
  await runWithConcurrency(inputs, 5, async (item) => {
    const q = queryMap.get(item.key);
    const primary = q?.englishQuery ?? "";
    if (!primary) {
      candidateMap.set(item.key, []);
      return;
    }
    let hits = await fetchNutritionCandidates(primary, request);
    if (hits.length < 2 && q?.altQuery && q.altQuery.trim() !== primary) {
      const more = await fetchNutritionCandidates(q.altQuery, request);
      const seen = new Set(hits.map((h) => `${h.provider}:${h.refId}`));
      for (const m of more) {
        if (!seen.has(`${m.provider}:${m.refId}`)) {
          hits.push(m);
          seen.add(`${m.provider}:${m.refId}`);
        }
      }
      hits = hits.slice(0, 10);
    }
    candidateMap.set(item.key, hits);
  });

  // Step 3: AI selection from fetched HTTPS candidates (sequential to respect RPM limits)
  const pickMap = new Map<string, z.infer<typeof pickItemSchema>>();
  const pickInputs = inputs.filter(
    (item) => (candidateMap.get(item.key)?.length ?? 0) > 0,
  );
  const pickBatches: (typeof inputs)[] = [];
  for (let i = 0; i < pickInputs.length; i += 15) {
    pickBatches.push(pickInputs.slice(i, i + 15));
  }

  for (const batch of pickBatches) {
    const res = await aiFn(
      "ingredient_nutrition_pick",
      {
        ingredients: batch.map((x) => ({
          key: x.key,
          name: x.name,
          unit: x.unit ?? "g",
          candidates: (candidateMap.get(x.key) ?? []).map((c, index) => ({
            index,
            provider: c.provider,
            title: c.title,
            kcal100: c.kcal100,
          })),
        })),
      },
      pickJsonSchema,
      request,
    );
    if (res.status) aiStatus = res.status;
    const parsed = z
      .object({ items: z.array(pickItemSchema) })
      .safeParse(res.value);
    if (parsed.success) {
      for (const row of parsed.data.items) {
        pickMap.set(row.key, row);
      }
    }
  }

  const items: EnrichedIngredientNutrition[] = inputs.map((item) => {
    const q = queryMap.get(item.key);
    const fallbackMeta = inferIngredientDefaults(item.name);
    const unit = item.unit || "g";
    const candidates = candidateMap.get(item.key) ?? [];
    const pick = pickMap.get(item.key);

    const category = q?.category ?? fallbackMeta.category;
    const dietaryClass = q?.dietaryClass ?? fallbackMeta.dietaryClass;
    const inventoryMode = q?.inventoryMode ?? fallbackMeta.inventoryMode;
    const allergens = q?.allergens ?? fallbackMeta.allergens;
    const weightBasis = pick?.weightBasis ?? q?.weightBasis ?? "RAW";

    let pickedCandidate: NutritionWebCandidate | undefined;
    if (
      pick &&
      pick.pickedCandidateIndex >= 0 &&
      pick.pickedCandidateIndex < candidates.length
    ) {
      pickedCandidate = candidates[pick.pickedCandidateIndex];
    } else if (
      !pick &&
      q?.englishQuery &&
      candidates.length > 0 &&
      scoreFoodTitleMatch(candidates[0].title, q.englishQuery) >= 75
    ) {
      pickedCandidate = candidates[0];
    }

    if (pickedCandidate) {
      const providerLabel = providerDisplayName(pickedCandidate.provider);
      const sourceText =
        `${providerLabel} #${pickedCandidate.refId} (${pickedCandidate.title}) · ${pickedCandidate.url}`.slice(
          0,
          280,
        );
      return {
        key: item.key,
        name: item.name,
        unit,
        category,
        dietaryClass,
        inventoryMode,
        allergens,
        kcal100: pickedCandidate.kcal100,
        weightBasis,
        source: sourceText,
        webVerified: true,
        suggestedDataStatus: isMassOrVolumeUnit(unit) ? "KNOWN" : "UNKNOWN",
        candidates,
        aiSource: "AI_WEB",
      };
    }

    const est =
      typeof pick?.fallbackKcal100 === "number" && pick.fallbackKcal100 > 0
        ? pick.fallbackKcal100
        : q?.aiEstimateKcal ?? 0;
    const roundedEst = Math.round(est * 10) / 10;
    const hasAi = Boolean(q || pick);

    return {
      key: item.key,
      name: item.name,
      unit,
      category,
      dietaryClass,
      inventoryMode,
      allergens,
      kcal100: roundedEst,
      weightBasis,
      source: hasAi
        ? "AI ước lượng dinh dưỡng (chưa đối chiếu nguồn web)"
        : "Chưa đối chiếu nguồn web dinh dưỡng",
      webVerified: false,
      suggestedDataStatus: "UNKNOWN",
      candidates,
      aiSource: hasAi ? "AI_ESTIMATE" : "RULE",
    };
  });

  const webCount = items.filter((x) => x.webVerified).length;
  return {
    items,
    status: `${aiStatus || "Hoàn tất"} · Đối chiếu web ${webCount}/${items.length} nguyên liệu`,
  };
}

export async function lookupSingleIngredientNutrition(
  name: string,
  unit = "g",
  deps: { request?: FetchLike; aiFn?: CallAILike } = {},
): Promise<EnrichedIngredientNutrition> {
  const res = await enrichIngredientsNutritionWithAI(
    [{ key: "single", name, unit }],
    deps,
  );
  return res.items[0];
}
