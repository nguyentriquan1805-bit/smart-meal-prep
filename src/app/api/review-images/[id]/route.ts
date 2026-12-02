import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { z } from "zod";
export const runtime = "nodejs";
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success)
    return new NextResponse(null, { status: 404 });
  const result = await pool.query(
    "SELECT content,content_type FROM review_images WHERE id=$1",
    [id],
  );
  if (!result.rowCount) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(result.rows[0].content), {
    headers: {
      "Content-Type": result.rows[0].content_type,
      "Cache-Control": "public,max-age=300",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
