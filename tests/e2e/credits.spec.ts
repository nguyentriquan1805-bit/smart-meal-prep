import { walkQuiz } from "./quiz-helpers";
import { approvedCatalogFixture } from "./approved-catalog-fixture";
import { test, expect, type APIRequestContext } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { today, addDays } from "../../src/lib/domain";
let restoreCatalog: (() => Promise<void>) | undefined;
test.beforeAll(async () => {
  restoreCatalog = await approvedCatalogFixture();
});
test.afterAll(async () => {
  await restoreCatalog?.();
});
const profile = () => ({
  age: 30,
  sex: "female",
  height: 165,
  weight: 60,
  activity: 1.375,
  goal: "healthy",
  servings: 1,
  likes: ["Món Việt"],
  dislikes: [],
  avoid: [],
  minutes: 30,
  budget: 1400000,
  save: false,
  slots: Array.from({ length: 7 }, (_, i) => ({
    day: addDays(today(), i + 1),
    meal: "DINNER",
  })),
});
const post = (r: APIRequestContext, path: string, data: unknown = {}) =>
  r.post(`/api/${path}`, { data });
async function register(r: APIRequestContext) {
  const result = await post(r, "auth/register", {
    email: `qa-${randomUUID()}@example.test`,
    password: "Mealprep123!",
    name: "Khách kiểm thử lượt",
  });
  expect(result.status()).toBe(200);
}
test("Mỗi tài khoản chỉ một tuần miễn phí, lỗi không mất lượt, hai yêu cầu tranh free chỉ một thành công", async ({
  request,
}) => {
  expect(
    (
      await post(request, "ai/plans", { ...profile(), requestId: randomUUID() })
    ).status(),
  ).toBe(401);
  await register(request);
  const invalid = await post(request, "ai/plans", {
    ...profile(),
    budget: 50000,
    requestId: randomUUID(),
  });
  expect(invalid.status()).toBe(422);
  let state = await (await post(request, "credits/state")).json();
  expect(state.balance).toEqual({
    free_plan_used: false,
    plan_credits: 0,
    swap_credits: 0,
  });
  const ids = [randomUUID(), randomUUID()];
  const results = await Promise.all(
    ids.map((requestId) =>
      post(request, "ai/plans", { ...profile(), requestId }),
    ),
  );
  expect(results.map((r) => r.status()).sort()).toEqual([200, 402]);
  const winner = results.findIndex((r) => r.status() === 200);
  const plan = await results[winner].json();
  expect(plan.data.meals).toHaveLength(7);
  expect(new Set(plan.data.meals.map((m: { day: string }) => m.day)).size).toBe(
    7,
  );
  expect(plan.data.profile).toBeUndefined();
  expect(plan.data.preferences).toBeTruthy();
  const retry = await (
    await post(request, "ai/plans", { ...profile(), requestId: ids[winner] })
  ).json();
  expect(retry.id).toBe(plan.id);
  expect(retry.reused).toBe(true);
  expect(
    (
      await post(request, `plans/${plan.id}/replacement-options`, {
        slotId: plan.data.meals[0].id,
      })
    ).status(),
  ).toBe(402);
  expect(
    (
      await post(request, `plans/${plan.id}/replace`, {
        slotId: plan.data.meals[0].id,
        recipeId: "ga-kho-gung",
        revision: 1,
        requestId: randomUUID(),
      })
    ).status(),
  ).toBe(402);
  state = await (await post(request, "credits/state")).json();
  expect(state.balance).toEqual({
    free_plan_used: true,
    plan_credits: 0,
    swap_credits: 0,
  });
  expect(state.plans).toHaveLength(1);
  expect(
    state.history.filter((h: { kind: string }) => h.kind === "FREE_PLAN"),
  ).toHaveLength(1);
});
test("Mua mã và nạp không trùng, mã gắn tài khoản, tạo lại/đổi món trừ đúng loại lượt", async ({
  browser,
}) => {
  const c = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  const other = await browser.newContext({ baseURL: "http://127.0.0.1:3000" });
  await register(c.request);
  await register(other.request);
  const key = randomUUID();
  const purchases = await Promise.all([
    post(c.request, "credits/purchase", {
      productId: "tuan-moi",
      requestId: key,
      price: 1,
      plan_credits: 999,
    }),
    post(c.request, "credits/purchase", {
      productId: "tuan-moi",
      requestId: key,
    }),
  ]);
  expect(purchases.map((r) => r.status())).toEqual([200, 200]);
  const [a, b] = await Promise.all(purchases.map((r) => r.json()));
  expect(a.code.code_value).toBe(b.code.code_value);
  let state = await (await post(c.request, "credits/state")).json();
  expect(state.codes).toHaveLength(1);
  expect(state.balance.plan_credits).toBe(0);
  expect(
    (
      await post(other.request, "credits/redeem", { code: a.code.code_value })
    ).status(),
  ).toBe(404);
  const redeemed = await Promise.all([
    post(c.request, "credits/redeem", { code: a.code.code_value }),
    post(c.request, "credits/redeem", { code: a.code.code_value }),
  ]);
  expect(redeemed.map((r) => r.status())).toEqual([200, 200]);
  state = await (await post(c.request, "credits/state")).json();
  expect(state.balance.plan_credits).toBe(1);
  expect(state.balance.swap_credits).toBe(3);
  expect(
    state.history.filter((h: { kind: string }) => h.kind === "REDEEM"),
  ).toHaveLength(1);
  const free = await (
    await post(c.request, "ai/plans", { ...profile(), requestId: randomUUID() })
  ).json();
  expect(free.entitlements.plan_credits).toBe(1);
  const paid = await (
    await post(c.request, "ai/plans", { ...profile(), requestId: randomUUID() })
  ).json();
  expect(paid.entitlements.plan_credits).toBe(0);
  const options = await (
    await post(c.request, `plans/${paid.id}/replacement-options`, {
      slotId: paid.data.meals[0].id,
    })
  ).json();
  expect(options.options.length).toBeGreaterThan(0);
  const swapKey = randomUUID();
  const body = {
    slotId: paid.data.meals[0].id,
    recipeId: options.options[0].meal.recipeId,
    revision: paid.revision,
    requestId: swapKey,
  };
  const changed = await (
    await post(c.request, `plans/${paid.id}/replace`, body)
  ).json();
  expect(changed.entitlements.swap_credits).toBe(2);
  expect(changed.entitlements.plan_credits).toBe(0);
  expect(changed.revision).toBe(2);
  const retry = await (
    await post(c.request, `plans/${paid.id}/replace`, body)
  ).json();
  expect(retry.entitlements.swap_credits).toBe(2);
  expect(retry.revision).toBe(2);
  const failure = await post(c.request, `plans/${paid.id}/replace`, {
    ...body,
    recipeId: "unknown",
    revision: 2,
    requestId: randomUUID(),
  });
  expect(failure.status()).toBe(409);
  state = await (await post(c.request, "credits/state")).json();
  expect(state.balance.swap_credits).toBe(2);
  await c.close();
  await other.close();
});
test("Đơn meal kit nhận đúng một mã tặng, nạp được cả lượt tuần và đổi món", async ({
  request,
}) => {
  await register(request);
  const d = await (
    await post(request, "drafts/standard", {
      kitId: "ba-bua-toi",
      servings: 1,
      startDay: addDays(today(), 11),
    })
  ).json();
  const address = {
    name: "Khách demo",
    phone: "0901234567",
    address: "12 Đường kiểm thử",
    district: "Quận 1",
    note: "",
  };
  const o = await (
    await post(request, `drafts/${d.id}/confirm`, address)
  ).json();
  expect(o.id).toBeTruthy();
  expect(o.bonusCode.plan_credits).toBe(1);
  expect(o.bonusCode.swap_credits).toBe(3);
  await post(request, `drafts/${d.id}/confirm`, address);
  let state = await (await post(request, "credits/state")).json();
  expect(state.codes).toHaveLength(1);
  expect(state.codes[0].source).toBe("MEAL_KIT");
  expect(state.codes[0].source_id).toBe(o.id);
  expect(state.balance.plan_credits).toBe(0);
  await post(request, "credits/redeem", { code: state.codes[0].code_value });
  state = await (await post(request, "credits/state")).json();
  expect(state.balance).toEqual({
    free_plan_used: false,
    plan_credits: 1,
    swap_credits: 3,
  });
});
test("Quiz áp dụng thuần chay và kỹ năng vào danh sách món, điều kiện không có món không mất free", async ({
  request,
}) => {
  await register(request);
  const blocked = await post(request, "ai/plans", {
    ...profile(),
    diet: "VEGAN",
    cookingSkill: "BEGINNER",
    dislikes: ["Đậu hũ"],
    minutes: 15,
    requestId: randomUUID(),
  });
  expect(blocked.status()).toBe(422);
  expect(
    (await (await post(request, "credits/state")).json()).balance
      .free_plan_used,
  ).toBe(false);
  const result = await post(request, "ai/plans", {
    ...profile(),
    likes: ["Bún bò"],
    diet: "VEGAN",
    cookingSkill: "BEGINNER",
    workSchedule: "NIGHT",
    mealStyles: ["RICE"],
    requestId: randomUUID(),
  });
  expect(result.status()).toBe(200);
  const plan = await result.json();
  expect(plan.data.meals).toHaveLength(7);
  expect(plan.data.preferences.diet).toBe("VEGAN");
  for (const meal of plan.data.meals) {
    expect(meal.recipeId).not.toBe("bun-bo-hue");
    expect(
      meal.parts.every(
        (p: { dietary_class: string }) => p.dietary_class === "PLANT",
      ),
    ).toBe(true);
    expect(meal.minutes).toBeLessThanOrEqual(20);
  }
});
test("Khách điền quiz rồi đăng ký giữ hồ sơ, tạo 14 bữa/7 ngày, mua và nạp mã trên UI", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.goto("/planner");
  const seen = await walkQuiz(page, { height: 170, capture: true });
  expect(seen).toHaveLength(38);
  expect(new Set(seen).size).toBe(38);
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator(".planner-form")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Đăng nhập & tạo thực đơn", exact: true })
    .click();
  await expect(page).toHaveURL(/\/auth\?next=/);
  await page.getByRole("tab", { name: "Tạo tài khoản" }).click();
  await page.getByLabel("Họ tên", { exact: true }).fill("Khách dùng thử");
  await page
    .getByLabel("Email", { exact: true })
    .fill("qa-ui-" + randomUUID() + "@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mealprep123!");
  await page
    .getByRole("button", { name: "Tạo tài khoản", exact: true })
    .click();
  await expect(page).toHaveURL(/\/planner\?input=/);
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "review",
  );
  await page
    .getByRole("button", { name: "Xem lại từ câu đầu", exact: true })
    .click();
  await walkQuiz(page, { stopBefore: "height" });
  await expect(page.getByLabel("Chiều cao (cm)", { exact: true })).toHaveValue(
    "170",
  );
  await page.reload();
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "review",
  );
  await page
    .getByRole("button", { name: "Tạo thực đơn miễn phí", exact: true })
    .click();
  await expect(page).toHaveURL(/\/plan\//);
  const route = new URL(page.url()).pathname;
  await expect(page.locator(".plan-meal")).toHaveCount(14);
  await page
    .getByRole("button", { name: /Đổi món/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "Bạn cần 1 lượt đổi món",
  );
  await page.screenshot({
    path: "qa/credits-paywall-1440.png",
    fullPage: false,
  });
  await page.getByRole("link", { name: "Nạp lượt", exact: true }).click();
  await expect(page).toHaveURL(/\/credits$/);
  await page
    .locator(".credit-product")
    .filter({ hasText: "Thêm một tuần" })
    .getByRole("button", { name: "Chọn gói lượt" })
    .click();
  await page.getByRole("button", { name: "Xác nhận mua mô phỏng" }).click();
  await expect(page.locator(".code-card")).toHaveCount(1);
  await page
    .locator(".code-card")
    .getByRole("button", { name: "Nạp mã này" })
    .click();
  await expect(page.locator(".credit-strip")).toContainText(
    "1 lượt tạo tuần · 3 lượt đổi món",
  );
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: "qa/credits-after-redeem-1440.png",
    fullPage: true,
  });
  await page.goto(route);
  await page
    .getByRole("button", { name: /Đổi món/ })
    .first()
    .click();
  await page.locator(".replacement").first().getByRole("button").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".credit-strip")).toContainText(
    "1 lượt tạo tuần · 2 lượt đổi món",
  );
});
test("Khách hết lượt tạo tuần, điền khác mặc định sang nạp, mua và nạp mã, trở về đúng khảo sát và tạo thành công trừ một lượt", async ({
  page,
}) => {
  test.setTimeout(180000);
  await register(page.request);
  const free = await post(page.request, "ai/plans", {
    ...profile(),
    requestId: randomUUID(),
  });
  expect(free.status()).toBe(200);
  await page.goto("/planner");
  const answers = {
    age: 32,
    height: 175,
    weight: 68,
    targetWeight: 65,
    diet: "Ăn cá, không ăn thịt",
  };
  await walkQuiz(page, answers);
  await expect(
    page.getByText("Bạn cần nạp thêm lượt tạo tuần", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Nạp lượt & giữ khảo sát", exact: true })
    .click();
  await expect(page).toHaveURL(/\/credits\?returnTo=/);
  await page
    .locator(".credit-product")
    .filter({ hasText: "Thêm một tuần" })
    .getByRole("button", { name: "Chọn gói lượt" })
    .click();
  await page.getByRole("button", { name: "Xác nhận mua mô phỏng" }).click();
  await expect(page.locator(".code-card")).toHaveCount(1);
  await page
    .locator(".code-card")
    .getByRole("button", { name: "Nạp mã này" })
    .click();
  await expect(page.locator(".credit-strip")).toContainText("1 lượt tạo tuần");
  await page
    .locator(".summary")
    .getByRole("link", { name: "Tiếp tục tạo thực đơn", exact: true })
    .click();
  await expect(page).toHaveURL(/\/planner\?input=/);
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "review",
  );
  await expect(page.locator(".quiz-summary").first()).toContainText(
    "Ăn cá, không thịt",
  );
  await expect(
    page.getByText("Mong muốn 65 kg", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Xem lại từ câu đầu", exact: true })
    .click();
  await walkQuiz(page, { ...answers, stopBefore: "height" });
  await expect(page.getByLabel("Chiều cao (cm)", { exact: true })).toHaveValue(
    "175",
  );
  await walkQuiz(page, answers);
  await page
    .getByRole("button", { name: "Tạo thực đơn tuần", exact: true })
    .click();
  await expect(page).toHaveURL(/\/plan\//);
  const state = await (await post(page.request, "credits/state")).json();
  expect(state.balance.plan_credits).toBe(0);
});
