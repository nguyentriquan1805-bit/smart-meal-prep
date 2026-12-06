import { AppError } from "./errors";

function normalizeOrigin(value?: string | null): string | null {
  if (!value) return null;
  try {
    return new URL(value.trim()).origin;
  } catch {
    return value.trim().replace(/\/+$/, "") || null;
  }
}

export function assertRequestOrigin(
  request: Pick<Request, "headers" | "url">,
  configuredOrigin = process.env.APP_ORIGIN,
) {
  const origin = request.headers.get("origin");
  if (!origin) return;

  const allowed = new Set<string>();
  const explicit = normalizeOrigin(configuredOrigin);
  const usingEnvOrigin = configuredOrigin === process.env.APP_ORIGIN;

  if (explicit) {
    allowed.add(explicit);
  } else {
    const url = new URL(request.url);
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const protocol =
      forwardedProto === "http" || forwardedProto === "https"
        ? `${forwardedProto}:`
        : url.protocol;
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const host = forwardedHost || request.headers.get("host") || url.host;
    allowed.add(`${protocol}//${host}`);
  }

  if (process.env.NETLIFY === "true" && usingEnvOrigin) {
    const candidates =
      !explicit || process.env.CONTEXT !== "production"
        ? [process.env.URL, process.env.DEPLOY_PRIME_URL, process.env.DEPLOY_URL]
        : [];
    for (const candidate of candidates) {
      const normalized = normalizeOrigin(candidate);
      if (normalized) allowed.add(normalized);
    }
  }

  if (!allowed.has(origin)) {
    throw new AppError("Nguồn gửi yêu cầu không hợp lệ.", 403);
  }
}
