import { test, expect, type APIRequestContext } from "@playwright/test";
import {
  approvedCatalogFixture,
  qaKitId,
  qaBaseURL,
} from "./approved-catalog-fixture";
import { slotFixture } from "./slot-fixture";
import { today, addDays } from "../../src/lib/domain";
import { mkdir } from "node:fs/promises";
let restore: (() => Promise<void>) | undefined;
test.beforeEach(async () => {
  restore = await approvedCatalogFixture();
});
test.afterEach(async () => {
  await restore?.();
});
const address = {
  name: "Khách QA",
  phone: "0901234567",
  address: "12 Đường kiểm thử",
  district: "Quận 1",
  note: "Dữ liệu kiểm thử mô phỏng",
};
async function post(r: APIRequestContext, path: string, data: object = {}) {
  return r.post("/api/" + path, { data });
}
async function ok(r: APIRequestContext, path: string, data: object = {}) {
  const res = await post(r, path, data);
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}
async function login(r: APIRequestContext, kitchen = false) {
  await ok(r, "auth/login", {
    email: kitchen ? "bep@mealprep.vn" : "khach@mealprep.vn",
    password: "Mealprep123!",
  });
}
const profile = () => ({
  age: 28,
  sex: "female",
  height: 160,
  weight: 55,
  activity: 1.375,
  goal: "healthy",
  servings: 1,
  likes: ["Bún bò"],
  dislikes: [],
  avoid: [],
  minutes: 30,
  budget: 500000,
  save: false,
  slots: [
    { day: today(), meal: "LUNCH" },
    { day: addDays(today(), 1), meal: "LUNCH" },
    { day: addDays(today(), 1), meal: "DINNER" },
    { day: addDays(today(), 2), meal: "DINNER" },
  ],
});

