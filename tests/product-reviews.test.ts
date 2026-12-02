import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type { DB } from "../src/lib/db";
import type { Session } from "../src/lib/types";
import {
  saveProductReview,
  listProductReviews,
  deleteProductReview,
} from "../src/lib/product-reviews";

test("Customer reviews persist Unicode comments and real images separately for dishes/packages; pagination and ownership work", async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`CREATE TABLE users(id text PRIMARY KEY,name text);INSERT INTO users VALUES('customer','Khách hàng thử'),('other','Khách khác');
    CREATE TABLE recipes(id text PRIMARY KEY,status text,reviewed_at timestamptz);INSERT INTO recipes VALUES('M01','SELLING',now()),('draft','DRAFT',NULL);
    CREATE TABLE kitchen_weekly_packages(id text PRIMARY KEY,active boolean);INSERT INTO kitchen_weekly_packages VALUES('M01',true);`);
    await pg.exec(
      await readFile("db/migrations/025_product_reviews.sql", "utf8"),
    );
    const db = {
      query: async (sql: string, args: unknown[] = []) => {
        const result = await pg.query(sql, args);
        return { rows: result.rows, rowCount: result.rows.length };
      },
    } as unknown as DB;
    const customer: Session = {
      hash: "test",
      user: {
        id: "customer",
        name: "Khách hàng thử",
        email: "test@example.test",
        role: "CUSTOMER",
      },
    };
    const input = {
      type: "DISH",
      productId: "M01",
      rating: 4,
      comment: "Ngon, vừa ăn! <script>văn bản</script>",
    };
    const photo = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZaoAAAAASUVORK5CYII=",
      "base64",
    );
    await assert.rejects(
      () =>
        saveProductReview(db, { hash: "anonymous", user: null }, input, [
          photo,
        ]),
      /Đăng nhập/,
    );
    await assert.rejects(
      () =>
        saveProductReview(
          db,
          { ...customer, user: { ...customer.user!, role: "KITCHEN" } },
          input,
          [],
        ),
      /Đăng nhập/,
    );
    await assert.rejects(
      () =>
        saveProductReview(db, customer, input, [
          Buffer.from("<svg>not a raster image</svg>"),
        ]),
      /Chỉ nhận ảnh/,
    );
    await assert.rejects(
      () =>
        saveProductReview(db, customer, input, [photo, photo, photo, photo]),
      /tối đa 3/,
    );
    await assert.rejects(
      () =>
        saveProductReview(db, customer, { ...input, productId: "draft" }, []),
      /không còn hiển thị/,
    );
    await assert.rejects(() =>
      saveProductReview(db, customer, { ...input, rating: 8 }, []),
    );
    assert.equal(
      (await db.query("SELECT count(*)::integer count FROM product_reviews"))
        .rows[0].count,
      0,
    );
    const saved = await saveProductReview(db, customer, input, [photo]);
    const page = await listProductReviews(
      db,
      { type: "DISH", productId: "M01" },
      customer.user!.id,
    );
    assert.equal(page.count, 1);
    assert.equal(page.average, 4);
    assert.equal(page.reviews[0].own, true);
    assert.equal(page.reviews[0].comment, input.comment);
    assert.equal(page.reviews[0].images[0], saved.images[0]);
    assert.ok(!("user_id" in page.reviews[0]));
    assert.ok(!("email" in page.reviews[0]));
    const stored = (
      await db.query("SELECT content,content_type FROM review_images")
    ).rows[0];
    assert.equal(stored.content_type, "image/png");
    assert.deepEqual(Buffer.from(stored.content), photo);
    assert.equal(
      (await listProductReviews(db, { type: "PACKAGE", productId: "M01" }))
        .count,
      0,
    );
    await saveProductReview(
      db,
      customer,
      { ...input, type: "PACKAGE", rating: 5 },
      [],
    );
    assert.equal(
      (await listProductReviews(db, { type: "PACKAGE", productId: "M01" }))
        .count,
      1,
    );
    await assert.rejects(
      () =>
        deleteProductReview(
          db,
          { ...customer, user: { ...customer.user!, id: "other" } },
          saved.id,
        ),
      /Không tìm thấy/,
    );
    for (let index = 0; index < 21; index++)
      await saveProductReview(
        db,
        customer,
        { ...input, comment: `Nhận xét số ${index}` },
        [],
      );
    const first = await listProductReviews(db, {
      type: "DISH",
      productId: "M01",
    });
    const second = await listProductReviews(
      db,
      { type: "DISH", productId: "M01" },
      undefined,
      first.nextCursor!,
    );
    assert.equal(first.reviews.length, 20);
    assert.equal(second.reviews.length, 2);
    assert.equal(
      new Set([...first.reviews, ...second.reviews].map((review) => review.id))
        .size,
      22,
    );
    assert.ok(first.reviews.every((review) => !review.own));
    await deleteProductReview(db, customer, saved.id);
    assert.equal(
      (await db.query("SELECT count(*)::integer count FROM review_images"))
        .rows[0].count,
      0,
    );
  } finally {
    await pg.close();
  }
});
