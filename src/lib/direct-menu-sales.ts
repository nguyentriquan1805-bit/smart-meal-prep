import type { DB } from "./db";
import { addDays } from "./domain";
import type { CurationWeek } from "./curation-types";
import type { Recipe } from "./types";
import { offeredRecipes, refreshMenuKits } from "./menu-meals";

export async function ensureDirectDeliverySlots(
  db: DB,
  slots: { day: string; shift: string }[],
) {
  const unique = slots.filter(
    (slot, index) =>
      slots.findIndex(
        (other) => other.day === slot.day && other.shift === slot.shift,
      ) === index,
  );
  if (!unique.length) return;
  await db.query(
    `INSERT INTO delivery_shifts(day,shift,capacity,capacity_servings)
    SELECT s->>'day',s->>'shift',2147483647,2147483647 FROM jsonb_array_elements($1::jsonb) s
    ON CONFLICT(day,shift) DO NOTHING`,
    [JSON.stringify(unique)],
  );
}

export async function openWeeklyMenu(
  db: DB,
  week: CurationWeek,
  recipes: Recipe[],
  actor: string,
) {
  const cycleId = "manual-week-" + week.week_start;
  const states = [];
  for (let dayIndex = 0; dayIndex < 7; dayIndex++)
    for (const meal of ["LUNCH", "DINNER"] as const) {
      const selected = week.entries.filter(
        (entry) => entry.dayIndex === dayIndex && entry.meal === meal,
      );
      if (!selected.length) continue;
      const day = addDays(week.week_start, dayIndex);
      states.push({
        id: `${cycleId}-${day}-${meal}`,
        day,
        meal,
        refs: selected.map((entry, index) => ({
          recipeId: entry.recipeId,
          version: recipes.find((recipe) => recipe.id === entry.recipeId)!
            .version,
          option: index + 1,
          portions: 2147483647,
          menuOrigin: "CHEF",
        })),
      });
    }
  await db.query(
    "UPDATE recipes SET status='SELLING',reviewed_by=$2,reviewed_at=now() WHERE id=ANY($1::text[])",
    [recipes.map((recipe) => recipe.id), actor],
  );
  await db.query(
    "UPDATE kitchen_menu_cycles SET status='PUBLISHED' WHERE id=$1",
    [cycleId],
  );
  await db.query(
    "UPDATE kitchen_menu_meals SET sale_status='PAUSED',version=version+1 WHERE cycle_id!=$1 AND sale_status='OPEN' AND EXISTS(SELECT 1 FROM jsonb_array_elements($2::jsonb) s WHERE s->>'day'=kitchen_menu_meals.day AND s->>'meal'=kitchen_menu_meals.meal)",
    [cycleId, JSON.stringify(states)],
  );
  await db.query(
    `INSERT INTO kitchen_menu_meals(id,cycle_id,day,meal,recipe_refs,content_status,sale_status,direct_sale,approved_by,approved_at,opened_by,opened_at)
    SELECT s->>'id',$1,s->>'day',s->>'meal',s->'refs','APPROVED','OPEN',true,$3,now(),$3,now() FROM jsonb_array_elements($2::jsonb) s
    ON CONFLICT(id) DO UPDATE SET recipe_refs=EXCLUDED.recipe_refs,content_status='APPROVED',sale_status='OPEN',direct_sale=true,approved_by=$3,approved_at=now(),opened_by=$3,opened_at=now(),version=kitchen_menu_meals.version+1`,
    [cycleId, JSON.stringify(states), actor],
  );
  await ensureDirectDeliverySlots(
    db,
    states.map((state) => ({
      day: state.day,
      shift: state.meal === "LUNCH" ? "LUNCH" : "EVENING",
    })),
  );
  const offers = await offeredRecipes(db);
  for (const day of new Set(states.map((state) => state.day)))
    await refreshMenuKits(db, day, offers);
  return states.length;
}
