import { z } from "zod";
import { randomUUID } from "node:crypto";
import { pool, transaction, type DB } from "./db";
import { AppError } from "./errors";
import { addDays, today, weekStart } from "./domain";
import { requireKitchenPermission } from "./kitchen-permissions";
import { lockInventory } from "./inventory";
import { defaultKitchenConstraints } from "./weekly-menu";
import {
  curationPackageTotals,
  isCurationWeekReviewed,
  type CurationWeek,
  type CuratedPackage,
  type CurationEntry,
} from "./curation-types";
import type { Ingredient, Recipe, Session } from "./types";
import { sourceIngredientIssues } from "./ingredient-match";

const weekDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      weekStart(v) === v &&
      v >= weekStart(today()) &&
      v <= addDays(weekStart(today()), 56),
    "Chọn thứ Hai của tuần hiện tại hoặc tối đa 8 tuần tới.",
  );
const entry = z.object({
  recipeId: z.string().min(1).max(150),
  dayIndex: z.number().int().min(0).max(6),
  meal: z.enum(["LUNCH", "DINNER"]),
});
export const curationWeekSchema = z
  .object({
    weekStart: weekDate,
    revision: z.number().int().min(0),
    entries: z.array(entry).max(42),
  })
  .superRefine((v, ctx) => {
    if (new Set(v.entries.map((e) => e.recipeId)).size !== v.entries.length)
      ctx.addIssue({
        code: "custom",
        message: "Mỗi món chỉ được chọn một lần trong danh sách 42 món.",
      });
    for (let d = 0; d < 7; d++)
      for (const meal of ["LUNCH", "DINNER"])
        if (
          v.entries.filter((e) => e.dayIndex === d && e.meal === meal).length >
          3
        )
          ctx.addIssue({
            code: "custom",
            message: "Mỗi bữa tối đa 3 món trong thư viện tuần.",
          });
  });
