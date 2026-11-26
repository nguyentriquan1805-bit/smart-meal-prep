import { test, expect, type APIRequestContext } from "@playwright/test";
import ExcelJS from "exceljs";
import { Pool } from "pg";
import { today, addDays, weekStart } from "../../src/lib/domain";
import { menuDraftLibrary } from "../../src/lib/kitchen-menu";
import { approvedCatalogFixture } from "./approved-catalog-fixture";
import { mkdir } from "node:fs/promises";
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
let restore: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  restore = await approvedCatalogFixture();
});
test.afterAll(async () => {
  await restore?.();
  await db.end();
});
async function login(r: APIRequestContext) {
  const res = await r.post("/api/auth/login", {
    data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
  });
  expect(res.status()).toBe(200);
}
async function ok(r: APIRequestContext, path: string, data: object = {}) {
  const res = await r.post("/api/" + path, { data });
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}
async function file(rows: ExcelJS.CellValue[][]) {
  const wb = new ExcelJS.Workbook(),
    sheet = wb.addWorksheet("Nhap kho");
  sheet.addRow(["Thực phẩm", "Ngày nhập", "Đơn vị", "Số lượng"]);
  rows.forEach((r) => sheet.addRow(r));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

test("Excel: quyền bếp, đổi đơn vị, xem trước chênh lệch, nhập nguyên khối và chống lặp", async ({
  request,
  browser,
}) => {
  const week = weekStart(addDays(today(), 35)),
    bytes = await file([
      ["rice", week, "kg", 1.25],
      ["Gạo tẻ", week, "g", 500],
      ["broccoli", addDays(week, 1), "g", 1000],
    ]);
  const upload = (
    r: APIRequestContext,
    mode: string,
    buffer = bytes,
    revision?: number,
  ) =>
    r.post("/api/kitchen/import", {
      multipart: {
        mode,
        weekStart: week,
        ...(revision !== undefined ? { revision: String(revision) } : {}),
        file: {
          name: "qa-plan.xlsx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          buffer,
        },
      },
    });
  const guest = await browser.newContext();
  expect((await upload(guest.request, "preview")).status()).toBe(401);
  await guest.close();
  await login(request);
  const before = (
    await db.query(
      "SELECT * FROM inventory_stock WHERE day BETWEEN $1 AND $2",
      [week, addDays(week, 6)],
    )
  ).rows;
  const preview = await (await upload(request, "preview")).json();
  expect(preview.errors).toHaveLength(0);
  expect(
    preview.changes.find(
      (r: { ingredientId: string }) => r.ingredientId === "rice",
    ).after,
  ).toBe(1750);
  expect(
    (
      await db.query(
        "SELECT * FROM inventory_stock WHERE day BETWEEN $1 AND $2",
        [week, addDays(week, 6)],
      )
    ).rows,
  ).toEqual(before);
  const bad = await file([
    ["rice", week, "kg", 2],
    ["Khong co trong danh muc", week, "g", 100],
  ]);
  const invalid = await (await upload(request, "preview", bad)).json();
  expect(invalid.errors).toHaveLength(1);
  expect(
    (await upload(request, "commit", bad, invalid.revision)).status(),
  ).toBe(422);
  const saved = await upload(request, "commit", bytes, preview.revision);
  expect(saved.status()).toBe(200);
  const row = (
    await db.query(
      "SELECT * FROM inventory_stock WHERE day=$1 AND ingredient_id='rice'",
      [week],
    )
  ).rows[0];
  expect(Number(row.planned)).toBe(1750);
  expect(Number(row.received)).toBe(
    Number(
      before.find((r) => r.day === week && r.ingredient_id === "rice")
        ?.received ?? 0,
    ),
  );
  expect(
    (await (await upload(request, "commit", bytes, preview.revision)).json())
      .alreadyImported,
  ).toBe(true);
  expect(
    Number(
      (
        await db.query(
          "SELECT planned FROM inventory_stock WHERE day=$1 AND ingredient_id='broccoli'",
          [addDays(week, 1)],
        )
      ).rows[0].planned,
    ),
  ).toBe(1000);
});

test("Menu: một tuần 14 bữa × 3, dùng lại công thức, duyệt và tạo lại đúng một bữa", async ({
  request,
}) => {
  await login(request);
  const week = weekStart(addDays(today(), 14));
  const ingredients = (
    await db.query("SELECT * FROM ingredients WHERE archived_at IS NULL")
  ).rows;
  await db.query(
    "UPDATE ingredients SET weight_basis='RAW' WHERE id=ANY($1::text[])",
    [ingredients.map((i) => i.id)],
  );
  for (let i = 0; i < 7; i++)
    await db.query(
      "INSERT INTO inventory_stock(day,ingredient_id,planned) SELECT $1,id,100000 FROM ingredients WHERE archived_at IS NULL ON CONFLICT(day,ingredient_id) DO UPDATE SET planned=100000",
      [addDays(week, i)],
    );
  const chef = menuDraftLibrary(ingredients, week)[0],
    chefId = "qa-chef-" + crypto.randomUUID();
  await db.query(
    "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,'APPROVED',$3,'demo-kitchen',now())",
    [chefId, "Món bếp QA " + chef.name, { ...chef.data, menuOrigin: "CHEF" }],
  );
  const rejected = await ok(request, "kitchen/menu-generate", {
    requestId: crypto.randomUUID(),
    startDay: week,
    portions: 20,
    constraints: { maxPrice: 10000 },
  });
  expect(rejected.needsReview).toBe(true);
  expect(rejected.cycle).toBeUndefined();
  const requestId = crypto.randomUUID(),
    generated = await ok(request, "kitchen/menu-generate", {
      requestId,
      startDay: week,
      portions: 20,
      chefSelections: [{ day: week, meal: "LUNCH", recipeId: chefId }],
    });
  const cycle = generated.cycle;
  expect(cycle.data.entries).toHaveLength(42);
  expect(
    new Set(cycle.data.entries.map((e: { day: string }) => e.day)).size,
  ).toBe(7);
  expect(cycle.data.entries[0].recipeId).toBe(chefId);
  const ids = [
    ...new Set(cycle.data.entries.map((e: { recipeId: string }) => e.recipeId)),
  ] as string[];
  expect(ids.length).toBeLessThan(42);
  expect(ids.length).toBeGreaterThanOrEqual(3);
  for (let slot = 0; slot < 14; slot++)
    expect(
      new Set(
        cycle.data.entries
          .slice(slot * 3, slot * 3 + 3)
          .map((e: { recipeId: string }) => e.recipeId),
      ).size,
    ).toBe(3);
  expect(
    (
      await ok(request, "kitchen/menu-generate", {
        requestId,
        startDay: week,
        portions: 20,
      })
    ).cycle.id,
  ).toBe(requestId);
  for (const id of ids) {
    const r = (await db.query("SELECT * FROM recipes WHERE id=$1", [id]))
      .rows[0];
    if (r.status === "DRAFT")
      await ok(request, "kitchen/recipes", {
        ...r,
        status: "APPROVED",
        review: { quantities: true, instructions: true },
      });
  }
  let state = await ok(request, "kitchen/state"),
    meal = state.menuMeals.find(
      (m: { cycle_id: string; day: string; meal: string }) =>
        m.cycle_id === requestId && m.day === week && m.meal === "LUNCH",
    );
  await ok(request, "kitchen/menu-meal", {
    id: requestId,
    day: week,
    meal: "LUNCH",
    action: "APPROVE",
    version: meal.version,
    requestId: crypto.randomUUID(),
    confirmed: true,
  });
  state = await ok(request, "kitchen/state");
  meal = state.menuMeals.find(
    (m: { cycle_id: string; day: string; meal: string }) =>
      m.cycle_id === requestId && m.day === week && m.meal === "LUNCH",
  );
  expect(
    state.menuMeals.find(
      (m: { cycle_id: string; day: string; meal: string }) =>
        m.cycle_id === requestId && m.day === week && m.meal === "DINNER",
    ).content_status,
  ).toBe("DRAFT");
  expect(
    (
      await request.post("/api/kitchen/menu-meal", {
        data: {
          id: requestId,
          day: week,
          meal: "LUNCH",
          action: "OPEN",
          version: meal.version,
          requestId: crypto.randomUUID(),
          confirmed: true,
        },
      })
    ).status(),
  ).toBe(409);
  const others = cycle.data.entries.filter(
    (e: { day: string; meal: string }) => e.day !== week || e.meal !== "LUNCH",
  );
  await ok(request, "kitchen/menu-regenerate", {
    id: requestId,
    day: week,
    meal: "LUNCH",
    version: meal.version,
    requestId: crypto.randomUUID(),
  });
  const updated = (
    await db.query("SELECT data FROM kitchen_menu_cycles WHERE id=$1", [
      requestId,
    ])
  ).rows[0].data;
  expect(
    updated.entries.filter(
      (e: { day: string; meal: string }) =>
        e.day !== week || e.meal !== "LUNCH",
    ),
  ).toEqual(others);
});

test("Bếp: mẫu tải được, lịch kho, danh mục sửa và gói hiển thị trên desktop/mobile", async ({
  page,
}) => {
  await login(page.request);
  const response = await page.request.get(
    "/api/kitchen/template?week=" + weekStart(today()),
  );
  expect(response.status()).toBe(200);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await response.body()) as unknown as ExcelJS.Buffer);
  expect(wb.getWorksheet("Nhap kho")!.getRow(1).getCell(2).text).toBe(
    "Ngày nhập",
  );
  await mkdir("qa/operations/kitchen", { recursive: true });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/kitchen/ingredients");
    await expect(
      page.locator(".inventory-calendar .inventory-day"),
    ).toHaveCount(7);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: `qa/operations/kitchen/inventory-${width}.png`,
      fullPage: true,
    });
    await page
      .getByRole("button", {
        name: "Danh mục / hoàn thiện dữ liệu",
        exact: true,
      })
      .click();
    await expect(
      page.getByRole("heading", { name: "Danh mục nguyên liệu" }),
    ).toBeVisible();
    await page
      .locator(".recipe-library-card")
      .first()
      .getByRole("button")
      .click();
    await expect(page.getByLabel("Lý do thay đổi")).toBeVisible();
    await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  }
});
