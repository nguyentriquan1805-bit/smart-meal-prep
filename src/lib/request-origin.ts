import { AppError } from "./errors";

export function assertRequestOrigin(
  request: Pick<Request, "headers" | "url">,
  configuredOrigin = process.env.APP_ORIGIN,
) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  const url = new URL(request.url);
  const expected =
    configuredOrigin ||
    `${url.protocol}//${request.headers.get("host") || url.host}`;
  if (origin !== expected)
    throw new AppError("Nguồn gửi yêu cầu không hợp lệ.", 403);
}
