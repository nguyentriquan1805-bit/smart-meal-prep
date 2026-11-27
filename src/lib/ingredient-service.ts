import { invalidateRecipeMeals } from "./menu-meals";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { transaction, type DB } from "./db";
import { AppError } from "./errors";
import type { Session } from "./types";
import { requireKitchenPermission } from "./kitchen-permissions";
import { isMassOrVolumeUnit } from "./ingredient-meta";
export async function updateIngredient(raw: unknown, s: Session, testDb?: DB) {
  const v = z
    .object({
      id: z.string(),
      version: z.number().int().positive(),
      name: z.string().trim().min(2).max(100),
      unit: z.string().trim().min(1).max(20),
      kcal: z.number().nonnegative().max(10000),
      step: z.number().positive().max(1000),
      allergens: z.array(z.string().max(80)).max(30),
      constituents: z.array(z.string().max(100)).max(30),
      source: z.string().min(5).max(500),
      dataStatus: z.enum(["KNOWN", "UNKNOWN"]),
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
      category: z.string().trim().min(2).max(80),
      weightBasis: z.enum(["RAW", "PREPPED", "UNCONFIRMED"]),
      conversions: z
        .array(
          z.object({
            unit: z.string().trim().min(1).max(30),
            factor: z.number().positive().max(1000000),
            source: z.string().min(5).max(200),
          }),
        )
        .max(20)
        .default([]),
      packSize: z.number().positive().nullable().optional(),
      packUnit: z.enum(["g", "ml"]).nullable().optional(),
      reason: z.string().trim().min(5).max(500),
    })
    .parse(raw);
  const execute = async (db: DB) => {
    await requireKitchenPermission(
      db,
      s,
      v.dataStatus === "KNOWN" ? "RECIPE" : "RECEIVE",
    );
    await db.query("SELECT id FROM inventory_state WHERE id=1 FOR UPDATE");
    const old = (
      await db.query(
        "SELECT * FROM ingredients WHERE id=$1 AND archived_at IS NULL FOR UPDATE",
        [v.id],
      )
    ).rows[0];
    if (!old) throw new AppError("Nguyên liệu không còn hoạt động.", 404);
    if (Number(old.version) !== v.version)
      throw new AppError(
        "Thông tin nguyên liệu đã thay đổi; tải lại trước khi sửa.",
        409,
      );
    if (!isMassOrVolumeUnit(v.unit) && (!v.packSize || !v.packUnit || (v.unit === "gói" && v.step !== 1)))
      throw new AppError(
        "Nguyên liệu tính theo đơn vị đóng gói/đếm cái cần khai báo khối lượng/thể tích quy đổi (g/ml).",
      );
    if (v.dataStatus === "KNOWN" && v.weightBasis === "UNCONFIRMED")
      throw new AppError(
        "Xác nhận khối lượng trước hay sau sơ chế để hoàn thiện nguyên liệu.",
      );
    if (
      new Set(v.conversions.map((c) => c.unit.trim().toLocaleLowerCase("vi")))
        .size !== v.conversions.length
    )
      throw new AppError("Đơn vị quy đổi không được trùng.");
    if (v.unit !== old.unit || v.inventoryMode !== old.inventory_mode) {
      const active = await db.query(
        "SELECT 1 FROM inventory_stock WHERE ingredient_id=$1 AND (received+adjustment>consumed+disposed OR consumed>0 OR planned>0) UNION ALL SELECT 1 FROM inventory_allocations WHERE ingredient_id=$1 AND status!='RELEASED'",
        [v.id],
      );
      if (active.rowCount)
        throw new AppError(
          "Đơn vị/cách lưu kho đang được dùng bởi kế hoạch, tồn hoặc lịch sử xuất. Tạo loại nguyên liệu mới nếu thực tế thay đổi; không đổi nghĩa dữ liệu cũ.",
          409,
        );
    }
    const dependencies = (
      await db.query(
        "SELECT * FROM recipes WHERE data->'parts' @> jsonb_build_array(jsonb_build_object('ingredientId',$1::text)) FOR UPDATE",
        [v.id],
      )
    ).rows;
    await db.query(
      "UPDATE ingredients SET name=$2,unit=$3,kcal_100=$4,step=$5,allergens=$6,constituents=$7,source=$8,data_status=$9,dietary_class=$10,inventory_mode=$11,category=$12,weight_basis=$13,conversions=$14,pack_size=$15,pack_unit=$16,version=version+1 WHERE id=$1",
      [
        v.id,
        v.name,
        v.unit,
        v.kcal,
        v.step,
        v.allergens,
        v.constituents,
        v.source,
        v.dataStatus,
        v.dietaryClass,
        v.inventoryMode,
        v.category,
        v.weightBasis,
        JSON.stringify(v.conversions),
        v.packSize ?? null,
        v.packUnit ?? null,
      ],
    );
    for (const r of dependencies) {
      await invalidateRecipeMeals(db, r.id);
      await db.query(
        "INSERT INTO recipe_revisions(recipe_id,version,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
        [
          r.id,
          r.version,
          r.name,
          r.status,
          r.data,
          r.reviewed_by,
          r.reviewed_at,
        ],
      );
      await db.query(
        "UPDATE recipes SET status='DRAFT',version=version+1,reviewed_by=NULL,reviewed_at=NULL WHERE id=$1",
        [r.id],
      );
    }
    const ids = dependencies.map((r) => r.id);
    const affected = (
      await db.query(
        "SELECT DISTINCT c.id,e->>'day' AS day FROM kitchen_menu_cycles c CROSS JOIN LATERAL jsonb_array_elements(c.data->'entries') e WHERE e->>'recipeId'=ANY($1::text[])",
        [ids],
      )
    ).rows;
    for (const a of affected) {
      await db.query(
        "DELETE FROM kitchen_menu_days WHERE cycle_id=$1 AND day=$2",
        [a.id, a.day],
      );
      await db.query(
        "UPDATE meal_kits SET active=false WHERE id=$1 OR data->>'inventoryDay'=$2",
        [a.id + "-" + a.day, a.day],
      );
    }
    const orders = (
      await db.query(
        "SELECT o.id FROM orders o WHERE NOT kitchen_archived AND EXISTS(SELECT 1 FROM deliveries d WHERE d.order_id=o.id AND d.status NOT IN ('DELIVERED','CANCELLED')) AND EXISTS(SELECT 1 FROM jsonb_array_elements(o.snapshot->'meals') m CROSS JOIN LATERAL jsonb_array_elements(m->'parts') p WHERE p->>'id'=$1)",
        [v.id],
      )
    ).rows;
    for (const o of orders)
      await db.query(
        "INSERT INTO kitchen_order_issues(id,order_id,kind,details,actor) VALUES($1,$2,'INGREDIENT_CHANGED',$3,$4)",
        [
          randomUUID(),
          o.id,
          { ingredientId: v.id, name: v.name, reason: v.reason },
          s.user!.id,
        ],
      );
    const updated = (
      await db.query("SELECT * FROM ingredients WHERE id=$1", [v.id])
    ).rows[0];
    await db.query(
      "INSERT INTO kitchen_audit(id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        "INGREDIENT_UPDATED",
        s.user!.id,
        v.id,
        old,
        updated,
        v.reason,
      ],
    );
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
    return {
      ok: true,
      affectedRecipes: ids,
      affectedOrders: orders.map((o) => o.id),
    };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
