import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, rateLimit } from "@/lib/auth";
import { pool, transaction } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { sourceIngredientIssues } from "@/lib/ingredient-match";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import { saveRecipeVersion } from "@/lib/recipe-versions";
import type { Ingredient, Recipe } from "@/lib/types";

export const runtime = "nodejs";

const approveSchema = z.object({
  recipeIds: z.array(z.string().max(120)).max(300).optional(),
  approveAll: z.boolean().optional(),
});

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
    await rateLimit("recipes-approve:" + s.user!.id, 40);

    const body = approveSchema.parse(await req.json());
    if (!body.approveAll && !body.recipeIds?.length) {
      throw new AppError("Chọn ít nhất 1 món để duyệt.");
    }

    const ingredients = (
      await pool.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
    ).rows as Ingredient[];

    const targets = (
      body.recipeIds?.length
        ? await pool.query(
            "SELECT * FROM recipes WHERE id = ANY($1::text[]) AND status NOT IN ('RETIRED')",
            [body.recipeIds],
          )
        : await pool.query(
            "SELECT * FROM recipes WHERE status IN ('DRAFT','PENDING') AND COALESCE((data->>'menuSlot')::text, '') = '' ORDER BY name",
          )
    ).rows as Recipe[];

    if (!targets.length) {
      return NextResponse.json({
        approvedCount: 0,
        skippedCount: 0,
        errors: [],
      });
    }

    const isSingle = body.recipeIds?.length === 1;
    let approvedCount = 0;
    const errors: { id: string; name: string; message: string }[] = [];

    await transaction(async (db) => {
      for (const r of targets) {
        if (["APPROVED", "SELLING"].includes(r.status)) continue;
        if (
          r.data.parts.length < 2 ||
          r.data.steps.filter((st) => st.trim().length >= 5).length < 3 ||
          !r.data.tools.length
        ) {
          const msg = `Món "${r.name}" cần đủ nguyên liệu (>=2), dụng cụ và ít nhất 3 bước nấu.`;
          if (isSingle) throw new AppError(msg, 422);
          errors.push({ id: r.id, name: r.name, message: msg });
          continue;
        }
        const issues = sourceIngredientIssues(r, ingredients);
        if (issues.length) {
          const msg = `Món "${r.name}": ${issues.join(" ")}`;
          if (isSingle) throw new AppError(msg, 422);
          errors.push({ id: r.id, name: r.name, message: msg });
          continue;
        }
        await saveRecipeVersion(
          { id: r.id, name: r.name, status: "APPROVED", data: r.data },
          r.version,
          s,
          db,
        );
        approvedCount++;
      }
    });

    return NextResponse.json({
      approvedCount,
      skippedCount: errors.length,
      errors,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Danh sách món cần duyệt không hợp lệ." },
        { status: 422 },
      );
    }
    return NextResponse.json(
      { error: "Không duyệt được công thức. Vui lòng thử lại." },
      { status: 500 },
    );
  }
}
