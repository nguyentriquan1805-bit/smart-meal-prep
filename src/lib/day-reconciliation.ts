import type { DB } from "./db";
import type { DraftData } from "./types";
import { stockRows, stockAllocations } from "./stock-workflow";
import { inventorySummary } from "./inventory-budget";
export async function dayReconciliation(db: DB, day: string) {
  const deliveries = (
    await db.query(
      "SELECT d.*,o.snapshot FROM deliveries d JOIN orders o ON o.id=d.order_id WHERE d.day=$1 AND NOT o.kitchen_archived",
      [day],
    )
  ).rows;
  const kits = (
    await db.query(
      "SELECT k.status FROM kitchen_kits k JOIN deliveries d ON d.id=k.delivery_id JOIN orders o ON o.id=d.order_id WHERE d.day=$1 AND NOT o.kitchen_archived",
      [day],
    )
  ).rows;
  const movements = (
    await db.query(
      "SELECT ingredient_id,kind,SUM(quantity)::text quantity FROM inventory_movements WHERE day=$1 GROUP BY ingredient_id,kind",
      [day],
    )
  ).rows;
  const issues = (
    await db.query(
      "SELECT i.id,i.order_id,i.kind FROM kitchen_order_issues i JOIN orders o ON o.id=i.order_id WHERE NOT o.kitchen_archived AND i.status='OPEN' AND (i.day=$1 OR (i.day IS NULL AND EXISTS(SELECT 1 FROM deliveries d WHERE d.order_id=o.id AND d.day=$1)))",
      [day],
    )
  ).rows;
  return {
    day,
    orders: new Set(deliveries.map((d) => d.order_id)).size,
    deliveries: deliveries.length,
    servings: deliveries
      .filter((d) => d.status !== "CANCELLED")
      .reduce(
        (n, d) =>
          n +
          (d.snapshot as DraftData).meals
            .filter((m) => m.deliveryDay === day && m.shift === d.shift)
            .reduce((n, m) => n + m.servings, 0),
        0,
      ),
    reservedDeliveries: deliveries.filter((d) => d.status === "CONFIRMED")
      .length,
    issuedDeliveries: deliveries.filter((d) => d.issued_at).length,
    kits: kits.length,
    packedKits: kits.filter((k) =>
      ["PACKED", "HANDED_OFF", "DELIVERED"].includes(k.status),
    ).length,
    handedDeliveries: deliveries.filter((d) =>
      ["HANDED_OFF", "DELIVERED"].includes(d.status),
    ).length,
    cancelledDeliveries: deliveries.filter((d) => d.status === "CANCELLED")
      .length,
    issues,
    movements,
    stock: inventorySummary(
      await stockRows(db),
      await stockAllocations(db),
      day,
    ),
  };
}
