import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pool, transaction } from "@/lib/db";
import { requireUser, session, rateLimit } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { assertRequestOrigin } from "@/lib/request-origin";
import {
  reviewTargetSchema,
  listProductReviews,
  saveProductReview,
  deleteProductReview,
} from "@/lib/product-reviews";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function failure(error: unknown) {
  if (error instanceof AppError)
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  if (error instanceof z.ZodError)
    return NextResponse.json(
      { error: error.issues[0]?.message ?? "Kiểm tra lại đánh giá." },
      { status: 422 },
    );
  console.error(
    "[reviews]",
    error instanceof Error ? error.message : "unknown",
  );
  return NextResponse.json(
    { error: "Chưa lưu được đánh giá. Giữ lại nội dung và thử lại." },
    { status: 500 },
  );
}
export async function GET(req: NextRequest) {
  try {
    const target = reviewTargetSchema.parse(
      Object.fromEntries(req.nextUrl.searchParams),
    );
    const cursor = req.nextUrl.searchParams.get("cursor") ?? undefined;
    if (cursor) z.uuid().parse(cursor);
    const user = await session();
    return NextResponse.json(
      await listProductReviews(pool, target, user?.user?.id, cursor),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  try {
    assertRequestOrigin(req);
    const customer = await requireUser("CUSTOMER");
    await rateLimit(`reviews:${customer.user.id}`, 6);
    if (!req.headers.get("content-type")?.includes("multipart/form-data"))
      throw new AppError("Chọn ảnh và nhập đánh giá trong biểu mẫu.", 415);
    const limit = 6 * 1024 * 1024 + 16384;
    if (Number(req.headers.get("content-length")) > limit)
      throw new AppError("Ảnh quá lớn. Chọn tối đa 3 ảnh.", 413);
    const reader = req.body?.getReader();
    if (!reader) throw new AppError("Chưa nhận được đánh giá.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new AppError("Ảnh quá lớn. Chọn ảnh nhỏ hơn.", 413);
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": req.headers.get("content-type")! },
    }).formData();
    const files = form.getAll("photos");
    if (files.length > 3 || files.some((file) => !(file instanceof File)))
      throw new AppError("Chọn tối đa 3 ảnh hợp lệ.", 422);
    const photos = await Promise.all(
      (files as File[]).map(
        async (file) => new Uint8Array(await file.arrayBuffer()),
      ),
    );
    const result = await transaction((db) =>
      saveProductReview(
        db,
        customer,
        {
          type: form.get("type"),
          productId: form.get("productId"),
          rating: form.get("rating"),
          comment: form.get("comment"),
        },
        photos,
      ),
    );
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return failure(error);
  }
}
export async function DELETE(req: NextRequest) {
  try {
    assertRequestOrigin(req);
    const customer = await requireUser("CUSTOMER");
    return NextResponse.json(
      await deleteProductReview(
        pool,
        customer,
        req.nextUrl.searchParams.get("id") ?? "",
      ),
    );
  } catch (error) {
    return failure(error);
  }
}