async function recipeRows(db: DB, ids?: string[]) {
  return (
    await db.query(
      `SELECT * FROM recipes WHERE archived_at IS NULL AND COALESCE(data->>'retiredMenu','false')!='true' ${ids ? "AND id=ANY($1::text[])" : ""} ORDER BY name`,
      ids ? [ids] : [],
    )
  ).rows as Recipe[];
}
export async function curationData(db: DB = pool, publicOnly = false) {
  const weeks = (
    await db.query(
      "SELECT * FROM kitchen_weekly_selections WHERE week_start>=$1 ORDER BY week_start",
      [weekStart(today())],
    )
  ).rows as CurationWeek[];
  const rows = (
    await db.query(
      `SELECT * FROM kitchen_weekly_packages WHERE week_start>=$1 ${publicOnly ? "AND active=true AND week_start=$1" : ""} ORDER BY name`,
      [weekStart(today())],
    )
  ).rows;
  const recipes = await recipeRows(db);
  const packages: CuratedPackage[] = rows
    .map((p) => {
      const selected = recipes.filter((r) =>
        p.entries.some((e: CurationEntry) => e.recipeId === r.id),
      );
      const needsReview =
        p.entries.length !== 14 ||
        p.entries.some(
          (e: CurationEntry & { version: number }) =>
            !selected.some(
              (r) =>
                r.id === e.recipeId &&
                r.version === e.version &&
                r.reviewed_at &&
                r.reviewed_by &&
                ["APPROVED", "SELLING"].includes(r.status),
            ),
        );
      return {
        ...p,
        ...curationPackageTotals(p.entries, selected),
        packageImages: p.package_images ?? [],
        images: [
          ...new Set([
            ...(p.package_images ?? []),
            ...curationPackageTotals(p.entries, selected).images,
          ]),
        ],
        recipes: selected,
        needsReview,
      };
    })
    .filter((p) => !publicOnly || !p.needsReview);
  return {
    weeks: weeks.map((week) => ({
      ...week,
      needsReview: !isCurationWeekReviewed(week, recipes),
    })),
    packages,
  };
}
export async function reviewedWeekMenu(
  db: DB = pool,
  day = today(),
): Promise<Recipe[]> {
  const week = (
    await db.query(
      "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1",
      [weekStart(day)],
    )
  ).rows[0] as CurationWeek | undefined;
  if (!week) return [];
  const recipes = await recipeRows(
    db,
    week.entries.map((entry) => entry.recipeId),
  );
  if (!isCurationWeekReviewed(week, recipes)) return [];
  return week.entries.map((entry) => {
    const recipe = recipes.find((recipe) => recipe.id === entry.recipeId)!;
    const menuDay = addDays(week.week_start, entry.dayIndex);
    const option =
      week.entries
        .filter(
          (other) =>
            other.dayIndex === entry.dayIndex && other.meal === entry.meal,
        )
        .findIndex((other) => other.recipeId === entry.recipeId) + 1;
    return {
      ...recipe,
      id: `preview-${week.week_start}-${recipe.id}`,
      data: {
        ...recipe.data,
        sourceRecipeId: recipe.id,
        sourceVersion: recipe.version,
        openDays: [menuDay],
        menuState: "PREVIEW",
        menuSlot: {
          cycleId: "manual-week-" + week.week_start,
          day: menuDay,
          meal: entry.meal,
          option,
        },
      },
    };
  });
}
async function audit(
  db: DB,
  s: Session,
  kind: string,
  entity: string,
  before: unknown,
  after: unknown,
) {
  await db.query(
    "INSERT INTO kitchen_audit(id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [
      randomUUID(),
      kind,
      s.user!.id,
      entity,
      JSON.stringify(before),
      JSON.stringify(after),
      "Nhân viên bếp chủ động biên soạn thư viện và gói tuần",
    ],
  );
}
export async function archiveCurationRecipes(
  s: Session,
  items: { id: string; version: number }[],
  all = false,
  providedDb?: DB,
) {
  const execute = async (db: DB) => {
    await requireKitchenPermission(db, s, all ? "MANAGE" : "RECIPE");
    await lockInventory(db);
    const rows = (
      await db.query(
        `SELECT * FROM recipes WHERE archived_at IS NULL ${all ? "" : "AND id=ANY($1::text[])"} FOR UPDATE`,
        all ? [] : [items.map((i) => i.id)],
      )
    ).rows as Recipe[];
    const visible = all ? rows.filter((r) => !r.data.retiredMenu) : rows;
    if (
      visible.length !== items.length ||
      visible.some(
        (r) => !items.some((i) => i.id === r.id && i.version === r.version),
      )
    )
      throw new AppError("Thư viện đã thay đổi. Tải lại rồi xóa.", 409);
    const ids = rows.map((r) => r.id);
    if (!ids.length) return { count: 0 };
    await db.query(
      "UPDATE kitchen_menu_meals SET content_status='NEEDS_REVIEW',sale_status='PAUSED',version=version+1 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(recipe_refs) ref WHERE ref->>'recipeId'=ANY($1::text[]))",
      [ids],
    );
    await db.query(
      "UPDATE recipes SET archived_at=now(),status='RETIRED',version=version+1 WHERE id=ANY($1::text[])",
      [ids],
    );
    await db.query(
      "UPDATE kitchen_weekly_selections SET entries=(SELECT COALESCE(jsonb_agg(e),'[]') FROM jsonb_array_elements(entries) e WHERE NOT(e->>'recipeId'=ANY($1::text[]))),reviewed_at=NULL,reviewed_by=NULL,reviewed_recipes='[]',revision=revision+1,updated_at=now() WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(entries) e WHERE e->>'recipeId'=ANY($1::text[]))",
      [ids],
    );
    await db.query(
      "UPDATE kitchen_weekly_packages SET active=false,revision=revision+1 WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(entries) e WHERE e->>'recipeId'=ANY($1::text[]))",
      [ids],
    );
    await db.query(
      "UPDATE meal_kits SET active=false WHERE EXISTS(SELECT 1 FROM jsonb_array_elements_text(data->'recipes') r WHERE r=ANY($1::text[]))",
      [ids],
    );
    if (all) {
      await db.query("UPDATE kitchen_menu_cycles SET status='ARCHIVED'");
      await db.query("UPDATE meal_kits SET active=false");
    }
    await audit(
      db,
      s,
      "RECIPE_ARCHIVE",
      all ? "library" : ids.join(","),
      rows,
      { ids },
    );
    return { count: ids.length };
  };
  return providedDb ? execute(providedDb) : transaction(execute);
}
export async function curationAction(
  path: string,
  raw: unknown,
  s: Session,
  providedDb?: DB,
) {
  if (path === "kitchen/recipe-delete") {
    const v = z
      .object({
        all: z.boolean().default(false),
        recipes: z
          .array(z.object({ id: z.string(), version: z.number().int() }))
          .max(5000),
      })
      .parse(raw);
    return archiveCurationRecipes(s, v.recipes, v.all, providedDb);
  }
  const execute = async (db: DB) => {
    await requireKitchenPermission(db, s, "MENU");
    await lockInventory(db);
    if (path === "kitchen/curation-week-review") {
      const value = z
        .object({
          weekStart: weekDate,
          revision: z.number().int().min(0),
          confirmed: z.boolean(),
        })
        .parse(raw);
      if (!value.confirmed)
        throw new AppError(
          "Xác nhận đã kiểm tra danh sách món và các công thức trước khi hiển thị.",
          422,
        );
      const week = (
        await db.query(
          "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1 FOR UPDATE",
          [value.weekStart],
        )
      ).rows[0] as CurationWeek | undefined;
      if (!week || week.revision !== value.revision)
        throw new AppError(
          "Danh sách tuần đã thay đổi. Tải lại trước khi duyệt.",
          409,
        );
      if (
        !curationWeekSchema.safeParse({
          weekStart: week.week_start,
          revision: week.revision,
          entries: week.entries,
        }).success ||
        week.entries.length !== 42
      )
        throw new AppError(
          "Cần đủ 42 món, mỗi ngày 3 món trưa và 3 món tối, trước khi duyệt thực đơn.",
          422,
        );
      const recipes = await recipeRows(
        db,
        week.entries.map((entry) => entry.recipeId),
      );
      if (
        recipes.length !== 42 ||
        recipes.some(
          (recipe) =>
            !["APPROVED", "SELLING"].includes(recipe.status) ||
            !recipe.reviewed_at ||
            !recipe.reviewed_by,
        )
      )
        throw new AppError(
          "Cần duyệt phiên bản công thức của cả 42 món trước khi hiển thị thực đơn.",
          422,
        );
      const ingredients = (
        await db.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
      ).rows as Ingredient[];
      const unmatched = recipes.filter(
        (recipe) =>
          sourceIngredientIssues(recipe, ingredients).length > 0 ||
          recipe.data.parts.some(
            (part) =>
              !ingredients.some(
                (ingredient) => ingredient.id === part.ingredientId,
              ),
          ),
      );
      if (unmatched.length)
        throw new AppError(
          `Món chưa khớp danh mục nguyên liệu: ${unmatched
            .slice(0, 3)
            .map((recipe) => recipe.name)
            .join(", ")}. Kiểm tra công thức trước khi hiển thị.`,
          422,
        );
      const refs = recipes.map((recipe) => ({
        recipeId: recipe.id,
        version: recipe.version,
      }));
      await db.query(
        "UPDATE kitchen_weekly_selections SET reviewed_at=now(),reviewed_by=$2,reviewed_recipes=$3,revision=revision+1,updated_at=now(),updated_by=$2 WHERE week_start=$1",
        [value.weekStart, s.user!.id, JSON.stringify(refs)],
      );
      await audit(db, s, "CURATION_WEEK_REVIEW", value.weekStart, week, {
        reviewedRecipes: refs,
      });
      return { ok: true, visibleRecipes: 42 };
    }
    if (path === "kitchen/curation-week") {
      const v = curationWeekSchema.parse(raw);
      await db.query(
        "INSERT INTO kitchen_weekly_selections(week_start) VALUES($1) ON CONFLICT DO NOTHING",
        [v.weekStart],
      );
      const old = (
        await db.query(
          "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1 FOR UPDATE",
          [v.weekStart],
        )
      ).rows[0];
      if (old.revision !== v.revision)
        throw new AppError(
          "Tuần đã được người khác chỉnh. Tải lại để tiếp tục.",
          409,
        );
      const recipes = await recipeRows(
        db,
        v.entries.map((e) => e.recipeId),
      );
      if (recipes.length !== v.entries.length)
        throw new AppError("Có món đã bị xóa hoặc không thuộc thư viện.", 422);
      await db.query(
        "UPDATE kitchen_weekly_selections SET entries=$2,reviewed_at=NULL,reviewed_by=NULL,reviewed_recipes='[]',revision=revision+1,updated_by=$3,updated_at=now() WHERE week_start=$1",
        [v.weekStart, JSON.stringify(v.entries), s.user!.id],
      );
      await db.query(
        "UPDATE kitchen_weekly_packages SET active=false,revision=revision+1 WHERE week_start=$1",
        [v.weekStart],
      );
      const cycleId = "manual-week-" + v.weekStart;
      const entries = v.entries.map((e) => ({
        ...e,
        day: addDays(v.weekStart, e.dayIndex),
        option:
          v.entries
            .filter((x) => x.dayIndex === e.dayIndex && x.meal === e.meal)
            .findIndex((x) => x.recipeId === e.recipeId) + 1,
        portions: 20,
        menuOrigin: "CHEF",
      }));
      await db.query(
        "INSERT INTO kitchen_menu_cycles(id,start_day,status,data,created_by) VALUES($1,$2,'DRAFT',$3,$4) ON CONFLICT(id) DO UPDATE SET status='DRAFT',data=$3",
        [
          cycleId,
          v.weekStart,
          JSON.stringify({
            version: 2,
            entries,
            aiStatus: "Bếp tự chọn và xếp món",
            optionsPerMeal: 3,
            constraints: defaultKitchenConstraints,
          }),
          s.user!.id,
        ],
      );
      await db.query(
        "UPDATE kitchen_menu_meals SET content_status='NEEDS_REVIEW',sale_status='PAUSED',version=version+1 WHERE cycle_id=$1",
        [cycleId],
      );
      await audit(db, s, "CURATION_WEEK", v.weekStart, old, v);
      return { ok: true, cycleId };
    }
    if (path === "kitchen/curation-package") {
      const v = z
        .object({
          id: z.string().optional(),
          revision: z.number().int().min(0).default(0),
          weekStart: weekDate,
          name: z.string().trim().min(2).max(100),
          description: z.string().trim().min(1).max(500),
          active: z.boolean(),
          packageImages: z
            .array(
              z
                .string()
                .regex(
                  /^\/api\/package-images\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
                ),
            )
            .max(6)
            .optional(),
          entries: z.array(entry).max(14),
        })
        .parse(raw);
      const week = (
        await db.query(
          "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1 FOR UPDATE",
          [v.weekStart],
        )
      ).rows[0] as CurationWeek | undefined;
      if (!week)
        throw new AppError("Chọn và lưu danh sách món của tuần trước.", 422);
      if (
        new Set(v.entries.map((e) => e.dayIndex + e.meal)).size !==
          v.entries.length ||
        v.entries.some(
          (e) => !week.entries.some((x) => x.recipeId === e.recipeId),
        )
      )
        throw new AppError(
          "Mỗi ngày/bữa chọn đúng một món trong toàn bộ danh sách tuần đã lưu.",
          422,
        );
      const recipes = await recipeRows(
        db,
        v.entries.map((e) => e.recipeId),
      );
      if (recipes.length !== new Set(v.entries.map((e) => e.recipeId)).size)
        throw new AppError("Món đã bị xóa. Chọn lại món.", 409);
      if (
        v.active &&
        (week.entries.length !== 42 ||
          v.entries.length !== 14 ||
          recipes.some(
            (r) =>
              !r.reviewed_at ||
              !r.reviewed_by ||
              !["APPROVED", "SELLING"].includes(r.status),
          ))
      )
        throw new AppError(
          "Công bố cần đủ 42 món của tuần, đủ 14 bữa trong gói và các công thức đã được bếp duyệt.",
          422,
        );
      const old = v.id
        ? (
            await db.query(
              "SELECT * FROM kitchen_weekly_packages WHERE id=$1 FOR UPDATE",
              [v.id],
            )
          ).rows[0]
        : null;
      if (
        v.id &&
        (!old || old.revision !== v.revision || old.week_start !== v.weekStart)
      )
        throw new AppError("Gói đã thay đổi. Tải lại trước khi lưu.", 409);
      const packageImages = [
        ...new Set(v.packageImages ?? old?.package_images ?? []),
      ] as string[];
      if (packageImages.length) {
        const ids = packageImages.map((url) => url.split("/").at(-1));
        const found = await db.query(
          "SELECT id FROM kitchen_package_images WHERE id=ANY($1::uuid[])",
          [ids],
        );
        if (found.rows.length !== ids.length)
          throw new AppError(
            "Ảnh gói không còn tồn tại. Tải ảnh lên lại.",
            422,
          );
      }
      const entries = v.entries.map((e) => ({
        ...e,
        version: recipes.find((r) => r.id === e.recipeId)!.version,
      }));
      const id = v.id ?? randomUUID();
      await db.query(
        "INSERT INTO kitchen_weekly_packages(id,week_start,name,description,entries,active,updated_by,package_images) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET name=$3,description=$4,entries=$5,active=$6,updated_by=$7,package_images=$8,revision=kitchen_weekly_packages.revision+1,updated_at=now()",
        [
          id,
          v.weekStart,
          v.name,
          v.description,
          JSON.stringify(entries),
          v.active,
          s.user!.id,
          JSON.stringify(packageImages),
        ],
      );
      await audit(db, s, "CURATION_PACKAGE", id, old, {
        ...v,
        ...curationPackageTotals(entries, recipes),
      });
      return { id, revision: old ? old.revision + 1 : 1 };
    }
    throw new AppError("Thao tác không tồn tại.", 404);
  };
  return providedDb ? execute(providedDb) : transaction(execute);
}
