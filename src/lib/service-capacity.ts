import type { DB } from "./db";
import type { Meal } from "./types";
export async function adjustServiceCapacity(
  db: DB,
  meals: Meal[],
  delta: 1 | -1,
  work = true,
) {
  if (work)
    for (const key of [
      ...new Set(
        meals.map(
          (m) => m.day + "|" + (m.meal === "LUNCH" ? "LUNCH" : "EVENING"),
        ),
      ),
    ].sort()) {
      const [day, shift] = key.split("|"),
        quantity = meals
          .filter(
            (m) =>
              m.day === day &&
              (m.meal === "LUNCH" ? "LUNCH" : "EVENING") === shift,
          )
          .reduce((n, m) => n + m.servings, 0);
      await db.query(
        "UPDATE delivery_shifts SET booked_servings=GREATEST(0,booked_servings+$3) WHERE day=$1 AND shift=$2",
        [day, shift, delta * quantity],
      );
    }
  for (const key of [
    ...new Set(meals.map((m) => m.deliveryDay + "|" + m.shift)),
  ].sort()) {
    const [day, shift] = key.split("|");
    await db.query(
      "UPDATE delivery_shifts SET booked=GREATEST(0,booked+$3) WHERE day=$1 AND shift=$2",
      [day, shift, delta],
    );
  }
}
