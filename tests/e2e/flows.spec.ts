import { walkQuiz } from "./quiz-helpers";
import { approvedCatalogFixture } from "./approved-catalog-fixture";
import {
  test,
  expect,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { today, addDays, weekStart } from "../../src/lib/domain";
let restoreCatalog: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  restoreCatalog = await approvedCatalogFixture();
});
test.afterAll(async () => {
  await restoreCatalog?.();
});
const address = {
  name: "An demo",
  phone: "0901234567",
  address: "12 Nguyễn Thị Minh Khai",
  district: "Quận 1",
  note: "Dữ liệu giả lập kiểm thử",
};
async function post(r: APIRequestContext, path: string, data: unknown = {}) {
  if (
    path === "kitchen/recipes" &&
    (data as { status?: string }).status !== "DRAFT"
  )
    data = {
      ...(data as object),
      review: { quantities: true, instructions: true },
    };
  if (path === "ai/plans" || /^plans\/[^/]+\/replace$/.test(path))
    data = { ...(data as object), requestId: crypto.randomUUID() };
  return r.post(`/api/${path}`, { data });
}
async function login(r: APIRequestContext, kitchen = false, other = false) {
  const payload = {
    email: kitchen
      ? "bep@mealprep.vn"
      : other
        ? "khac@mealprep.vn"
        : "khach@mealprep.vn",
    password: "Mealprep123!",
  };
  let res = await post(r, "auth/login", payload);
  for (let attempt = 0; res.status() === 429 && attempt < 30; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    res = await post(r, "auth/login", payload);
  }
  expect(res.status()).toBe(200);
  if (!kitchen && !other) {
    let state = await (await post(r, "credits/state")).json();
    // Repeatable demo tests buy/redeem mock packs instead of resetting wallets.
    for (
      let i = 0;
      i < 3 &&
      (state.balance.plan_credits < 8 || state.balance.swap_credits < 4);
      i++
    ) {
      const purchased = await post(r, "credits/purchase", {
        productId: "linh-hoat",
        requestId: crypto.randomUUID(),
      });
      expect(purchased.status()).toBe(200);
      const receipt = await purchased.json();
      const redeemed = await post(r, "credits/redeem", {
        code: receipt.code.code_value,
      });
      expect(redeemed.status()).toBe(200);
      state = await redeemed.json();
    }
  }
}
async function loginUI(page: Page) {
  await page
    .getByRole("button", { name: "Khách hàng demo", exact: true })
    .click();
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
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
    { day: addDays(today(), 1), meal: "DINNER" },
    { day: addDays(today(), 2), meal: "LUNCH" },
    { day: addDays(today(), 2), meal: "DINNER" },
    { day: addDays(today(), 3), meal: "DINNER" },
  ],
});
test("Mua nhanh 2 phần → đăng nhập về checkout → ba kit → bếp → trạng thái khách", async ({
  page,
  browser,
}) => {
  await mkdir("qa", { recursive: true });
  await page.goto("/");
  await page
    .getByRole("link", { name: "Xem gói có sẵn", exact: true })
    .first()
    .click();
  await page
    .getByRole("link", { name: "Ba bữa tối món Việt", exact: true })
    .click();
  await page.getByLabel("2 phần", { exact: true }).check();
  await page.getByRole("button", { name: "Chọn gói", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout\//);
  const checkout = page.url();
  await page.getByRole("link", { name: "Đăng nhập để đặt gói" }).click();
  await loginUI(page);
  await expect(page).toHaveURL(checkout);
  await page.getByRole("button", { name: "Xác nhận đơn mô phỏng" }).click();
  await expect(
    page.getByText("Số điện thoại gồm 10 chữ số, bắt đầu bằng 0."),
  ).toBeVisible();
  await page.screenshot({ path: "qa/checkout-error-1440.png", fullPage: true });
  await page.getByLabel("Số điện thoại", { exact: true }).fill(address.phone);
  await page
    .getByLabel("Số nhà và tên đường", { exact: true })
    .fill(address.address);
  await page.getByRole("button", { name: "Xác nhận đơn mô phỏng" }).click();
  await expect(page).toHaveURL(/\/orders\/MP-/);
  const id = page.url().split("/").pop()!;
  await page
    .getByRole("button", { name: /Xem hướng dẫn nấu/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Hướng dẫn nấu", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: /Xem hướng dẫn nấu/ }).first(),
  ).toBeFocused();
  const kitchen = await browser.newContext({
    baseURL: "http://127.0.0.1:3000",
  });
  await login(kitchen.request, true);
  const state = await (await post(kitchen.request, "kitchen/state")).json();
  const order = state.orders.find((o: { id: string }) => o.id === id);
  expect(order.snapshot.meals).toHaveLength(3);
  expect(
    order.snapshot.meals.every((m: { servings: number }) => m.servings === 2),
  ).toBeTruthy();
  expect(
    order.snapshot.meals[0].parts.find((p: { id: string }) => p.id === "beef")
      .quantity,
  ).toBe(260);
  const kp = await kitchen.newPage();
  await kp.goto("/kitchen/prep");
  await kp
    .getByLabel("Ngày khả dụng / giao")
    .selectOption(order.deliveries[0].day);
  const ticket = kp.locator(".prep-ticket").filter({ hasText: id });
  await ticket
    .getByRole("button", { name: "Đang chuẩn bị", exact: true })
    .click();
  await expect(
    ticket.getByRole("button", { name: "Đã đóng gói" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByText("Đang chuẩn bị", { exact: true })).toBeVisible();
  for (const name of ["Đã đóng gói", "Đã bàn giao", "Đã giao · mô phỏng"]) {
    await ticket.getByRole("button", { name, exact: true }).click();
  }
  await page.reload();
  await expect(page.getByText("Đã giao", { exact: true })).toBeVisible();
  await kp.screenshot({ path: "qa/prep-live-update-1440.png", fullPage: true });
  await writeFile(
    "qa/standard-order-evidence.json",
    JSON.stringify(
      {
        id,
        kitCount: 3,
        servings: 2,
        beefGrams: 260,
        statusUpdatedAcrossSessions: true,
        finalDeliveryStatus: "DELIVERED",
      },
      null,
      2,
    ),
  );
  await kitchen.close();
});
test("Hai draft tranh lượng cuối cùng chỉ một đơn được giữ kho", async ({
  browser,
}) => {
  const c = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  const k = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await login(c.request);
  await login(k.request, true);
  const day = addDays(today(), 19);
  const state = await (await post(k.request, "kitchen/state")).json();
  const stock = state.stock.find(
    (s: { day: string; ingredient_id: string }) =>
      s.day === day && s.ingredient_id === "beef",
  );
  const a = await (
    await post(c.request, "drafts/standard", {
      kitId: "ba-bua-toi",
      servings: 1,
      startDay: day,
    })
  ).json();
  const b = await (
    await post(c.request, "drafts/standard", {
      kitId: "ba-bua-toi",
      servings: 1,
      startDay: day,
    })
  ).json();
  expect(a.id && b.id).toBeTruthy();
  await post(k.request, "kitchen/stock", {
    day,
    ingredientId: "beef",
    expected: Number(stock.expected),
    actual: Number(stock.reserved) + 130,
  });
  try {
    const result = await Promise.all([
      post(c.request, `drafts/${a.id}/confirm`, address),
      post(c.request, `drafts/${b.id}/confirm`, address),
    ]);
    expect(result.map((r) => r.status()).sort()).toEqual([200, 409]);
    const updated = await (await post(k.request, "kitchen/state")).json();
    const row = updated.stock.find(
      (s: { day: string; ingredient_id: string }) =>
        s.day === day && s.ingredient_id === "beef",
    );
    expect(Number(row.reserved)).toBe(Number(stock.reserved) + 130);
  } finally {
    await post(k.request, "kitchen/stock", {
      day,
      ingredientId: "beef",
      expected: Number(stock.expected),
      actual: stock.actual === null ? null : Number(stock.actual),
    });
    await c.close();
    await k.close();
  }
});
test("Bếp tạo nguyên liệu và công thức nháp, duyệt mở bán thì khách mới được gợi ý", async ({
  browser,
}) => {
  const k = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  const c = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await login(k.request, true);
  await login(c.request);
  const id = "qa-" + Date.now();
  const day = addDays(today(), 4);
  const create = await post(k.request, "kitchen/ingredients", {
    id,
    name: "Rau mẫu kiểm thử",
    unit: "g",
    kcal: 30,
    step: 5,
    allergens: [],
    constituents: [],
    source: "Dữ liệu demo kiểm thử",
    dataStatus: "KNOWN",
  });
  expect(create.status()).toBe(200);
  expect(
    (
      await post(k.request, "kitchen/stock", {
        day,
        ingredientId: id,
        expected: 2000,
        actual: null,
      })
    ).status(),
  ).toBe(200);
  const recipe = {
    id,
    name: `Món bếp kiểm thử ${id}`,
    status: "DRAFT",
    data: {
      image: "/images/kit-open.png",
      description:
        "Công thức thử quy trình duyệt, sẽ trả về nháp sau kiểm tra.",
      price: 55000,
      minutes: 15,
      tools: ["Chảo"],
      tags: ["Món chay"],
      openDays: [day],
      parts: [
        {
          ingredientId: id,
          quantity: 150,
          min: 150,
          max: 150,
          prep: "Rửa và chia",
        },
        {
          ingredientId: "rice",
          quantity: 85,
          min: 60,
          max: 100,
          prep: "Cân gạo",
        },
      ],
      steps: [
        "Chuẩn bị nguyên liệu và rửa sạch.",
        "Nấu chín cơm và rau trong dụng cụ riêng.",
        "Chia phần và thưởng thức ngay.",
      ],
    },
  };
  expect((await post(k.request, "kitchen/recipes", recipe)).status()).toBe(200);
  let p = await (
    await post(c.request, "ai/plans", {
      ...profile(),
      budget: 100000,
      likes: [recipe.name],
      slots: [{ day, meal: "DINNER" }],
    })
  ).json();
  expect(p.data.meals[0].recipeId).not.toBe(id);
  try {
    expect(
      (
        await post(k.request, "kitchen/recipes", {
          ...recipe,
          status: "SELLING",
        })
      ).status(),
    ).toBe(200);
    p = await (
      await post(c.request, "ai/plans", {
        ...profile(),
        budget: 100000,
        likes: [recipe.name],
        slots: [{ day, meal: "DINNER" }],
      })
    ).json();
    expect(p.data.meals[0].recipeId).toBe(id);
  } finally {
    await post(k.request, "kitchen/recipes", recipe);
    await k.close();
    await c.close();
  }
});
test("Bàn phím, tab, menu 60 px, focus drawer và các màu thiết kế", async ({
  page,
}) => {
  await page.goto("/auth");
  await page.getByRole("tab", { name: "Đăng nhập", exact: true }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(
    page.getByRole("tab", { name: "Tạo tài khoản" }),
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Đăng nhập" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await page.getByRole("button", { name: "Khách hàng demo" }).click();
  await page.getByLabel("Email", { exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toBeFocused();
  const focus = await page
    .getByRole("button", { name: "Đăng nhập", exact: true })
    .evaluate((e) => ({
      style: getComputedStyle(e).outlineStyle,
      width: getComputedStyle(e).outlineWidth,
      offset: getComputedStyle(e).outlineOffset,
      bg: getComputedStyle(e).backgroundColor,
    }));
  expect(focus.style).toBe("solid");
  expect(focus.width).toBe("2px");
  expect(focus.offset).toBe("3px");
  expect(focus.bg).toBe("rgb(47, 72, 43)");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/orders$/);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Mở menu điều hướng" });
  expect(
    await page
      .locator(".site-header")
      .evaluate((e) => e.getBoundingClientRect().height),
  ).toBe(60);
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("link", { name: "Tạo thực đơn", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Tạo thực đơn", exact: true }).click();
  await expect(page).toHaveURL(/\/planner$/);
  await expect(page.locator(".site-header")).toHaveCount(0);
  await page.getByRole("button", { name: "Nam", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", {
      name: "Bạn thuộc nhóm tuổi nào?",
      exact: true,
    }),
  ).toBeFocused();
});
test("Planner 3 ngày / 4 bữa, đổi đúng bún bò sang cơm bò và đặt cá nhân hóa", async ({
  page,
  browser,
}) => {
  await login(page.context().request);
  await page.goto("/planner");
  await walkQuiz(page, { slots: profile().slots, budget: 500000 });
  await expect(page.locator(".quiz-summary").first()).toContainText(
    "3 ngày · 4 bữa",
  );
  await page.getByRole("button", { name: /^Tạo thực đơn/ }).click();
  await expect(page).toHaveURL(/\/plan\//);
  await expect(page.locator(".plan-meal")).toHaveCount(4);
  const first = page.locator(".plan-meal").first();
  await expect(
    first.getByRole("heading", { name: "Bún bò Huế", exact: true }),
  ).toBeVisible();
  const oldNames = await page.locator(".plan-meal h3").allTextContents();
  await first.getByRole("button", { name: /Đổi món/ }).click();
  await page
    .getByRole("button", { name: "Chọn Cơm bò xào nấm", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const newNames = await page.locator(".plan-meal h3").allTextContents();
  expect(newNames[0]).toBe("Cơm bò xào nấm");
  expect(newNames.slice(1)).toEqual(oldNames.slice(1));
  await expect(
    page.getByRole("status").filter({ hasText: "đã được cập nhật" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Đặt gói này", exact: true }).click();
  await expect(page).toHaveURL(/\/checkout\//);
  await page.getByLabel("Số điện thoại", { exact: true }).fill(address.phone);
  await page
    .getByLabel("Số nhà và tên đường", { exact: true })
    .fill(address.address);
  await page.getByRole("button", { name: "Xác nhận đơn mô phỏng" }).click();
  await expect(page).toHaveURL(/\/orders\/MP-/);
  const id = page.url().split("/").pop();
  const ctx = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await login(ctx.request, true);
  const state = await (await post(ctx.request, "kitchen/state")).json();
  const o = state.orders.find((o: { id: string }) => o.id === id);
  expect(o.source).toBe("PERSONALIZED");
  expect(o.snapshot.meals).toHaveLength(4);
  expect(o.snapshot.meals[0].recipeId).toBe("bo-xao-nam-standard");
  expect(
    o.snapshot.meals[0].parts.find((p: { id: string }) => p.id === "beef")
      .quantity,
  ).toBe(130);
  await writeFile(
    "qa/personalized-order-evidence.json",
    JSON.stringify(
      {
        id,
        kitCount: 4,
        days: 3,
        changedOnlyOneSlot: true,
        finalRecipe: o.snapshot.meals[0].recipeId,
        gramTicketVerified: true,
      },
      null,
      2,
    ),
  );
  await ctx.close();
});
test("Tồn kho dùng chung, checkout hết hàng, lịch sử bất biến, ngừng bán và phân quyền", async ({
  browser,
}) => {
  const customer = await browser.newContext({
    baseURL: "http://127.0.0.1:3000",
  });
  const kitchen = await browser.newContext({
    baseURL: "http://127.0.0.1:3000",
  });
  const other = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await login(customer.request);
  await login(kitchen.request, true);
  await login(other.request, false, true);
  expect((await post(customer.request, "kitchen/state")).status()).toBe(403);
  let state = await (await post(kitchen.request, "kitchen/state")).json();
  if (!state.orders.length) {
    const fixture = await (
      await post(customer.request, "drafts/standard", {
        kitId: "ba-bua-toi",
        servings: 1,
        startDay: addDays(today(), 2),
      })
    ).json();
    expect(
      (
        await post(customer.request, `drafts/${fixture.id}/confirm`, address)
      ).status(),
    ).toBe(200);
    state = await (await post(kitchen.request, "kitchen/state")).json();
  }
  const oldOrder = state.orders[0];
  expect(oldOrder).toBeTruthy();
  expect((await other.request.get(`/orders/${oldOrder.id}`)).status()).toBe(
    404,
  );
  const day = addDays(today(), 10);
  const draft = await (
    await post(customer.request, "drafts/standard", {
      kitId: "ba-bua-toi",
      servings: 2,
      startDay: day,
    })
  ).json();
  expect(draft.id).toBeTruthy();
  const stock = state.stock.find(
    (s: { day: string; ingredient_id: string }) =>
      s.day === day && s.ingredient_id === "beef",
  );
  const weekly = state.weeklyStock?.find(
    (s: { week_start: string; ingredient_id: string }) =>
      s.week_start === weekStart(day) && s.ingredient_id === "beef",
  );
  if (weekly)
    expect(
      (
        await post(kitchen.request, "kitchen/weekly-stock", {
          day: weekStart(day),
          ingredientId: "beef",
          expected: Number(weekly.expected),
          actual: 0,
        })
      ).status(),
    ).toBe(200);
  await post(kitchen.request, "kitchen/stock", {
    day,
    ingredientId: "beef",
    expected: Number(stock.expected),
    actual: 0,
  });
  try {
    const result = await post(
      customer.request,
      `drafts/${draft.id}/confirm`,
      address,
    );
    expect(result.status()).toBe(409);
    expect((await result.json()).error).toContain("Thịt bò");
    const after = await (await post(kitchen.request, "kitchen/state")).json();
    expect(
      after.orders.some((o: { draft_id: string }) => o.draft_id === draft.id),
    ).toBeFalsy();
  } finally {
    if (weekly)
      await post(kitchen.request, "kitchen/weekly-stock", {
        day: weekStart(day),
        ingredientId: "beef",
        expected: Number(weekly.expected),
        actual: weekly.actual === null ? null : Number(weekly.actual),
      });
    await post(kitchen.request, "kitchen/stock", {
      day,
      ingredientId: "beef",
      expected: Number(stock.expected),
      actual: stock.actual === null ? null : Number(stock.actual),
    });
  }
  const stale = await customer.request.get("/plan/demo-ngung-ban");
  expect(stale.status()).toBe(200);
  const blocked = await post(customer.request, "plans/demo-ngung-ban/checkout");
  expect(blocked.status()).toBe(409);
  expect((await blocked.json()).error).toContain("ngừng bán");
  const recipe = state.recipes.find(
    (r: { id: string }) => r.id === "bo-xao-nam-standard",
  );
  await post(kitchen.request, "kitchen/recipes", {
    ...recipe,
    data: {
      ...recipe.data,
      price: recipe.data.price + 1000,
      steps: [...recipe.data.steps, "Bước mới kiểm thử"],
    },
  });
  try {
    const current = await (await post(kitchen.request, "kitchen/state")).json();
    const persisted = current.orders.find(
      (o: { id: string }) => o.id === oldOrder.id,
    );
    expect(persisted.snapshot).toEqual(oldOrder.snapshot);
  } finally {
    await post(kitchen.request, "kitchen/recipes", recipe);
  }
  const reserved = state.stock.find(
    (s: { reserved: string; ingredient_id: string }) =>
      s.ingredient_id === "beef" && Number(s.reserved) > 0,
  );
  await post(kitchen.request, "kitchen/stock", {
    day: reserved.day,
    ingredientId: "beef",
    expected: Number(reserved.expected),
    actual: 0,
  });
  try {
    const kp = await kitchen.newPage();
    await kp.goto("/kitchen");
    await kp.getByLabel("Ngày khả dụng / giao").selectOption(reserved.day);
    await expect(
      kp
        .getByRole("alert")
        .filter({ hasText: "Thiếu nguyên liệu cho đơn đã xác nhận" }),
    ).toContainText("Thiếu nguyên liệu cho đơn đã xác nhận");
    await kp.screenshot({
      path: "qa/kitchen-shortage-1440.png",
      fullPage: true,
    });
  } finally {
    await post(kitchen.request, "kitchen/stock", {
      day: reserved.day,
      ingredientId: "beef",
      expected: Number(reserved.expected),
      actual: reserved.actual === null ? null : Number(reserved.actual),
    });
  }
  await customer.close();
  await kitchen.close();
  await other.close();
});
test("Confirm đồng thời chỉ tạo một đơn, báo giá đổi cần chấp nhận lại", async ({
  browser,
}) => {
  const c = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  const k = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await login(c.request);
  await login(k.request, true);
  const state = await (await post(k.request, "kitchen/state")).json();
  const kit = state.kits.find((x: { id: string }) => x.id === "ba-bua-toi");
  const draft = await (
    await post(c.request, "drafts/standard", {
      kitId: kit.id,
      servings: 1,
      startDay: addDays(today(), 14),
    })
  ).json();
  await post(k.request, "kitchen/kits", {
    ...kit,
    data: { ...kit.data, price1: kit.data.price1 + 3000 },
  });
  try {
    const first = await post(c.request, `drafts/${draft.id}/confirm`, address);
    expect(first.status()).toBe(409);
    expect((await first.json()).details.changed).toBe(true);
    expect((await post(c.request, `drafts/${draft.id}/refresh`)).status()).toBe(
      200,
    );
    const results = await Promise.all([
      post(c.request, `drafts/${draft.id}/confirm`, address),
      post(c.request, `drafts/${draft.id}/confirm`, address),
    ]);
    expect(results.map((r) => r.status())).toEqual([200, 200]);
    const [a, b] = await Promise.all(results.map((r) => r.json()));
    expect(a.id).toBe(b.id);
    const after = await (await post(k.request, "kitchen/state")).json();
    expect(
      after.orders.filter((o: { draft_id: string }) => o.draft_id === draft.id),
    ).toHaveLength(1);
  } finally {
    await post(k.request, "kitchen/kits", kit);
    await c.close();
    await k.close();
  }
});
test("Ngân sách thấp và dị ứng trong sốt không tạo plan giả; tổng nhu cầu trong cùng ngày", async ({
  request,
  browser,
}) => {
  await login(request);
  const base = profile();
  const low = await post(request, "ai/plans", { ...base, budget: 50000 });
  expect(low.status()).toBe(422);
  const allergy = await post(request, "ai/plans", { ...base, avoid: ["Mè"] });
  expect(allergy.status()).toBe(422);
  const shortageDay = addDays(today(), 6);
  const kitchen = await browser.newContext();
  await login(kitchen.request, true);
  const kitchenState=await (await post(kitchen.request,'kitchen/state')).json();
  const weeklyForShortage=kitchenState.weeklyStock?.find((s:{week_start:string;ingredient_id:string})=>s.week_start===weekStart(shortageDay)&&s.ingredient_id==='beef');
  const stock = kitchenState.stock.find(
    (s: { day: string; ingredient_id: string }) =>
      s.day === shortageDay && s.ingredient_id === "beef",
  );
  expect(stock).toBeTruthy();
  if(weeklyForShortage)expect((await post(kitchen.request,'kitchen/weekly-stock',{day:weekStart(shortageDay),ingredientId:'beef',expected:Number(weeklyForShortage.expected),actual:Number(weeklyForShortage.reserved)+250})).status()).toBe(200);
  await post(kitchen.request, "kitchen/stock", {
    day: shortageDay,
    ingredientId: "beef",
    expected: Number(stock.expected),
    actual: Number(stock.reserved) + 250,
  });
  try {
    const result = await post(request, "ai/plans", {
      ...base,
      likes: ["Thịt bò"],
      slots: [
        { day: shortageDay, meal: "LUNCH" },
        { day: shortageDay, meal: "DINNER" },
      ],
    });
    expect(result.status()).toBe(200);
    const p = await result.json();
    const beef = p.data.meals
      .flatMap((m: { parts: { id: string; quantity: number }[] }) => m.parts)
      .filter((x: { id: string }) => x.id === "beef")
      .reduce((n: number, x: { quantity: number }) => n + x.quantity, 0);
    expect(beef).toBeLessThanOrEqual(250);
    const options = await (
      await post(request, `plans/${p.id}/replacement-options`, {
        slotId:
          p.data.meals.find(
            (m: { recipeId: string }) =>
              !m.recipeId.startsWith("bo-") && m.recipeId !== "bun-bo-hue",
          )?.id || p.data.meals[0].id,
      })
    ).json();
    for (const o of options.options) {
      const selected = p.data.meals.find(
        (m: { id: string }) => m.id === o.meal.id,
      );
      expect(selected).toBeTruthy();
      const rest = p.data.meals
        .filter((m: { id: string }) => m.id !== selected.id)
        .flatMap((m: { parts: { id: string; quantity: number }[] }) => m.parts)
        .filter((x: { id: string }) => x.id === "beef")
        .reduce((n: number, x: { quantity: number }) => n + x.quantity, 0);
      const added =
        o.meal.parts.find((x: { id: string }) => x.id === "beef")?.quantity ||
        0;
      expect(rest + added).toBeLessThanOrEqual(250);
    }
  } finally {
    if(weeklyForShortage)await post(kitchen.request,'kitchen/weekly-stock',{day:weekStart(shortageDay),ingredientId:'beef',expected:Number(weeklyForShortage.expected),actual:weeklyForShortage.actual===null?null:Number(weeklyForShortage.actual)});
    await post(kitchen.request, "kitchen/stock", {
      day: shortageDay,
      ingredientId: "beef",
      expected: Number(stock.expected),
      actual: stock.actual === null ? null : Number(stock.actual),
    });
    await kitchen.close();
  }
});
test("Ảnh QA 15 route, 4 viewport, góc vuông, font, không tràn ngang và trạng thái lỗi", async ({
  browser,
}) => {
  test.setTimeout(240000);
  const c = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  const k = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await login(c.request);
  await login(k.request, true);
  const p = await (await post(c.request, "ai/plans", profile())).json();
  expect(p.id).toBeTruthy();
  const draft = await (await post(c.request, `plans/${p.id}/checkout`)).json();
  const state = await (await post(k.request, "kitchen/state")).json();
  const orderId = state.orders[0].id;
  const cp = await c.newPage();
  const kp = await k.newPage();
  const rows = [];
  const routes = [
    "/",
    "/meal-kits",
    "/meal-kits/ba-bua-toi",
    "/planner",
    `/plan/${p.id}`,
    `/checkout/${draft.id}`,
    "/orders",
    `/orders/${orderId}`,
    "/auth",
    "/kitchen",
    "/kitchen/ingredients",
    "/kitchen/recipes",
    "/kitchen/orders",
    "/kitchen/prep",
    "/credits",
  ];
  for (const [width, height] of [
    [1440, 900],
    [768, 1024],
    [390, 844],
    [360, 800],
  ])
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      const page = route.startsWith("/kitchen") ? kp : cp;
      await page.setViewportSize({ width, height });
      const response = await page.goto(route);
      expect(response?.status(), route).toBe(200);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() =>
        Promise.all(
          [...document.images].map((i) =>
            i.complete
              ? Promise.resolve()
              : new Promise((r) => {
                  i.onload = r;
                  i.onerror = r;
                }),
          ),
        ),
      );
      const metrics = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        radii: [
          ...document.querySelectorAll(
            "button,input,select,textarea,img,dialog,table,.summary,.choice,.status,.tabs",
          ),
        ]
          .filter((e) => e.getClientRects().length)
          .map((e) => ({ tag: e.tagName, r: getComputedStyle(e).borderRadius }))
          .filter((x) => x.r !== "0px"),
        font: getComputedStyle(document.body).fontFamily,
        h1: document.querySelectorAll("h1").length,
        broken: [...document.images].filter(
          (i) => !i.complete || i.naturalWidth === 0,
        ).length,
      }));
      expect(metrics.overflow, `${route} ${width}`).toBe(false);
      if (route === "/planner") expect(metrics.radii.length).toBeGreaterThan(0);
      else expect(metrics.radii, route + " " + width).toEqual([]);
      expect(metrics.font).toContain("Be Vietnam Pro");
      expect(metrics.h1).toBe(1);
      expect(metrics.broken).toBe(0);
      const slug = [
        "home",
        "meal-kits",
        "product",
        "planner",
        "plan",
        "checkout",
        "orders",
        "order",
        "auth",
        "kitchen",
        "ingredients",
        "recipes",
        "kitchen-orders",
        "prep",
        "credits",
      ][i];
      await page.screenshot({
        path: `qa/${slug}-${width}.png`,
        fullPage: true,
      });
      rows.push({ route, width, height, ...metrics });
    }
  await cp.setViewportSize({ width: 390, height: 844 });
  await cp.goto("/planner");
  await cp.getByRole("button", { name: "Nam", exact: true }).click();
  await expect(cp.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "ageRange",
  );
  await cp.getByRole("button", { name: "18–29", exact: true }).click();
  await cp.getByLabel("Tuổi chính xác của bạn", { exact: true }).fill("10");
  await cp.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await expect(cp.locator(".quiz-error")).toContainText("Nhập tuổi chính xác");
  await cp.screenshot({ path: "qa/planner-error-390.png", fullPage: true });
  await cp.goto(`/plan/${p.id}`);
  const replacement = cp.getByRole("button", { name: /Đổi món/ }).first();
  await replacement.click();
  await expect(cp.getByRole("dialog")).toBeVisible();
  await expect(
    cp.getByRole("button", { name: "Đóng hộp thoại" }),
  ).toBeFocused();
  await cp.screenshot({ path: "qa/replacement-390.png", fullPage: false });
  await expect(cp.locator(".replacement").first()).toBeVisible();
  await cp.screenshot({
    path: "qa/replacement-options-390.png",
    fullPage: false,
  });
  await cp.keyboard.press("Escape");
  await expect(replacement).toBeFocused();
  await writeFile("qa/ui-metrics.json", JSON.stringify(rows, null, 2));
  await c.close();
  await k.close();
});
