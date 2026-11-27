import { regenerateMenuMeal } from "./regenerate-menu-meal";
import { saveRecipeVersion } from "./recipe-versions";
import { menuMealAction, configureService } from "./menu-meals";
import { requireKitchenPermission } from "./kitchen-permissions";
import { menuStock, lockInventory } from "./inventory";
import { z } from "zod";
import { pool, transaction } from "./db";
import { catalog } from "./service";
import { today, addDays, weekStart } from "./domain";
import { callAI } from "./ai";
import { AppError } from "./errors";
import { rateLimit } from "./auth";
import { type MenuEntry } from "./kitchen-menu";
import {
  suggestSourceMappings,
  recipeFromSource,
  webMenuCandidates,
} from "./recipe-source";
import { discoverRecipes } from "./recipe-discovery";
import { sealSourcePreview } from "./source-preview";
import {
  kitchenConstraintsSchema,
  validKitchenRecipe,
  arrangeWeeklyMenu,
  weeklyMenuQuantities,
  recipeStockIssues,
} from "./weekly-menu";
import type { Session, Recipe } from "./types";

const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (day) =>
      !Number.isNaN(Date.parse(day)) &&
      new Date(day + "T12:00:00Z").toISOString().slice(0, 10) === day,
  );
export async function kitchenAction(path: string, raw: unknown, s: Session) {
  if (s.user?.role !== "KITCHEN")
    throw new AppError("Chỉ nhân viên bếp được soạn và duyệt menu.", 403);
  if (path === "kitchen/menu-regenerate") return regenerateMenuMeal(raw, s);
  if (path === "kitchen/menu-meal") return menuMealAction(path, raw, s);
  if (path === "kitchen/service-configure") return configureService(raw, s);
  await requireKitchenPermission(pool, s, "MENU");
  if (path === "kitchen/menu-publish")
    throw new AppError(
      "Duyệt nội dung và mở bán từng bữa trong bảng menu.",
      410,
    );
  if (path === "kitchen/menu-generate") {
    const input = z
      .object({
        startDay: daySchema,
        portions: z.number().int().min(1).max(500),
        requestId: z.uuid(),
        optionsPerMeal: z.literal(3).default(3),
        draftPrice: z.number().int().min(10000).max(1000000).default(75000),
        sourceMode: z
          .enum(["LIBRARY_FIRST", "LIBRARY_ONLY", "WEB_DISCOVERY"])
          .default("LIBRARY_FIRST"),
        chefSelections: z
          .array(
            z.object({
              day: daySchema,
              meal: z.enum(["LUNCH", "DINNER"]),
              recipeId: z.string().max(100),
            }),
          )
          .max(14)
          .default([]),
        constraints: kitchenConstraintsSchema.default(() =>
          kitchenConstraintsSchema.parse({}),
        ),
      })
      .parse(raw);
    if (
      input.startDay !== weekStart(input.startDay) ||
      input.startDay < weekStart(today()) ||
      input.startDay > addDays(today(), 56)
    )
      throw new AppError(
        "Chọn thứ Hai sắp tới, trong 8 tuần tới, để lên đủ 7 ngày.",
      );
    const existing = (
      await pool.query("SELECT * FROM kitchen_menu_cycles WHERE id=$1", [
        input.requestId,
      ])
    ).rows[0];
    if (existing) return { cycle: existing };
    const c = await catalog(pool, true);
    const stock = await menuStock(pool, input.startDay);
    if (
      input.sourceMode !== "LIBRARY_ONLY" &&
      !stock.some(
        (s) => Number(s.actual ?? s.expected) - Number(s.reserved) > 0,
      )
    )
      throw new AppError(
        "Tuần này chưa có nguyên liệu khả dụng. Nhập kho theo tuần trước khi tạo món.",
        422,
      );
    const unique = new Map<string, Recipe>();
    if (
      new Set(input.chefSelections.map((e) => e.day + e.meal)).size !==
        input.chefSelections.length ||
      input.chefSelections.some(
        (e) => e.day < input.startDay || e.day > addDays(input.startDay, 6),
      )
    )
      throw new AppError(
        "Món bếp chọn phải thuộc đúng bữa trong tuần, không trùng ô lịch.",
        422,
      );
    const chefRecipes: Recipe[] = [];
    for (const selection of input.chefSelections) {
      const recipe = c.recipes.find(
        (r) =>
          r.id === selection.recipeId &&
          !r.data.menuSlot &&
          r.status !== "DRAFT" &&
          r.reviewed_at,
      );
      if (
        !recipe ||
        !validKitchenRecipe(recipe, c.ingredients, input.constraints) ||
        recipeStockIssues(
          recipe,
          stock,
          input.startDay,
          input.portions,
          selection.day,
        ).length > 0
      )
        throw new AppError(
          "Món bếp chọn cần được duyệt và đáp ứng nguyên liệu, dị ứng, thời gian, giá và kcal của tuần.",
          422,
        );
      chefRecipes.push(recipe);
    }
    await rateLimit("weekly-menu:" + s.user!.id, 8);
    const availableIds = new Set(
      stock
        .filter(
          (row) =>
            Number(row.actual ?? row.expected) - Number(row.reserved) > 0,
        )
        .map((row) => row.ingredient_id),
    );
    const libraryCandidates: Recipe[] = [...chefRecipes];
    if (input.sourceMode !== "WEB_DISCOVERY") {
      const sortedLibrary = c.recipes
        .filter((r) => !r.data.menuSlot && r.status !== "RETIRED")
        .sort((a, b) => {
          const score = (r: Recipe) =>
            (r.data.importedFromList ? 100 : 0) +
            (r.status === "SELLING" || r.status === "APPROVED" ? 40 : 0) +
            (r.data.menuOrigin === "CHEF" ? 20 : 0);
          return score(b) - score(a);
        });
      libraryCandidates.push(...sortedLibrary);
    }
    for (const recipe of libraryCandidates) {
      if (
        validKitchenRecipe(recipe, c.ingredients, input.constraints) &&
        (input.sourceMode === "LIBRARY_ONLY" ||
          recipeStockIssues(recipe, stock, input.startDay, input.portions)
            .length === 0) &&
        !unique.has(recipe.name.trim().toLocaleLowerCase("vi"))
      ) {
        unique.set(recipe.name.trim().toLocaleLowerCase("vi"), recipe);
      }
    }

    let previews: Array<
      Awaited<ReturnType<typeof discoverRecipes>>["sources"][number] & {
        mappings: ReturnType<typeof suggestSourceMappings>;
        previewToken: string;
      }
    > = [];
    let discoveryWarnings: string[] = [];

    if (
      input.sourceMode === "WEB_DISCOVERY" ||
      (input.sourceMode === "LIBRARY_FIRST" && unique.size < 3)
    ) {
      let discovery: Awaited<ReturnType<typeof discoverRecipes>>;
      try {
        discovery = await discoverRecipes(
          c.ingredients.filter(
            (i) => availableIds.has(i.id) && i.data_status === "KNOWN",
          ),
        );
      } catch (error) {
        if (!unique.size && !chefRecipes.length) throw error;
        discovery = {
          sources: [],
          warnings: [
            "Chưa kéo được nguồn mạng. Chỉ đang xét những món có sẵn của bếp.",
          ],
        };
      }
      discoveryWarnings = discovery.warnings;
      previews = discovery.sources.map((source) => ({
        ...source,
        mappings: suggestSourceMappings(
          source,
          c.ingredients.filter((i) => availableIds.has(i.id)),
        ),
        previewToken: sealSourcePreview(source, s.user!.id),
      }));
      const webCandidates: Recipe[] = [];
      for (const source of discovery.sources) {
        const approved = webMenuCandidates(c.recipes).find(
          (r) =>
            r.data.source?.url === source.url &&
            r.data.source?.hash === source.hash,
        );
        if (approved) {
          webCandidates.push(approved);
          continue;
        }
        const mappings = suggestSourceMappings(
          source,
          c.ingredients.filter((i) => availableIds.has(i.id)),
        );
        if (
          !source.servings ||
          !source.minutes ||
          !source.instructionsComplete ||
          mappings.some((m) => !m.ingredientId || m.batchQuantity <= 0)
        )
          continue;
        const data = recipeFromSource(
          source,
          mappings,
          source.servings,
          c.ingredients,
          {
            price: input.draftPrice,
            minutes: source.minutes,
            tools: ["Dụng cụ theo cách nấu nguồn; bếp cần xác nhận"],
            steps: source.steps,
            day: input.startDay,
          },
        );
        webCandidates.push({
          id: "live-" + source.id,
          name: source.name,
          status: "DRAFT",
          version: 1,
          data,
        });
      }
      for (const recipe of webCandidates) {
        if (
          validKitchenRecipe(recipe, c.ingredients, input.constraints) &&
          recipeStockIssues(recipe, stock, input.startDay, input.portions)
            .length === 0 &&
          !unique.has(recipe.name.trim().toLocaleLowerCase("vi"))
        )
          unique.set(recipe.name.trim().toLocaleLowerCase("vi"), recipe);
      }
    }

    const drafts = [...unique.values()].slice(0, 200);
    if (drafts.length < 3) {
      if (input.sourceMode === "LIBRARY_ONLY") {
        throw new AppError(
          `Danh sách món của bếp mới có ${drafts.length}/3 món khớp đủ nguyên liệu kho & ràng buộc tuần này. Nhập thêm món vào Thư viện công thức hoặc chuyển sang chế độ Ưu tiên món bếp + kéo thêm web.`,
          422,
        );
      }
      return {
        needsReview: true,
        sources: previews,
        warnings: discoveryWarnings,
        message: `Đã kéo ${previews.length} công thức theo nhóm đạm và rau trong kho. Có ${drafts.length}/3 món khớp đầy đủ và đạt ràng buộc. Bếp cần xác nhận các dòng thiếu hoặc đơn vị chưa rõ trước khi xếp menu; không tự thêm hay thay nguyên liệu.`,
      };
    }
    const hasScheduledChef =
      input.sourceMode === "LIBRARY_ONLY" &&
      drafts.some((r) => r.data.scheduledSlot);
    const orderedLibraryDrafts = hasScheduledChef
      ? [...drafts].sort((a, b) => {
          const sa = a.data.scheduledSlot;
          const sb = b.data.scheduledSlot;
          if (!sa && !sb) return 0;
          if (!sa) return 1;
          if (!sb) return -1;
          return (
            sa.dayIndex * 20 +
            (sa.meal === "LUNCH" ? 0 : 10) +
            sa.option -
            (sb.dayIndex * 20 + (sb.meal === "LUNCH" ? 0 : 10) + sb.option)
          );
        })
      : drafts;

    const buildDirectScheduledEntries = (): MenuEntry[] => {
      const out: MenuEntry[] = [];
      let rotate = 0;
      const corePool = orderedLibraryDrafts.filter(
        (r) => !r.data.scheduledSlot?.bonus,
      );
      const sourcePool =
        corePool.length >= 3 ? corePool : orderedLibraryDrafts;
      for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
        const day = addDays(input.startDay, dayIdx);
        for (const meal of ["LUNCH", "DINNER"] as const) {
          const usedIds = new Set<string>();
          const chefPick = input.chefSelections.find(
            (x) => x.day === day && x.meal === meal,
          )?.recipeId;
          for (const option of [1, 2, 3]) {
            let chosen =
              option === 1 && chefPick
                ? orderedLibraryDrafts.find((r) => r.id === chefPick)
                : undefined;
            if (!chosen) {
              chosen = orderedLibraryDrafts.find(
                (r) =>
                  r.data.scheduledSlot?.dayIndex === dayIdx &&
                  r.data.scheduledSlot?.meal === meal &&
                  r.data.scheduledSlot?.option === option &&
                  !usedIds.has(r.id),
              );
            }
            if (!chosen) {
              for (let tries = 0; tries < sourcePool.length; tries++) {
                const candidate =
                  sourcePool[(rotate + tries) % sourcePool.length];
                if (!usedIds.has(candidate.id)) {
                  chosen = candidate;
                  rotate = (rotate + tries + 1) % sourcePool.length;
                  break;
                }
              }
            }
            if (chosen) {
              usedIds.add(chosen.id);
              out.push({
                day,
                meal,
                option,
                recipeId: chosen.id,
                portions: input.portions,
              });
            }
          }
        }
      }
      return out;
    };

    const fallback = arrangeWeeklyMenu(
      orderedLibraryDrafts,
      stock,
      input.startDay,
      input.portions,
      3,
      input.chefSelections,
    );
    const libraryDraftFallback =
      input.sourceMode === "LIBRARY_ONLY" && Boolean(fallback.error);
    if (fallback.error && !libraryDraftFallback)
      throw new AppError(fallback.error, 422);
    const ai = hasScheduledChef
      ? {
          value: null,
          status: libraryDraftFallback
            ? "Xếp theo danh sách món bếp đã nhập (kiểm tra tồn kho từng bữa trước khi duyệt)"
            : "Dùng trực tiếp danh sách món bếp đã nhập (AI chỉ cá nhân hóa theo Kcal khi khách đặt)",
        }
      : await callAI(
          "kitchen_weekly_choices",
          {
            task:
              input.sourceMode === "LIBRARY_ONLY"
                ? "Xếp hạng danh sách recipeIds từ thư viện món ăn của bếp cho thực đơn 7 ngày (14 bữa, mỗi bữa 3 món khác nhau), đa dạng nhóm đạm và cách nấu, hạn chế lặp món. Chỉ dùng ID được cung cấp."
                : "Xếp hạng recipeIds để soạn MỘT TUẦN 7 ngày (14 bữa, mỗi bữa 3 món khác nhau), ưu tiên đa dạng nhóm đạm, rau và cách nấu, hạn chế lặp món. Chỉ dùng ID được cung cấp.",
            weekStart: input.startDay,
            portions: input.portions,
            chefSelections: input.chefSelections,
            recipes: orderedLibraryDrafts.slice(0, 60).map((r) => ({
              id: r.id,
              name: r.name,
              proteinGroup: r.data.proteinGroup ?? "",
              cookingMethod: r.data.cookingMethod ?? "",
              price: r.data.price,
              minutes: r.data.minutes,
            })),
          },
          {
            type: "object",
            properties: { recipeIds: { type: "array", items: { type: "string" } } },
            required: ["recipeIds"],
            additionalProperties: false,
          },
        );
    const parsed = z
      .object({ recipeIds: z.array(z.string()).min(3).max(200) })
      .safeParse(ai.value);
    const valid =
      parsed.success &&
      new Set(parsed.data.recipeIds).size === parsed.data.recipeIds.length &&
      parsed.data.recipeIds.every((id) =>
        orderedLibraryDrafts.some((r) => r.id === id),
      );
    const ranked = valid
      ? [
          ...parsed.data.recipeIds.map(
            (id) => orderedLibraryDrafts.find((r) => r.id === id)!,
          ),
          ...orderedLibraryDrafts.filter(
            (r) => !parsed.data.recipeIds.includes(r.id),
          ),
        ]
      : orderedLibraryDrafts;
    const arranged = libraryDraftFallback
      ? { entries: buildDirectScheduledEntries(), error: undefined }
      : arrangeWeeklyMenu(
          ranked,
          stock,
          input.startDay,
          input.portions,
          3,
          input.chefSelections,
        );
    const selected = arranged.error
      ? libraryDraftFallback
        ? buildDirectScheduledEntries()
        : fallback.entries
      : arranged.entries;
    const stableId = (r: Recipe) =>
      r.id.startsWith("live-") ? "web-" + r.data.source!.id : r.id;
    const entries: MenuEntry[] = selected.map((entry) => {
      const matchedDraft = orderedLibraryDrafts.find(
        (r) => r.id === entry.recipeId,
      )!;
      return {
        ...entry,
        recipeId: stableId(matchedDraft),
        menuOrigin:
          input.chefSelections.some(
            (c) =>
              c.day === entry.day &&
              c.meal === entry.meal &&
              c.recipeId === entry.recipeId,
          ) || matchedDraft.data.menuOrigin === "CHEF"
            ? "CHEF"
            : "WEB",
      };
    });
    const aiStatus =
      valid && !arranged.error
        ? ai.status
        : ai.value
          ? "Gợi ý theo tiêu chí · lịch AI không đạt ràng buộc"
          : ai.status;
    return transaction(async (db) => {
      await lockInventory(db);
      const currentStock = await menuStock(db, input.startDay);
      if (
        !libraryDraftFallback &&
        weeklyMenuQuantities(
          selected,
          drafts,
          currentStock,
          input.startDay,
        ).some((e) => e.suggestedPortions < e.portions)
      )
        throw new AppError(
          "Kho tuần vừa thay đổi. Tải lại kho và tạo lại menu.",
          409,
        );
      const claimed = await db.query(
        "INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING *",
        [
          input.requestId,
          input.startDay,
          {
            version: 2,
            entries,
            optionsPerMeal: 3,
            chefSelections: input.chefSelections,
            constraints: input.constraints,
            aiStatus,
          },
          s.user!.id,
        ],
      );
      if (!claimed.rowCount)
        return {
          cycle: (
            await db.query("SELECT * FROM kitchen_menu_cycles WHERE id=$1", [
              input.requestId,
            ])
          ).rows[0],
        };
      for (const source of drafts.filter((r) =>
        selected.some((e) => e.recipeId === r.id),
      )) {
        const previousRecipe = (
          await db.query("SELECT * FROM recipes WHERE id=$1", [
            stableId(source),
          ])
        ).rows[0];
        if (
          previousRecipe &&
          source.data.source &&
          previousRecipe.data.source?.hash !== source.data.source.hash
        )
          await saveRecipeVersion(
            {
              id: previousRecipe.id,
              name: source.name,
              status: "DRAFT",
              data: { ...source.data, openDays: [], menuSlot: undefined },
            },
            previousRecipe.version,
            s,
            db,
          );
        await db.query(
          "INSERT INTO recipes(id,name,status,data) VALUES($1,$2,'DRAFT',$3) ON CONFLICT DO NOTHING",
          [
            stableId(source),
            source.name,
            {
              ...source.data,
              menuSlot: undefined,
              menuOrigin:
                chefRecipes.some((r) => r.id === source.id) ||
                source.data.menuOrigin === "CHEF"
                  ? "CHEF"
                  : "WEB",
              openDays: [],
            },
          ],
        );
      }
      for (const entry of entries)
        await db.query(
          "INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
          [
            input.requestId + "-" + entry.day + "-" + entry.meal,
            input.requestId,
            entry.day,
            entry.meal,
          ],
        );
      return { cycle: claimed.rows[0] };
    });
  }
  if (path === "kitchen/archive-demo-orders")
    return transaction(async (db) => {
      await requireKitchenPermission(db, s, "MANAGE");
      await lockInventory(db);
      const demo = (
        await db.query(
          "SELECT o.id FROM orders o JOIN users u ON u.id=o.user_id WHERE NOT o.kitchen_archived AND (u.id IN ('demo-customer','demo-other') OR u.email ~ '^qa-.*@example[.]test$' OR o.address->>'note' ~* 'kiểm thử|giả lập') FOR UPDATE OF o",
        )
      ).rows.map((r) => r.id);
      if (!demo.length) return { count: 0 };
      await db.query(
        "UPDATE inventory_allocations SET status='RELEASED' WHERE order_id=ANY($1::text[]) AND status='RESERVED'",
        [demo],
      );
      const reservations = (
        await db.query(
          "SELECT day,ingredient_id,SUM(quantity) AS quantity FROM reservations WHERE order_id=ANY($1::text[]) GROUP BY day,ingredient_id",
          [demo],
        )
      ).rows;
      for (const r of reservations)
        await db.query(
          "UPDATE ingredient_stock SET reserved=GREATEST(0,reserved-$3) WHERE day=$1 AND ingredient_id=$2",
          [r.day, r.ingredient_id, r.quantity],
        );
      const weekly = (
        await db.query(
          "SELECT week_start,ingredient_id,SUM(quantity) AS quantity FROM weekly_reservations WHERE order_id=ANY($1::text[]) GROUP BY week_start,ingredient_id ORDER BY week_start,ingredient_id",
          [demo],
        )
      ).rows;
      for (const r of weekly)
        await db.query(
          "UPDATE weekly_ingredient_stock SET reserved=GREATEST(0,reserved-$3) WHERE week_start=$1 AND ingredient_id=$2",
          [r.week_start, r.ingredient_id, r.quantity],
        );
      const shifts = (
        await db.query(
          "SELECT day,shift,COUNT(*) AS count FROM deliveries WHERE order_id=ANY($1::text[]) GROUP BY day,shift",
          [demo],
        )
      ).rows;
      for (const shift of shifts)
        await db.query(
          "UPDATE delivery_shifts SET booked=GREATEST(0,booked-$3) WHERE day=$1 AND shift=$2",
          [shift.day, shift.shift, shift.count],
        );
      await db.query(
        "UPDATE orders SET kitchen_archived=true WHERE id=ANY($1::text[])",
        [demo],
      );
      return { count: demo.length };
    });
  throw new AppError("Không tìm thấy thao tác.", 404);
}
