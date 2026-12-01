import { NextRequest, NextResponse } from "next/server";
import { rateLimit, requireUser } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { pool } from "@/lib/db";
import { requireKitchenPermission } from "@/lib/kitchen-permissions";
import {
  MAX_PACKAGE_IMAGE_BYTES,
  storePackageImage,
} from "@/lib/package-images";

export const runtime = "nodejs";
export async function POST(req: NextRequest) {
  try {
    const staff = await requireUser("KITCHEN");
    await requireKitchenPermission(pool, staff, "MENU");
    const origin = req.headers.get("origin");
    if (
      origin &&
      origin !== (process.env.APP_ORIGIN || new URL(req.url).origin)
    )
      throw new AppError("Nguồn gửi yêu cầu không hợp lệ.", 403);
    if (!req.headers.get("content-type")?.includes("multipart/form-data"))
      throw new AppError("Chọn file ảnh để tải lên.", 415);
    await rateLimit(`package-image:${staff.user.id}`, 30);
    // Cap the stream as well as Content-Length; multipart headers have a small allowance.
    const limit = MAX_PACKAGE_IMAGE_BYTES + 16384;
    if (Number(req.headers.get("content-length")) > limit)
      throw new AppError("Ảnh quá lớn.", 413);
    const reader = req.body?.getReader();
    if (!reader) throw new AppError("Chọn file ảnh để tải lên.");
    const chunks: Buffer[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new AppError("Ảnh quá lớn.", 413);
      }
      chunks.push(Buffer.from(value));
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "content-type": req.headers.get("content-type")! },
    }).formData();
    const file = form.get("file");
    if (!(file instanceof File))
      throw new AppError("Chọn file ảnh để tải lên.");
    const result = await storePackageImage(
      new Uint8Array(await file.arrayBuffer()),
      file.name,
      staff,
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof AppError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    console.error(
      "[package-images] Upload failed",
      error instanceof Error ? error.message : "unknown",
    );
    return NextResponse.json(
      { error: "Chưa tải được ảnh. Giữ ảnh gốc và thử lại." },
      { status: 500 },
    );
  }
}
