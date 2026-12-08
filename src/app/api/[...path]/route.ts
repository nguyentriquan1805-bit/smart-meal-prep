import { DEFAULT_RECIPE_IMAGE } from "@/lib/dish-images";
import { curationAction } from "@/lib/curation-service";
import {
  getMenuNotificationStats,
  sendMenuLaunchNotifications,
  subscribeMenuNotification,
} from "@/lib/menu-notifications";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import { kitchenOperation } from "@/lib/kitchen-operations";
import { saveRecipeVersion } from "@/lib/recipe-versions";
import { updateIngredient } from "@/lib/ingredient-service";
import { ingredientPriceSchema, saveIngredientPrices } from "@/lib/ingredient-prices";
import { classifyIngredientsWithAI } from "@/lib/ingredient-classifier";
import { CATEGORY_PRESETS, isMassOrVolumeUnit } from "@/lib/ingredient-meta";
import { inventoryAction, menuStock } from "@/lib/inventory";
import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  session,
  requireSession,
  requireUser,
  createSession,
  rateLimit,
} from "@/lib/auth";
import { pool, transaction } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { AppError } from "@/lib/errors";
import { assertRequestOrigin } from "@/lib/request-origin";
import { canPreviewLocalCheckout } from "@/lib/checkout-preview";
import { evaluatePromoCode } from "@/lib/cart-promotions";
import { portionSelectionPrice } from "@/lib/recipe-pricing";
import { profileSchema, standardSchema, addressSchema } from "@/lib/validation";
import {
  catalog,
  standardQuote,
  cartQuote,
  createDraft,
  createPlan,
  savePreparedPlan,
  savePlannerProfile,
  getOwned,
  replacementOptions,
  replaceMeal,
  confirmOrder,
  refreshQuote,
  availability,
  kitchenData,
} from "@/lib/service";
import {
  creditOverview,
  wallet,
  purchaseCredits,
  redeemCode,
  personalize,
} from "@/lib/credits";
import { callAI } from "@/lib/ai";
import { today, totals, weekStart } from "@/lib/domain";
import {
  DEFAULT_EVENING_WINDOW,
  DEFAULT_LUNCH_WINDOW,
  defaultCutoffIso,
  resolveWindow,
  type DeliveryWindowId,
} from "@/lib/delivery-config";
import {
  buildReschedulePlan,
  deleteCustomerAddress,
  ensureDeliveryTimeSlots,
  getDeliverySlotStates,
  listCustomerAddresses,
  rescheduleOrder,
  saveCustomerAddress,
  updateDraftDeliveryPlan,
} from "@/lib/delivery-service";
import {
  buildReorderPreview,
  cancelCustomerOrder,
  changeAccountPassword,
  confirmPasswordReset,
  createReorderDraft,
  createSupportTicket,
  getAccountOverview,
  requestPasswordReset,
  updateAccountBasic,
  updateAccountDietaryProfile,
} from "@/lib/account-service";
import type { DraftData, Order } from "@/lib/types";
import { kitchenAction } from "@/lib/kitchen-service";
import { sourceIngredientIssues } from "@/lib/ingredient-match";
import { recipeSourceAction } from "@/lib/recipe-source-service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const recipeSchema = z.object({
  name: z.string().min(3).max(100),
  status: z.enum(["DRAFT", "PENDING", "APPROVED", "SELLING", "RETIRED"]),
  data: z.object({
    image: z
      .string()
      .regex(/^\/images\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/)
      .or(z.literal(DEFAULT_RECIPE_IMAGE)),
    dishCode: z.string().trim().max(20).optional(),
    description: z.string().max(500),
    price: z.number().int().min(10000).max(1000000),
    price2: z.number().int().min(10000).max(2000000).optional(),
    minutes: z.number().int().min(5).max(120),
    difficulty: z.enum(["EASY", "MEDIUM", "ADVANCED"]).default("MEDIUM"),
    tools: z.array(z.string().min(1).max(100)).max(10),
    tags: z.array(z.string().max(40)).max(10),
    openDays: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).max(60),
    steps: z.array(z.string().max(1000)).max(12),
    parts: z
      .array(
        z.object({
          ingredientId: z.string(),
          quantity: z.number().positive(),
          min: z.number().positive(),
          max: z.number().positive(),
          prep: z.string().min(2).max(200),
          packet: z.string().max(10).optional(),
        }),
      )
      .max(20),
  }),
});
async function handle(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  try {
    const segments = (await ctx.params).path;
    const path = segments.join("/");
    if (req.method !== "GET") {
      assertRequestOrigin(req);
      if (!req.headers.get("content-type")?.includes("application/json"))
        throw new AppError("Yêu cầu phải là JSON.", 415);
      if (Number(req.headers.get("content-length")) > 100000)
        throw new AppError("Dữ liệu quá dài.", 413);
    }
    if (req.method === "GET" && path === "session")
      return NextResponse.json(await session(), {
        headers: { "Cache-Control": "no-store" },
      });
    if (req.method === "GET")
      throw new AppError("Thao tác này yêu cầu POST.", 405);
    const body = await req.json();
    if (path === "auth/login" || path === "auth/register") {
      await rateLimit(
        `login:${req.headers.get("x-forwarded-for") || "local"}`,
        20,
      );
      const input = z
        .object({
          email: z.email().max(150),
          password: z.string().min(10).max(100),
          name: z.string().min(2).max(100).optional(),
          customerOnly: z.boolean().optional(),
        })
        .parse(body);
      let user = (
        await pool.query("SELECT * FROM users WHERE email=$1", [
          input.email.toLowerCase(),
        ])
      ).rows[0];
      if (path.endsWith("register")) {
        if (user) throw new AppError("Email đã tồn tại. Hãy đăng nhập.");
        if (!input.name) throw new AppError("Nhập họ tên để tạo tài khoản.");
        user = { id: randomUUID() };
        await pool.query(
          "INSERT INTO users(id,email,name,password_hash,role) VALUES($1,$2,$3,$4,'CUSTOMER')",
          [
            user.id,
            input.email.toLowerCase(),
            input.name,
            hashPassword(input.password),
          ],
        );
      } else if (!user || !verifyPassword(input.password, user.password_hash))
        throw new AppError("Email hoặc mật khẩu chưa đúng.", 401);
      else if (input.customerOnly && user.role !== "CUSTOMER")
        throw new AppError(
          "Hãy đăng nhập bằng tài khoản khách hàng để tạo thực đơn.",
          403,
        );
      const old = await session();
      const fresh = await createSession(user.id);
      if (old && !old.user)
        await transaction(async (db) => {
          for (const table of ["plans", "checkout_drafts", "planner_inputs"])
            await db.query(
              `UPDATE ${table} SET user_id=$1,session_hash=$2 WHERE session_hash=$3 AND user_id IS NULL`,
              [user.id, fresh.hash, old.hash],
            );
          await db.query(
            "UPDATE sessions SET expires_at=now() WHERE token_hash=$1",
            [old.hash],
          );
        });
      return NextResponse.json({ user: fresh.user });
    }
    if (path === "auth/logout") {
      const s = await session();
      if (s)
        await pool.query(
          "UPDATE sessions SET expires_at=now() WHERE token_hash=$1",
          [s.hash],
        );
      (await cookies()).delete("meal_session");
      return NextResponse.json({ ok: true });
    }
    if (path === "cart/validate-add") {
      await rateLimit(`cart-add:${req.headers.get("x-forwarded-for") || "local"}`, 120);
      await cartQuote(body);
      return NextResponse.json({ ok: true });
    }
    if (path === "menu-notifications") {
      await rateLimit(`menu-notify:${req.headers.get("x-forwarded-for") || "local"}`, 20);
      const s = await session();
      return NextResponse.json(
        await subscribeMenuNotification(body?.email, body?.weekStart, s?.user?.id),
      );
    }
    if (path === "drafts/cart" || path === "drafts/cart-preview") {
      const preview = path === "drafts/cart-preview";
      if (preview && !canPreviewLocalCheckout(req.headers.get("host")))
        throw new AppError("Không tìm thấy đường dẫn.", 404);
      const s = await requireSession();
      const quoteInput =
        Array.isArray(body?.items) && !body?.weeklyPacks ? body.items : body;
      const data = await cartQuote(quoteInput, pool, false, !preview, preview);
      return NextResponse.json(await createDraft(s, data));
    }
    if (path === "drafts/standard") {
      const s = await requireSession();
      const data = await standardQuote(standardSchema.parse(body));
      return NextResponse.json(await createDraft(s, data));
    }
    if (path === "kits/replacement-options") {
      await requireSession();
      const input = standardSchema
        .extend({ slotIndex: z.number().int().min(0).max(13) })
        .parse(body);
      const c = await catalog(),
        kit = c.kits.find((k) => k.id === input.kitId);
      if (!kit) throw new AppError("Gói đã ngừng mở bán.", 409);
      const current = await standardQuote(input),
        allowed = kit.data.recipeOptions?.[input.slotIndex] ?? [];
      const options = [];
      for (const id of allowed.filter(
        (id) => id !== current.meals[input.slotIndex]?.recipeId,
      )) {
        const selections = current.meals.map((m, i) =>
          i === input.slotIndex ? id : m.recipeId,
        );
        try {
          const quote = await standardQuote({ ...input, selections });
          if (!(await availability(pool, quote.meals)).length)
            options.push({
              meal: quote.meals[input.slotIndex],
              total: quote.total,
              subtotal: quote.subtotal,
            });
        } catch {}
      }
      return NextResponse.json({ options: options.slice(0, 2) });
    }
    if (path === "planner/save-profile") {
      const s = await requireUser("CUSTOMER");
      await rateLimit(`planner-profile:${s.hash}`, 30);
      const profile = profileSchema.parse(body);
      if (!profile.save) throw new AppError("Chọn lưu hồ sơ để tiếp tục.", 422);
      await savePlannerProfile(pool, s.user.id, profile);
      return NextResponse.json({ saved: true });
    }
    if (path === "planner/profile-draft") {
      const s = await requireSession();
      const profile = profileSchema.parse(body);
      const id = randomUUID();
      await transaction(async (db) => {
        await db.query(
          "INSERT INTO planner_inputs(id,session_hash,user_id,data) VALUES($1,$2,$3,$4)",
          [id, s.hash, s.user?.id || null, profile],
        );
        if (profile.save && s.user?.role === "CUSTOMER")
          await savePlannerProfile(db, s.user.id, profile);
      });
      return NextResponse.json({ id });
    }
    if (path.startsWith("credits/")) {
      const s = await requireUser("CUSTOMER");
      await rateLimit(`credits:${s.hash}`, 30);
      if (path === "credits/state")
        return NextResponse.json(await creditOverview(s.user.id));
      if (path === "credits/purchase") {
        const v = z
          .object({ productId: z.string(), requestId: z.uuid() })
          .parse(body);
        return NextResponse.json(
          await purchaseCredits(s.user.id, v.productId, v.requestId),
        );
      }
      if (path === "credits/redeem") {
        const v = z
          .object({ code: z.string().trim().min(8).max(40) })
          .parse(body);
        return NextResponse.json(await redeemCode(s.user.id, v.code));
      }
    }
    if (path === "ai/plans") {
      const s = await requireUser("CUSTOMER");
      await rateLimit(`ai:${s.hash}`, 8);
      const p = profileSchema.parse(body);
      const requestId = z.uuid().parse(body.requestId);
      if (p.save) await savePlannerProfile(pool, s.user.id, p);
      return NextResponse.json(
        await personalize(
          s,
          "PLAN",
          requestId,
          (db, prepared) =>
            savePreparedPlan(
              s,
              prepared as Awaited<ReturnType<typeof createPlan>>,
              db,
            ),
          () => createPlan(s, p, pool, true),
        ),
      );
    }
    if (segments[0] === "plans") {
      const s = await requireSession();
      const id = segments[1];
      if (segments[2] === "replacement-options") {
        const user = await requireUser("CUSTOMER");
        await getOwned("plans", id, user);
        const balance = await wallet(user.user.id);
        if (!balance.unlimited && balance.swap_credits < 1)
          throw new AppError(
            "Bạn cần 1 lượt đổi món. Nạp mã để tiếp tục.",
            402,
            { entitlements: balance, kind: "SWAP" },
          );
        await rateLimit(`ai:${s.hash}`, 12);
        return NextResponse.json(
          await replacementOptions(s, id, z.string().parse(body.slotId)),
        );
      }
      if (segments[2] === "replace") {
        const v = z
          .object({
            slotId: z.string(),
            recipeId: z.string(),
            revision: z.number().int(),
            requestId: z.uuid(),
          })
          .parse(body);
        return NextResponse.json(
          await personalize(
            await requireUser("CUSTOMER"),
            "SWAP",
            v.requestId,
            (db) => replaceMeal(s, id, v.slotId, v.recipeId, v.revision, db),
          ),
        );
      }
      if (segments[2] === "checkout") {
        const p = await getOwned("plans", id, s);
        const input = z
          .object({
            mealIds: z.array(z.string()).min(1).max(14),
            revision: z.number().int(),
          })
          .parse(body);
        if (p.revision !== input.revision)
          throw new AppError(
            "Kế hoạch đã thay đổi; tải lại rồi chọn bữa.",
            409,
          );
        const selected = (p.data as DraftData).meals.filter((m) =>
          input.mealIds.includes(m.id),
        );
        if (
          selected.length !== new Set(input.mealIds).size ||
          selected.some((m) => !m.orderable)
        )
          throw new AppError(
            "Chỉ mua các bữa đang mở bán và còn khung giờ nhận.",
            409,
          );
        const data = await refreshQuote(totals({ ...p.data, meals: selected }));
        return NextResponse.json(
          await createDraft(s, { ...data, planId: id, revision: p.revision }),
        );
      }
    }

    if (segments[0] === "addresses") {
      const user = await requireUser();
      if (path === "addresses/list") {
        return NextResponse.json({
          addresses: await listCustomerAddresses(pool, user.user.id),
        });
      }
      if (path === "addresses/save") {
        const saved = await transaction((db) =>
          saveCustomerAddress(db, user.user.id, body),
        );
        return NextResponse.json({
          address: saved,
          addresses: await listCustomerAddresses(pool, user.user.id),
        });
      }
      if (path === "addresses/delete") {
        const v = z.object({ id: z.string().min(1) }).parse(body);
        await transaction((db) =>
          deleteCustomerAddress(db, user.user.id, v.id),
        );
        return NextResponse.json({
          addresses: await listCustomerAddresses(pool, user.user.id),
        });
      }
    }

    if (segments[0] === "orders" && segments[1]) {
      const user = await requireUser();
      const orderId = segments[1];
      const rescheduleSchema = z.object({
        legId: z.string().min(1),
        newWindow: z.enum([
          "10:00-11:00",
          "11:00-12:00",
          "16:00-17:00",
          "17:00-18:00",
        ]),
        newAddress: z.unknown().optional(),
        applyFollowing: z.boolean().optional(),
        sharedAddress: z.unknown().optional(),
      });
      if (segments[2] === "reschedule-preview") {
        const parsed = rescheduleSchema.parse(body);
        const orderRow = (
          await pool.query(
            `SELECT o.*,COALESCE((SELECT jsonb_agg(d ORDER BY d.day,COALESCE(d.delivery_window,CASE WHEN d.shift='LUNCH' THEN '11:00-12:00' ELSE '17:00-18:00' END)) FROM deliveries d WHERE d.order_id=o.id),'[]') AS deliveries FROM orders o WHERE o.id=$1 AND o.user_id=$2`,
            [orderId, user.user.id],
          )
        ).rows[0] as Order | undefined;
        if (!orderRow) throw new AppError("Không tìm thấy đơn hàng.", 404);
        const plan = await buildReschedulePlan(pool, orderRow, parsed);
        return NextResponse.json({
          oldShipping: plan.oldShipping,
          newShipping: plan.newShipping,
          shippingDelta: plan.shippingDelta,
          oldLegs: plan.oldLegs,
          newLegs: plan.newLegs,
          skippedLegs: plan.skippedLegs,
        });
      }
      if (segments[2] === "reschedule") {
        const parsed = rescheduleSchema.parse(body);
        return NextResponse.json(
          await rescheduleOrder(user, orderId, { ...parsed, confirm: true }),
        );
      }
      if (segments[2] === "cancel") {
        return NextResponse.json(await cancelCustomerOrder(user, orderId));
      }
      if (segments[2] === "reorder-preview") {
        return NextResponse.json(await buildReorderPreview(user, orderId));
      }
      if (segments[2] === "reorder-checkout") {
        const parsed = z
          .object({
            selections: z
              .array(
                z.object({
                  recipeId: z.string().min(1).max(200),
                  servings: z.union([z.literal(1), z.literal(2)]),
                }),
              )
              .min(1)
              .max(42),
          })
          .parse(body);
        return NextResponse.json(
          await createReorderDraft(user, orderId, parsed.selections),
        );
      }
    }

    if (path === "account/overview") {
      const user = await requireUser();
      return NextResponse.json(await getAccountOverview(user));
    }
    if (path === "account/update-basic") {
      const user = await requireUser();
      const parsed = z
        .object({
          name: z.string().trim().min(2, "Nhập họ tên ít nhất 2 ký tự.").max(100),
          phone: z
            .string()
            .trim()
            .refine((v) => !v || /^0\d{9}$/.test(v), "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.")
            .optional(),
          preferredLunchWindow: z.string().trim().max(30).optional(),
          preferredEveningWindow: z.string().trim().max(30).optional(),
        })
        .parse(body);
      return NextResponse.json({
        user: await updateAccountBasic(user, parsed),
      });
    }
    if (path === "account/update-dietary") {
      const user = await requireUser();
      const parsed = z
        .object({
          sex: z.enum(["male", "female", "other"]),
          age: z.number().int().min(16).max(95),
          height: z.number().min(120).max(230),
          weight: z.number().min(30).max(250),
          activity: z.number().min(1.1).max(2.2),
          goal: z.enum(["BALANCED", "MAINTAIN", "LOSE", "GAIN", "HEALTH"]),
          servings: z.union([z.literal(1), z.literal(2)]),
          avoid: z.array(z.string().max(40)).max(10),
          dislikes: z.array(z.string().max(40)).max(10),
          diet: z
            .enum(["TRADITIONAL", "VEGAN", "VEGETARIAN", "KETO", "PALEO", "MEDITERRANEAN"])
            .optional(),
        })
        .parse(body);
      return NextResponse.json(await updateAccountDietaryProfile(user, parsed));
    }
    if (path === "support/create") {
      const user = await requireUser();
      await rateLimit(`support:${user.user.id}`, 10);
      const parsed = z
        .object({
          orderId: z.string().max(100).nullable().optional(),
          deliveryId: z.string().max(100).nullable().optional(),
          category: z.enum([
            "MISSING_SEASONING",
            "DAMAGED_INGREDIENT",
            "LATE_DELIVERY",
            "WRONG_ITEM",
            "OTHER",
          ]),
          subject: z.string().trim().min(3, "Nhập tiêu đề hỗ trợ.").max(120),
          description: z.string().trim().min(8, "Mô tả ngắn vấn đề gặp phải (tối thiểu 8 ký tự).").max(800),
        })
        .parse(body);
      return NextResponse.json({
        ticket: await createSupportTicket(user, parsed),
      });
    }
    if (path === "auth/change-password") {
      const user = await requireUser();
      await rateLimit(`pw:${user.user.id}`, 10);
      const parsed = z
        .object({
          currentPassword: z.string().min(6).max(100),
          newPassword: z.string().min(10, "Mật khẩu mới cần ít nhất 10 ký tự.").max(100),
        })
        .parse(body);
      return NextResponse.json(
        await changeAccountPassword(user, parsed.currentPassword, parsed.newPassword),
      );
    }
    if (path === "auth/forgot-password") {
      const localDemo =
        process.env.APOINT_LOCAL_PASSWORD_RESET === "true" &&
        /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(req.headers.get("host") ?? "");
      if (!localDemo) {
        throw new AppError("Chức năng gửi mã khôi phục chưa được cấu hình.", 503);
      }
      await rateLimit(
        `forgot:${req.headers.get("x-forwarded-for") || "local"}`,
        10,
      );
      const parsed = z
        .object({
          identifier: z.string().trim().min(3, "Nhập email hoặc số điện thoại.").max(150),
        })
        .parse(body);
      return NextResponse.json(await requestPasswordReset(parsed.identifier));
    }
    if (path === "auth/reset-password") {
      await rateLimit(
        `reset:${req.headers.get("x-forwarded-for") || "local"}`,
        10,
      );
      const parsed = z
        .object({
          identifier: z.string().trim().min(3).max(150),
          code: z.string().trim().min(4).max(20),
          newPassword: z.string().min(10, "Mật khẩu mới cần ít nhất 10 ký tự.").max(100),
        })
        .parse(body);
      return NextResponse.json(
        await confirmPasswordReset(parsed.identifier, parsed.code, parsed.newPassword),
      );
    }

    if (segments[0] === "drafts" && segments[1]) {
      const s = await requireSession();
      const id = segments[1];
      if (segments[2] === "confirm") {
        const user = await requireUser();
        await rateLimit(`order:${user.hash}`, 20);
        const hasLegacyAddr =
          body &&
          typeof body === "object" &&
          ("street" in body || "address" in body || "district" in body);
        const rawAddr =
          hasLegacyAddr && !("defaultAddress" in body)
            ? addressSchema.parse(body)
            : body;
        return NextResponse.json(await confirmOrder(user, id, rawAddr));
      }
      if (segments[2] === "refresh") {
        return NextResponse.json(
          await transaction(async (db) => {
            const d = await getOwned("checkout_drafts", id, s, db, true);
            const fresh = await refreshQuote(d.data, db);
            if (!fresh.checkoutPreview) {
              const problems = await availability(db, fresh.meals, false, fresh.weeklyPlan);
              if (problems.length) throw new AppError(problems.join(" "), 409);
            }
            await db.query("UPDATE checkout_drafts SET data=$1 WHERE id=$2", [
              fresh,
              id,
            ]);
            const slotStates = await getDeliverySlotStates(
              db,
              fresh.meals.map((m) => m.deliveryDay || m.day),
            );
            return { data: fresh, slotStates };
          }),
        );
      }
      if (segments[2] === "deliveries") {
        return NextResponse.json(
          await transaction(async (db) => {
            const draft = await getOwned("checkout_drafts", id, s, db, true);
            const data = draft.data as DraftData;
            if (Array.isArray(body?.deliveries)) {
              const input = z
                .object({
                  deliveries: z
                    .array(
                      z.object({
                        slotId: z.string(),
                        shift: z.enum(["LUNCH", "EVENING"]).optional(),
                        deliveryWindow: z
                          .enum([
                            "10:00-11:00",
                            "11:00-12:00",
                            "16:00-17:00",
                            "17:00-18:00",
                          ])
                          .optional(),
                      }),
                    )
                    .max(28),
                })
                .parse(body);
              for (const m of data.meals) {
                const d = input.deliveries.find((item) => item.slotId === m.id);
                if (d) {
                  const targetWin: DeliveryWindowId =
                    d.deliveryWindow ??
                    (d.shift === "LUNCH"
                      ? DEFAULT_LUNCH_WINDOW
                      : DEFAULT_EVENING_WINDOW);
                  if (
                    m.meal === "LUNCH" &&
                    resolveWindow(targetWin).shift !== "LUNCH"
                  )
                    throw new AppError("Bữa trưa cần nhận trong ca trưa.");
                  m.deliveryWindow = targetWin;
                  m.shift = resolveWindow(targetWin).shift;
                }
              }
              totals(data);
              const problems = await availability(
                db,
                data.meals,
                false,
                data.weeklyPlan,
              );
              if (problems.length) throw new AppError(problems.join(" "), 409);
              await db.query(
                "UPDATE checkout_drafts SET data=$1 WHERE id=$2",
                [data, id],
              );
              return { data, flaggedSlots: [] };
            }
            const input = z
              .object({
                defaultAddress: z.unknown().optional(),
                slotId: z.string().optional(),
                legKey: z.string().optional(),
                day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
                meal: z.enum(["LUNCH", "DINNER"]).optional(),
                deliveryWindow: z
                  .enum([
                    "10:00-11:00",
                    "11:00-12:00",
                    "16:00-17:00",
                    "17:00-18:00",
                  ])
                  .optional(),
                deliveryAddress: z.unknown().optional(),
                applyFollowingScope: z
                  .enum(["NONE", "FOLLOWING_LUNCH", "FOLLOWING_DINNER"])
                  .optional(),
                applyAddressFollowing: z.boolean().optional(),
                sharedAddress: z.unknown().optional(),
                mergeDinnerToLunch: z.boolean().optional(),
                splitDinnerToEvening: z.boolean().optional(),
              })
              .parse(body);
            const result = await updateDraftDeliveryPlan(db, data, input);
            if (!result.needsSharedAddress) {
              if (!data.checkoutPreview) {
                const problems = await availability(
                  db,
                  result.data.meals,
                  false,
                  result.data.weeklyPlan,
                );
                if (problems.length) throw new AppError(problems.join(" "), 409);
              }
              await db.query(
                "UPDATE checkout_drafts SET data=$1 WHERE id=$2",
                [result.data, id],
              );
            }
            const slotStates = await getDeliverySlotStates(
              db,
              result.data.meals.map((m) => m.deliveryDay || m.day),
            );
            return { ...result, slotStates };
          }),
        );
      }
      if (segments[2] === "options") {
        return NextResponse.json(
          await transaction(async (db) => {
            const draft = await getOwned("checkout_drafts", id, s, db, true);
            const data = draft.data as DraftData;
            const input = z
              .object({
                deliverySpeed: z
                  .enum(["PRIORITY", "STANDARD", "SAVER"])
                  .optional(),
                deliveryNote: z.string().max(200).optional(),
                promoCode: z.string().max(40).nullable().optional(),
                itemQuantity: z
                  .object({
                    mealId: z.string().min(1),
                    quantity: z.number().int().min(1).max(20),
                  })
                  .optional(),
                paymentMethod: z
                  .object({
                    group: z.string().min(1).max(40),
                    providerId: z.string().max(40).optional(),
                    label: z.string().min(1).max(80),
                    detail: z.string().max(80).optional(),
                  })
                  .optional(),
              })
              .parse(body);

            if (input.deliverySpeed) {
              data.deliverySpeed = input.deliverySpeed;
            }
            if (input.deliveryNote !== undefined) {
              data.deliveryNote = input.deliveryNote.trim();
            }
            if (input.paymentMethod) {
              data.paymentMethod = input.paymentMethod;
            }
            if (input.itemQuantity) {
              const targetMeal = data.meals.find(
                (m) => m.id === input.itemQuantity!.mealId,
              );
              if (!targetMeal) {
                throw new AppError("Không tìm thấy món trong đơn hàng.", 404);
              }
              const unit =
                targetMeal.unitPrice ??
                Math.round(targetMeal.price / Math.max(1, targetMeal.quantity ?? 1));
              targetMeal.unitPrice = unit;
              targetMeal.quantity = input.itemQuantity.quantity;
              targetMeal.price = portionSelectionPrice(
                unit,
                targetMeal.pairPrice ?? unit * 2,
                targetMeal.quantity,
              );
            }

            totals(data);

            const activePromoCode =
              input.promoCode === undefined
                ? data.promoCode
                : input.promoCode === null
                  ? ""
                  : input.promoCode;
            if (activePromoCode && activePromoCode.trim()) {
              const foodAfterBundle = Math.max(
                0,
                data.subtotal - (data.bundleDiscount ?? 0),
              );
              const promo = evaluatePromoCode(
                activePromoCode,
                foodAfterBundle,
                data.shipping || 15000,
              );
              if (!promo.valid) {
                if (input.promoCode !== undefined) {
                  throw new AppError(
                    promo.error ?? "Mã giảm giá không hợp lệ.",
                    422,
                  );
                }
                delete data.promoCode;
                delete data.promoDiscount;
                delete data.promoLabel;
              } else {
                data.promoCode = promo.code;
                data.promoDiscount = promo.discount;
                data.promoLabel = promo.label;
              }
            } else if (input.promoCode !== undefined) {
              delete data.promoCode;
              delete data.promoDiscount;
              delete data.promoLabel;
            }

            totals(data);
            await db.query("UPDATE checkout_drafts SET data=$1 WHERE id=$2", [
              data,
              id,
            ]);
            return { data };
          }),
        );
      }
    }
    if (path.startsWith("kitchen/") || path === "ai/kitchen/recipe-ideas") {
      const s = await requireUser("KITCHEN");
      if (
        [
          "kitchen/curation-week",
          "kitchen/curation-week-review",
          "kitchen/curation-package",
          "kitchen/curation-packages-copy-next",
          "kitchen/recipe-delete",
        ].includes(path)
      )
        return NextResponse.json(await curationAction(path, body, s));
      if (path === "kitchen/state")
        return NextResponse.json(await kitchenData(s));
      if (path === "kitchen/menu-notifications/stats") {
        await requireKitchenPermission(pool, s, "MENU");
        return NextResponse.json(await getMenuNotificationStats(body?.weekStart));
      }
      if (path === "kitchen/menu-notifications/send") {
        await requireKitchenPermission(pool, s, "MENU");
        return NextResponse.json(await sendMenuLaunchNotifications(body?.weekStart));
      }
      if (path.startsWith("kitchen/inventory-"))
        return NextResponse.json(await inventoryAction(path, body, s));
      if (path === "kitchen/weekly-stock")
        throw new AppError(
          "Nhập dự kiến bằng Excel hoặc ghi nhận thực nhập theo ngày.",
          410,
        );
      if (path === "kitchen/delivery-slots") {
        await requireKitchenPermission(pool, s, "MANAGE");
        const v = z
          .object({
            day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            deliveryWindow: z.enum([
              "10:00-11:00",
              "11:00-12:00",
              "16:00-17:00",
              "17:00-18:00",
            ]),
            capacity: z.number().int().min(0).max(500),
            disabled: z.boolean().default(false),
            cutoffAt: z.string().datetime({ offset: true }).optional(),
          })
          .parse(body);
        const spec = resolveWindow(v.deliveryWindow);
        await transaction(async (db) => {
          await ensureDeliveryTimeSlots(db, [
            { day: v.day, deliveryWindow: spec.id },
          ]);
          await db.query(
            "UPDATE delivery_time_slots SET capacity=$3, disabled=$4, cutoff_at=COALESCE($5, cutoff_at) WHERE day=$1 AND delivery_window=$2",
            [
              v.day,
              spec.id,
              v.capacity,
              v.disabled,
              v.cutoffAt ?? defaultCutoffIso(v.day, spec.id),
            ],
          );
          await db.query(
            "UPDATE delivery_shifts SET capacity = GREATEST(capacity, COALESCE((SELECT SUM(capacity) FROM delivery_time_slots WHERE day=$1 AND shift=$2 AND NOT disabled), $3)) WHERE day=$1 AND shift=$2",
            [v.day, spec.shift, v.capacity],
          );
        });
        return NextResponse.json({
          ok: true,
          slotStates: await getDeliverySlotStates(pool, [v.day]),
        });
      }
      if (
        [
          "kitchen/menu-regenerate",
          "kitchen/menu-meal",
          "kitchen/service-configure",
          "kitchen/menu-generate",
          "kitchen/menu-portions",
          "kitchen/menu-publish",
          "kitchen/archive-demo-orders",
        ].includes(path)
      )
        return NextResponse.json(await kitchenAction(path, body, s));
      if (path === "kitchen/stock")
        throw new AppError(
          "Ghi nhận thực nhập bằng chức năng Nhập hàng trong lịch kho.",
          410,
        );
      if (path === "kitchen/ingredient-update")
        return NextResponse.json(await updateIngredient(body, s));
      if (path === "kitchen/ingredients-classify") {
        await requireKitchenPermission(pool, s, "RECEIVE");
        const opt = z
          .object({ onlyUncategorized: z.boolean().default(false) })
          .parse(body ?? {});
        const rows = (
          await pool.query(
            "SELECT * FROM ingredients WHERE archived_at IS NULL ORDER BY id",
          )
        ).rows;
        const legacy = new Set([
          "Chưa phân nhóm",
          "Mới thêm từ Excel",
          "Thịt & Gia cầm",
          "Cá & Hải sản",
          "Rau củ & Thảo mộc",
          "Tinh bột & Bún/Gạo",
          "Đậu & Nấm",
          "Nước dùng & Sốt",
          "Gia vị & Dầu",
          "Trứng & Sữa",
          "Khác",
        ]);
        const targets = opt.onlyUncategorized
          ? rows.filter(
              (r) =>
                !r.category ||
                legacy.has(r.category) ||
                !(CATEGORY_PRESETS as readonly string[]).includes(r.category),
            )
          : rows;
        if (!targets.length) {
          return NextResponse.json({
            count: 0,
            status: "Tất cả nguyên liệu đã có nhóm chuẩn",
          });
        }
        const classified = await classifyIngredientsWithAI(
          targets.map((r) => ({ key: r.id, name: r.name, unit: r.unit })),
        );
        await transaction(async (db) => {
          for (const item of classified.items) {
            const old = targets.find((r) => r.id === item.key);
            if (!old) continue;
            const mergedAllergens =
              Array.isArray(old.allergens) && old.allergens.length > 0
                ? old.allergens
                : item.allergens;
            await db.query(
              "UPDATE ingredients SET category=$2, dietary_class=$3, inventory_mode=$4, allergens=$5 WHERE id=$1",
              [
                item.key,
                item.category,
                item.dietaryClass,
                item.inventoryMode,
                mergedAllergens,
              ],
            );
          }
          await db.query(
            "UPDATE inventory_state SET revision=revision+1 WHERE id=1",
          );
        });
        return NextResponse.json({
          count: classified.items.length,
          status: classified.status,
        });
      }
      if (path === "kitchen/ingredients-confirm-ai") {
        await requireKitchenPermission(pool, s, "RECIPE");
        const opt = z
          .object({ ingredientIds: z.array(z.string()).max(200).optional() })
          .parse(body ?? {});
        const rows = (
          await pool.query(
            "SELECT * FROM ingredients WHERE archived_at IS NULL AND data_status!='KNOWN' ORDER BY id",
          )
        ).rows;
        const confirmable = rows.filter((r) => {
          if (opt.ingredientIds?.length && !opt.ingredientIds.includes(r.id))
            return false;
          const discrete = !isMassOrVolumeUnit(r.unit);
          const hasPack = discrete
            ? Number(r.pack_size) > 0 && Boolean(r.pack_unit)
            : true;
          return (
            Number(r.kcal_100) > 0 &&
            r.weight_basis &&
            r.weight_basis !== "UNCONFIRMED" &&
            hasPack
          );
        });
        if (!confirmable.length) {
          return NextResponse.json({
            count: 0,
            status: "Không có nguyên liệu nào đủ điều kiện xác nhận nhanh.",
          });
        }
        await transaction(async (db) => {
          for (const r of confirmable) {
            const nextSource = String(r.source ?? "").includes("chưa đối chiếu")
              ? String(r.source).replace(
                  "chưa đối chiếu nguồn web",
                  "bếp đã xác nhận Kcal AI",
                )
              : r.source;
            await db.query(
              "UPDATE ingredients SET data_status='KNOWN', source=$2, version=version+1 WHERE id=$1",
              [r.id, nextSource],
            );
          }
          await db.query(
            "UPDATE inventory_state SET revision=revision+1 WHERE id=1",
          );
        });
        return NextResponse.json({
          count: confirmable.length,
          status: `Đã xác nhận ${confirmable.length} nguyên liệu đủ dữ liệu Kcal & cách cân.`,
        });
      }
      if (path === "kitchen/ingredients") {
        const v = z
          .object({
            id: z.string().regex(/^[a-z0-9-]{2,40}$/),
            name: z.string().trim().min(2).max(100),
            category: z
              .string()
              .trim()
              .min(2)
              .max(80)
              .default("Chưa phân nhóm"),
            unit: z.string().trim().min(1).max(20),
            kcal: z.number().min(0).max(10000),
            step: z.number().positive().max(1000),
            weightBasis: z
              .enum(["RAW", "PREPPED", "UNCONFIRMED"])
              .default("UNCONFIRMED"),
            allergens: z.array(z.string().max(40)).max(10),
            constituents: z.array(z.string().max(80)).max(20),
            source: z.string().min(5).max(300),
            dataStatus: z.enum(["KNOWN", "UNKNOWN"]),
            inventoryMode: z.enum(["DAILY", "PANTRY"]).default("DAILY"),
            dietaryClass: z
              .enum([
                "PLANT",
                "MEAT",
                "FISH",
                "SEAFOOD",
                "EGG",
                "DAIRY",
                "UNKNOWN",
              ])
              .default("UNKNOWN"),
            conversions: z
              .array(
                z.object({
                  unit: z.string().trim().min(1).max(30),
                  factor: z.number().positive().max(1000000),
                  source: z.string().min(5).max(200),
                }),
              )
              .max(20)
              .default([]),
            packSize: z.number().positive().nullable().optional(),
            packUnit: z.enum(["g", "ml"]).nullable().optional(),
            prices: ingredientPriceSchema.optional(),
          })
          .parse(body);
        await requireKitchenPermission(
          pool,
          s,
          v.dataStatus === "KNOWN" ? "RECIPE" : "RECEIVE",
        );
        const discrete = !isMassOrVolumeUnit(v.unit);
        if (
          discrete &&
          (!v.packSize || !v.packUnit || (v.unit === "gói" && v.step !== 1))
        )
          throw new AppError(
            "Nguyên liệu theo đơn vị đóng gói/đếm cái cần cỡ quy đổi g/ml.",
          );
        if (v.dataStatus === "KNOWN" && v.weightBasis === "UNCONFIRMED")
          throw new AppError(
            "Xác nhận cách cân (trước/sau sơ chế) nếu đánh dấu dữ liệu đã xác định.",
          );
        await transaction(async (db) => {
          await db.query(
            "INSERT INTO ingredients(id,name,category,unit,kcal_100,allergens,constituents,data_status,source,step,weight_basis,conversions,pack_size,pack_unit,dietary_class,inventory_mode) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)",
            [
              v.id,
              v.name,
              v.category,
              v.unit,
              v.kcal,
              v.allergens,
              v.constituents,
              v.dataStatus,
              v.source,
              v.step,
              v.weightBasis,
              JSON.stringify(v.conversions),
              discrete ? v.packSize : null,
              discrete ? v.packUnit : null,
              v.dietaryClass,
              v.inventoryMode,
            ],
          );
          await db.query(
            "INSERT INTO ingredient_stock(day,ingredient_id,expected) SELECT DISTINCT day,$1,0 FROM delivery_shifts",
            [v.id],
          );
          await saveIngredientPrices(db, [{ ingredientId: v.id, prices: v.prices }]);
        });
        return NextResponse.json({ ok: true });
      }
      if (
        [
          "kitchen/source-library",
          "kitchen/source-search",
          "kitchen/source-preview",
          "kitchen/source-import",
        ].includes(path)
      )
        return NextResponse.json(await recipeSourceAction(path, body, s));
      if (path === "kitchen/recipes") {
        const v = recipeSchema.parse(body);
        const existing =
          typeof body.id === "string"
            ? (
                await pool.query("SELECT data FROM recipes WHERE id=$1", [
                  body.id,
                ])
              ).rows[0]
            : null;
        const recipeData = {
          ...existing?.data,
          ...v.data,
          ...(existing?.data.source ? { source: existing.data.source } : {}),
          ...(existing?.data.menuOrigin
            ? { menuOrigin: existing.data.menuOrigin }
            : {}),
          ...(existing?.data.menuSlot
            ? { menuSlot: existing.data.menuSlot }
            : {}),
        };
        if (["APPROVED", "SELLING"].includes(v.status)) {
          const review = z
            .object({
              quantities: z.literal(true),
              instructions: z.literal(true),
            })
            .safeParse(body.review);
          if (!review.success)
            throw new AppError(
              "Nhân viên bếp cần xác nhận đã kiểm tra định lượng và hướng dẫn nấu trước khi duyệt.",
              422,
            );
        }
        if (
          ["APPROVED", "SELLING"].includes(v.status) &&
          (v.data.parts.length < 2 ||
            v.data.steps.filter((s) => s.trim().length >= 5).length < 3 ||
            !v.data.tools.length)
        )
          throw new AppError(
            "Công thức đã duyệt cần đủ nguyên liệu, ít nhất 3 bước nấu, dụng cụ.",
          );
        if (
          new Set(v.data.parts.map((p) => p.ingredientId)).size !==
          v.data.parts.length
        )
          throw new AppError("Không được lặp nguyên liệu trong công thức.");
        const c = await catalog(pool, true);
        if (["APPROVED", "SELLING"].includes(v.status)) {
          const issues = sourceIngredientIssues(
            {
              id: body.id ?? "",
              name: v.name,
              status: v.status,
              version: 1,
              data: recipeData,
            },
            c.ingredients,
          );
          if (issues.length) throw new AppError(issues.join(" "), 422);
        }
        for (const p of v.data.parts) {
          const i = c.ingredients.find((i) => i.id === p.ingredientId);
          if (
            !i ||
            p.min > p.quantity ||
            p.max < p.quantity ||
            Math.abs(p.quantity / i.step - Math.round(p.quantity / i.step)) >
              0.001
          )
            throw new AppError(
              "Kiểm tra mã nguyên liệu, giới hạn và bước cân từng thành phần.",
            );
          if (
            ["APPROVED", "SELLING"].includes(v.status) &&
            (i.data_status !== "KNOWN" ||
              !i.weight_basis ||
              i.weight_basis === "UNCONFIRMED")
          )
            throw new AppError("Không thể duyệt nguyên liệu chưa xác định.");
        }
        const id = typeof body.id === "string" ? body.id : randomUUID();
        const result = await saveRecipeVersion(
          { id, name: v.name, status: v.status, data: recipeData },
          typeof body.version === "number" ? body.version : undefined,
          s,
        );
        return NextResponse.json(result);
      }
      if (path === "kitchen/kits") {
        await requireKitchenPermission(pool, s, "MENU");
        const v = z
          .object({
            id: z.string().optional(),
            name: z.string().min(3).max(100),
            active: z.boolean(),
            data: z.object({
              description: z.string().max(500),
              image: z.string().regex(/^\/images\/[a-z0-9-]+\.png$/),
              recipes: z.array(z.string()).min(1).max(14),
              recipeOptions: z
                .array(z.array(z.string()).length(3))
                .max(14)
                .optional(),
              schedule: z
                .array(
                  z.object({
                    dayOffset: z.number().int().min(0).max(6),
                    meal: z.enum(["LUNCH", "DINNER"]),
                  }),
                )
                .max(14)
                .optional(),
              price1: z.number().int().positive(),
              price2: z.number().int().positive(),
              openDays: z
                .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
                .min(1)
                .max(60),
            }),
          })
          .parse(body);
        if (
          v.data.schedule &&
          (v.data.schedule.length !== v.data.recipes.length ||
            new Set(v.data.schedule.map((x) => x.dayOffset + x.meal)).size !==
              v.data.schedule.length)
        )
          throw new AppError("Lịch gói cần khớp từng món và không trùng bữa.");
        const c = await catalog(pool, !v.active);
        if (
          v.data.recipeOptions &&
          (v.data.recipeOptions.length !== v.data.recipes.length ||
            v.data.recipeOptions.some(
              (ids, i) =>
                new Set(ids).size !== 3 || !ids.includes(v.data.recipes[i]),
            ))
        )
          throw new AppError(
            "Mỗi bữa cần đúng ba món khác nhau và món đề xuất phải thuộc nhóm đó.",
          );
        if (
          [...v.data.recipes, ...(v.data.recipeOptions?.flat() ?? [])].some(
            (id) => !c.recipes.some((r) => r.id === id && r.status !== "DRAFT"),
          )
        )
          throw new AppError(
            "Gói đang bán chỉ được lấy món từ đúng các bữa đã duyệt và đang mở bán.",
          );
        const id = v.id || randomUUID();
        await pool.query(
          "INSERT INTO meal_kits(id,name,active,data) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=$2,active=$3,data=$4",
          [id, v.name, v.active, v.data],
        );
        return NextResponse.json({ id });
      }
      if (
        [
          "kitchen/delivery-status",
          "kitchen/kit-check",
          "kitchen/order-swap",
          "kitchen/resolve-issue",
        ].includes(path)
      )
        return NextResponse.json(await kitchenOperation(path, body, s));
      if (path === "ai/kitchen/recipe-ideas") {
        await requireKitchenPermission(pool, s, "RECIPE");
        await rateLimit(`ai:${s.hash}`, 8);
        const c = await catalog(pool, true);
        const parsedInput = z
          .object({
            day: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .optional(),
            weekStart: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .optional(),
            prompt: z.string().trim().max(160).optional(),
            cookingStyle: z.string().trim().max(40).optional(),
            categories: z.array(z.string().max(80)).max(10).optional(),
            ingredientIds: z.array(z.string()).max(25).optional(),
          })
          .parse(body ?? {});
        const targetDay = parsedInput.day;
        const week =
          parsedInput.weekStart ??
          (targetDay ? weekStart(targetDay) : weekStart(today()));
        const stock = (await menuStock(pool, week)).filter(
          (r) => (!targetDay || r.day === targetDay) && Number(r.expected) > 0,
        );
        const stockPool = c.ingredients.filter((i) =>
          stock.some((x) => x.ingredient_id === i.id),
        );
        const basePool = stockPool.length ? stockPool : c.ingredients;
        const selectedIds = new Set(parsedInput.ingredientIds ?? []);
        const selectedCats = new Set(parsedInput.categories ?? []);
        const normText = (txt: string) =>
          txt
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/đ/g, "d")
            .trim();
        const promptWords = normText(parsedInput.prompt ?? "")
          .split(/\s+/)
          .filter((w) => w.length >= 2);
        const hasFilter =
          selectedIds.size > 0 ||
          selectedCats.size > 0 ||
          promptWords.length > 0;

        let scoped: typeof basePool = [];
        if (hasFilter) {
          const matched = c.ingredients.filter((i) => {
            if (selectedIds.has(i.id)) return true;
            const inBase = basePool.some((b) => b.id === i.id);
            if (!inBase) return false;
            if (selectedCats.has(i.category ?? "")) return true;
            if (promptWords.length > 0) {
              const hay = normText(`${i.name} ${i.category ?? ""}`);
              return promptWords.some((w) => hay.includes(w));
            }
            return false;
          });
          const pantrySeasonings = basePool
            .filter(
              (i) =>
                i.inventory_mode === "PANTRY" &&
                !matched.some((m) => m.id === i.id),
            )
            .slice(0, 12);
          scoped = [...matched, ...pantrySeasonings].slice(0, 40);
        } else {
          scoped = basePool.slice(0, 45);
        }
        const available = scoped.length ? scoped : basePool.slice(0, 40);
        const item = z.object({
          name: z.string().min(3).max(100),
          ingredientIds: z.array(z.string()).min(2).max(12),
          suggestedParts: z
            .array(
              z.object({
                ingredientId: z.string(),
                quantity: z.number().positive().max(2000),
                prep: z.string().max(80),
              }),
            )
            .max(12)
            .optional(),
          method: z.string().max(500),
          missingIngredients: z.array(z.string().max(100)).max(8),
        });
        const schema = {
          type: "object",
          properties: {
            ideas: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  ingredientIds: { type: "array", items: { type: "string" } },
                  suggestedParts: {
                    type: "array",
                    items: {
                      type: "object",
                      properties: {
                        ingredientId: { type: "string" },
                        quantity: { type: "number" },
                        prep: { type: "string" },
                      },
                      required: ["ingredientId", "quantity", "prep"],
                    },
                  },
                  method: { type: "string" },
                  missingIngredients: {
                    type: "array",
                    items: { type: "string" },
                  },
                },
                required: [
                  "name",
                  "ingredientIds",
                  "suggestedParts",
                  "method",
                  "missingIngredients",
                ],
              },
            },
          },
          required: ["ideas"],
        };
        const ai = available.length
          ? await callAI(
              "recipe_ideas",
              {
                weekStart: week,
                day: targetDay ?? "ALL_WEEK",
                chefPrompt: parsedInput.prompt || undefined,
                cookingStyle: parsedInput.cookingStyle || undefined,
                selectedCategories: parsedInput.categories?.length
                  ? parsedInput.categories
                  : undefined,
                priorityIngredientIds: parsedInput.ingredientIds?.length
                  ? parsedInput.ingredientIds
                  : undefined,
                ingredients: available.map((i) => ({
                  id: i.id,
                  name: i.name,
                  category: i.category ?? "Chưa phân nhóm",
                  dietaryClass: i.dietary_class ?? "UNKNOWN",
                  unit: i.unit,
                })),
                existingNames: c.recipes.map((r) => r.name).slice(0, 40),
              },
              schema,
            )
          : { value: null, status: "Tuần này chưa có nguyên liệu dự kiến" };
        const result = z
          .object({ ideas: z.array(item).max(5) })
          .safeParse(ai.value);
        const valid =
          result.success &&
          result.data.ideas.length &&
          result.data.ideas.every((x) =>
            x.ingredientIds.every((id) => available.some((i) => i.id === id)),
          );
        const pickedFirst = available.filter((i) => selectedIds.has(i.id));
        const proteins = pickedFirst.length
          ? pickedFirst
          : available.filter(
              (i) =>
                ["MEAT", "FISH", "SEAFOOD", "EGG"].includes(
                  i.dietary_class ?? "",
                ) || i.category === "Đạm thực vật",
            );
        const veggies = available.filter((i) =>
          ["Rau", "Củ, rễ", "Quả dùng nấu ăn", "Nấm"].includes(
            i.category ?? "",
          ),
        );
        const pantry = available.filter((i) => i.inventory_mode === "PANTRY");
        const styleVerb = parsedInput.cookingStyle || "xào / nấu";
        const fallbackIdeas = proteins.slice(0, 3).map((p, idx) => {
          const veg = veggies[idx % Math.max(1, veggies.length)];
          const sec = pantry[idx % Math.max(1, pantry.length)];
          const picked = [
            ...new Set(
              [p, ...pickedFirst.slice(0, 3), veg, sec].filter(Boolean),
            ),
          ];
          return {
            name:
              parsedInput.prompt?.trim() && idx === 0
                ? parsedInput.prompt.trim()
                : veg && veg.id !== p.id
                  ? `${p.name} ${styleVerb.toLowerCase()} ${veg.name.toLowerCase()}`
                  : `${p.name} ${styleVerb.toLowerCase()}`,
            ingredientIds: picked.map((x) => x!.id),
            suggestedParts: picked.map((x) => ({
              ingredientId: x!.id,
              quantity:
                x!.inventory_mode === "PANTRY"
                  ? Math.max(Number(x!.step || 1), 10)
                  : Math.max(Number(x!.step || 1), 100),
              prep: "Sơ chế sạch",
            })),
            method: `Sơ chế ${picked.map((x) => x!.name).join(", ")}.\nChế biến ${p.name} chín hoàn toàn.\nNêm vừa ăn và chia phần theo định lượng bếp duyệt.`,
            missingIngredients: [],
          };
        });
        return NextResponse.json({
          status: valid
            ? ai.status
            : ai.value
              ? "Gợi ý theo tiêu chí · phản hồi AI không hợp lệ"
              : ai.status,
          ideas: valid
            ? result.data.ideas
            : fallbackIdeas.length
              ? fallbackIdeas
              : [
                  {
                    name:
                      parsedInput.prompt?.trim() ||
                      "Món phối hợp theo dự kiến tuần",
                    ingredientIds: available.slice(0, 4).map((i) => i.id),
                    suggestedParts: available.slice(0, 4).map((i) => ({
                      ingredientId: i.id,
                      quantity: Math.max(Number(i.step || 1), 50),
                      prep: "Sơ chế sạch",
                    })),
                    method:
                      "Sơ chế nguyên liệu sẵn có từ lịch dự kiến.\nChế biến chín đều, nêm gia vị.\nBếp điền định lượng và kcal trước khi duyệt mở bán.",
                    missingIngredients: [],
                  },
                ],
        });
      }
    }
    throw new AppError("Không tìm thấy thao tác.", 404);
  } catch (error) {
    if (error instanceof z.ZodError)
      return NextResponse.json(
        {
          error: "Kiểm tra lại các trường được đánh dấu.",
          fields: error.issues.map((x) => ({
            path: x.path.join("."),
            message: x.message,
          })),
        },
        { status: 422 },
      );
    if (error instanceof AppError)
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: error.status },
      );
    console.error("api_error", error instanceof Error ? error.name : "unknown");
    return NextResponse.json(
      {
        error:
          "Không thể hoàn tất thao tác. Dữ liệu cũ được giữ lại, vui lòng thử lại.",
      },
      { status: 500 },
    );
  }
}
export const GET = handle;
export const POST = handle;
