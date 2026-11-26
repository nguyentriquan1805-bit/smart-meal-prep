import { test, expect } from "@playwright/test";
import { slotFixture } from "./slot-fixture";
import { today, addDays, weekStart } from "../../src/lib/domain";
import { mkdir } from "node:fs/promises";

test("Duyệt người thật và thực nhập là hai cổng riêng; lịch kho và xác nhận xóa dùng được desktop/mobile", async ({
  page,
  request,
}) => {
  const fixture = await slotFixture(0, addDays(today(), 7));
  try {
    await fixture.db.query(
      "UPDATE kitchen_menu_meals SET content_status='DRAFT',sale_status='WAITING_STOCK',recipe_refs='[]' WHERE cycle_id=$1",
      [fixture.tag],
    );
    await fixture.db.query(
      "UPDATE recipes SET status='DRAFT',reviewed_by=NULL,reviewed_at=NULL WHERE id=$1",
      [fixture.recipeIds[0]],
    );
    expect(
      (
        await request.post("/api/auth/login", {
          data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
        })
      ).status(),
    ).toBe(200);
    async function action(action: string) {
      const state = await (
        await request.post("/api/kitchen/state", { data: {} })
      ).json();
      const m = state.menuMeals.find(
        (m: { cycle_id: string; meal: string }) =>
          m.cycle_id === fixture.tag && m.meal === "LUNCH",
      );
      return request.post("/api/kitchen/menu-meal", {
        data: {
          id: fixture.tag,
          day: fixture.day,
          meal: "LUNCH",
          action,
          version: m.version,
          requestId: crypto.randomUUID(),
          confirmed: true,
        },
      });
    }
    expect((await action("APPROVE")).status()).toBe(422);
    const r = (
      await fixture.db.query("SELECT * FROM recipes WHERE id=$1", [
        fixture.recipeIds[0],
      ])
    ).rows[0];
    const reviewed = await request.post("/api/kitchen/recipes", {
      data: {
        ...r,
        status: "APPROVED",
        review: { quantities: true, instructions: true },
      },
    });
    expect(reviewed.status(), await reviewed.text()).toBe(200);
    expect((await action("APPROVE")).status()).toBe(200);
    expect((await action("OPEN")).status()).toBe(409);
    const approved = (
      await fixture.db.query(
        "SELECT * FROM kitchen_menu_meals WHERE cycle_id=$1 AND meal='LUNCH'",
        [fixture.tag],
      )
    ).rows[0];
    expect(approved.content_status).toBe("APPROVED");
    expect(approved.sale_status).toBe("WAITING_STOCK");
    await page.request.post("/api/auth/login", {
      data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
    });
    await page.goto("/kitchen/ingredients");
    await page
      .getByLabel("Tuần nhập hàng · bắt đầu thứ Hai")
      .fill(weekStart(fixture.day));
    await mkdir("qa/daily-inventory", { recursive: true });
    for (const width of [1440, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(
        page.locator(".inventory-calendar .inventory-day"),
      ).toHaveCount(7);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({
        path: `qa/daily-inventory/inventory-${width}.png`,
        fullPage: true,
      });
    }
    await page
      .getByText("Khu vực quản lý · đặt lại dữ liệu kho", { exact: true })
      .click();
    await page.getByRole("button", { name: "Xóa nguyên liệu…" }).click();
    await page
      .getByLabel("Dữ liệu cần xóa", { exact: true })
      .selectOption("CATALOG");
    await expect(page.getByLabel("Phạm vi")).toHaveValue("ALL");
    await page
      .getByRole("button", { name: "Xem dữ liệu bị ảnh hưởng" })
      .click();
    await expect(
      page.getByRole("button", { name: "Xác nhận xóa", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Đóng hộp thoại" }).click();
  } finally {
    await fixture.close();
  }
});
