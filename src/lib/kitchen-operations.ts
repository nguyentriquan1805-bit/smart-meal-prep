import { adjustServiceCapacity } from "./service-capacity";
import { DEMO_CONFIG, resolveWindow } from "./delivery-config";
import { releaseDeliveryTimeSlots } from "./delivery-service";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction, type DB } from "./db";
import { AppError } from "./errors";
import { requireKitchenPermission } from "./kitchen-permissions";
import { lockInventory, consumeDelivery, reserveInventory } from "./inventory";
import type { KitchenKit } from "./kitchen-kits";
import { kitChecks } from "./kitchen-checks";
import { canonical, refreshShortageIssues } from "./stock-workflow";
import { calculateMeal, totals } from "./domain";
import { catalog, availability } from "./service";
import type { Session, DraftData } from "./types";
const progress = [
  "CONFIRMED",
  "PREPARING",
  "PACKED",
  "HANDED_OFF",
  "DELIVERED",
];
export async function aggregateOrderStatus(db: DB, orderId: string) {
  const rows = (
    await db.query("SELECT status FROM deliveries WHERE order_id=$1", [orderId])
  ).rows;
  const active = rows.filter((r) => r.status !== "CANCELLED");
  const status = active.length
    ? progress[Math.min(...active.map((r) => progress.indexOf(r.status)))]
    : "CANCELLED";
  await db.query("UPDATE orders SET status=$2 WHERE id=$1", [orderId, status]);
}
export async function kitchenOperation(
  path: string,
  raw: unknown,
  s: Session,
  testDb?: DB,
) {
  const v = z
    .object({
      requestId: z.uuid(),
      deliveryId: z.string().optional(),
      kitId: z.string().optional(),
      version: z.number().int(),
      status: z
        .enum(["PREPARING", "PACKED", "HANDED_OFF", "DELIVERED", "CANCELLED"])
        .optional(),
      check: z
        .enum(
          Object.keys(kitChecks) as [
            keyof typeof kitChecks,
            ...(keyof typeof kitChecks)[],
          ],
        )
        .optional(),
      checked: z.boolean().optional(),
      note: z.string().trim().max(1000).default(""),
      confirmed: z.boolean().optional(),
      mealId: z.string().optional(),
      recipeId: z.string().optional(),
      acceptedDelta: z.number().int().optional(),
      issueId: z.string().optional(),
      disposition: z
        .enum(["DISCARDED", "RETURNED", "PARTIAL_RETURN"])
        .optional(),
    })
    .parse(raw);
  const execute = async (db: DB) => {
    await requireKitchenPermission(
      db,
      s,
      path === "kitchen/delivery-status" &&
        ["HANDED_OFF", "DELIVERED"].includes(v.status ?? "")
        ? "DISPATCH"
        : "PREP",
    );
    await lockInventory(db);
    const previous = (
      await db.query("SELECT * FROM kitchen_audit WHERE request_id=$1", [
        v.requestId,
      ])
    ).rows[0];
    if (previous) {
      if (
        previous.kind !== path ||
        JSON.stringify(canonical(previous.after_data.request)) !==
          JSON.stringify(canonical(v))
      )
        throw new AppError("Mã yêu cầu đã dùng cho dữ liệu khác.", 409);
      return { ok: true, reused: true };
    }
    let before: unknown,
      entity = "";
    if (path === "kitchen/kit-check") {
      const kit = (
        await db.query("SELECT * FROM kitchen_kits WHERE id=$1 FOR UPDATE", [
          v.kitId,
        ])
      ).rows[0] as KitchenKit;
      if (!kit) throw new AppError("Không tìm thấy kit.", 404);
      const d = (
        await db.query("SELECT * FROM deliveries WHERE id=$1 FOR UPDATE", [
          kit.delivery_id,
        ])
      ).rows[0];
      if (kit.version !== v.version)
        throw new AppError("Checklist đã thay đổi; tải lại.", 409);
      if (d.status !== "PREPARING" || !d.issued_at)
        throw new AppError(
          "Chỉ kiểm đếm sau khi đã xuất nguyên liệu để sơ chế.",
          409,
        );
      if (!v.check || v.checked === undefined)
        throw new AppError("Chọn mục cần xác nhận.");
      before = kit;
      entity = kit.id;
      const checklist = {
        ...kit.checklist,
        [v.check]: {
          checked: v.checked,
          actor: s.user!.id,
          at: new Date().toISOString(),
          note: v.note,
        },
      };
      await db.query(
        "UPDATE kitchen_kits SET checklist=$2,version=version+1 WHERE id=$1",
        [kit.id, checklist],
      );
    } else if (path === "kitchen/resolve-issue") {
      await requireKitchenPermission(db, s, "MANAGE");
      if (v.note.length < 5 || !v.confirmed)
        throw new AppError("Ghi cách xử lý và xác nhận với quản lý.");
      const issue = (
        await db.query(
          "SELECT * FROM kitchen_order_issues WHERE id=$1 FOR UPDATE",
          [v.issueId],
        )
      ).rows[0];
      if (!issue) throw new AppError("Không tìm thấy vấn đề.", 404);
      if (issue.kind === "SHORTAGE")
        throw new AppError(
          "Thiếu hàng chỉ được giải quyết sau khi bổ sung, đổi món hoặc hủy nghĩa vụ; không đóng cảnh báo thủ công.",
          409,
        );
      if (issue.kind === "ISSUED_CANCEL") {
        if (!v.disposition)
          throw new AppError(
            "Xác nhận phần đã loại bỏ hoặc đã ghi phiếu hoàn thu hồi thực tế.",
          );
        const returned = Number(
          (
            await db.query(
              "SELECT COALESCE(SUM(quantity),0) quantity FROM inventory_movements WHERE order_id=$1 AND day=$2 AND kind='RETURN_KIT'",
              [issue.order_id, issue.day],
            )
          ).rows[0].quantity,
        );
        if (v.disposition !== "DISCARDED" && returned <= 0)
          throw new AppError(
            "Ghi phiếu hoàn thực tế trước khi xác nhận đã thu hồi.",
            409,
          );
      }
      before = issue;
      entity = issue.id;
      await db.query(
        "UPDATE kitchen_order_issues SET status='RESOLVED',resolved_at=now(),details=details||jsonb_build_object('resolution',$2::text,'disposition',$3::text) WHERE id=$1",
        [issue.id, v.note, v.disposition ?? null],
      );
    } else {
      const d = (
        await db.query(
          "SELECT d.*,o.snapshot,o.address,o.kitchen_archived FROM deliveries d JOIN orders o ON o.id=d.order_id WHERE d.id=$1 FOR UPDATE OF d,o",
          [v.deliveryId],
        )
      ).rows[0];
      if (!d || d.kitchen_archived)
        throw new AppError("Không tìm thấy lượt giao đang vận hành.", 404);
      if (d.version !== v.version)
        throw new AppError("Lượt giao đã thay đổi; tải lại.", 409);
      before = d;
      entity = d.id;
      const kits = (
        await db.query(
          "SELECT * FROM kitchen_kits WHERE delivery_id=$1 FOR UPDATE",
          [d.id],
        )
      ).rows as KitchenKit[];
      if (path === "kitchen/order-swap") {
        if (d.status !== "CONFIRMED" || d.issued_at)
          throw new AppError("Chỉ đổi món trước khi xuất sơ chế.", 409);
        if (v.note.length < 5 || !v.confirmed)
          throw new AppError("Ghi lý do và xác nhận đã thống nhất với khách.");
        const snapshot = d.snapshot as DraftData,
          isDemoOrder = Boolean(
            snapshot?.demoMode && DEMO_CONFIG.demoOrdersWithoutStockHold,
          ),
          old = snapshot.meals.find((m) =>
            m.deliveryId
              ? m.deliveryId === d.id && m.id === v.mealId
              : m.id === v.mealId &&
                m.deliveryDay === d.day &&
                m.shift === d.shift,
          );
        if (!old) throw new AppError("Món không thuộc lượt giao.");
        const c = await catalog(db);
        const recipe = c.recipes.find(
          (r) =>
            r.id === v.recipeId &&
            r.data.menuSlot?.day === old.day &&
            r.data.menuSlot.meal === old.meal,
        );
        if (!recipe)
          throw new AppError("Món đổi phải thuộc đúng bữa đang mở bán.", 409);
        const replacement = {
          ...calculateMeal(recipe, c.ingredients, old.servings, {
            day: old.day,
            meal: old.meal,
          }),
          id: old.id,
          deliveryId: old.deliveryId,
          deliveryDay: old.deliveryDay,
          deliveryWindow: old.deliveryWindow,
          deliveryAddress: old.deliveryAddress,
          originKind: old.originKind,
          originLabel: old.originLabel,
          shift: old.shift,
        };
        const delta = replacement.price - old.price;
        if (v.acceptedDelta !== delta)
          throw new AppError("Khách cần chấp nhận chênh lệch giá mới.", 409, {
            delta,
          });
        const oldLeg = snapshot.meals.filter((m) =>
            m.deliveryId
              ? m.deliveryId === d.id
              : m.deliveryDay === d.day && m.shift === d.shift,
          ),
          newLeg = oldLeg.map((m) => (m.id === old.id ? replacement : m));
        if (!isDemoOrder) {
          await db.query(
            "UPDATE inventory_allocations SET status='RELEASED' WHERE order_id=$1 AND day=$2 AND shift=$3 AND status='RESERVED'",
            [d.order_id, d.day, d.shift],
          );
        }
        await adjustServiceCapacity(db, oldLeg, -1);
        const failures = await availability(db, newLeg, true);
        if (failures.length) throw new AppError(failures.join(" "), 409);
        if (!isDemoOrder) {
          await reserveInventory(db, d.order_id, newLeg);
        }
        await adjustServiceCapacity(db, newLeg, 1);
        await db.query(
          "INSERT INTO order_revisions(id,order_id,actor,reason,snapshot) VALUES($1,$2,$3,$4,$5)",
          [randomUUID(), d.order_id, s.user!.id, v.note, snapshot],
        );
        const updated = totals({
          ...snapshot,
          meals: snapshot.meals.map((m) => (m.id === old.id ? replacement : m)),
        });
        await db.query(
          "UPDATE orders SET snapshot=$2,total=$3,shipping=$4 WHERE id=$1",
          [d.order_id, updated, updated.total, updated.shipping],
        );
        await db.query(
          "UPDATE kitchen_kits SET meal_data=$2,checklist='{}',version=version+1 WHERE delivery_id=$1 AND meal_id=$3",
          [d.id, replacement, old.id],
        );
        await db.query("UPDATE deliveries SET version=version+1 WHERE id=$1", [
          d.id,
        ]);
        await refreshShortageIssues(db, s.user!.id);
      } else {
        const snapshot = d.snapshot as DraftData;
        const isDemoOrder = Boolean(
          snapshot?.demoMode && DEMO_CONFIG.allowDemoKitchenProgressWithoutStock,
        );
        if (!v.status) throw new AppError("Chọn bước tiếp theo.");
        if (v.status === "CANCELLED") {
          await requireKitchenPermission(db, s, "MANAGE");
          if (
            ["HANDED_OFF", "DELIVERED", "CANCELLED"].includes(d.status) ||
            v.note.length < 5 ||
            !v.confirmed
          )
            throw new AppError(
              "Cần lý do và xác nhận hủy trước khi bàn giao.",
              409,
            );
          if (d.issued_at && !isDemoOrder)
            await db.query(
              "INSERT INTO kitchen_order_issues(id,order_id,day,kind,details,actor) VALUES($1,$2,$3,'ISSUED_CANCEL',$4,$5)",
              [
                randomUUID(),
                d.order_id,
                d.day,
                { deliveryId: d.id, note: v.note, issued: true },
                s.user!.id,
              ],
            );
          if (!d.issued_at && !isDemoOrder)
            await db.query(
              "UPDATE inventory_allocations SET status='RELEASED' WHERE order_id=$1 AND day=$2 AND shift=$3 AND status='RESERVED'",
              [d.order_id, d.day, d.shift],
            );
          await adjustServiceCapacity(
            db,
            snapshot.meals.filter((m) =>
              m.deliveryId
                ? m.deliveryId === d.id
                : m.deliveryDay === d.day && m.shift === d.shift,
            ),
            -1,
            !d.issued_at,
          );
          if (d.delivery_window) {
            await releaseDeliveryTimeSlots(db, [
              {
                day: d.day,
                deliveryWindow: resolveWindow(d.delivery_window, d.shift).id,
              },
            ]);
          }
          await db.query(
            "UPDATE deliveries SET status='CANCELLED',cancellation_reason=$2,version=version+1 WHERE id=$1",
            [d.id, v.note],
          );
          await db.query(
            "UPDATE kitchen_kits SET status='CANCELLED',version=version+1 WHERE delivery_id=$1",
            [d.id],
          );
          if (!isDemoOrder) await refreshShortageIssues(db, s.user!.id);
        } else {
          if (progress.indexOf(v.status) !== progress.indexOf(d.status) + 1)
            throw new AppError(
              "Chuyển lần lượt: xuất sơ chế, đóng gói, bàn giao, đã giao.",
              409,
            );
          if (!kits.length)
            throw new AppError("Lượt giao chưa có phiếu kit.", 409);
          const issues = (
            await db.query(
              "SELECT * FROM kitchen_order_issues WHERE order_id=$1 AND status='OPEN' AND (day IS NULL OR day=$2)",
              [d.order_id, d.day],
            )
          ).rows;
          if (issues.length && !isDemoOrder)
            throw new AppError("Còn vấn đề nguyên liệu/đơn chưa xử lý.", 409, {
              issues,
            });
          if (v.status === "PREPARING") {
            if (!v.confirmed)
              throw new AppError(
                isDemoOrder
                  ? "Xác nhận bắt đầu sơ chế lượt giao demo."
                  : "Xác nhận đã lấy nguyên liệu khỏi kho để sơ chế.",
              );
            if (!isDemoOrder) {
              for (const kit of kits)
                if (
                  kit.meal_data.parts.some(
                    (p) => !p.weight_basis || p.weight_basis === "UNCONFIRMED",
                  )
                )
                  throw new AppError(
                    "Đơn có nguyên liệu chưa xác nhận cân trước hay sau sơ chế. Quản lý cần kiểm tra hướng dẫn và xử lý vấn đề đơn.",
                    409,
                  );
              await consumeDelivery(db, d.order_id, d.day, d.shift);
              const consumedAllocs = (
                await db.query(
                  "SELECT ingredient_id, quantity FROM inventory_allocations WHERE order_id=$1 AND day=$2 AND shift=$3 AND status='CONSUMED'",
                  [d.order_id, d.day, d.shift],
                )
              ).rows;
              if (consumedAllocs.length) {
                await db.query(
                  `INSERT INTO inventory_movements(id,day,ingredient_id,kind,quantity,reason,actor,order_id,request_id)
                   SELECT m->>'id', $1, m->>'ingredient_id', 'ISSUE_PREP', (m->>'quantity')::numeric, 'Xuất để sơ chế theo snapshot đơn', $2, $3, $4
                   FROM jsonb_array_elements($5::jsonb) m`,
                  [
                    d.day,
                    s.user!.id,
                    d.order_id,
                    v.requestId,
                    JSON.stringify(
                      consumedAllocs.map((a) => ({
                        id: randomUUID(),
                        ingredient_id: a.ingredient_id,
                        quantity: a.quantity,
                      })),
                    ),
                  ],
                );
              }
            }
            await db.query(
              "UPDATE deliveries SET issued_by=$2,issued_at=now() WHERE id=$1",
              [d.id, s.user!.id],
            );
          } else if (v.status === "PACKED") {
            if (
              !d.issued_at ||
              kits.some((k) =>
                Object.keys(kitChecks).some(
                  (check) => !k.checklist[check]?.checked,
                ),
              )
            )
              throw new AppError(
                "Cần xuất sơ chế và hoàn tất đủ chín mục kiểm tra của mọi kit trước khi đóng gói.",
                409,
              );
            await db.query(
              "UPDATE deliveries SET packed_by=$2,packed_at=now() WHERE id=$1",
              [d.id, s.user!.id],
            );
          } else if (v.status === "HANDED_OFF") {
            if (kits.some((k) => k.status !== "PACKED"))
              throw new AppError(
                "Tất cả kit của lượt giao cần đóng gói xong.",
                409,
              );
            await db.query(
              "UPDATE deliveries SET handed_by=$2,handed_at=now() WHERE id=$1",
              [d.id, s.user!.id],
            );
          } else
            await db.query(
              "UPDATE deliveries SET delivered_by=$2,delivered_at=now() WHERE id=$1",
              [d.id, s.user!.id],
            );
          await db.query(
            "UPDATE deliveries SET status=$2,version=version+1 WHERE id=$1",
            [d.id, v.status],
          );
          await db.query(
            "UPDATE kitchen_kits SET status=$2,version=version+1 WHERE delivery_id=$1",
            [d.id, v.status === "PREPARING" ? "PREPARED" : v.status],
          );
        }
        await aggregateOrderStatus(db, d.order_id);
      }
    }
    await db.query(
      "INSERT INTO kitchen_audit(id,request_id,kind,actor,entity,before_data,after_data,reason) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        randomUUID(),
        v.requestId,
        path,
        s.user!.id,
        entity,
        before,
        { request: v },
        v.note || "Xác nhận thao tác vận hành bếp",
      ],
    );
    await db.query("UPDATE inventory_state SET revision=revision+1 WHERE id=1");
    return { ok: true };
  };
  return testDb ? execute(testDb) : transaction(execute);
}
