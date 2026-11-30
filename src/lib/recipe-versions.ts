import { randomUUID } from "node:crypto";
import { transaction, type DB } from "./db";
import { AppError } from "./errors";
import { lockInventory } from "./inventory";
import { canonical } from "./stock-workflow";
import { invalidateRecipeMeals } from "./menu-meals";
import { requireKitchenPermission } from "./kitchen-permissions";
import type { Recipe, Session } from "./types";

export async function saveRecipeVersion(
  recipe: Pick<Recipe, "id" | "name" | "data" | "status">,
  expectedVersion: number | undefined,
  s: Session,
  testDb?: DB,
) {
  const execute = async (db: DB) => {
    await requireKitchenPermission(db, s, "RECIPE");
    await lockInventory(db);
    const old = (
      await db.query("SELECT * FROM recipes WHERE id=$1 FOR UPDATE", [
        recipe.id,
      ])
    ).rows[0] as Recipe | undefined;
    if ((old as (Recipe & {archived_at?:string}) | undefined)?.archived_at) throw new AppError("Công thức đã bị xóa khỏi thư viện. Tạo công thức mới để nhập lại.",409);
    if (old && old.version !== expectedVersion)
      throw new AppError("Công thức đã thay đổi; tải lại trước khi lưu.", 409);
    if (old)
      await db.query(
        "INSERT INTO recipe_revisions(recipe_id,version,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
        [
          old.id,
          old.version,
          old.name,
          old.status,
          old.data,
          old.reviewed_by,
          old.reviewed_at,
        ],
      );
    const contentChanged =
      old &&
      (old.name !== recipe.name ||
        JSON.stringify(canonical(old.data)) !==
          JSON.stringify(canonical(recipe.data)));
    // An edit creates an unreviewed version, even if the old version was approved.
    if (
      old &&
      !contentChanged &&
      old.status === "APPROVED" &&
      ["APPROVED", "SELLING"].includes(recipe.status) &&
      old.reviewed_at
    )
      return {
        id: old.id,
        version: old.version,
        status: old.status,
        needsReview: false,
        reused: true,
      };
    const status =
      recipe.status === "RETIRED"
        ? "RETIRED"
        : contentChanged && !!old?.reviewed_at
          ? "DRAFT"
          : recipe.status === "SELLING"
            ? "APPROVED"
            : recipe.status;
    const reviewed = status === "APPROVED";
    await db.query(
      "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET name=$2,status=$3,data=$4,version=recipes.version+1,reviewed_by=$5,reviewed_at=$6",
      [
        recipe.id,
        recipe.name,
        status,
        recipe.data,
        reviewed ? s.user!.id : null,
        reviewed ? new Date() : null,
      ],
    );
    const current = (
      await db.query("SELECT * FROM recipes WHERE id=$1", [recipe.id])
    ).rows[0] as Recipe;
    await db.query(
      "INSERT INTO recipe_revisions(recipe_id,version,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
      [
        current.id,
        current.version,
        current.name,
        current.status,
        current.data,
        current.reviewed_by,
        current.reviewed_at,
      ],
    );
    if (old) await invalidateRecipeMeals(db, recipe.id);
    await db.query(
      "INSERT INTO kitchen_audit(id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        randomUUID(),
        "RECIPE_VERSION",
        s.user!.id,
        recipe.id,
        old ?? null,
        current,
        contentChanged
          ? "Sửa nội dung; cần duyệt phiên bản mới"
          : "Lưu và kiểm tra phiên bản công thức",
      ],
    );
    return {
      id: recipe.id,
      version: current.version,
      status,
      needsReview: !!contentChanged,
    };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
