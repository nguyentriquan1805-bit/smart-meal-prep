import { test, expect } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { Pool } from "pg";
import { sealSourcePreview } from "../../src/lib/source-preview";
import { importSourceRecipe } from "../../src/lib/source-import";
import type { SourceRecipe } from "../../src/lib/recipe-source";
const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep",
  max: 1,
});
import { weekStart, today, addDays } from "../../src/lib/domain";
const sourceId = randomBytes(16).toString("hex"),
  hash = randomBytes(32).toString("hex");
const fixtureName = "Công thức QA tổng hợp";
const week = weekStart(addDays(today(), 7));
test.beforeAll(async () => {
  await pool.query(
    "UPDATE ingredients SET weight_basis='RAW' WHERE id IN ('rice','carrot')",
  );
});
test.afterAll(async () => {
  await pool.query("DELETE FROM recipe_revisions WHERE recipe_id=$1", [
    "web-" + sourceId,
  ]);
  await pool.query("DELETE FROM recipes WHERE id=$1", ["web-" + sourceId]);
  await pool.end();
});
test("Nguồn: phân quyền, đủ mapping, chia định lượng, chống nhập lặp và giữ xuất xứ khi bếp sửa", async ({
  page,
  browser,
}) => {
  const guest = await browser.newContext();
  expect(
    (
      await guest.request.post("/api/kitchen/source-library", { data: {} })
    ).status(),
  ).toBe(401);
  await guest.close();
  expect(
    (
      await page.request.post("/api/auth/login", {
        data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post("/api/kitchen/source-preview", {
        data: { url: "http://127.0.0.1:54329/" },
      })
    ).status(),
  ).toBe(422);
  const ingredients = (
    await pool.query(
      "SELECT * FROM ingredients WHERE id=ANY($1::text[]) ORDER BY id",
      [["rice", "carrot"]],
    )
  ).rows;
  const steps = [
    "Sơ chế nguyên liệu kiểm thử.",
    "Nấu chín nguyên liệu kiểm thử.",
    "Chia phần kiểm thử đã nấu chín.",
  ];
  const source: SourceRecipe = {
    id: sourceId,
    hash,
    url: `https://monngonmoingay.com/qa-${sourceId}/`,
    provider: "Món Ngon Mỗi Ngày · Ajinomoto Việt Nam",
    name: fixtureName,
    servings: 4,
    minutes: 25,
    fetchedAt: new Date().toISOString(),
    instructionsComplete: true,
    steps,
    ingredients: ingredients.map((i) => ({
      text: `${i.name} 300g`,
      name: i.name,
      amount: 300,
      unit: "g",
    })),
  };
  const session = {
    hash: "qa",
    user: {
      id: "demo-kitchen",
      name: "Bếp QA",
      email: "bep@mealprep.vn",
      role: "KITCHEN" as const,
    },
  };
  const previewToken = sealSourcePreview(source, "demo-kitchen");
  const body = {
    previewToken,
    servings: 4,
    day: week,
    price: 70000,
    minutes: 25,
    tools: ["Nồi kiểm thử"],
    steps,
    confirmed: true,
    mappings: ingredients.map((i) => ({
      ingredientId: i.id,
      batchQuantity: 300,
    })),
  };
  expect(
    (
      await page.request.post("/api/kitchen/source-import", {
        data: { ...body, mappings: body.mappings.slice(1) },
      })
    ).status(),
  ).toBe(422);
  expect(
    (
      await page.request.post("/api/kitchen/source-import", {
        data: { ...body, previewToken: "a".repeat(64) },
      })
    ).status(),
  ).toBe(409);
  // Signed fixture preview and service share this test process; browser API
  // separately rejects forged tokens. No source cache/table or HTTP fixture.
  const recipe = (
    await importSourceRecipe(body, session.user.id, ingredients, pool)
  ).recipe!;
  expect(recipe.status).toBe("DRAFT");
  expect(recipe.reviewed_at).toBeNull();
  expect(
    recipe.data.parts.every((p: { quantity: number }) => p.quantity === 75),
  ).toBe(true);
  expect(recipe.data.source?.servings).toBe(4);
  expect(recipe.data.source?.url).toBe(source.url);
  await importSourceRecipe(
    { ...body, price: 99000 },
    session.user.id,
    ingredients,
    pool,
  );
  expect(
    Number(
      (
        await pool.query(
          "SELECT data->>'price' AS price FROM recipes WHERE id=$1",
          [recipe.id],
        )
      ).rows[0].price,
    ),
  ).toBe(70000);
  expect(
    (
      await page.request.post("/api/kitchen/recipes", {
        data: {
          ...recipe,
          status: "APPROVED",
          review: { quantities: true, instructions: true },
          data: { ...recipe.data, source: { url: "https://evil.test/" } },
        },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await pool.query(
        "SELECT data->'source' AS source FROM recipes WHERE id=$1",
        [recipe.id],
      )
    ).rows[0].source.url,
  ).toBe(source.url);
  await pool.query("DELETE FROM recipe_revisions WHERE recipe_id=$1", [
    recipe.id,
  ]);
  await pool.query("DELETE FROM recipes WHERE id=$1", [recipe.id]);
});
test("Nguồn: kéo HTTP trực tiếp, xem tạm và khớp nguyên liệu trên desktop/mobile", async ({
  page,
}) => {
  await page.request.post("/api/auth/login", {
    data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
  });
  await page.goto("/kitchen/recipes");
  await page
    .getByRole("button", { name: "Công thức từ nguồn", exact: true })
    .click();
  await page.getByText("Nhập từ link món cụ thể", { exact: true }).click();
  await page
    .getByLabel("Link món trên Món Ngon Mỗi Ngày")
    .fill("https://monngonmoingay.com/qa-source-large/");
  await page
    .getByRole("button", { name: "Đọc công thức từ link", exact: true })
    .click();
  const card = page.locator(".source-library article").filter({
    has: page.getByRole("heading", {
      name: "Lẩu Gà · fixture QA",
      exact: true,
    }),
  });
  await expect(card).toBeVisible();
  await mkdir("qa/recipe-source", { recursive: true });
  await page.screenshot({
    path: "qa/recipe-source/library-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await page.screenshot({
    path: "qa/recipe-source/library-360.png",
    fullPage: true,
  });
  await card
    .getByRole("button", { name: "Khớp nguyên liệu & định lượng" })
    .click();
  await expect(
    page.getByLabel("Số người của toàn bộ công thức gốc"),
  ).toHaveValue("4");
  await expect(page.locator(".source-ingredient")).toHaveCount(18);
  await expect(
    page.getByRole("button", { name: "Nhập công thức nháp & mở duyệt" }),
  ).toBeDisabled();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
    await page.screenshot({
      path: `qa/recipe-source/review-${width}.png`,
      fullPage: true,
    });
  }
  await page.reload();
  await page
    .getByRole("button", { name: "Công thức từ nguồn", exact: true })
    .click();
  await expect(page.locator(".source-library article")).toHaveCount(0);
});
