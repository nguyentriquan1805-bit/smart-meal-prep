import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { callAI } from "@/lib/ai";
import { requireUser, rateLimit } from "@/lib/auth";
import { pool } from "@/lib/db";
import { scaleRecipeForCalories } from "@/lib/domain";
import { AppError } from "@/lib/errors";
import type { Ingredient, Recipe } from "@/lib/types";

export const runtime = "nodejs";

const portionCalcSchema = z.object({
  targetKcal: z.number().min(200).max(2500).default(550),
  servings: z.number().int().min(1).max(500).default(1),
  cycleId: z.string().max(120).optional(),
  recipeIds: z.array(z.string().max(120)).max(60).optional(),
  withAiNote: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const s = await requireUser("KITCHEN");
    await rateLimit("portion-calc:" + s.user!.id, 40);
    const input = portionCalcSchema.parse(await req.json());

    const ingredients = (
      await pool.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
    ).rows as Ingredient[];

    let recipeRows: Recipe[] = [];
    if (input.recipeIds?.length) {
      recipeRows = (
        await pool.query(
          "SELECT * FROM recipes WHERE id = ANY($1::text[]) AND status <> 'RETIRED'",
          [input.recipeIds],
        )
      ).rows as Recipe[];
    } else if (input.cycleId) {
      const cycle = (
        await pool.query("SELECT data FROM kitchen_menu_cycles WHERE id=$1", [
          input.cycleId,
        ])
      ).rows[0] as { data?: { entries?: { recipeId: string }[] } } | undefined;
      const orderedIds = [
        ...new Set((cycle?.data?.entries ?? []).map((e) => e.recipeId)),
      ];
      if (orderedIds.length) {
        const fetched = (
          await pool.query("SELECT * FROM recipes WHERE id = ANY($1::text[])", [
            orderedIds,
          ])
        ).rows as Recipe[];
        recipeRows = orderedIds
          .map((id) => fetched.find((r) => r.id === id))
          .filter((r): r is Recipe => Boolean(r));
      }
    } else {
      recipeRows = (
        await pool.query(
          "SELECT * FROM recipes WHERE status <> 'RETIRED' AND COALESCE((data->>'menuSlot')::text, '') = '' ORDER BY (data->>'menuOrigin' = 'CHEF') DESC, (data->>'scaleMode' = 'PROPORTIONAL') DESC, name LIMIT 60",
        )
      ).rows as Recipe[];
    }

    const items = recipeRows
      .map((recipe) => {
        try {
          return scaleRecipeForCalories(
            recipe,
            ingredients,
            input.targetKcal,
            input.servings,
          );
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    let aiSummary = "";
    let aiStatus = `Quy đổi tỷ lệ chuẩn theo ${Math.round(input.targetKcal)} kcal × ${input.servings} suất`;

    if (input.withAiNote && items.length) {
      const ai = await callAI(
        "portion_prep_guide",
        {
          task: "Với các món ăn bếp đã cố định sẵn dưới đây, KHÔNG thay đổi tên món hoặc thêm/bớt nguyên liệu; chỉ viết 1–2 câu tóm tắt lưu ý cân chia nguyên liệu cho bếp theo mức Kcal và số suất đã quy đổi.",
          targetKcal: Math.round(input.targetKcal),
          servings: input.servings,
          dishes: items.slice(0, 14).map((d) => ({
            name: d.name,
            baseKcal: d.baseKcal,
            factor: d.factor,
            parts: d.parts.map((p) => `${p.name}: ${p.quantity}${p.unit}`),
          })),
        },
        {
          type: "object",
          properties: {
            summary: { type: "string" },
          },
          required: ["summary"],
          additionalProperties: false,
        },
      );
      if (
        ai.value &&
        typeof (ai.value as { summary?: unknown }).summary === "string"
      ) {
        aiSummary = (ai.value as { summary: string }).summary;
        aiStatus = ai.status;
      }
    }

    return NextResponse.json({
      targetKcal: Math.round(input.targetKcal),
      servings: input.servings,
      count: items.length,
      aiStatus,
      aiSummary,
      items,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Dữ liệu tính định lượng không hợp lệ." },
        { status: 422 },
      );
    }
    return NextResponse.json(
      { error: "Không tính được định lượng nguyên liệu theo Kcal." },
      { status: 500 },
    );
  }
}
