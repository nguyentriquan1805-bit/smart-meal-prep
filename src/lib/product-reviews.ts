import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { DB } from "./db";
import type { Session } from "./types";
import { AppError } from "./errors";
import { packageImageType } from "./package-images";

export const reviewTargetSchema = z.object({
  type: z.enum(["DISH", "PACKAGE"]),
  productId: z.string().min(1).max(200),
});
export const reviewInputSchema = reviewTargetSchema.extend({
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().min(2, "Viết nhận xét ít nhất 2 ký tự.").max(2000),
});
export type ReviewTarget = z.infer<typeof reviewTargetSchema>;
export type ProductReview = {
  id: string;
  author: string;
  rating: number;
  comment: string;
  createdAt: string;
  images: string[];
  own: boolean;
};
export type ReviewPage = {
  reviews: ProductReview[];
  count: number;
  average: number;
  nextCursor: string | null;
};

async function assertProduct(db: DB, target: ReviewTarget) {
  const result =
    target.type === "DISH"
      ? await db.query(
          "SELECT 1 FROM recipes WHERE id=$1 AND status IN ('APPROVED','SELLING') AND reviewed_at IS NOT NULL",
          [target.productId],
        )
      : await db.query(
          "SELECT 1 FROM kitchen_weekly_packages WHERE id=$1 AND active=true",
          [target.productId],
        );
  if (!result.rowCount)
    throw new AppError("Món ăn hoặc gói ăn không còn hiển thị.", 404);
}
export async function listProductReviews(
  db: DB,
  target: ReviewTarget,
  userId?: string,
  cursor?: string,
): Promise<ReviewPage> {
  await assertProduct(db, target);
  const [stats, rows] = await Promise.all([
    db.query(
      "SELECT count(*)::integer count,COALESCE(avg(rating),0)::float average FROM product_reviews WHERE product_type=$1 AND product_id=$2",
      [target.type, target.productId],
    ),
    db.query(
      `SELECT r.id,u.name author,r.rating,r.comment,r.created_at AS "createdAt",r.user_id=$3 AS own,
      COALESCE((SELECT jsonb_agg('/api/review-images/' || i.id ORDER BY position) FROM review_images i WHERE i.review_id=r.id),'[]') images
      FROM product_reviews r JOIN users u ON u.id=r.user_id
      WHERE product_type=$1 AND product_id=$2
      AND ($4::uuid IS NULL OR (r.created_at,r.id)<(SELECT created_at,id FROM product_reviews WHERE id=$4::uuid AND product_type=$1 AND product_id=$2))
      ORDER BY r.created_at DESC,r.id DESC LIMIT 21`,
      [target.type, target.productId, userId ?? null, cursor ?? null],
    ),
  ]);
  const reviews = rows.rows.slice(0, 20) as ProductReview[];
  return {
    reviews,
    count: Number(stats.rows[0].count),
    average: Number(stats.rows[0].average),
    nextCursor: rows.rows.length > 20 ? reviews.at(-1)!.id : null,
  };
}
export async function saveProductReview(
  db: DB,
  staff: Session,
  input: unknown,
  photos: Uint8Array[],
) {
  if (staff.user?.role !== "CUSTOMER")
    throw new AppError("Đăng nhập tài khoản khách để gửi đánh giá.", 401);
  const value = reviewInputSchema.parse(input);
  if (photos.length > 3)
    throw new AppError("Mỗi đánh giá có tối đa 3 ảnh.", 422);
  const types = photos.map(packageImageType);
  await assertProduct(db, value);
  const id = randomUUID();
  await db.query(
    "INSERT INTO product_reviews(id,product_type,product_id,user_id,rating,comment) VALUES($1,$2,$3,$4,$5,$6)",
    [
      id,
      value.type,
      value.productId,
      staff.user.id,
      value.rating,
      value.comment,
    ],
  );
  const images: string[] = [];
  for (let position = 0; position < photos.length; position++) {
    const imageId = randomUUID();
    await db.query(
      "INSERT INTO review_images(id,review_id,position,content_type,content) VALUES($1,$2,$3,$4,$5)",
      [imageId, id, position, types[position], Buffer.from(photos[position])],
    );
    images.push(`/api/review-images/${imageId}`);
  }
  return { id, images };
}
export async function deleteProductReview(db: DB, staff: Session, id: string) {
  if (!staff.user)
    throw new AppError("Đăng nhập để xóa đánh giá của bạn.", 401);
  const result = await db.query(
    "DELETE FROM product_reviews WHERE id=$1 AND user_id=$2 RETURNING id",
    [z.uuid().parse(id), staff.user.id],
  );
  if (!result.rowCount)
    throw new AppError("Không tìm thấy đánh giá của bạn.", 404);
  return { ok: true };
}
