import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, rateLimit } from "@/lib/auth";
import { pool, transaction } from "@/lib/db";
import { AppError } from "@/lib/errors";
import {
  parseStockFile,
  importStock,
  stockPlanChanges,
  slugifyIngredientId,
} from "@/lib/stock-import";
import { isMassOrVolumeUnit } from "@/lib/ingredient-meta";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import { assertRequestOrigin } from "@/lib/request-origin";
import { inventorySnapshot } from "@/lib/inventory";
import { weekStart, today, addDays } from "@/lib/domain";
export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try {
    const s = await requireUser("KITCHEN");
    await requireKitchenPermission(pool, s, "RECEIVE");
    assertRequestOrigin(req);
    if (Number(req.headers.get("content-length")) > 2 * 1024 * 1024 + 16384)
      throw new AppError("File tối đa 2 MB.", 413);
    await rateLimit("import:" + s.user!.id, 30);
    const form = await req.formData(),
      file = form.get("file");
    if (
      !(file instanceof File) ||
      !file.name.toLowerCase().endsWith(".xlsx") ||
      file.size > 2 * 1024 * 1024
    )
      throw new AppError("Chọn file .xlsx tối đa 2 MB.");
    const week = String(form.get("weekStart") ?? "");
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(week) ||
      Number.isNaN(Date.parse(week)) ||
      weekStart(week) !== week ||
      week < weekStart(today()) ||
      week > addDays(weekStart(today()), 56)
    )
      throw new AppError("Chọn tuần sử dụng bắt đầu thứ Hai.");
    const bytes = Buffer.from(await file.arrayBuffer());
    let ingredients = (
      await pool.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
    ).rows;
    let parsed = await parseStockFile(bytes, ingredients);
    const createdIngredients: {
      id: string;
      name: string;
      unit: string;
      kcal100?: number;
    }[] = [];
    const isQuickCommit = form.get("mode") === "quick-commit";
    if (
      isQuickCommit ||
      (form.get("mode") !== "commit" &&
        form.get("autoCreateMissing") === "true" &&
        parsed.missingFoods.length > 0)
    ) {
      if (parsed.missingFoods.length > 0) {
        const overrideSchema = z.array(
          z.object({
            name: z.string().min(1),
            category: z.string().trim().min(2).max(80).optional(),
            dietaryClass: z
              .enum([
                "PLANT",
                "MEAT",
                "FISH",
                "SEAFOOD",
                "EGG",
                "DAIRY",
                "UNKNOWN",
              ])
              .optional(),
            inventoryMode: z.enum(["DAILY", "PANTRY"]).optional(),
          }),
        );
        let overrides: z.infer<typeof overrideSchema> = [];
        const rawOverrides = form.get("missingOverrides");
        if (typeof rawOverrides === "string" && rawOverrides.trim()) {
          overrides = overrideSchema.parse(JSON.parse(rawOverrides));
        }
        await transaction(async (db) => {
          const allIds = new Set<string>(
            (await db.query("SELECT id FROM ingredients")).rows.map(
              (r: { id: string }) => r.id,
            ),
          );
          for (const item of parsed.missingFoods) {
            const ov = overrides.find(
              (o) =>
                o.name.trim().toLowerCase() === item.name.trim().toLowerCase(),
            );
            const category = ov?.category ?? item.category;
            const dietaryClass = ov?.dietaryClass ?? item.dietaryClass;
            const inventoryMode = ov?.inventoryMode ?? item.inventoryMode;
            const id =
              item.preferredId &&
              /^[a-z0-9][a-z0-9-]{1,39}$/.test(item.preferredId) &&
              !allIds.has(item.preferredId)
                ? (allIds.add(item.preferredId), item.preferredId)
                : slugifyIngredientId(item.name, allIds);
            const discrete = !isMassOrVolumeUnit(item.unit);
            const hasFileKcal =
              typeof item.kcal100 === "number" && item.kcal100 >= 0;
            const kcal100 = hasFileKcal ? item.kcal100! : 0;
            const dataStatus = hasFileKcal && !discrete ? "KNOWN" : "UNKNOWN";
            const sourceText = hasFileKcal
              ? "Khai báo trực tiếp từ file Excel"
              : "Tự tạo từ Excel nhập kho";
            await db.query(
              "INSERT INTO ingredients(id,name,category,unit,kcal_100,allergens,constituents,data_status,source,step,weight_basis,pack_size,pack_unit,dietary_class,inventory_mode) VALUES($1,$2,$3,$4,$5,$6,'{}',$7,$8,$9,'RAW',$10,$11,$12,$13) ON CONFLICT(id) DO NOTHING",
              [
                id,
                item.name,
                category,
                item.unit,
                kcal100,
                item.allergens,
                dataStatus,
                sourceText,
                discrete ? 1 : 5,
                discrete ? 100 : null,
                discrete ? "g" : null,
                dietaryClass,
                inventoryMode,
              ],
            );
            createdIngredients.push({
              id,
              name: item.name,
              unit: item.unit,
              kcal100,
            });
          }
        });
        ingredients = (
          await pool.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
        ).rows;
        parsed = await parseStockFile(bytes, ingredients);
      }
      if (isQuickCommit) {
        for (const row of parsed.rows)
          if (row.day < week || row.day > addDays(week, 6))
            parsed.errors.push({
              row: row.row,
              message: "Ngày nhập phải nằm trong tuần đã chọn.",
            });
        if (parsed.errors.length)
          throw new AppError(
            `Còn ${parsed.errors.length} dòng lỗi trong Excel (dòng ${parsed.errors[0].row}: ${parsed.errors[0].message}). Bấm "Xem trước dữ liệu" để kiểm tra.`,
            422,
          );
        const snapshot = await inventorySnapshot();
        const saved = await importStock(
          parsed.rows,
          parsed.fileHash,
          file.name,
          s.user!.id,
          week,
          undefined,
          snapshot.revision,
          parsed.priceRows,
        );
        return NextResponse.json({
          ...saved,
          createdIngredients,
        });
      }
    }
    if (form.get("mode") === "commit") {
      const revision = Number(form.get("revision"));
      if (!form.has("revision") || !Number.isInteger(revision))
        throw new AppError(
          "Xem trước chênh lệch trước khi thay kế hoạch.",
          422,
        );
      if (parsed.errors.length)
        throw new AppError("Sửa các dòng lỗi trước khi nhập kho.", 422);
      return NextResponse.json(
        await importStock(
          parsed.rows,
          parsed.fileHash,
          file.name,
          s.user!.id,
          week,
          undefined,
          revision,
          parsed.priceRows,
        ),
      );
    }
    const previous = parsed.rows.length > 0 && (
      await pool.query(
        "SELECT 1 FROM inventory_plan_weeks WHERE file_hash=$1 AND week_start=$2",
        [parsed.fileHash, week],
      )
    ).rowCount;
    for (const row of parsed.rows)
      if (row.day < week || row.day > addDays(week, 6))
        parsed.errors.push({
          row: row.row,
          message: "Ngày nhập phải nằm trong tuần đã chọn.",
        });
    const snapshot = await inventorySnapshot();
    return NextResponse.json({
      ...parsed,
      createdIngredients,
      revision: snapshot.revision,
      changes: parsed.rows.length ? stockPlanChanges(
        parsed.rows,
        snapshot.rows.filter((r) => r.day >= week && r.day <= addDays(week, 6)),
      ) : [],
      weekStart: week,
      alreadyImported: !!previous,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : "Không đọc được file Excel. Kiểm tra mẫu và tải lại.",
      },
      { status: error instanceof AppError ? error.status : 400 },
    );
  }
}
