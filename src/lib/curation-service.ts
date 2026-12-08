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
import type { Recipe, Session } from "./types";
import { openWeeklyMenu } from "./direct-menu-sales";

const mondayDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => weekStart(v) === v, "Chọn đúng thứ Hai đầu tuần.");
const weekDate = mondayDate.refine(
  (v) => v >= weekStart(today()) && v <= addDays(weekStart(today()), 56),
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
  const current = weekStart(today());
  const weeks = (
    await db.query(
      `SELECT * FROM kitchen_weekly_selections ${publicOnly ? "WHERE week_start BETWEEN $1 AND $2" : ""} ORDER BY week_start`,
      publicOnly ? [current, addDays(current, 7)] : [],
    )
  ).rows as CurationWeek[];
  const rows = (
    await db.query(
      `SELECT * FROM kitchen_weekly_packages ${publicOnly ? "WHERE active=true AND week_start BETWEEN $1 AND $2" : ""} ORDER BY name`,
      publicOnly ? [current, addDays(current, 7)] : [],
    )
  ).rows;
  const recipes = await recipeRows(db);
  const reviewedWeeks = weeks.map((week) => ({
    ...week,
    needsReview: !isCurationWeekReviewed(week, recipes),
  }));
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
    .filter((p) => !publicOnly || (
      !p.needsReview &&
      reviewedWeeks.some((week) => week.week_start === p.week_start && week.direct_sale && !week.needsReview)
    ));
  return {
    weeks: reviewedWeeks,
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
  if (!week?.direct_sale) return [];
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
        menuState: week.direct_sale ? "OPEN" : "PREVIEW",
        directSale: !!week.direct_sale,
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
async function saveSelectionWeek(
  db: DB,
  s: Session,
  targetWeek: string,
  validEntries: CurationEntry[],
  expectedRevision?: number,
) {
  await db.query(
    "INSERT INTO kitchen_weekly_selections(week_start) VALUES($1) ON CONFLICT DO NOTHING",
    [targetWeek],
  );
  const old = (
    await db.query(
      "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1 FOR UPDATE",
      [targetWeek],
    )
  ).rows[0] as CurationWeek;
  if (expectedRevision !== undefined && old.revision !== expectedRevision)
    throw new AppError(
      "Tuần đã được người khác chỉnh. Tải lại để tiếp tục.",
      409,
    );
  await db.query(
    "UPDATE kitchen_weekly_selections SET entries=$2,reviewed_at=NULL,reviewed_by=NULL,reviewed_recipes='[]',direct_sale=false,revision=revision+1,updated_by=$3,updated_at=now() WHERE week_start=$1",
    [targetWeek, JSON.stringify(validEntries), s.user!.id],
  );
  await db.query(
    "UPDATE kitchen_weekly_packages SET active=false,revision=revision+1 WHERE week_start=$1",
    [targetWeek],
  );
  const cycleId = "manual-week-" + targetWeek;
  const entries = validEntries.map((e) => ({
    ...e,
    day: addDays(targetWeek, e.dayIndex),
    option:
      validEntries
        .filter((x) => x.dayIndex === e.dayIndex && x.meal === e.meal)
        .findIndex((x) => x.recipeId === e.recipeId) + 1,
    portions: 20,
    menuOrigin: "CHEF",
  }));
  await db.query(
    "INSERT INTO kitchen_menu_cycles(id,start_day,status,data,created_by) VALUES($1,$2,'DRAFT',$3,$4) ON CONFLICT(id) DO UPDATE SET status='DRAFT',data=$3",
    [
      cycleId,
      targetWeek,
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
  return { old, cycleId };
}

async function reviewSelectionWeek(
  db: DB,
  s: Session,
  week: CurationWeek,
  recipes: Recipe[],
) {
  const openedMeals = await openWeeklyMenu(db, week, recipes, s.user!.id);
  const refs = recipes.map((recipe) => ({
    recipeId: recipe.id,
    version: recipe.version,
  }));
  await db.query(
    "UPDATE kitchen_weekly_selections SET reviewed_at=now(),reviewed_by=$2,reviewed_recipes=$3,direct_sale=true,revision=revision+1,updated_at=now(),updated_by=$2 WHERE week_start=$1",
    [week.week_start, s.user!.id, JSON.stringify(refs)],
  );
  return { refs, openedMeals };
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
        week.entries.length === 0
      )
        throw new AppError("Chọn và lưu món trước khi hiển thị thực đơn.", 422);
      const recipes = await recipeRows(
        db,
        week.entries.map((entry) => entry.recipeId),
      );
      if (recipes.length !== week.entries.length)
        throw new AppError("Có món đã bị xóa. Tải lại danh sách tuần.", 409);
      const { refs, openedMeals } = await reviewSelectionWeek(db, s, week, recipes);
      await audit(db, s, "CURATION_WEEK_REVIEW", value.weekStart, week, {
        reviewedRecipes: refs,
        openedMeals,
      });
      return { ok: true, visibleRecipes: recipes.length, openedMeals };
    }
    if (path === "kitchen/curation-week") {
      const v = curationWeekSchema.parse(raw);
      const recipes = await recipeRows(
        db,
        v.entries.map((e) => e.recipeId),
      );
      if (recipes.length !== v.entries.length)
        throw new AppError("Có món đã bị xóa hoặc không thuộc thư viện.", 422);
      const { old, cycleId } = await saveSelectionWeek(
        db,
        s,
        v.weekStart,
        v.entries,
        v.revision,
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
        (!week.direct_sale || !isCurationWeekReviewed(week, await recipeRows(db, week.entries.map((item) => item.recipeId))) ||
          week.entries.length !== 42 ||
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
    if (path === "kitchen/curation-packages-copy-next") {
      const { weekStart: sourceWeek } = z
        .object({ weekStart: mondayDate })
        .parse(raw);
      const targetWeek = addDays(sourceWeek, 7);
      if (!weekDate.safeParse(targetWeek).success)
        throw new AppError(
          "Tuần tiếp theo nằm ngoài phạm vi cho phép (từ tuần hiện tại tới 8 tuần tới).",
          422,
        );
      const weekRows = (
        await db.query(
          "SELECT * FROM kitchen_weekly_selections WHERE week_start=ANY($1::text[]) ORDER BY week_start FOR UPDATE",
          [[sourceWeek, targetWeek]],
        )
      ).rows as CurationWeek[];
      const sourceSel = weekRows.find((w) => w.week_start === sourceWeek);
      let targetSel = weekRows.find((w) => w.week_start === targetWeek);
      type PackageRow = Omit<CuratedPackage, "packageImages"> & {
        package_images?: string[] | null;
      };
      const sourcePackages = (
        await db.query(
          "SELECT * FROM kitchen_weekly_packages WHERE week_start=$1 ORDER BY updated_at ASC, id ASC FOR UPDATE",
          [sourceWeek],
        )
      ).rows as PackageRow[];
      if (!sourcePackages.length)
        throw new AppError(
          "Tuần đang chọn chưa có gói nào để chuyển sang tuần tiếp theo.",
          422,
        );
      const targetPackages = (
        await db.query(
          "SELECT * FROM kitchen_weekly_packages WHERE week_start=$1 FOR UPDATE",
          [targetWeek],
        )
      ).rows as PackageRow[];
      const pkgRecipeIds = [
        ...new Set(
          sourcePackages.flatMap((pkg) => pkg.entries.map((e) => e.recipeId)),
        ),
      ];
      const pkgRecipes = pkgRecipeIds.length
        ? await recipeRows(db, pkgRecipeIds)
        : [];
      const pkgRecipeMap = new Map(pkgRecipes.map((r) => [r.id, r]));
      if (pkgRecipeMap.size !== pkgRecipeIds.length)
        throw new AppError(
          "Có món trong gói đã ngừng phục vụ hoặc bị xóa khỏi thư viện.",
          422,
        );

      if (!targetSel || !targetSel.entries.length) {
        if (!sourceSel?.entries.length)
          throw new AppError("Chưa có danh sách món tuần để chuyển.", 422);
        const sourceWeekIds = [
          ...new Set(sourceSel.entries.map((e) => e.recipeId)),
        ];
        const sourceWeekRecipes = await recipeRows(db, sourceWeekIds);
        if (sourceWeekRecipes.length !== sourceWeekIds.length)
          throw new AppError(
            "Có món trong danh sách tuần nguồn đã bị xóa hoặc ngừng phục vụ.",
            422,
          );
        await saveSelectionWeek(db, s, targetWeek, sourceSel.entries);
        targetSel = (
          await db.query(
            "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1 FOR UPDATE",
            [targetWeek],
          )
        ).rows[0] as CurationWeek;
        if (
          sourceSel.direct_sale &&
          curationWeekSchema.safeParse({
            weekStart: targetWeek,
            revision: targetSel.revision,
            entries: targetSel.entries,
          }).success
        ) {
          await reviewSelectionWeek(db, s, targetSel, sourceWeekRecipes);
          targetSel = (
            await db.query(
              "SELECT * FROM kitchen_weekly_selections WHERE week_start=$1 FOR UPDATE",
              [targetWeek],
            )
          ).rows[0] as CurationWeek;
        }
      } else {
        const targetEntryIds = new Set(
          targetSel.entries.map((item) => item.recipeId),
        );
        const missingFromTarget = pkgRecipeIds.filter(
          (id) => !targetEntryIds.has(id),
        );
        if (missingFromTarget.length)
          throw new AppError(
            "Tuần tiếp theo đã có danh sách món riêng nhưng thiếu món có trong gói: " +
              missingFromTarget
                .map((id) => pkgRecipeMap.get(id)?.name ?? id)
                .slice(0, 5)
                .join(", ") +
              ".",
            422,
          );
      }

      const targetWeekIds = [
        ...new Set(targetSel.entries.map((item) => item.recipeId)),
      ];
      const targetWeekRecipes = targetWeekIds.length
        ? await recipeRows(db, targetWeekIds)
        : [];
      const weekCanPublish =
        Boolean(targetSel.direct_sale) &&
        isCurationWeekReviewed(targetSel, targetWeekRecipes) &&
        targetSel.entries.length === 42;

      const allImgIds = [
        ...new Set(
          sourcePackages.flatMap((pkg) =>
            (pkg.package_images ?? []).map((url) => url.split("/").at(-1)!),
          ),
        ),
      ];
      const existingImgSet = new Set<string>(
        allImgIds.length
          ? (
              await db.query(
                "SELECT id FROM kitchen_package_images WHERE id=ANY($1::uuid[])",
                [allImgIds],
              )
            ).rows.map((r: { id: string }) => r.id)
          : [],
      );
      const targetByName = new Map(
        targetPackages.map((p) => [p.name.trim().toLowerCase(), p]),
      );

      for (const src of sourcePackages) {
        const refreshedEntries = src.entries.map((e) => ({
          dayIndex: e.dayIndex,
          meal: e.meal,
          recipeId: e.recipeId,
          version: pkgRecipeMap.get(e.recipeId)!.version,
        }));
        const srcRecipes = refreshedEntries.map(
          (e) => pkgRecipeMap.get(e.recipeId)!,
        );
        const canPublishPkg =
          weekCanPublish &&
          refreshedEntries.length === 14 &&
          srcRecipes.every(
            (r) =>
              Boolean(r.reviewed_at) &&
              Boolean(r.reviewed_by) &&
              ["APPROVED", "SELLING"].includes(r.status),
          );
        const nextActive = Boolean(src.active && canPublishPkg);
        const imgs = (src.package_images ?? []).filter((url) =>
          existingImgSet.has(url.split("/").at(-1)!),
        );
        const existing = targetByName.get(src.name.trim().toLowerCase());
        if (existing) {
          await db.query(
            "UPDATE kitchen_weekly_packages SET name=$2,description=$3,entries=$4,active=$5,updated_by=$6,package_images=$7,revision=revision+1,updated_at=now() WHERE id=$1",
            [
              existing.id,
              src.name,
              src.description,
              JSON.stringify(refreshedEntries),
              nextActive,
              s.user!.id,
              JSON.stringify(imgs),
            ],
          );
        } else {
          await db.query(
            "INSERT INTO kitchen_weekly_packages(id,week_start,name,description,entries,active,updated_by,package_images) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
            [
              randomUUID(),
              targetWeek,
              src.name,
              src.description,
              JSON.stringify(refreshedEntries),
              nextActive,
              s.user!.id,
              JSON.stringify(imgs),
            ],
          );
        }
      }

      await audit(
        db,
        s,
        "CURATION_PACKAGES_COPY_NEXT",
        targetWeek,
        { sourceWeek, existingCount: targetPackages.length },
        { sourceWeek, targetWeek, copiedCount: sourcePackages.length },
      );
      return {
        targetWeek,
        copiedCount: sourcePackages.length,
      };
    }
    throw new AppError("Thao tác không tồn tại.", 404);
  };
  const result = await (providedDb ? execute(providedDb) : transaction(execute));
  if (path === "kitchen/curation-week-review" && !providedDb) {
    try {
      const { sendMenuLaunchNotifications } = await import("./menu-notifications");
      const weekStartValue = (raw as { weekStart?: unknown })?.weekStart;
      if (typeof weekStartValue === "string") {
        const notificationResult = await sendMenuLaunchNotifications(weekStartValue);
        return { ...result, notificationResult };
      }
    } catch {
      // Notification dispatch failure must not fail menu publication.
    }
  }
  return result;
}
