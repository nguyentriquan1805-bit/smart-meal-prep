import { test, expect } from "@playwright/test";
import { Pool } from "pg";
const pool = new Pool({
  connectionString:
    process.env.DATABASE_URL ||
    "postgresql://mealprep:mealprep_local@127.0.0.1:54329/mealprep",
  max: 1,
});
import { today, addDays, weekStart, dateLabel } from "../../src/lib/domain";
import { mkdir } from "node:fs/promises";
const token = crypto.randomUUID().slice(0, 8);
const fresh = "qa-proposal-fresh-" + token,
  pantry = "qa-proposal-pantry-" + token,
  extra = "qa-proposal-extra-" + token;
let receiptDay = "";
const futureDay = addDays(today(), 1);
let originalShifts: string[] = [];
test.beforeAll(async () => {
  // Use an empty past day so a proposed receipt never touches user stock.
  for (let i = 1; i <= 21; i++) {
    const day = addDays(today(), -i);
    const used = await pool.query(
      "SELECT 1 FROM inventory_stock WHERE day=$1 UNION ALL SELECT 1 FROM inventory_days WHERE day=$1 UNION ALL SELECT 1 FROM inventory_allocations WHERE day=$1 UNION ALL SELECT 1 FROM kitchen_menu_days WHERE day=$1 UNION ALL SELECT 1 FROM deliveries WHERE day=$1",
      [day],
    );
    if (!used.rowCount) {
      receiptDay = day;
      break;
    }
  }
  if (!receiptDay)
    throw new Error("Không có ngày trống để kiểm thử cô lập phiếu nhập.");
  originalShifts = (
    await pool.query("SELECT shift FROM delivery_shifts WHERE day=$1", [
      receiptDay,
    ])
  ).rows.map((r) => r.shift);
  for (const [id, name, mode] of [
    [fresh, "Rau dự kiến · kiểm thử tổng hợp", "DAILY"],
    [pantry, "Gia vị dự kiến · kiểm thử tổng hợp", "PANTRY"],
    [extra, "Nguyên liệu thêm sau · kiểm thử tổng hợp", "DAILY"],
  ])
    await pool.query(
      "INSERT INTO ingredients(id,name,unit,kcal_100,source,step,inventory_mode,dietary_class) VALUES($1,$2,'g',100,'Fixture tổng hợp, tự dọn sau kiểm thử',5,$3,'PLANT')",
      [id, name, mode],
    );
  await pool.query(
    "INSERT INTO inventory_stock(day,ingredient_id,planned) VALUES($1,$2,400),($1,$3,25),($4,$2,500)",
    [receiptDay, fresh, pantry, futureDay],
  );
});
test.afterAll(async () => {
  await pool.query(
    "DELETE FROM inventory_receipt_lines WHERE ingredient_id=ANY($1::text[])",
    [[fresh, pantry, extra]],
  );
  await pool.query("DELETE FROM inventory_receipts WHERE day=$1", [receiptDay]);

  for (const id of [fresh, pantry, extra])
    await pool.query(
      "DELETE FROM inventory_events WHERE payload->'rows' @> jsonb_build_array(jsonb_build_object('ingredientId',$1::text))",
      [id],
    );
  await pool.query(
    "DELETE FROM inventory_stock WHERE ingredient_id=ANY($1::text[])",
    [[fresh, pantry, extra]],
  );
  await pool.query("DELETE FROM ingredients WHERE id=ANY($1::text[])", [
    [fresh, pantry, extra],
  ]);
  if (receiptDay) {
    await pool.query("DELETE FROM inventory_days WHERE day=$1", [receiptDay]);
    await pool.query(
      "DELETE FROM delivery_shifts WHERE day=$1 AND NOT(shift=ANY($2::text[]))",
      [receiptDay, originalShifts],
    );
  }
  await pool.end();
});
test("Dự kiến tuần tạo sẵn phiếu từng ngày; xác nhận nguyên phiếu rồi thêm/bớt sau", async ({
  page,
  request,
}) => {
  await page.goto("/auth?next=%2Fkitchen%2Fingredients");
  await page.getByLabel("Email").fill("bep@mealprep.vn");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mealprep123!");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/kitchen/ingredients");
  await request.post("/api/auth/login", {
    data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
  });
  async function selectDay(day: string) {
    await page
      .getByLabel("Tuần nhập hàng · bắt đầu thứ Hai")
      .fill(weekStart(day));
    await page
      .locator(".inventory-day")
      .filter({
        has: page
          .locator(".inventory-day-date strong")
          .filter({ hasText: day.slice(8) + "/" + day.slice(5, 7) }),
      })
      .click();
  }
  await selectDay(futureDay);
  await expect(
    page
      .getByRole("region", { name: "Phiếu nhập từ dự kiến tuần" })
      .getByRole("button", { name: "Xác nhận nhập theo dự kiến", exact: true }),
  ).toBeDisabled();
  await selectDay(receiptDay);
  const proposal = page.getByRole("region", {
    name: "Phiếu nhập từ dự kiến tuần",
  });
  await expect(proposal.locator("dd")).toHaveText(["25 g", "400 g"]);
  await mkdir("qa/daily-inventory", { recursive: true });
  await page.screenshot({
    path: "qa/daily-inventory/proposal-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({
    path: "qa/daily-inventory/proposal-360.png",
    fullPage: true,
  });
  await proposal
    .getByRole("button", { name: "Thêm/bớt trước khi nhập" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Phiếu nhập từ dự kiến tuần" }),
  ).toBeVisible();
  const initialFresh = page
    .locator(".inventory-receipt-row")
    .filter({ has: page.locator(`select option[value="${fresh}"]:checked`) });
  await expect(initialFresh.getByRole("spinbutton")).toHaveValue("400");
  await page.screenshot({ path: "qa/daily-inventory/proposal-editor-360.png" });
  await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  await proposal
    .getByRole("button", { name: "Xác nhận nhập theo dự kiến", exact: true })
    .click();
  await expect(
    page.getByText("Đã nhập theo dự kiến ngày", { exact: false }),
  ).toBeVisible();
  await expect(proposal).toHaveCount(0);
  let state = await (
    await request.post("/api/kitchen/state", { data: {} })
  ).json();
  expect(
    state.inventory.find(
      (r: { day: string; ingredient_id: string }) =>
        r.day === receiptDay && r.ingredient_id === fresh,
    ).received,
  ).toBe("400");
  await page
    .getByRole("button", {
      name: "Sửa tổng thực nhập " + dateLabel(receiptDay),
      exact: true,
    })
    .click();
  const freshRow = page
    .locator(".inventory-receipt-row")
    .filter({ has: page.locator(`select option[value="${fresh}"]:checked`) });
  await expect(freshRow.getByRole("spinbutton")).toHaveValue("400");
  await freshRow.getByRole("button").click();
  await page.getByRole("button", { name: "Thêm dòng", exact: true }).click();
  const newRow = page.locator(".inventory-receipt-row").last();
  await newRow.getByRole("combobox").selectOption(extra);
  await newRow.getByRole("spinbutton").fill("100");
  await page
    .getByLabel("Lý do sửa sai tổng thực nhập")
    .fill("Đối chiếu số cân thực tế sau nhập");
  await page
    .getByRole("button", { name: "Lưu điều chỉnh", exact: true })
    .click();
  await expect(
    page.getByText("Đã cập nhật nguyên liệu trong ngày.", { exact: false }),
  ).toBeVisible();
  state = await (await request.post("/api/kitchen/state", { data: {} })).json();
  expect(
    state.inventory.find(
      (r: { day: string; ingredient_id: string }) =>
        r.day === receiptDay && r.ingredient_id === fresh,
    ).received,
  ).toBe("0");
  expect(
    state.inventory.find(
      (r: { day: string; ingredient_id: string }) =>
        r.day === receiptDay && r.ingredient_id === extra,
    ).received,
  ).toBe("100");
  expect(
    state.inventory.find(
      (r: { day: string; ingredient_id: string }) =>
        r.day === receiptDay && r.ingredient_id === pantry,
    ).received,
  ).toBe("25");
  await page.screenshot({
    path: "qa/daily-inventory/proposal-received-360.png",
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
