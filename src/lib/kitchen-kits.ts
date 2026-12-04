import { createHash, randomUUID } from "node:crypto";
import type { DB } from "./db";
import type { DeliveryAddress, DraftData, Meal } from "./types";

export type KitchenKit = {
  id: string;
  code: string;
  delivery_id: string;
  order_id: string;
  meal_id: string;
  meal_data: Meal;
  recipient: DeliveryAddress;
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
  const rows = deliveries.flatMap((d) => {
    const legRecipient = d.address ?? recipient;
    return data.meals
      .filter((m) =>
        m.deliveryId
          ? m.deliveryId === d.id
          : m.deliveryDay === d.day && m.shift === d.shift,
      )
      .map((meal) => ({
        id: randomUUID(),
        code:
          "KIT-" +
          createHash("sha256")
            .update(d.id + "|" + meal.id)
            .digest("hex")
            .slice(0, 24)
            .toUpperCase(),
        delivery_id: d.id,
        order_id: orderId,
        meal_id: meal.id,
        meal_data: meal,
        recipient: meal.deliveryAddress ?? legRecipient,
      }));
  });
  if (rows.length) {
    await db.query(
      `INSERT INTO kitchen_kits(id,code,delivery_id,order_id,meal_id,meal_data,recipient)
       SELECT r->>'id', r->>'code', r->>'delivery_id', r->>'order_id', r->>'meal_id', r->'meal_data', r->'recipient'
       FROM jsonb_array_elements($1::jsonb) r
       ON CONFLICT(delivery_id,meal_id) DO NOTHING`,
      [JSON.stringify(rows)],
    );
  }
}
