import { pool } from "@/lib/db";

export const runtime = "nodejs";
export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
  )
    return new Response(null, { status: 404 });
  const image = (
    await pool.query(
      "SELECT content_type,content FROM kitchen_package_images WHERE id=$1",
      [id],
    )
  ).rows[0];
  if (!image) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(image.content), {
    headers: {
      "Content-Type": image.content_type,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
