import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pool, transaction, type DB } from "./db";
import { AppError } from "./errors";
import type {
  Session,
  Wallet,
  CreditOverview,
  PersonalizationResult,
} from "./types";
const UNLIMITED_DEMO_USER_IDS = new Set([
  "demo-customer",
  "demo-other",
  "12e0fe46-d40e-44a7-910b-c99d59d4966f",
]);

/** Demo accounts get unlimited personalization plans and meal swaps without wallet deduction. */
export function isUnlimitedDemoUser(userId: string): boolean {
  return UNLIMITED_DEMO_USER_IDS.has(userId);
}

export async function wallet(
  userId: string,
  db: DB = pool,
  lock = false,
): Promise<Wallet> {
  await db.query(
    "INSERT INTO personalization_wallets(user_id) VALUES($1) ON CONFLICT DO NOTHING",
    [userId],
  );
  const row = (
    await db.query(
      `SELECT free_plan_used,plan_credits,swap_credits FROM personalization_wallets WHERE user_id=$1 ${lock ? "FOR UPDATE" : ""}`,
      [userId],
    )
  ).rows[0];
  if (isUnlimitedDemoUser(userId)) {
    return {
      free_plan_used: false,
      plan_credits: row.plan_credits,
      swap_credits: row.swap_credits,
      unlimited: true,
    };
  }
  return row;
}
export async function creditOverview(userId: string): Promise<CreditOverview> {
  const [balance, products, codes, history, plans] = await Promise.all([
    wallet(userId),
    pool.query(
      "SELECT * FROM credit_products WHERE active=true ORDER BY price",
    ),
    pool.query(
      "SELECT id,code_value,plan_credits,swap_credits,source,source_id,redeemed_at,created_at FROM redemption_codes WHERE owner_user_id=$1 ORDER BY created_at DESC LIMIT 40",
      [userId],
    ),
    pool.query(
      "SELECT id,kind,description,plan_delta,swap_delta,created_at FROM personalization_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30",
      [userId],
    ),
    pool.query(
      "SELECT id,created_at,data->>'title' title,jsonb_array_length(data->'meals') meals FROM plans WHERE user_id=$1 ORDER BY created_at DESC LIMIT 12",
      [userId],
    ),
  ]);
  return {
    balance,
    products: products.rows,
    codes: codes.rows,
    history: history.rows,
    plans: plans.rows,
  };
}
export async function issueCode(
  db: DB,
  userId: string,
  source: "MEAL_KIT" | "CREDIT_PACK",
  sourceId: string,
  plans: number,
  swaps: number,
) {
  const old = await db.query(
    "SELECT id,code_value,plan_credits,swap_credits FROM redemption_codes WHERE source_id=$1 AND owner_user_id=$2",
    [sourceId, userId],
  );
  if (old.rowCount) return old.rows[0];
  const code = `MP-${randomBytes(12).toString("hex").toUpperCase()}`;
  const row = await db.query(
    "INSERT INTO redemption_codes(id,owner_user_id,code_hash,code_value,plan_credits,swap_credits,source,source_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id,code_value,plan_credits,swap_credits",
    [
      randomUUID(),
      userId,
      createHash("sha256").update(code).digest("hex"),
      code,
      plans,
      swaps,
      source,
      sourceId,
    ],
  );
  return row.rows[0];
}
export async function purchaseCredits(
  userId: string,
  productId: string,
  requestId: string,
) {
  return transaction(async (db) => {
    await wallet(userId, db, true);
    const prior = await db.query(
      "SELECT id FROM credit_purchases WHERE user_id=$1 AND request_id=$2",
      [userId, requestId],
    );
    if (prior.rowCount) {
      const r = await db.query(
        "SELECT id,code_value,plan_credits,swap_credits FROM redemption_codes WHERE owner_user_id=$1 AND source_id=$2",
        [userId, prior.rows[0].id],
      );
      return { purchaseId: prior.rows[0].id, code: r.rows[0], reused: true };
    }
    const p = (
      await db.query(
        "SELECT * FROM credit_products WHERE id=$1 AND active=true FOR SHARE",
        [productId],
      )
    ).rows[0];
    if (!p) throw new AppError("Gói lượt không còn mở bán.", 409);
    const id = `CR-${randomUUID()}`;
    await db.query(
      "INSERT INTO credit_purchases(id,user_id,product_id,request_id,price,plan_credits,swap_credits) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [id, userId, p.id, requestId, p.price, p.plan_credits, p.swap_credits],
    );
    const code = await issueCode(
      db,
      userId,
      "CREDIT_PACK",
      id,
      p.plan_credits,
      p.swap_credits,
    );
    return { purchaseId: id, code };
  });
}
export async function redeemCode(userId: string, input: string) {
  const code = input.trim().toUpperCase();
  return transaction(async (db) => {
    await wallet(userId, db, true);
    const r = await db.query(
      "SELECT * FROM redemption_codes WHERE code_hash=$1 AND owner_user_id=$2 FOR UPDATE",
      [createHash("sha256").update(code).digest("hex"), userId],
    );
    const c = r.rows[0];
    if (!c)
      throw new AppError(
        "Mã không hợp lệ hoặc không thuộc tài khoản của bạn.",
        404,
      );
    if (c.redeemed_at)
      return {
        balance: await wallet(userId, db),
        alreadyRedeemed: true,
        message: "Mã này đã được nạp trước đó. Số lượt không được cộng lại.",
      };
    await db.query(
      "UPDATE redemption_codes SET redeemed_at=now() WHERE id=$1",
      [c.id],
    );
    await db.query(
      "UPDATE personalization_wallets SET plan_credits=plan_credits+$1,swap_credits=swap_credits+$2 WHERE user_id=$3",
      [c.plan_credits, c.swap_credits, userId],
    );
    await db.query(
      "INSERT INTO personalization_ledger(id,user_id,request_id,kind,plan_delta,swap_delta,description) VALUES($1,$2,$3,'REDEEM',$4,$5,$6)",
      [
        randomUUID(),
        userId,
        `redeem:${c.id}`,
        c.plan_credits,
        c.swap_credits,
        `Nạp mã ${code.slice(-6)} · ${c.source === "MEAL_KIT" ? "quà đơn meal kit" : "gói lượt"}`,
      ],
    );
    return {
      balance: await wallet(userId, db),
      alreadyRedeemed: false,
      message: `Đã cộng ${c.plan_credits} lượt tạo tuần và ${c.swap_credits} lượt đổi món.`,
    };
  });
}
export async function personalize<T extends PersonalizationResult>(
  s: Session,
  kind: "PLAN" | "SWAP",
  requestId: string,
  operation: (db: DB, prepared?: unknown) => Promise<T>,
  prepare?: () => Promise<unknown>,
) {
  if (!s.user || s.user.role !== "CUSTOMER")
    throw new AppError(
      "Đăng nhập tài khoản khách để dùng lượt cá nhân hóa.",
      401,
    );
  const userId = s.user.id;
  let prepared: unknown;
  if (prepare) {
    const prior = await pool.query(
      "SELECT 1 FROM personalization_ledger WHERE user_id=$1 AND request_id=$2",
      [userId, requestId],
    );
    if (!prior.rowCount) {
      const available = await wallet(userId);
      if (
        !available.unlimited &&
        (kind === "PLAN"
          ? available.free_plan_used && available.plan_credits < 1
          : available.swap_credits < 1)
      )
        throw new AppError("Bạn cần nạp lượt cá nhân hóa để tiếp tục.", 402, {
          entitlements: available,
          kind,
        });
      // HTTP/AI runs before opening the short wallet/plan write transaction.
      prepared = await prepare();
    }
  }
  return transaction(async (db) => {
    const balance = await wallet(userId, db, true);
    const previous = await db.query(
      "SELECT kind,response FROM personalization_ledger WHERE user_id=$1 AND request_id=$2",
      [userId, requestId],
    );
    if (previous.rowCount) {
      const record = previous.rows[0];
      const expectedKind =
        kind === "SWAP" ? ["SWAP"] : ["PLAN", "FREE_PLAN", "FALLBACK"];
      if (!expectedKind.includes(record.kind))
        throw new AppError("Mã thao tác đã dùng cho một yêu cầu khác.", 409);
      return {
        ...record.response,
        entitlements: balance,
        reused: true,
      } as T & { entitlements: Wallet; reused: boolean };
    }
    const unlimited = Boolean(balance.unlimited);
    const free = !unlimited && kind === "PLAN" && !balance.free_plan_used;
    if (
      !unlimited &&
      !free &&
      (kind === "PLAN" ? balance.plan_credits : balance.swap_credits) < 1
    )
      throw new AppError(
        kind === "PLAN"
          ? "Bạn đã dùng lượt tạo tuần miễn phí. Nạp mã để tạo thực đơn mới."
          : "Bạn cần 1 lượt đổi món. Mua gói lượt hoặc dùng mã tặng từ đơn meal kit.",
        402,
        { entitlements: balance, kind },
      );
    const result = await operation(db, prepared);
    const providerFailed =
      kind === "PLAN" &&
      !!process.env.AI_API_KEY &&
      !!process.env.AI_MODEL &&
      /không phản hồi hợp lệ|AI không hợp lệ/.test(result.data?.aiStatus || "");
    const ledgerKind = providerFailed ? "FALLBACK" : free ? "FREE_PLAN" : kind;
    const planDelta =
      !unlimited && !free && kind === "PLAN" && !providerFailed ? -1 : 0;
    const swapDelta = !unlimited && kind === "SWAP" ? -1 : 0;
    if (!providerFailed && !unlimited)
      await db.query(
        "UPDATE personalization_wallets SET free_plan_used=free_plan_used OR $1,plan_credits=plan_credits+$2,swap_credits=swap_credits+$3 WHERE user_id=$4",
        [free, planDelta, swapDelta, userId],
      );
    const usageMessage = providerFailed
      ? "AI gián đoạn: đã lưu gợi ý theo tiêu chí, không trừ lượt."
      : unlimited
        ? kind === "PLAN"
          ? "Đã tạo thực đơn tuần (tài khoản demo không giới hạn lượt)."
          : "Đã đổi món (tài khoản demo không giới hạn lượt)."
        : free
          ? "Đã dùng lượt tạo thực đơn đầu tiên miễn phí."
          : kind === "PLAN"
            ? "Đã dùng 1 lượt tạo thực đơn tuần."
            : "Đã dùng 1 lượt đổi món.";
    const response = { ...result, usageMessage };
    await db.query(
      "INSERT INTO personalization_ledger(id,user_id,request_id,kind,plan_delta,swap_delta,description,response) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        randomUUID(),
        userId,
        requestId,
        ledgerKind,
        planDelta,
        swapDelta,
        usageMessage,
        response,
      ],
    );
    return { ...response, entitlements: await wallet(userId, db) };
  });
}
