import { createHash, randomUUID } from "node:crypto";
import type { DB } from "./db";
import type { DraftData, Meal } from "./types";
export type KitchenKit = {
  id: string;
  code: string;
  delivery_id: string;
  order_id: string;
  meal_id: string;
  meal_data: Meal;
  recipient: {
    name: string;
    phone: string;
    address: string;
    district: string;
    note: string;
  };
  status: string;
  version: number;
  checklist: Record<
    string,
    { checked: boolean; actor: string; at: string; note: string }
  >;
};
export async function createKitchenKits(
  db: DB,
  orderId: string,
  data: DraftData,
  recipient: unknown,
) {
  const deliveries = (
    await db.query("SELECT * FROM deliveries WHERE order_id=$1", [orderId])
  ).rows;
  for (const d of deliveries)
    for (const meal of data.meals.filter(
      (m) => m.deliveryDay === d.day && m.shift === d.shift,
    )) {
      const code =
        "KIT-" +
        createHash("sha256")
          .update(d.id + "|" + meal.id)
          .digest("hex")
          .slice(0, 24)
          .toUpperCase();
      await db.query(
        "INSERT INTO kitchen_kits(id,code,delivery_id,order_id,meal_id,meal_data,recipient) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(delivery_id,meal_id) DO NOTHING",
        [randomUUID(), code, d.id, orderId, meal.id, meal, recipient],
      );
    }
}
