import nextEnv from "@next/env";
import { randomUUID } from "node:crypto";
import type { Session } from "../src/lib/types";
import type { MenuCycle } from "../src/lib/kitchen-menu";
nextEnv.loadEnvConfig(process.cwd());
const { pool, transaction } = await import("../src/lib/db");
const { kitchenAction } = await import("../src/lib/kitchen-service");
const { today, addDays, weekStart } = await import("../src/lib/domain");
const id = randomUUID();
const user = (
  await pool.query(
    "SELECT id,name,email,role FROM users WHERE id='demo-kitchen'",
  )
).rows[0];
const session: Session = { hash: "local-ai-verification", user };
try {
  const result = (await kitchenAction(
    "kitchen/menu-generate",
    { requestId: id, startDay: weekStart(addDays(today(), 7)), portions: 20 },
    session,
  )) as { cycle: MenuCycle };
  console.log(
    JSON.stringify({
      aiStatus: result.cycle.data.aiStatus,
      meals: result.cycle.data.entries.length,
      uniqueRecipes: new Set(result.cycle.data.entries.map((e) => e.recipeId))
        .size,
    }),
  );
} finally {
  // Remove only this script's own unpublished draft; existing menus stay intact.
  await transaction(async (db) => {
    await db.query(
      "DELETE FROM kitchen_menu_cycles WHERE id=$1 AND status='DRAFT'",
      [id],
    );
    await db.query("DELETE FROM recipes WHERE id LIKE $1 AND status='DRAFT'", [
      id + "-slot-%",
    ]);
  });
  await pool.end();
}
