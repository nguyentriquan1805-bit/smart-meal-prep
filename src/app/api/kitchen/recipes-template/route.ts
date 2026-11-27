import { requireUser } from "@/lib/auth";
import { pool } from "@/lib/db";
import { generateRecipeTemplateBuffer } from "@/lib/recipe-import";
import type { Ingredient } from "@/lib/types";
export const runtime = "nodejs";

export async function GET() {
  try {
    await requireUser("KITCHEN");
    const ingredients = (
      await pool.query(
        "SELECT id,name,category,unit,step FROM ingredients WHERE archived_at IS NULL ORDER BY category, name",
      )
    ).rows as Ingredient[];
    const buf = await generateRecipeTemplateBuffer(ingredients);
    return new Response(Buffer.from(buf), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="mau-mon-an.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "Đăng nhập tài khoản bếp để tải mẫu." },
      { status: 403 },
    );
  }
}
