import { Client } from "pg";
import { readFile, writeFile } from "node:fs/promises";
import { addDays, today, weekStart } from "../src/lib/domain";
import { defaultKitchenConstraints } from "../src/lib/weekly-menu";
const url = new URL(process.env.DATABASE_URL ?? "");
if (url.hostname !== "127.0.0.1" || url.port !== "54339") throw new Error("Planner flow requires isolated local database :54339");
const directory = process.argv[2] || ".local/planner-audit-20261205";
const snapshot = JSON.parse(await readFile(directory + "/catalog.json", "utf8"));
const db = new Client({ connectionString: url.href });
await db.connect();
const jsonFields = new Set(["data", "entries", "reviewed_recipes", "conversions", "package_images"]);
async function insert(table: string, record: Record<string, unknown>) {
  const columns = Object.keys(record);
  await db.query(`INSERT INTO ${table} (${columns.join(",")}) VALUES(${columns.map((_, i) => "$" + (i + 1)).join(",")}) ON CONFLICT (${columns[0]}) DO UPDATE SET ${columns.slice(1).map((c) => `${c}=EXCLUDED.${c}`).join(",")}`,
    columns.map((c) => jsonFields.has(c) ? JSON.stringify(record[c]) : record[c]));
}
try {
  await db.query("BEGIN");
  for (const i of snapshot.ingredients) await insert("ingredients", i);
  for (const r of snapshot.recipes) await insert("recipes", { ...r, reviewed_by: "demo-kitchen" });
  for (const p of snapshot.ingredientPrices) await insert("ingredient_prices", p);
  for (const c of snapshot.costing) await insert("planner_recipe_costing", c);
  await db.query(await readFile("qa/fixtures/oyster-sauce-350ml.sql", "utf8"));
  const week = weekStart(today());
  const selection = { ...snapshot.weeks.at(-1), week_start: week, updated_by: "demo-kitchen", reviewed_by: "demo-kitchen" };
  await insert("kitchen_weekly_selections", selection);
  for (const p of snapshot.packages) await insert("kitchen_weekly_packages", { ...p, week_start: week, updated_by: "demo-kitchen" });
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  for (const day of days) {
    await db.query("INSERT INTO inventory_days(day,confirmed_by) VALUES($1,'demo-kitchen') ON CONFLICT DO NOTHING", [day]);
    for (const i of snapshot.ingredients) {
      if (i.inventory_mode === "PANTRY" && day !== week) continue;
      await db.query("INSERT INTO inventory_stock(day,ingredient_id,planned,received) VALUES($1,$2,1000000,1000000) ON CONFLICT(day,ingredient_id) DO UPDATE SET planned=1000000,received=1000000", [day, i.id]);
    }
    for (const shift of ["LUNCH", "EVENING"]) await db.query("INSERT INTO delivery_shifts(day,shift,capacity,capacity_servings,opens_at,cutoff_at,prep_at,handoff_at,handoff_end_at,configured_by) VALUES($1,$2,10000,10000,$3,$4,$5,$6,$7,'demo-kitchen') ON CONFLICT(day,shift) DO UPDATE SET capacity=10000,capacity_servings=10000,opens_at=$3,cutoff_at=$4,prep_at=$5,handoff_at=$6,handoff_end_at=$7", [day, shift, addDays(day, -1) + "T00:00:00+07:00", day + "T23:58:00+07:00", day + "T23:58:30+07:00", day + "T23:59:00+07:00", day + "T23:59:59+07:00"]);
  }
  // Reviewed recipes stay unchanged; these are synthetic weekly service records.
  const cycleId = "planner-flow-" + week;
  const entries = selection.entries.map((e: { recipeId: string; dayIndex: number; meal: string }, i: number) => ({ ...e, day: addDays(week, e.dayIndex), option: i % 3 + 1, portions: 10000 }));
  await db.query("INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES($1,$2,$3,'demo-kitchen') ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data", [cycleId, week, { version: 2, entries, optionsPerMeal: 3, constraints: defaultKitchenConstraints, aiStatus: "Isolated QA fixture" }]);
  for (const day of days) for (const meal of ["LUNCH", "DINNER"]) {
    const refs = entries.filter((e: { day: string; meal: string }) => e.day === day && e.meal === meal).map((e: { recipeId: string }, i: number) => ({ recipeId: e.recipeId, version: snapshot.recipes.find((r: { id: string }) => r.id === e.recipeId).version, option: i + 1, portions: 10000 }));
    await db.query("INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,content_status,sale_status,recipe_refs,approved_by,approved_at,opened_by,opened_at,direct_sale) VALUES($1,$2,$3,$4,'APPROVED','OPEN',$5,'demo-kitchen',now(),'demo-kitchen',now(),true) ON CONFLICT(id) DO UPDATE SET recipe_refs=EXCLUDED.recipe_refs,sale_status='OPEN'", [cycleId + day + meal, cycleId, day, meal, JSON.stringify(refs)]);
  }
  await db.query("COMMIT");
  await writeFile(directory + "/flow-fixture.json", JSON.stringify({ week, day: addDays(today(), 1), packId: snapshot.packages[0].id }, null, 2));
  console.log("Isolated planner flow ready: 42 recipes, actual/forecast stock and reviewed package");
} catch (error) { await db.query("ROLLBACK"); throw error; }
finally { await db.end(); }
