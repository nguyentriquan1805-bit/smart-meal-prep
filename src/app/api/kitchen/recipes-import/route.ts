import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireUser, rateLimit } from "@/lib/auth";
import { pool, transaction } from "@/lib/db";
import { addDays, today, weekStart } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import type { MenuEntry } from "@/lib/kitchen-menu";
import {
  parseRecipesImportFile,
  parseRecipesImportText,
} from "@/lib/recipe-import";
import type { Ingredient } from "@/lib/types";
import { defaultKitchenConstraints } from "@/lib/weekly-menu";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  try {
    const s = await requireUser("KITCHEN");
    await requireKitchenPermission(pool, s, "RECIPE");
    if (
      req.headers.get("origin") &&
      req.headers.get("origin") !==
        (process.env.APP_ORIGIN ||
          new URL(req.url).protocol + "//" + req.headers.get("host"))
    ) {
      throw new AppError("Nguồn gửi yêu cầu không hợp lệ.", 403);
    }
    await rateLimit("recipes-import:" + s.user!.id, 30);

    const ingredients = (
      await pool.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
    ).rows as Ingredient[];

    const ct = req.headers.get("content-type") ?? "";
    let parsed;
    let approveImmediately = false;
    let createWeeklyMenu = false;
    let requestedWeek = "";
    let requestedPortions = 20;

    if (ct.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      approveImmediately = form.get("approve") === "true";
      createWeeklyMenu = form.get("createWeeklyMenu") === "true";
      requestedWeek = String(form.get("startDay") ?? "").trim();
      requestedPortions = Math.max(
        1,
        Math.min(500, Number(form.get("portions") ?? 20) || 20),
      );
      if (
        !(file instanceof File) ||
        (!file.name.toLowerCase().endsWith(".xlsx") &&
          !file.name.toLowerCase().endsWith(".csv")) ||
        file.size > 4 * 1024 * 1024
      ) {
        throw new AppError("Chọn file .xlsx hoặc .csv tối đa 4 MB.");
      }
      const bytes = Buffer.from(await file.arrayBuffer());
      parsed = await parseRecipesImportFile(bytes, ingredients);
    } else {
      const body = z
        .object({
          text: z.string().trim().min(2).max(400000),
          price: z.number().int().min(10000).max(1000000).optional(),
          minutes: z.number().int().min(5).max(120).optional(),
          approve: z.boolean().optional(),
          createWeeklyMenu: z.boolean().optional(),
          startDay: z.string().optional(),
          portions: z.number().int().min(1).max(500).optional(),
        })
        .parse(await req.json());
      approveImmediately = Boolean(body.approve);
      createWeeklyMenu = Boolean(body.createWeeklyMenu);
      requestedWeek = body.startDay?.trim() ?? "";
      requestedPortions = body.portions ?? 20;
      parsed = parseRecipesImportText(body.text, ingredients, {
        price: body.price,
        minutes: body.minutes,
      });
    }

    if (!parsed.recipes.length) {
      return NextResponse.json(
        {
          error:
            parsed.errors[0]?.message ??
            "Không có món nào hợp lệ để nhập vào thư viện.",
          errors: parsed.errors,
        },
        { status: 422 },
      );
    }

    const hasSchedule = parsed.recipes.some((r) => r.data.scheduledSlot);
    if (createWeeklyMenu) {
      await requireKitchenPermission(pool, s, "MENU");
      if (!requestedWeek) {
        requestedWeek = weekStart(addDays(today(), 7));
      }
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(requestedWeek) ||
        requestedWeek !== weekStart(requestedWeek) ||
        requestedWeek < weekStart(today()) ||
        requestedWeek > addDays(today(), 56)
      ) {
        throw new AppError(
          "Chọn thứ Hai sắp tới trong 8 tuần tới để gán lịch menu tuần.",
        );
      }
      approveImmediately = true;
    }

    const nextStatus = approveImmediately ? "APPROVED" : "DRAFT";
    let cycleId: string | undefined;
    let weeklyEntriesCount = 0;
    let enrichedCount = 0;

    await transaction(async (db) => {
      if (parsed.enrichedIngredients?.length) {
        const currentById = new Map(ingredients.map((i) => [i.id, i]));
        for (const e of parsed.enrichedIngredients) {
          const existing = currentById.get(e.idHint);
          if (!existing) {
            await db.query(
              "INSERT INTO ingredients(id,name,unit,kcal_100,category,dietary_class,inventory_mode,allergens,constituents,data_status,source,step,weight_basis,pack_size,pack_unit) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'{}','KNOWN','Thực đơn bếp nhập từ Excel',$9,'RAW',$10,$11) ON CONFLICT(id) DO NOTHING",
              [
                e.idHint,
                e.name,
                e.unit,
                e.kcal100,
                e.category,
                e.dietaryClass,
                "DAILY",
                e.allergens,
                e.unit === "g" || e.unit === "ml" ? 5 : 1,
                e.packSize ?? null,
                e.packUnit ?? null,
              ],
            );
            enrichedCount++;
          } else if (existing.data_status !== "KNOWN") {
            await db.query(
              "UPDATE ingredients SET kcal_100=$2,category=$3,dietary_class=$4,inventory_mode=$5,allergens=$6,data_status='KNOWN',source='Thực đơn bếp nhập từ Excel',weight_basis=COALESCE(NULLIF(weight_basis,'UNCONFIRMED'),'RAW'),pack_size=COALESCE(pack_size,$7),pack_unit=COALESCE(pack_unit,$8),version=version+1 WHERE id=$1",
              [
                existing.id,
                e.kcal100,
                e.category,
                e.dietaryClass,
                "DAILY",
                e.allergens,
                e.packSize ?? null,
                e.packUnit ?? null,
              ],
            );
            existing.data_status = "KNOWN";
            existing.kcal_100 = e.kcal100;
            enrichedCount++;
          }
        }
      }

      const versionMap = new Map<string, number>();
      for (const r of parsed.recipes) {
        const upserted = await db.query(
          "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,status=CASE WHEN recipes.status IN ('APPROVED','SELLING') THEN recipes.status ELSE EXCLUDED.status END,data=EXCLUDED.data,reviewed_by=COALESCE(recipes.reviewed_by,EXCLUDED.reviewed_by),reviewed_at=COALESCE(recipes.reviewed_at,EXCLUDED.reviewed_at),version=recipes.version+1 RETURNING version",
          [
            r.id,
            r.name,
            nextStatus,
            r.data,
            approveImmediately ? s.user!.id : null,
            approveImmediately ? new Date().toISOString() : null,
          ],
        );
        versionMap.set(r.id, Number(upserted.rows[0]?.version ?? 1));
      }

      if (createWeeklyMenu && hasSchedule && parsed.recipes.length >= 3) {
        const core = parsed.recipes.filter(
          (r) => !r.data.scheduledSlot?.bonus,
        );
        const poolList = core.length >= 3 ? core : parsed.recipes;
        const entries: MenuEntry[] = [];
        let fallbackIdx = 0;
        for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
          const day = addDays(requestedWeek, dayIdx);
          for (const meal of ["LUNCH", "DINNER"] as const) {
            const pickedIds = new Set<string>();
            for (const option of [1, 2, 3]) {
              const exact = parsed.recipes.find(
                (r) =>
                  r.data.scheduledSlot?.dayIndex === dayIdx &&
                  r.data.scheduledSlot?.meal === meal &&
                  r.data.scheduledSlot?.option === option &&
                  !pickedIds.has(r.id),
              );
              let chosen = exact;
              if (!chosen) {
                for (let tries = 0; tries < poolList.length; tries++) {
                  const candidate =
                    poolList[(fallbackIdx + tries) % poolList.length];
                  if (!pickedIds.has(candidate.id)) {
                    chosen = candidate;
                    fallbackIdx = (fallbackIdx + tries + 1) % poolList.length;
                    break;
                  }
                }
              }
              if (chosen) {
                pickedIds.add(chosen.id);
                entries.push({
                  day,
                  meal,
                  option,
                  recipeId: chosen.id,
                  portions: requestedPortions,
                  menuOrigin: "CHEF",
                });
              }
            }
          }
        }
        if (entries.length === 42) {
          cycleId = randomUUID();
          await db.query(
            "INSERT INTO kitchen_menu_cycles(id,start_day,status,data,created_by) VALUES($1,$2,'DRAFT',$3,$4)",
            [
              cycleId,
              requestedWeek,
              {
                version: 2,
                entries,
                optionsPerMeal: 3,
                chefSelections: [],
                constraints: {
                  ...defaultKitchenConstraints,
                  maxMinutes: 45,
                  kcalMin: 0,
                  kcalMax: 1500,
                },
                aiStatus:
                  "Thực đơn 7 ngày do bếp tự nhập (món làm sẵn · AI chỉ cá nhân hóa nguyên liệu theo Kcal)",
              },
              s.user!.id,
            ],
          );
          for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
            const day = addDays(requestedWeek, dayIdx);
            for (const meal of ["LUNCH", "DINNER"] as const) {
              const mealEntries = entries.filter(
                (e) => e.day === day && e.meal === meal,
              );
              const refs = mealEntries.map((e) => ({
                recipeId: e.recipeId,
                version: versionMap.get(e.recipeId) ?? 1,
                option: e.option,
                portions: e.portions,
                menuOrigin: "CHEF" as const,
              }));
              await db.query(
                "INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,recipe_refs) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING",
                [
                  `${cycleId}-${day}-${meal}`,
                  cycleId,
                  day,
                  meal,
                  JSON.stringify(refs),
                ],
              );
            }
          }
          weeklyEntriesCount = entries.length;
        }
      }
    });

    const usedIngIds = new Set(
      parsed.recipes.flatMap((r) => r.data.parts.map((p) => p.ingredientId)),
    );
    const unknownIngredients = ingredients
      .filter((i) => usedIngIds.has(i.id) && i.data_status !== "KNOWN")
      .map((i) => i.name);

    return NextResponse.json({
      count: parsed.recipes.length,
      autoMatchedCount: parsed.recipes.filter((r) => r.autoMatched).length,
      enrichedCount,
      isThreeTabMenu: Boolean(parsed.isThreeTabMenu),
      defaultTargetKcal: parsed.defaultTargetKcal,
      cycleId,
      weeklyEntriesCount,
      startDay: cycleId ? requestedWeek : undefined,
      unknownIngredients,
      errors: parsed.errors,
      recipes: parsed.recipes.map((r) => ({ id: r.id, name: r.name })),
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : "Chưa nhập được danh sách món ăn. Kiểm tra lại dữ liệu.",
      },
      { status: error instanceof AppError ? error.status : 400 },
    );
  }
}
