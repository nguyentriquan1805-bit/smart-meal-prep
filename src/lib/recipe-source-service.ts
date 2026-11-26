import { menuStock } from "./inventory";
import { z } from "zod";
import { pool, type DB } from "./db";
import { catalog } from "./service";
import { rateLimit } from "./auth";
import { AppError } from "./errors";
import { addDays, today, weekStart } from "./domain";
import {
  fetchSourceText,
  parseSourceRecipe,
  sourceUrl,
  suggestSourceMappings,
  type SourceRecipe,
} from "./recipe-source";
import type { Session } from "./types";
import { discoverRecipes } from "./recipe-discovery";
import { sealSourcePreview } from "./source-preview";
import { requireKitchenPermission } from "./kitchen-permissions";
import { importSourceRecipe } from "./source-import";

const weekSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) =>
      !Number.isNaN(Date.parse(d)) &&
      weekStart(d) === d &&
      d >= weekStart(today()) &&
      d <= addDays(today(), 56),
  );
async function getSource(url: string) {
  const canonical = sourceUrl(url).href;
  const source = parseSourceRecipe(
    await fetchSourceText(sourceUrl(canonical)),
    canonical,
  );
  return source;
}
export async function recipeSourceAction(
  path: string,
  raw: unknown,
  session: Session,
  db: DB = pool,
) {
  if (session.user?.role !== "KITCHEN")
    throw new AppError("Bạn không có quyền nhập công thức.", 403);
  await requireKitchenPermission(db, session, "RECIPE");
  const ownerId = session.user.id;
  const c = await catalog(db, true);
  if (path === "kitchen/source-library") {
    return { sources: [] };
  }
  if (path === "kitchen/source-search" || path === "kitchen/source-preview") {
    await rateLimit("recipe-source:" + session.user.id, 12);
    let sources: SourceRecipe[] = [];
    let warnings: string[] = [];
    if (path === "kitchen/source-preview") {
      const { url } = z.object({ url: z.string().max(300) }).parse(raw);
      sources = [await getSource(url)];
    } else {
      const { week, query } = z
        .object({
          week: weekSchema,
          query: z.string().trim().min(2).max(60).optional(),
        })
        .parse(raw);
      const stock = await menuStock(db, week);
      const ids = new Set(
        stock.filter((r) => Number(r.expected) > 0).map((r) => r.ingredient_id),
      );
      const available = c.ingredients.filter(
        (i) => ids.has(i.id) && i.data_status === "KNOWN",
      );
      if (!available.length)
        throw new AppError(
          "Chưa có kho khả dụng cho tuần này. Nhập Excel trước khi tìm món.",
          422,
        );
      ({ sources, warnings } = await discoverRecipes(available, query));
    }
    return {
      sources: sources.map((source) => ({
        ...source,
        previewToken: sealSourcePreview(source, ownerId),
        mappings: suggestSourceMappings(source, c.ingredients),
      })),
      warnings,
    };
  }
  if (path === "kitchen/source-import") {
    return importSourceRecipe(raw, ownerId, c.ingredients, db);
  }
  throw new AppError("Không tìm thấy thao tác công thức nguồn.", 404);
}