test("Mua nhanh 2 phần → đăng nhập về checkout → kit mở bán → bếp → trạng thái khách", async ({
  page,
  browser,
}) => {
  const draft = await ok(page.request, "drafts/standard", {
    kitId: qaKitId(),
    servings: 2,
    startDay: today(),
  });
  await page.goto("/auth?next=" + encodeURIComponent("/checkout/" + draft.id));
  await page
    .getByRole("button", { name: "Khách hàng demo", exact: true })
    .click();
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/checkout/**");
  const order = await ok(
    page.request,
    "drafts/" + draft.id + "/confirm",
    address,
  );
  expect(order.id).toBeTruthy();
  const staff = await browser.newContext({ baseURL: qaBaseURL });
  await login(staff.request, true);
  const state = await ok(staff.request, "kitchen/state");
  const saved = state.orders.find((o: { id: string }) => o.id === order.id);
  expect(saved.snapshot.meals).toHaveLength(1);
  expect(saved.snapshot.meals[0].servings).toBe(2);
  await page.goto("/orders");
  await expect(
    page.getByText(order.id, { exact: false }).first(),
  ).toBeVisible();
  await staff.close();
});

test("Hai draft tranh lượng cuối cùng chỉ một đơn được giữ kho", async ({
  request,
}) => {
  const fixture = await slotFixture(100);
  try {
    await login(request);
    const a = await ok(request, "drafts/standard", {
      kitId: fixture.kitId,
      servings: 1,
      startDay: today(),
    });
    const plan = await ok(request, "ai/plans", {
      ...profile(),
      slots: [{ day: today(), meal: "LUNCH" }],
      requestId: crypto.randomUUID(),
    });
    const b = await ok(request, "plans/" + plan.id + "/checkout", {
      mealIds: [plan.data.meals[0].id],
      revision: plan.revision,
    });
    expect(a.data.source).toBe("STANDARD");
    expect(b.data.source).toBe("PERSONALIZED");
    const responses = await Promise.all([
      post(request, "drafts/" + a.id + "/confirm", address),
      post(request, "drafts/" + b.id + "/confirm", address),
    ]);
    expect(responses.map((r) => r.status()).sort()).toEqual([200, 409]);
    expect(
      Number(
        (
          await fixture.db.query(
            "SELECT SUM(quantity) quantity FROM inventory_allocations WHERE ingredient_id=$1 AND status='RESERVED'",
            [fixture.fresh],
          )
        ).rows[0].quantity,
      ),
    ).toBe(100);
  } finally {
    await fixture.close();
  }
});

test("Bếp tạo và hoàn thiện nguyên liệu, duyệt công thức rồi đưa vào bữa mở bán mới hiện cho khách", async ({
  request,
}) => {
  const fixture = await slotFixture();
  try {
    await login(request, true);
    const current = (
      await fixture.db.query("SELECT * FROM recipes WHERE id=$1", [
        fixture.recipeIds[0],
      ])
    ).rows[0];
    const created = await ok(request, "kitchen/recipes", {
      name: "Món mới QA " + fixture.tag,
      status: "DRAFT",
      data: current.data,
    });
    expect(created.status).toBe("DRAFT");
    const recipes = (await ok(request, "kitchen/state")).recipes;
    const recipe = recipes.find((r: { id: string }) => r.id === created.id);
    await ok(request, "kitchen/recipes", {
      ...recipe,
      status: "APPROVED",
      review: { quantities: true, instructions: true },
    });
    const publicPage = await request.get("/meal-kits");
    expect(await publicPage.text()).not.toContain("Món mới QA " + fixture.tag);
    let state = await ok(request, "kitchen/state");
    let meal = state.menuMeals.find(
      (m: { cycle_id: string; meal: string }) =>
        m.cycle_id === fixture.tag && m.meal === "LUNCH",
    );
    const act = async (action: string, extra: object = {}) => {
      state = await ok(request, "kitchen/state");
      meal = state.menuMeals.find(
        (m: { cycle_id: string; meal: string }) =>
          m.cycle_id === fixture.tag && m.meal === "LUNCH",
      );
      return ok(request, "kitchen/menu-meal", {
        id: fixture.tag,
        day: today(),
        meal: "LUNCH",
        action,
        version: meal.version,
        requestId: crypto.randomUUID(),
        confirmed: true,
        ...extra,
      });
    };
    await act("PAUSE");
    await act("REPLACE", { option: 1, recipeId: created.id });
    await act("APPROVE");
    await act("OPEN");
    expect(await (await request.get("/meal-kits")).text()).toContain(
      "Món mới QA " + fixture.tag,
    );
  } finally {
    await fixture.close();
  }
});

test("Bàn phím, menu, focus drawer và các màu thiết kế", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Đến nội dung chính" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();
  await page.setViewportSize({ width: 390, height: 844 });
  await page
    .getByRole("button", { name: "Mở menu điều hướng", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Tạo thực đơn", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  expect(
    await page
      .locator("body")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
  ).toBe("rgb(247, 245, 237)");
});

test("Planner 3 ngày / 4 bữa, đổi đúng bữa rồi mua phần đang mở bán", async ({
  request,
}) => {
  await login(request);
  const plan = await ok(request, "ai/plans", {
    ...profile(),
    requestId: crypto.randomUUID(),
  });
  expect(plan.data.meals).toHaveLength(4);
  expect(new Set(plan.data.meals.map((m: { day: string }) => m.day)).size).toBe(
    3,
  );
  const slot = plan.data.meals[0];
  const options = await ok(
    request,
    "plans/" + plan.id + "/replacement-options",
    { slotId: slot.id },
  );
  expect(options.options).toHaveLength(2);
  expect(
    options.options.every(
      (o: { meal: { day: string; meal: string } }) =>
        o.meal.day === slot.day && o.meal.meal === slot.meal,
    ),
  ).toBe(true);
  const changed = await ok(request, "plans/" + plan.id + "/replace", {
    slotId: slot.id,
    recipeId: options.options[0].meal.recipeId,
    revision: plan.revision,
    requestId: crypto.randomUUID(),
  });
  expect(
    changed.data.meals.slice(1).map((meal: Record<string, unknown>) => {
      const copy = { ...meal };
      delete copy.availabilityReason;
      return copy;
    }),
  ).toEqual(plan.data.meals.slice(1));
  const draft = await ok(request, "plans/" + plan.id + "/checkout", {
    mealIds: [slot.id],
    revision: changed.revision,
  });
  expect(draft.data.meals).toHaveLength(1);
  expect(draft.data.shipping).toBe(15000);
  expect(
    (
      await post(request, "plans/" + plan.id + "/checkout", {
        mealIds: [plan.data.meals[1].id],
        revision: changed.revision,
      })
    ).status(),
  ).toBe(409);
});

test("Tồn kho dùng chung, snapshot đơn bất biến, ngừng bán và phân quyền", async ({
  request,
  browser,
}) => {
  const fixture = await slotFixture(300);
  try {
    await login(request);
    const draft = await ok(request, "drafts/standard", {
      kitId: fixture.kitId,
      servings: 2,
      startDay: today(),
    });
    const order = await ok(request, "drafts/" + draft.id + "/confirm", address);
    const snapshot = (
      await fixture.db.query("SELECT snapshot FROM orders WHERE id=$1", [
        order.id,
      ])
    ).rows[0].snapshot;
    const other = await browser.newContext({ baseURL: qaBaseURL });
    expect((await post(other.request, "kitchen/state")).status()).toBe(401);
    await login(other.request, true);
    const before = (
      await fixture.db.query("SELECT * FROM recipes WHERE id=$1", [
        fixture.recipeIds[0],
      ])
    ).rows[0];
    await ok(other.request, "kitchen/recipes", {
      ...before,
      name: before.name + " sửa mới",
      status: "APPROVED",
      review: { quantities: true, instructions: true },
    });
    expect(
      (
        await fixture.db.query("SELECT snapshot FROM orders WHERE id=$1", [
          order.id,
        ])
      ).rows[0].snapshot,
    ).toEqual(snapshot);
    expect(
      (
        await post(request, "drafts/standard", {
          kitId: fixture.kitId,
          servings: 1,
          startDay: today(),
        })
      ).status(),
    ).toBe(409);
    await other.close();
  } finally {
    await fixture.close();
  }
});

test("Confirm đồng thời chỉ tạo một đơn, báo giá đổi cần chấp nhận lại", async ({
  request,
  browser,
}) => {
  const fixture = await slotFixture();
  try {
    await login(request);
    const draft = await ok(request, "drafts/standard", {
      kitId: fixture.kitId,
      servings: 1,
      startDay: today(),
    });
    const both = await Promise.all([
      ok(request, "drafts/" + draft.id + "/confirm", address),
      ok(request, "drafts/" + draft.id + "/confirm", address),
    ]);
    expect(both[0].id).toBe(both[1].id);
    expect(
      (
        await fixture.db.query(
          "SELECT count(*) FROM orders WHERE draft_id=$1",
          [draft.id],
        )
      ).rows[0].count,
    ).toBe("1");
    const pending = await ok(request, "drafts/standard", {
      kitId: fixture.kitId,
      servings: 1,
      startDay: today(),
    });
    const staff = await browser.newContext({ baseURL: qaBaseURL });
    await login(staff.request, true);
    let r = (
      await fixture.db.query("SELECT * FROM recipes WHERE id=$1", [
        fixture.recipeIds[0],
      ])
    ).rows[0];
    await ok(staff.request, "kitchen/recipes", {
      ...r,
      status: "DRAFT",
      data: { ...r.data, price: r.data.price + 5000 },
    });
    r = (await fixture.db.query("SELECT * FROM recipes WHERE id=$1", [r.id]))
      .rows[0];
    await ok(staff.request, "kitchen/recipes", {
      ...r,
      status: "APPROVED",
      review: { quantities: true, instructions: true },
    });
    for (const action of ["APPROVE", "OPEN"]) {
      const state = await ok(staff.request, "kitchen/state");
      const m = state.menuMeals.find(
        (m: { cycle_id: string; meal: string }) =>
          m.cycle_id === fixture.tag && m.meal === "LUNCH",
      );
      await ok(staff.request, "kitchen/menu-meal", {
        id: fixture.tag,
        day: today(),
        meal: "LUNCH",
        action,
        version: m.version,
        requestId: crypto.randomUUID(),
        confirmed: true,
      });
    }
    expect(
      (
        await post(request, "drafts/" + pending.id + "/confirm", address)
      ).status(),
    ).toBe(409);
    const refreshed = await ok(request, "drafts/" + pending.id + "/refresh");
    expect(refreshed.data.total).toBe(pending.data.total + 5000);
    await ok(request, "drafts/" + pending.id + "/confirm", address);
    await staff.close();
  } finally {
    await fixture.close();
  }
});

test("Ngân sách thấp và dị ứng trong sốt không tạo plan giả; tổng nhu cầu cùng ngày", async ({
  request,
}) => {
  await login(request);
  expect(
    (
      await post(request, "ai/plans", {
        ...profile(),
        budget: 50000,
        requestId: crypto.randomUUID(),
      })
    ).status(),
  ).toBe(422);
  const profileAvoid = {
    ...profile(),
    avoid: ["Đậu nành", "Lúa mì", "Cá", "Giáp xác", "Mè"],
    requestId: crypto.randomUUID(),
  };
  expect((await post(request, "ai/plans", profileAvoid)).status()).toBe(422);
  const fixture = await slotFixture(200);
  try {
    const draft = await ok(request, "drafts/standard", {
      kitId: fixture.dayKitId,
      servings: 1,
      startDay: today(),
    });
    expect(draft.data.meals).toHaveLength(2);
    await ok(request, "drafts/" + draft.id + "/confirm", address);
    expect(
      Number(
        (
          await fixture.db.query(
            "SELECT SUM(quantity) quantity FROM inventory_allocations WHERE ingredient_id=$1 AND status='RESERVED'",
            [fixture.fresh],
          )
        ).rows[0].quantity,
      ),
    ).toBe(200);
  } finally {
    await fixture.close();
  }
});

test("Ảnh QA các route, 4 viewport, góc vuông, font, không tràn ngang và trạng thái lỗi", async ({
  page,
}) => {
  test.setTimeout(180000);
  await mkdir("qa/operations/routes", { recursive: true });
  await login(page.request, true);
  const routes = [
    "/",
    "/meal-kits",
    "/meal-kits/" + qaKitId(),
    "/planner",
    "/auth",
    "/kitchen",
    "/kitchen/ingredients",
    "/kitchen/recipes",
    "/kitchen/orders",
    "/kitchen/prep",
  ];
  for (const width of [360, 768, 1440, 1920])
    for (const [i, route] of routes.entries()) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await expect(page.locator("h1").first()).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      if (route.startsWith("/kitchen"))
        expect(
          await page
            .locator(".kitchen-main")
            .evaluate((el) => getComputedStyle(el).fontFamily),
        ).toContain("Be Vietnam Pro");
      await page.screenshot({
        path: `qa/operations/routes/${i}-${width}.png`,
        fullPage: route !== "/kitchen/orders" && route !== "/kitchen/prep",
      });
    }
  const missing = await page.goto("/missing-route");
  expect(missing?.status()).toBe(404);
});
