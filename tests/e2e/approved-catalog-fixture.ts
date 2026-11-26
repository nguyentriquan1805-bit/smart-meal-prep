import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { today, addDays, weekStart } from "../../src/lib/domain";
import { defaultKitchenConstraints } from "../../src/lib/weekly-menu";
import { refreshMenuKits } from "../../src/lib/menu-meals";
export const qaBaseURL =
  process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3001";
export const qaKitId = () => "menu-" + today() + "-LUNCH";
// Explicit, synthetic catalog for commerce regressions. It is never an app seed
// and requires a separate QA database, so fixtures cannot alter the user's stock.
export async function approvedCatalogFixture() {
  if (!process.env.DATABASE_URL?.includes(":54330/"))
    throw new Error("Commerce E2E requires isolated QA database port 54330");
  const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const tag = "qa-commerce-" + randomUUID().slice(0, 8),
    days = Array.from({ length: 9 }, (_, i) => addDays(today(), i));
  const ids = ["bun-bo-hue", "bo-xao-nam-standard", "dau-hu-nam"];
  const cycles: string[] = [];
  try {
    await db.query(
      "UPDATE ingredients SET weight_basis='RAW' WHERE id IN ('rice','beef','chicken','fish','shrimp','tofu','noodle','mushroom','greens','broccoli','carrot','tomato','ginger','sauce','spice','broth')",
    );
    await db.query(
      "UPDATE ingredients SET inventory_mode='PANTRY' WHERE id IN ('sauce','spice')",
    );
    await db.query(
      "UPDATE recipes SET status='APPROVED',reviewed_by='demo-kitchen',reviewed_at=now(),data=data||jsonb_build_object('difficulty','EASY','menuOrigin','WEB') WHERE id=ANY($1::text[])",
      [ids],
    );
    const recipes = (
      await db.query("SELECT * FROM recipes WHERE id=ANY($1::text[])", [ids])
    ).rows;
    for (const day of days) {
      await db.query(
        "INSERT INTO inventory_stock(day,ingredient_id,planned,received) SELECT $1,id,100000,CASE WHEN $1=$2 THEN 100000 ELSE 0 END FROM ingredients WHERE archived_at IS NULL AND id IN ('rice','beef','tofu','noodle','mushroom','greens','carrot','sauce','spice','broth') ON CONFLICT(day,ingredient_id) DO UPDATE SET planned=100000,received=GREATEST(inventory_stock.received,EXCLUDED.received)",
        [day, today()],
      );
      for (const shift of ["LUNCH", "EVENING"])
        await db.query(
          "INSERT INTO delivery_shifts(day,shift,capacity,capacity_servings,opens_at,cutoff_at,prep_at,handoff_at,handoff_end_at,configured_by) VALUES($1,$2,10000,10000,$3,$4,$5,$6,$7,'demo-kitchen') ON CONFLICT(day,shift) DO UPDATE SET capacity=10000,capacity_servings=10000,opens_at=$3,cutoff_at=$4,prep_at=$5,handoff_at=$6,handoff_end_at=$7,configuration_version=delivery_shifts.configuration_version+1",
          [
            day,
            shift,
            addDays(day, -1) + "T00:00:00+07:00",
            day + "T23:58:00+07:00",
            day + "T23:58:30+07:00",
            day + "T23:59:00+07:00",
            day + "T23:59:59+07:00",
          ],
        );
    }
    await db.query(
      "INSERT INTO inventory_days(day,confirmed_by) VALUES($1,'demo-kitchen') ON CONFLICT DO NOTHING",
      [today()],
    );
    for (const week of [...new Set(days.map(weekStart))]) {
      const id = tag + "-" + week;
      cycles.push(id);
      const entries = days
        .filter((d) => weekStart(d) === week)
        .flatMap((day) =>
          ["LUNCH", "DINNER"].flatMap((meal) =>
            ids.map((recipeId, i) => ({
              day,
              meal,
              recipeId,
              option: i + 1,
              portions: 1000,
              menuOrigin: "WEB",
            })),
          ),
        );
      await db.query(
        "INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES($1,$2,$3,'demo-kitchen')",
        [
          id,
          week,
          {
            version: 2,
            entries,
            optionsPerMeal: 3,
            constraints: defaultKitchenConstraints,
            aiStatus: "Fixture QA, không AI thật",
          },
        ],
      );
      for (const day of days.filter((d) => weekStart(d) === week))
        for (const meal of ["LUNCH", "DINNER"]) {
          await db.query(
            "UPDATE kitchen_menu_meals SET content_status='NEEDS_REVIEW',sale_status='PAUSED' WHERE day=$1 AND meal=$2",
            [day, meal],
          );
          await db.query(
            "INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,content_status,sale_status,recipe_refs,approved_by,approved_at,opened_by,opened_at) VALUES($1,$2,$3,$4,'APPROVED',$5,$6,'demo-kitchen',now(),'demo-kitchen',now())",
            [
              id + "-" + day + "-" + meal,
              id,
              day,
              meal,
              day === today() ? "OPEN" : "WAITING_STOCK",
              JSON.stringify(
                ids.map((recipeId, i) => ({
                  recipeId,
                  version: recipes.find((r) => r.id === recipeId).version,
                  option: i + 1,
                  portions: 1000,
                  menuOrigin: "WEB",
                })),
              ),
            ],
          );
        }
    }
    await refreshMenuKits(db, today());
  } finally {
    await db.end();
  }
  return async () => {
    const restore = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
    });
    try {
      await restore.query(
        "UPDATE kitchen_menu_meals SET sale_status='CLOSED' WHERE cycle_id=ANY($1::text[])",
        [cycles],
      );
      await restore.query(
        "UPDATE kitchen_menu_cycles SET status='ARCHIVED' WHERE id=ANY($1::text[])",
        [cycles],
      );
      await refreshMenuKits(restore, today());
    } finally {
      await restore.end();
    }
  };
}
