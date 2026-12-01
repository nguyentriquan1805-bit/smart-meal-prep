import { randomUUID } from "node:crypto";
import { pool, type DB } from "./db";
import { AppError } from "./errors";
import { requireKitchenPermission } from "./kitchen-permissions";
import type { Session } from "./types";

export const MAX_PACKAGE_IMAGE_BYTES = 2 * 1024 * 1024;

export async function publicPackageCovers(names: string[], db: DB = pool) {
  try {
    const { rows } = await db.query<{ name: string; url: string }>(
      `SELECT DISTINCT ON (lower(p.name)) lower(p.name) AS name, cover.url
       FROM kitchen_weekly_packages p
       CROSS JOIN LATERAL jsonb_array_elements_text(p.package_images)
         WITH ORDINALITY AS cover(url, position)
       JOIN kitchen_package_images image ON cover.url = '/api/package-images/' || image.id::text
       WHERE p.active AND lower(p.name) = ANY($1::text[])
       ORDER BY lower(p.name), p.week_start DESC, p.updated_at DESC, p.id, cover.position`,
      [names],
    );
    return Object.fromEntries(rows.map(({ name, url }) => [name, url]));
  } catch (error) {
    // Installations that predate package-image uploads can show the local dish art.
    if (
      error instanceof Error &&
      "code" in error &&
      ["42P01", "42703"].includes(String(error.code))
    )
      return {};
    throw error;
  }
}

export function packageImageType(bytes: Uint8Array) {
  const data = Buffer.from(bytes);
  if (data.length < 12 || data.length > MAX_PACKAGE_IMAGE_BYTES)
    throw new AppError("Ảnh sau xử lý phải nhỏ hơn 2 MB.", 413);
  if (
    data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return "image/png";
  if (data[0] === 255 && data[1] === 216 && data[2] === 255)
    return "image/jpeg";
  if (
    data.toString("ascii", 0, 4) === "RIFF" &&
    data.toString("ascii", 8, 12) === "WEBP"
  )
    return "image/webp";
  throw new AppError("Chỉ nhận ảnh JPG, PNG hoặc WebP hợp lệ.", 415);
}
export async function storePackageImage(
  bytes: Uint8Array,
  name: string,
  staff: Session,
  db: DB = pool,
) {
  await requireKitchenPermission(db, staff, "MENU");
  const type = packageImageType(bytes);
  const id = randomUUID();
  await db.query(
    "INSERT INTO kitchen_package_images(id,content_type,content,file_name,uploaded_by) VALUES($1,$2,$3,$4,$5)",
    [
      id,
      type,
      Buffer.from(bytes),
      name.replace(/[\x00-\x1f]/g, "").slice(0, 180),
      staff.user!.id,
    ],
  );
  return { url: `/api/package-images/${id}` };
}
