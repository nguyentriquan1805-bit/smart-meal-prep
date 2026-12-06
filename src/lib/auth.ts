import { cookies } from "next/headers";
import { randomBytes, createHash } from "node:crypto";
import { isCloudflareWorkers, pool } from "./db";
import { AppError } from "./errors";
import type { Session } from "./types";
export const tokenHash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export async function session(): Promise<Session | null> {
  const token = (await cookies()).get("meal_session")?.value;
  if (!token) return null;
  const hash = tokenHash(token);
  const r = await pool.query(
    "SELECT u.id,u.name,u.email,u.role,u.phone,u.preferred_lunch_window,u.preferred_evening_window FROM sessions s LEFT JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now()",
    [hash],
  );
  if (!r.rowCount) return null;
  return { hash, user: r.rows[0].id ? r.rows[0] : null };
}
export async function createSession(
  userId: string | null = null,
): Promise<Session> {
  const token = randomBytes(32).toString("hex");
  const hash = tokenHash(token);
  await pool.query(
    "INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+$3::interval)",
    [hash, userId, userId ? "7 days" : "2 hours"],
  );
  (await cookies()).set("meal_session", token, {
    httpOnly: true,
    secure:
      process.env.SESSION_SECURE === "true" ||
      (process.env.SESSION_SECURE !== "false" &&
        (isCloudflareWorkers() ||
          Boolean(process.env.URL?.startsWith("https://")) ||
          Boolean(process.env.DEPLOY_PRIME_URL?.startsWith("https://")))),
    sameSite: "lax",
    path: "/",
    maxAge: userId ? 604800 : 7200,
  });
  const user = userId
    ? (
        await pool.query(
          "SELECT id,name,email,role,phone,preferred_lunch_window,preferred_evening_window FROM users WHERE id=$1",
          [userId],
        )
      ).rows[0]
    : null;
  return { hash, user };
}
export async function requireSession() {
  return (await session()) || (await createSession());
}
export async function requireUser(role?: string) {
  const s = await session();
  if (!s?.user) throw new AppError("Vui lòng đăng nhập để tiếp tục.", 401);
  if (role && s.user.role !== role)
    throw new AppError(
      role === "KITCHEN"
        ? "Bạn không có quyền truy cập khu bếp."
        : "Vui lòng dùng tài khoản khách cho chức năng này.",
      403,
    );
  return s as Session & { user: NonNullable<Session["user"]> };
}
export async function rateLimit(key: string, max = 15) {
  const r = await pool.query(
    "INSERT INTO rate_limits(bucket,count,expires_at) VALUES($1,1,now()+interval '1 minute') ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN rate_limits.expires_at<now() THEN 1 ELSE rate_limits.count+1 END,expires_at=CASE WHEN rate_limits.expires_at<now() THEN now()+interval '1 minute' ELSE rate_limits.expires_at END RETURNING count",
    [key],
  );
  if (r.rows[0].count > max)
    throw new AppError(
      "Bạn thao tác quá nhanh. Vui lòng thử lại sau một phút.",
      429,
    );
}
