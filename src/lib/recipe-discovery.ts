import type { Ingredient } from "./types";
import {
  fetchSourceText,
  parseSourceRecipe,
  sourceSearchLinks,
  sourceUrl,
  normalizeFood,
} from "./recipe-source";
import { AppError } from "./errors";
export function proteinSearchTerms(ingredients: Ingredient[]) {
  const terms = ingredients.flatMap((i) => {
    const name = normalizeFood(i.name);
    if (i.dietary_class === "MEAT") {
      if (/\b(heo|lon|ba roi|ba chi|suon|pork)\b/.test(name)) return ["heo"];
      if (/\b(bo|beef)\b/.test(name)) return ["bò"];
      if (/\b(ga|chicken)\b/.test(name)) return ["gà"];
      if (/\b(vit|duck)\b/.test(name)) return ["vịt"];
    }
    if (i.dietary_class === "FISH") return ["cá"];
    if (i.dietary_class === "SEAFOOD") return [i.name];
    if (i.dietary_class === "PLANT" && /\b(dau hu|dau phu|tofu)\b/.test(name))
      return ["đậu hũ"];
    return [];
  });
  return [...new Set(terms)].slice(0, 6);
}
export async function discoverRecipes(
  available: Ingredient[],
  query?: string,
  request: typeof fetch = fetch,
) {
  const proteins = proteinSearchTerms(available);
  const terms = query
    ? [query]
    : [
        ...proteins,
        ...(proteins.includes("bò") ? ["bún bò"] : []),
        ...(proteins.includes("gà") ? ["gà xào"] : []),
      ].slice(0, 5);
  if (!terms.length)
    throw new AppError(
      "Chưa có nhóm đạm được xác định trong kho. Kiểm tra thịt heo/bò/gà/cá hoặc đạm thực vật và phân loại nguyên liệu.",
      422,
    );
  const searchResults = await Promise.allSettled(
    terms.map(async (term) =>
      sourceSearchLinks(
        await fetchSourceText(
          sourceUrl("/?s=" + encodeURIComponent(term), true),
          request,
        ),
      ),
    ),
  );
  const pools: string[][] = [];
  let firstSearchError: unknown = null;
  for (const res of searchResults) {
    if (res.status === "fulfilled") pools.push(res.value);
    else if (!firstSearchError) firstSearchError = res.reason;
  }
  if (!pools.length && firstSearchError) throw firstSearchError;
  // Round-robin the protein groups, so chicken cannot fill every result.
  const urls: string[] = [];
  for (let index = 0; index < 6 && urls.length < 12; index++)
    for (const pool of pools)
      if (pool[index] && !urls.includes(pool[index]) && urls.length < 12)
        urls.push(pool[index]);
  const sources = [],
    warnings: string[] = [];
  for (let index = 0; index < urls.length; index += 4) {
    const batch = await Promise.allSettled(
      urls
        .slice(index, index + 4)
        .map(async (url) =>
          parseSourceRecipe(
            await fetchSourceText(sourceUrl(url), request),
            url,
          ),
        ),
    );
    for (let offset = 0; offset < batch.length; offset++) {
      const result = batch[offset];
      if (result.status === "fulfilled") sources.push(result.value);
      else warnings.push("Chưa đọc được " + urls[index + offset]);
    }
  }
  if (!sources.length)
    throw new AppError(
      "Chưa kéo được công thức. Thử lại nguồn hoặc dán link món cụ thể.",
      502,
    );
  // Exact vegetable matches improve order, while every ingredient still
  // needs a match before a recipe is eligible for the menu.
  const plants = new Set(
    available
      .filter((i) => i.dietary_class === "PLANT")
      .map((i) => normalizeFood(i.name)),
  );
  sources.sort(
    (a, b) =>
      b.ingredients.filter((i) => plants.has(normalizeFood(i.name))).length -
      a.ingredients.filter((i) => plants.has(normalizeFood(i.name))).length,
  );
  return { sources, warnings };
}
