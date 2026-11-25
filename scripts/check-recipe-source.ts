import nextEnv from "@next/env";
import { mkdir, writeFile } from "node:fs/promises";
nextEnv.loadEnvConfig(process.cwd());
const { pool } = await import("../src/lib/db");
const { recipeSourceAction } = await import("../src/lib/recipe-source-service");
try {
  if (process.argv.includes("--search")) {
    const { weekStart, addDays, today } = await import("../src/lib/domain");
    const result = await recipeSourceAction(
      "kitchen/source-search",
      { week: weekStart(addDays(today(), 7)), query: "gà" },
      {
        hash: "local-source-search",
        user: {
          id: "demo-kitchen",
          name: "Bếp demo",
          email: "bep@mealprep.vn",
          role: "KITCHEN",
        },
      },
    );
    const evidence = {
      checkedAt: new Date().toISOString(),
      method: "HTTP search + recipe reads",
      names: 'sources' in result?result.sources?.map((s: { name: string }) => s.name):[],
      sources: 'sources' in result?result.sources?.length:0,
      warnings: 'warnings' in result?result.warnings:[],
      aiCalls: 0,
    };
    await mkdir("qa/recipe-source", { recursive: true });
    await writeFile(
      "qa/recipe-source/search-evidence.json",
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log(JSON.stringify(evidence));
  } else {
    const result = await recipeSourceAction(
      "kitchen/source-preview",
      { url: "https://monngonmoingay.com/lau-ga/" },
      {
        hash: "local-source-check",
        user: {
          id: "demo-kitchen",
          name: "Bếp demo",
          email: "bep@mealprep.vn",
          role: "KITCHEN",
        },
      },
    );
    if (!("sources" in result) || !result.sources)
      throw new Error("Missing source preview");
    const source = result.sources[0];
    const evidence = {
      checkedAt: new Date().toISOString(),
      method: "HTTP GET + Recipe JSON-LD + visible ingredient list",
      url: source.url,
      name: source.name,
      originalServings: source.servings,
      minutes: source.minutes,
      ingredientLines: source.ingredients.length,
      steps: source.steps.length,
      instructionsComplete: source.instructionsComplete,
      matched: source.mappings.filter(
        (m: { ingredientId: string; batchQuantity: number }) =>
          m.ingredientId && m.batchQuantity > 0,
      ).length,
      sourceHash: source.hash,
      aiCalls: 0,
      importedRecipe: false,
      status:
        "Fresh HTTP preview only; no source cache, recipe approval or publication",
    };
    await mkdir("qa/recipe-source", { recursive: true });
    await writeFile(
      "qa/recipe-source/http-evidence.json",
      JSON.stringify(evidence, null, 2) + "\n",
    );
    console.log(JSON.stringify(evidence));
  }
} finally {
  await pool.end();
}
