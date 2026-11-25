import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SourceRecipe } from "./recipe-source";
import { AppError } from "./errors";
const state = globalThis as unknown as { sourcePreviewKey?: Buffer };
const key = (state.sourcePreviewKey ??= randomBytes(32));
// Stateless, owner-bound previews live in the browser for 30 minutes only.
// Restarting the server expires them; no source library/cache is written.
export function sealSourcePreview(source: SourceRecipe, owner: string) {
  const value = Buffer.from(
    JSON.stringify({ source, owner, expires: Date.now() + 1800000 }),
  ).toString("base64url");
  return (
    value + "." + createHmac("sha256", key).update(value).digest("base64url")
  );
}
export function openSourcePreview(token: string, owner: string): SourceRecipe {
  try {
    const [value, signature, extra] = token.split(".");
    if (extra || !value || !signature || token.length > 60000)
      throw new Error();
    const actual = Buffer.from(signature, "base64url"),
      expected = createHmac("sha256", key).update(value).digest();
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw new Error();
    const payload = JSON.parse(Buffer.from(value, "base64url").toString());
    if (payload.owner !== owner || payload.expires < Date.now())
      throw new Error();
    return payload.source;
  } catch {
    throw new AppError(
      "Bản xem trước đã hết hạn hoặc không hợp lệ. Kéo lại công thức từ nguồn.",
      409,
    );
  }
}
