import { test, expect } from "@playwright/test";
import { pool } from "../../src/lib/db";
import { today, weekStart, dateLabel } from "../../src/lib/domain";
import { defaultKitchenConstraints } from "../../src/lib/weekly-menu";
import { mkdir } from "node:fs/promises";
import ExcelJS from "exceljs";
const cycleId = crypto.randomUUID(),
  fresh = "qa-fresh-" + cycleId.slice(0, 8),
  pantry = "qa-pantry-" + cycleId.slice(0, 8),
  receiptId = crypto.randomUUID();
const day = today();
let originalDay:
  | { day: string; confirmed_by: string | null; confirmed_at: string }
  | undefined;
let originalPublications: {
  cycle_id: string;
  day: string;
  published_by: string;
  published_at: string;
}[] = [];
let originalKits: { id: string; active: boolean }[] = [];
let originalCycles: { id: string; status: string }[] = [];
const recipes = Array.from({ length: 6 }, (_, index) => ({
  id: cycleId + "-slot-" + index,
  name: "Món kiểm thử " + (index + 1),
  status: "DRAFT",
  data: {
    menuOrigin: "CHEF",
    menuSlot: {
      cycleId,
      day,
      meal: index < 3 ? "LUNCH" : "DINNER",
      option: (index % 3) + 1,
    },
    description: "Dữ liệu tổng hợp chỉ phục vụ kiểm thử, tự dọn sau lượt chạy.",
    image: "/images/kit-open.png",
    minutes: 20,
    price: 30000,
    tools: ["Nồi"],
    parts: [
      {
        ingredientId: fresh,
        quantity: 100,
        min: 100,
        max: 100,
        prep: "Rửa sạch",
      },
      { ingredientId: pantry, quantity: 5, min: 5, max: 5, prep: "Cân riêng" },
    ],
    steps: [
      "Kiểm tra đủ nguyên liệu và dụng cụ.",
      "Nấu chín nguyên liệu trong nồi.",
      "Chia phần, kiểm tra và dùng ngay.",
    ],
    tags: ["Kiểm thử tổng hợp"],
    openDays: [day],
  },
}));
test.beforeAll(async () => {
  originalDay = (
    await pool.query("SELECT * FROM inventory_days WHERE day=$1", [day])
  ).rows[0];
  originalPublications = (
    await pool.query("SELECT * FROM kitchen_menu_days WHERE day=$1", [day])
  ).rows;
  originalKits = (
    await pool.query(
      "SELECT id,active FROM meal_kits WHERE data->>'inventoryDay'=$1",
      [day],
    )
  ).rows;
  originalCycles = (
    await pool.query("SELECT id,status FROM kitchen_menu_cycles")
  ).rows;
  for (const [id, name, mode] of [
    [fresh, "Rau kiểm thử tổng hợp", "DAILY"],
    [pantry, "Gia vị kiểm thử tổng hợp", "PANTRY"],
  ]) {
    await pool.query(
      "INSERT INTO ingredients(id,name,unit,kcal_100,source,step,inventory_mode,dietary_class) VALUES($1,$2,'g',100,'Fixture kiểm thử, không dùng nấu thực',5,$3,'PLANT')",
      [id, name, mode],
    );
    await pool.query(
      "INSERT INTO inventory_stock(day,ingredient_id,planned) VALUES($1,$2,500)",
      [day, id],
    );
  }
  const entries = recipes.map((r, i) => ({
    day,
    meal: i < 3 ? "LUNCH" : "DINNER",
    recipeId: r.id,
    portions: 1,
    option: (i % 3) + 1,
  }));
  await pool.query(
    "INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES($1,$2,$3,'demo-kitchen')",
    [
      cycleId,
      weekStart(day),
      {
        version: 2,
        entries,
        aiStatus: "Kiểm thử tổng hợp không gọi AI",
        optionsPerMeal: 3,
        constraints: defaultKitchenConstraints,
      },
    ],
  );
  for (const r of recipes)
    await pool.query(
      "INSERT INTO recipes(id,name,status,data) VALUES($1,$2,'DRAFT',$3)",
      [r.id, r.name, r.data],
    );
});
test.afterAll(async () => {
  await pool.query("DELETE FROM kitchen_menu_days WHERE cycle_id=$1", [
    cycleId,
  ]);
  await pool.query("DELETE FROM meal_kits WHERE id=$1", [cycleId + "-" + day]);
  await pool.query("DELETE FROM recipes WHERE id=ANY($1::text[])", [
    recipes.map((r) => r.id),
  ]);
  await pool.query("DELETE FROM kitchen_menu_cycles WHERE id=$1", [cycleId]);
  await pool.query(
    "DELETE FROM inventory_events WHERE id=$1 OR payload->'rows' @> jsonb_build_array(jsonb_build_object('ingredientId',$2::text))",
    [receiptId, fresh],
  );
  await pool.query(
    "DELETE FROM inventory_stock WHERE ingredient_id=ANY($1::text[])",
    [[fresh, pantry]],
  );
  await pool.query("DELETE FROM ingredients WHERE id=ANY($1::text[])", [
    [fresh, pantry],
  ]);
  if (originalDay)
    await pool.query(
      "UPDATE inventory_days SET confirmed_by=$2,confirmed_at=$3 WHERE day=$1",
      [day, originalDay.confirmed_by, originalDay.confirmed_at],
    );
  else await pool.query("DELETE FROM inventory_days WHERE day=$1", [day]);
  for (const p of originalPublications)
    await pool.query(
      "INSERT INTO kitchen_menu_days VALUES($1,$2,$3,$4) ON CONFLICT(cycle_id,day) DO UPDATE SET published_by=$3,published_at=$4",
      [p.cycle_id, p.day, p.published_by, p.published_at],
    );
  for (const k of originalKits)
    await pool.query("UPDATE meal_kits SET active=$2 WHERE id=$1", [
      k.id,
      k.active,
    ]);
  for (const c of originalCycles)
    await pool.query("UPDATE kitchen_menu_cycles SET status=$2 WHERE id=$1", [
      c.id,
      c.status,
    ]);
  await pool.end();
});
test("Duyệt người thật và thực nhập là hai cổng bắt buộc; lịch kho dùng được ở desktop và mobile", async ({
  page,
  request,
}) => {
  expect(
    (
      await request.post("/api/auth/login", {
        data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
      })
    ).status(),
  ).toBe(200);
  const publish = { id: cycleId, day, reviewConfirmed: true };
  const template = await request.get(
    "/api/kitchen/template?week=" + weekStart(day),
  );
  expect(template.status()).toBe(200);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(
    (await template.body()) as unknown as ExcelJS.Buffer,
  );
  expect(workbook.getWorksheet("Nhap kho")!.getRow(1).getCell(2).text).toBe(
    "Ngày nhập",
  );
  expect(
    workbook.getWorksheet("Huong dan")!.getRow(3).getCell(1).text,
  ).toContain("Không tạo tồn thực nhập");
  expect(
    (
      await request.post("/api/kitchen/menu-publish", { data: publish })
    ).status(),
  ).toBe(409);
  for (const r of recipes) {
    const response = await request.post("/api/kitchen/recipes", {
      data: {
        ...r,
        status: "APPROVED",
        review: { quantities: true, instructions: true },
      },
    });
    expect(response.status(), await response.text()).toBe(200);
  }
  expect(
    (
      await request.post("/api/kitchen/menu-publish", { data: publish })
    ).status(),
  ).toBe(409);
  const receive = {
    day,
    requestId: receiptId,
    rows: [
      { ingredientId: fresh, quantity: 500 },
      { ingredientId: pantry, quantity: 500 },
    ],
  };
  expect(
    (
      await request.post("/api/kitchen/inventory-receive", { data: receive })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.post("/api/kitchen/inventory-receive", { data: receive })
    ).status(),
  ).toBe(200);
  expect(
    (
      await request.post("/api/kitchen/menu-publish", { data: publish })
    ).status(),
  ).toBe(200);
  const state = await (
    await request.post("/api/kitchen/state", { data: {} })
  ).json();
  expect(
    state.inventory.find(
      (r: { ingredient_id: string }) => r.ingredient_id === fresh,
    ).received,
  ).toBe("500");
  const guest = await page.context().browser()!.newContext();
  const shop = await guest.newPage();
  await shop.goto("/meal-kits");
  await expect(
    shop.getByText("Thực đơn ngày " + day, { exact: true }),
  ).toBeVisible();
  await guest.close();
  await page.goto("/auth?next=%2Fkitchen%2Fingredients");
  await page.getByLabel("Email").fill("bep@mealprep.vn");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mealprep123!");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/kitchen/ingredients");
  await expect(
    page.getByRole("heading", { name: "Kho ngày", exact: false }),
  ).toBeVisible();
  const initialRevision = Number(state.inventoryRevision);
  await expect(
    page.locator(".inventory-calendar .inventory-day-action"),
  ).toHaveCount(7);
  await page
    .getByRole("button", {
      name: "Sửa thực nhập ngày " + dateLabel(day),
      exact: true,
    })
    .click();
  const freshRow = page
    .locator(".inventory-receipt-row")
    .filter({ has: page.locator(`select option[value="${fresh}"]:checked`) });
  await expect(freshRow.getByRole("spinbutton")).toHaveValue("500");
  await freshRow.getByRole("spinbutton").fill("250");
  await page
    .getByRole("button", { name: "Lưu điều chỉnh", exact: true })
    .click();
  await expect(
    page.getByText("Đã cập nhật nguyên liệu trong ngày.", { exact: false }),
  ).toBeVisible();
  const changed = await (
    await request.post("/api/kitchen/state", { data: {} })
  ).json();
  expect(
    changed.inventory.find(
      (r: { ingredient_id: string; day: string }) =>
        r.ingredient_id === fresh && r.day === day,
    ).received,
  ).toBe("250");
  expect(
    changed.inventory.find(
      (r: { ingredient_id: string; day: string }) =>
        r.ingredient_id === fresh && r.day === day,
    ).planned,
  ).toBe("500");
  expect(
    changed.weeklyStock.find(
      (r: { ingredient_id: string; day: string }) =>
        r.ingredient_id === fresh && r.day === day,
    ).expected,
  ).toBe("250");
  expect(
    changed.menus.find((c: { id: string }) => c.id === cycleId).published_days,
  ).not.toContain(day);
  expect(
    (
      await request.post("/api/kitchen/inventory-reconcile", {
        data: {
          day,
          requestId: crypto.randomUUID(),
          revision: initialRevision,
          rows: [{ ingredientId: fresh, quantity: 900 }],
        },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.post("/api/kitchen/menu-publish", { data: publish })
    ).status(),
  ).toBe(200);
  await page.reload();
  await mkdir("qa/daily-inventory", { recursive: true });
  await page.screenshot({
    path: "qa/daily-inventory/inventory-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({
    path: "qa/daily-inventory/inventory-360.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("button", {
      name: "Sửa thực nhập ngày " + dateLabel(day),
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("heading", { name: "Thêm/bớt nguyên liệu đã nhập" }),
  ).toBeVisible();
  await page.screenshot({
    path: "qa/daily-inventory/receipt-360.png",
  });
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  await page.getByRole("button", { name: "Xóa nguyên liệu…" }).click();
  await page
    .getByLabel("Dữ liệu cần xóa", { exact: true })
    .selectOption("CATALOG");
  await expect(page.getByLabel("Phạm vi")).toHaveValue("ALL");
  await page.getByRole("button", { name: "Xem dữ liệu bị ảnh hưởng" }).click();
  await expect(
    page.getByRole("button", { name: "Xác nhận xóa", exact: true }),
  ).toBeDisabled();
  await page.screenshot({
    path: "qa/daily-inventory/clear-360.png",
  });
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  await page.goto("/kitchen/recipes");
  await page
    .getByRole("heading", { name: "Duyệt công thức, mở bán theo thực nhập" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "qa/daily-inventory/publication-360.png" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page
    .getByRole("heading", { name: "Duyệt công thức, mở bán theo thực nhập" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "qa/daily-inventory/publication-1440.png" });
});
