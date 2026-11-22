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
import { profileSchema, standardSchema, addressSchema } from "@/lib/validation";
import {
  catalog,
  standardQuote,
  createDraft,
  createPlan,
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
import { totals, today, addDays } from "@/lib/domain";
import type { DraftData } from "@/lib/types";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const recipeSchema = z.object({
  name: z.string().min(3).max(100),
  status: z.enum(["DRAFT", "APPROVED", "SELLING"]),
  data: z.object({
    image: z.string().regex(/^\/images\/[a-z0-9-]+\.png$/),
    description: z.string().max(500),
    price: z.number().int().min(10000).max(1000000),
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
      const origin = req.headers.get("origin");
      if (
        origin &&
        origin !==
          (process.env.APP_ORIGIN ||
            new URL(req.url).protocol + "//" + req.headers.get("host"))
      )
        throw new AppError("Nguồn gửi yêu cầu không hợp lệ.", 403);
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
    if (path === "drafts/standard") {
      const s = await requireSession();
      const data = await standardQuote(standardSchema.parse(body));
      return NextResponse.json(await createDraft(s, data));
    }
    if (path === "planner/profile-draft") {
      const s = await requireSession();
      const profile = profileSchema.parse(body);
      const id = randomUUID();
      await pool.query(
        "INSERT INTO planner_inputs(id,session_hash,user_id,data) VALUES($1,$2,$3,$4)",
        [id, s.hash, s.user?.id || null, profile],
      );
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
      return NextResponse.json(
        await personalize(s, "PLAN", requestId, (db) => createPlan(s, p, db)),
      );
    }
    if (segments[0] === "plans") {
      const s = await requireSession();
      const id = segments[1];
      if (segments[2] === "replacement-options") {
        const user = await requireUser("CUSTOMER");
        await getOwned("plans", id, user);
        const balance = await wallet(user.user.id);
        if (balance.swap_credits < 1)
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
        const data = await refreshQuote(p.data);
        return NextResponse.json(
          await createDraft(s, { ...data, planId: id, revision: p.revision }),
        );
      }
    }
    if (segments[0] === "drafts" && segments[1]) {
      const s = await requireSession();
      const id = segments[1];
      if (segments[2] === "confirm") {
        const user = await requireUser();
        await rateLimit(`order:${user.hash}`, 20);
        return NextResponse.json(
          await confirmOrder(user, id, addressSchema.parse(body)),
        );
      }
      if (segments[2] === "refresh") {
        return NextResponse.json(
          await transaction(async (db) => {
            const d = await getOwned("checkout_drafts", id, s, db, true);
            const fresh = await refreshQuote(d.data, db);
            const problems = await availability(db, fresh.meals);
            if (problems.length) throw new AppError(problems.join(" "), 409);
            await db.query("UPDATE checkout_drafts SET data=$1 WHERE id=$2", [
              fresh,
              id,
            ]);
            return { data: fresh };
          }),
        );
      }
      if (segments[2] === "deliveries") {
        return NextResponse.json(
          await transaction(async (db) => {
            const draft = await getOwned("checkout_drafts", id, s, db, true);
            const input = z
              .object({
                deliveries: z
                  .array(
                    z.object({
                      slotId: z.string(),
                      shift: z.enum(["LUNCH", "EVENING"]),
                    }),
                  )
                  .max(14),
              })
              .parse(body);
            const data = draft.data as DraftData;
            for (const m of data.meals) {
              const d = input.deliveries.find((d) => d.slotId === m.id);
              if (d) {
                if (m.meal === "LUNCH" && d.shift !== "LUNCH")
                  throw new AppError("Bữa trưa cần nhận trong ca trưa.");
                m.shift = d.shift;
              }
            }
            totals(data);
            const problems = await availability(db, data.meals);
            if (problems.length) throw new AppError(problems.join(" "), 409);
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
      if (path === "kitchen/state")
        return NextResponse.json(await kitchenData(s));
      if (path === "kitchen/stock") {
        const v = z
          .object({
            day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
            ingredientId: z.string(),
            expected: z.number().min(0).max(10000000),
            actual: z.number().min(0).max(10000000).nullable(),
          })
          .parse(body);
        if (v.day < today() || v.day > addDays(today(), 60))
          throw new AppError("Ngày kho ngoài phạm vi.");
        await pool.query(
          "INSERT INTO ingredient_stock(day,ingredient_id,expected,actual) VALUES($1,$2,$3,$4) ON CONFLICT(day,ingredient_id) DO UPDATE SET expected=$3,actual=$4",
          [v.day, v.ingredientId, v.expected, v.actual],
        );
        return NextResponse.json({ ok: true });
      }
      if (path === "kitchen/ingredients") {
        const v = z
          .object({
            id: z.string().regex(/^[a-z0-9-]{2,40}$/),
            name: z.string().min(2).max(100),
            unit: z.enum(["g", "ml", "gói"]),
            kcal: z.number().min(0).max(10000),
            step: z.number().positive().max(1000),
            allergens: z.array(z.string().max(40)).max(10),
            constituents: z.array(z.string().max(80)).max(20),
            source: z.string().min(5).max(300),
            dataStatus: z.enum(["KNOWN", "UNKNOWN"]),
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
            packSize: z.number().positive().nullable().optional(),
            packUnit: z.enum(["g", "ml"]).nullable().optional(),
          })
          .parse(body);
        if (v.unit === "gói" && (!v.packSize || !v.packUnit || v.step !== 1))
          throw new AppError(
            "Nguyên liệu tính theo gói cần cỡ gói g/ml và bước chia 1 gói.",
          );
        await transaction(async (db) => {
          await db.query(
            "INSERT INTO ingredients(id,name,unit,kcal_100,allergens,constituents,data_status,source,step,pack_size,pack_unit,dietary_class) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
            [
              v.id,
              v.name,
              v.unit,
              v.kcal,
              v.allergens,
              v.constituents,
              v.dataStatus,
              v.source,
              v.step,
              v.unit === "gói" ? v.packSize : null,
              v.unit === "gói" ? v.packUnit : null,
              v.dietaryClass,
            ],
          );
          await db.query(
            "INSERT INTO ingredient_stock(day,ingredient_id,expected) SELECT DISTINCT day,$1,0 FROM delivery_shifts",
            [v.id],
          );
        });
        return NextResponse.json({ ok: true });
      }
      if (path === "kitchen/recipes") {
        const v = recipeSchema.parse(body);
        if (
          v.status !== "DRAFT" &&
          (v.data.parts.length < 2 ||
            v.data.steps.filter((s) => s.trim().length >= 5).length < 3 ||
            !v.data.tools.length ||
            !v.data.openDays.length)
        )
          throw new AppError(
            "Công thức đã duyệt cần đủ nguyên liệu, ít nhất 3 bước nấu, dụng cụ và lịch mở bán.",
          );
        if (
          new Set(v.data.parts.map((p) => p.ingredientId)).size !==
          v.data.parts.length
        )
          throw new AppError("Không được lặp nguyên liệu trong công thức.");
        const c = await catalog(pool, true);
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
          if (v.status !== "DRAFT" && i.data_status !== "KNOWN")
            throw new AppError("Không thể duyệt nguyên liệu chưa xác định.");
        }
        const id = typeof body.id === "string" ? body.id : randomUUID();
        await pool.query(
          "INSERT INTO recipes(id,name,status,data) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=$2,status=$3,data=$4,version=recipes.version+1",
          [id, v.name, v.status, v.data],
        );
        return NextResponse.json({ id });
      }
      if (path === "kitchen/kits") {
        const v = z
          .object({
            id: z.string().optional(),
            name: z.string().min(3).max(100),
            active: z.boolean(),
            data: z.object({
              description: z.string().max(500),
              image: z.string().regex(/^\/images\/[a-z0-9-]+\.png$/),
              recipes: z.array(z.string()).min(1).max(5),
              price1: z.number().int().positive(),
              price2: z.number().int().positive(),
              openDays: z
                .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
                .min(1)
                .max(60),
            }),
          })
          .parse(body);
        const c = await catalog(pool, true);
        if (
          v.data.recipes.some(
            (id) => !c.recipes.some((r) => r.id === id && r.status !== "DRAFT"),
          )
        )
          throw new AppError("Gói chỉ được chứa công thức đã duyệt.");
        const id = v.id || randomUUID();
        await pool.query(
          "INSERT INTO meal_kits(id,name,active,data) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET name=$2,active=$3,data=$4",
          [id, v.name, v.active, v.data],
        );
        return NextResponse.json({ id });
      }
      if (path === "kitchen/delivery-status") {
        const v = z
          .object({
            deliveryId: z.string(),
            status: z.enum(["PREPARING", "PACKED", "HANDED_OFF", "DELIVERED"]),
          })
          .parse(body);
        const states = [
          "CONFIRMED",
          "PREPARING",
          "PACKED",
          "HANDED_OFF",
          "DELIVERED",
        ];
        await transaction(async (db) => {
          const r = await db.query(
            "SELECT * FROM deliveries WHERE id=$1 FOR UPDATE",
            [v.deliveryId],
          );
          if (!r.rowCount) throw new AppError("Không tìm thấy lượt giao.", 404);
          const d = r.rows[0];
          if (states.indexOf(v.status) !== states.indexOf(d.status) + 1)
            throw new AppError(
              "Cần chuyển lần lượt các bước chuẩn bị, đóng gói, bàn giao và đã giao.",
            );
          await db.query("UPDATE deliveries SET status=$1 WHERE id=$2", [
            v.status,
            d.id,
          ]);
          const all = await db.query(
            "SELECT status FROM deliveries WHERE order_id=$1",
            [d.order_id],
          );
          const status =
            states[Math.min(...all.rows.map((x) => states.indexOf(x.status)))];
          await db.query("UPDATE orders SET status=$1 WHERE id=$2", [
            status,
            d.order_id,
          ]);
        });
        return NextResponse.json({ ok: true });
      }
      if (path === "ai/kitchen/recipe-ideas") {
        await rateLimit(`ai:${s.hash}`, 8);
        const c = await catalog(pool, true);
        const day = z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .parse(body.day);
        const stock = (
          await pool.query(
            "SELECT ingredient_id FROM ingredient_stock WHERE day=$1 AND COALESCE(actual,expected)-reserved>0",
            [day],
          )
        ).rows;
        const available = c.ingredients.filter(
          (i) =>
            stock.some((x) => x.ingredient_id === i.id) &&
            i.data_status === "KNOWN",
        );
        const item = z.object({
          name: z.string().min(3).max(100),
          ingredientIds: z.array(z.string()).min(2).max(12),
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
                  method: { type: "string" },
                  missingIngredients: {
                    type: "array",
                    items: { type: "string" },
                  },
                },
                required: [
                  "name",
                  "ingredientIds",
                  "method",
                  "missingIngredients",
                ],
                additionalProperties: false,
              },
            },
          },
          required: ["ideas"],
          additionalProperties: false,
        };
        const ai = await callAI(
          "recipe_ideas",
          {
            day,
            ingredients: available.map((i) => ({ id: i.id, name: i.name })),
            existingNames: c.recipes.map((r) => r.name),
          },
          schema,
        );
        const result = z
          .object({ ideas: z.array(item).max(5) })
          .safeParse(ai.value);
        const valid =
          result.success &&
          result.data.ideas.length &&
          result.data.ideas.every((x) =>
            x.ingredientIds.every((id) => available.some((i) => i.id === id)),
          );
        return NextResponse.json({
          status: valid
            ? ai.status
            : ai.value
              ? "Gợi ý theo tiêu chí · phản hồi AI không hợp lệ"
              : ai.status,
          ideas: valid
            ? result.data.ideas
            : [
                {
                  name: "Cơm rau củ theo mùa",
                  ingredientIds: available
                    .filter((i) =>
                      ["rice", "carrot", "broccoli", "tofu"].includes(i.id),
                    )
                    .map((i) => i.id),
                  method:
                    "Xào rau củ, kết hợp đậu hũ và cơm. Bếp cần điền định lượng, giá, cách sơ chế và hướng dẫn trước khi duyệt.",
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
