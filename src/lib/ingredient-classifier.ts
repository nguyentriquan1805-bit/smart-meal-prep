import { z } from "zod";
import { callAI } from "./ai";
import {
  CATEGORY_PRESETS,
  CATEGORY_TAXONOMY,
  inferIngredientDefaults,
  type InferredIngredientDefaults,
} from "./ingredient-meta";

export type ClassifiedIngredientItem = InferredIngredientDefaults & {
  key: string;
  name: string;
  source: "AI" | "RULE";
};

const classifyItemSchema = z.object({
  key: z.string(),
  category: z.enum(CATEGORY_PRESETS as [string, ...string[]]),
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
  allergens: z.array(z.string().max(40)).max(8),
});

const classifyJsonSchema = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string" },
          category: { type: "string", enum: [...CATEGORY_PRESETS] },
          dietaryClass: {
            type: "string",
            enum: ["PLANT", "MEAT", "FISH", "SEAFOOD", "EGG", "DAIRY", "UNKNOWN"],
          },
          inventoryMode: { type: "string", enum: ["DAILY", "PANTRY"] },
          allergens: { type: "array", items: { type: "string" } },
        },
        required: [
          "key",
          "category",
          "dietaryClass",
          "inventoryMode",
          "allergens",
        ],
        additionalProperties: false,
      },
    },
  },
  required: ["items"],
  additionalProperties: false,
};

/** Classify ingredients into the 23 Vietnamese kitchen categories using AI with deterministic fallback. */
export async function classifyIngredientsWithAI(
  inputs: { key: string; name: string; unit?: string }[],
): Promise<{ items: ClassifiedIngredientItem[]; status: string }> {
  if (!inputs.length) return { items: [], status: "Không có nguyên liệu" };

  const taxonomyGuide = CATEGORY_TAXONOMY.map(
    (c) => `${c.stt}. ${c.name} (${c.subGroup}): VD ${c.examples}`,
  );

  const batches: typeof inputs[] = [];
  for (let i = 0; i < inputs.length; i += 25) {
    batches.push(inputs.slice(i, i + 25));
  }

  let lastStatus = "Phân loại theo quy tắc";
  const resolved = new Map<string, ClassifiedIngredientItem>();

  for (const batch of batches) {
    const ai = await callAI(
      "ingredient_classify",
      {
        categories: taxonomyGuide,
        ingredients: batch.map((x) => ({
          key: x.key,
          name: x.name,
          unit: x.unit ?? "",
        })),
      },
      classifyJsonSchema,
    );
    lastStatus = ai.status;
    const parsed = z
      .object({ items: z.array(classifyItemSchema) })
      .safeParse(ai.value);
    if (parsed.success) {
      for (const row of parsed.data.items) {
        const orig = batch.find((x) => x.key === row.key);
        if (!orig) continue;
        resolved.set(row.key, {
          key: row.key,
          name: orig.name,
          category: row.category,
          dietaryClass: row.dietaryClass,
          inventoryMode: row.inventoryMode,
          allergens: row.allergens,
          source: "AI",
        });
      }
    }
  }

  const items = inputs.map((item) => {
    const aiMatch = resolved.get(item.key);
    if (aiMatch) return aiMatch;
    const rule = inferIngredientDefaults(item.name);
    return {
      key: item.key,
      name: item.name,
      ...rule,
      source: "RULE" as const,
    };
  });

  const aiCount = items.filter((x) => x.source === "AI").length;
  return {
    items,
    status:
      aiCount === items.length
        ? lastStatus
        : aiCount > 0
          ? `${lastStatus} (${aiCount}/${items.length} bằng AI)`
          : lastStatus,
  };
}
