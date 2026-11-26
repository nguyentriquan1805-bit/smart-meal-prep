import { test, expect, type APIRequestContext } from "@playwright/test";
import { Pool } from "pg";
import { today, addDays, weekStart } from "../../src/lib/domain";
import { defaultKitchenConstraints } from "../../src/lib/weekly-menu";
import { mkdir } from "node:fs/promises";
import { slotFixture } from "./slot-fixture";
const token = crypto.randomUUID().slice(0, 8),
  fresh = "qa-operation-fresh-" + token,
  pantry = "qa-operation-pantry-" + token;
const db = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const days = Array.from({ length: 7 }, (_, i) => addDays(today(), i));
const cycleIds = new Map<string, string>();
const recipeIds = [1, 2, 3].map(
  (i) => "qa-operation-recipe-" + token + "-" + i,
);
async function post(
  request: APIRequestContext,
  path: string,
  data: unknown = {},
) {
  const res = await request.post("/api/" + path, { data });
  expect(res.status(), await res.text()).toBe(200);
  return res.json();
}
test.beforeAll(async () => {
  if (!process.env.DATABASE_URL?.includes(":54330/"))
    throw new Error(
      "Operations E2E requires the isolated QA database on 54330.",
    );
  for (const [id, name, mode] of [
    [fresh, "Rau kiểm thử " + token, "DAILY"],
    [pantry, "Gia vị kiểm thử " + token, "PANTRY"],
  ]) {
    await db.query(
      "INSERT INTO ingredients(id,name,unit,kcal_100,step,source,inventory_mode,dietary_class,weight_basis) VALUES($1,$2,'g',100,5,'Dữ liệu tổng hợp chỉ dùng kiểm thử',$3,'PLANT','RAW')",
      [id, name, mode],
    );
    for (const day of days)
      await db.query(
        "INSERT INTO inventory_stock(day,ingredient_id,planned,received) VALUES($1,$2,5000,$3)",
        [day, id, day === today() ? 5000 : 0],
      );
  }
  for (let i = 0; i < 3; i++)
    await db.query(
      "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,'APPROVED',$3,'demo-kitchen',now())",
      [
        recipeIds[i],
        "Món vận hành " + (i + 1) + " · " + token,
        {
          image: "/images/kit-open.png",
          description: "Món tổng hợp dùng cho QA, không công bố bếp thật",
          price: 30000 + i * 1000,
          minutes: 20,
          difficulty: "EASY",
          tools: ["Nồi"],
          tags: ["Kiểm thử"],
          openDays: [],
          menuOrigin: "CHEF",
          parts: [
            {
              ingredientId: fresh,
              quantity: 100,
              min: 100,
              max: 100,
              prep: "Rửa sạch, cân trước sơ chế",
            },
            {
              ingredientId: pantry,
              quantity: 5,
              min: 5,
              max: 5,
              prep: "Đóng riêng",
              packet: "A",
            },
          ],
          steps: [
            "Đối chiếu nguyên liệu và dụng cụ.",
            "Nấu chín nguyên liệu trong nồi.",
            "Chia đúng phần và dùng ngay.",
          ],
        },
      ],
    );
  for (const week of [...new Set(days.map(weekStart))]) {
    const id = "qa-operation-cycle-" + token + "-" + week;
    cycleIds.set(week, id);
    const counters = (
      await db.query("SELECT day,shift,booked_servings FROM delivery_shifts")
    ).rows;
    const entries = days
      .filter((d) => weekStart(d) === week)
      .flatMap((day) =>
        ["LUNCH", "DINNER"].flatMap((meal) =>
          recipeIds.map((recipeId, i) => ({
            day,
            meal,
            recipeId,
            option: i + 1,
            portions:
              Number(
                counters.find(
                  (s) =>
                    s.day === day &&
                    s.shift === (meal === "LUNCH" ? "LUNCH" : "EVENING"),
                )?.booked_servings ?? 0,
              ) + 10,
          })),
        ),
      );
    await db.query(
      "INSERT INTO kitchen_menu_cycles(id,start_day,data,created_by) VALUES($1,$2,$3,'demo-kitchen')",
      [
        id,
        week,
        {
          version: 2,
          entries,
          optionsPerMeal: 3,
          constraints: defaultKitchenConstraints,
          aiStatus: "Fixture tổng hợp, không gọi AI thật",
        },
      ],
    );
  }
});
test.afterAll(async () => {
  await db.end();
});
test("Đổi món sau xác nhận: lỗi giữ nguyên đơn, chấp nhận giá và giữ hàng nguyên khối, không trừ lượt khách", async ({
  request,
  browser,
}) => {
  const fixture = await slotFixture(100);
  const buyer = await browser.newContext({ baseURL: "http://127.0.0.1:3001" });
  try {
    await post(request, "auth/login", {
      email: "bep@mealprep.vn",
      password: "Mealprep123!",
    });
    await post(buyer.request, "auth/register", {
      email: "qa-swap-" + crypto.randomUUID() + "@example.test",
      name: "QA đổi theo cung ứng",
      password: "Mealprep123!",
    });
    const alt = (
      await fixture.db.query("SELECT data FROM recipes WHERE id=$1", [
        fixture.recipeIds[1],
      ])
    ).rows[0].data;
    alt.parts[0] = { ...alt.parts[0], quantity: 150, min: 150, max: 150 };
    await fixture.db.query("UPDATE recipes SET data=$2 WHERE id=$1", [
      fixture.recipeIds[1],
      alt,
    ]);
    const draft = await post(buyer.request, "drafts/standard", {
      kitId: fixture.kitId,
      servings: 1,
      startDay: fixture.day,
    });
    const order = await post(buyer.request, "drafts/" + draft.id + "/confirm", {
      name: "QA đổi",
      phone: "0901234567",
      address: "Chỉ kiểm thử",
      district: "Quận 1",
      note: "Không phải đơn thật",
    });
    const original = (
      await fixture.db.query("SELECT snapshot FROM orders WHERE id=$1", [
        order.id,
      ])
    ).rows[0].snapshot;
    const leg = (
      await fixture.db.query("SELECT * FROM deliveries WHERE order_id=$1", [
        order.id,
      ])
    ).rows[0];
    const payload = {
      deliveryId: leg.id,
      version: leg.version,
      mealId: original.meals[0].id,
      recipeId: fixture.offerId(2),
      acceptedDelta: 1000,
      note: "Đổi theo cung ứng đã được khách đồng ý",
      confirmed: true,
      requestId: crypto.randomUUID(),
    };
    const failure = await request.post("/api/kitchen/order-swap", {
      data: payload,
    });
    expect(failure.status()).toBe(409);
    expect(
      (
        await fixture.db.query("SELECT snapshot FROM orders WHERE id=$1", [
          order.id,
        ])
      ).rows[0].snapshot,
    ).toEqual(original);
    expect(
      Number(
        (
          await fixture.db.query(
            "SELECT quantity FROM inventory_allocations WHERE order_id=$1 AND ingredient_id=$2 AND status='RESERVED'",
            [order.id, fixture.fresh],
          )
        ).rows[0].quantity,
      ),
    ).toBe(100);
    const current = await post(request, "kitchen/state");
    await post(request, "kitchen/inventory-receive", {
      day: fixture.day,
      revision: current.inventoryRevision,
      requestId: crypto.randomUUID(),
      rows: [{ ingredientId: fixture.fresh, quantity: 50 }],
    });
    const before = await post(buyer.request, "credits/state");
    const success = await post(request, "kitchen/order-swap", {
      ...payload,
      requestId: crypto.randomUUID(),
    });
    expect(success.ok).toBe(true);
    expect(
      Number(
        (
          await fixture.db.query(
            "SELECT quantity FROM inventory_allocations WHERE order_id=$1 AND ingredient_id=$2 AND status='RESERVED'",
            [order.id, fixture.fresh],
          )
        ).rows[0].quantity,
      ),
    ).toBe(150);
    expect(
      (
        await fixture.db.query(
          "SELECT snapshot FROM order_revisions WHERE order_id=$1",
          [order.id],
        )
      ).rows[0].snapshot,
    ).toEqual(original);
    expect((await post(buyer.request, "credits/state")).balance).toEqual(
      before.balance,
    );
  } finally {
    await buyer.close();
    await fixture.close();
  }
});
test("Toàn flow: nháp tuần → duyệt bữa → thực nhập → mua phần mở → xuất → checklist → bàn giao, desktop/mobile", async ({
  page,
  browser,
  request,
}) => {
  await post(request, "auth/login", {
    email: "bep@mealprep.vn",
    password: "Mealprep123!",
  });
  const state = () => post(request, "kitchen/state");
  async function mealAction(day: string, meal: string, action: string) {
    const current = await state(),
      id = cycleIds.get(weekStart(day))!;
    return post(request, "kitchen/menu-meal", {
      id,
      day,
      meal,
      action,
      version:
        current.menuMeals.find(
          (m: { cycle_id: string; day: string; meal: string }) =>
            m.cycle_id === id && m.day === day && m.meal === meal,
        )?.version ?? 1,
      requestId: crypto.randomUUID(),
      confirmed: true,
    });
  }
  for (const day of days) await mealAction(day, "LUNCH", "APPROVE");
  const guest = await browser.newContext({ baseURL: "http://127.0.0.1:3001" });
  await post(guest.request, "auth/register", {
    email: "qa-operations-" + crypto.randomUUID() + "@example.test",
    name: "Khách QA vận hành",
    password: "Mealprep123!",
  });
  const profile = {
    age: 30,
    sex: "female",
    height: 165,
    weight: 60,
    activity: 1.375,
    goal: "healthy",
    servings: 2,
    likes: [],
    dislikes: [],
    avoid: [],
    minutes: 25,
    budget: 1000000,
    save: false,
    slots: days.map((day) => ({ day, meal: "LUNCH" })),
  };
  const requestId = crypto.randomUUID(),
    plan = await post(guest.request, "ai/plans", { ...profile, requestId });
  expect(plan.data.meals).toHaveLength(7);
  expect(
    (await post(guest.request, "ai/plans", { ...profile, requestId })).id,
  ).toBe(plan.id);
  expect(
    (
      await db.query(
        "SELECT count(*) FROM inventory_allocations WHERE ingredient_id=$1",
        [fresh],
      )
    ).rows[0].count,
  ).toBe("0");
  const blocked = await guest.request.post(
    "/api/plans/" + plan.id + "/checkout",
    { data: { mealIds: [plan.data.meals[0].id], revision: plan.revision } },
  );
  expect(blocked.status()).toBe(409);
  let current = await state();
  await post(request, "kitchen/inventory-reconcile", {
    day: days[0],
    requestId: crypto.randomUUID(),
    revision: current.inventoryRevision,
    reason: "Đối chiếu phiếu nhận kiểm thử",
    rows: [
      ...current.inventory
        .filter(
          (r: { day: string; ingredient_id: string; received: string }) =>
            r.day === days[0] &&
            ![fresh, pantry].includes(r.ingredient_id) &&
            Number(r.received) > 0,
        )
        .map((r: { ingredient_id: string; received: string }) => ({
          ingredientId: r.ingredient_id,
          quantity: Number(r.received),
        })),
      { ingredientId: fresh, quantity: 4000 },
      { ingredientId: pantry, quantity: 1000 },
    ],
  });
  await post(request, "kitchen/service-configure", {
    day: days[0],
    shift: "LUNCH",
    version:
      current.shifts.find(
        (s: { day: string; shift: string }) =>
          s.day === days[0] && s.shift === "LUNCH",
      )?.configuration_version ?? 1,
    capacity: 10000,
    capacityServings: 10000,
    opens: addDays(days[0], -1) + "T00:00:00+07:00",
    cutoff: days[0] + "T23:58:00+07:00",
    prep: days[0] + "T23:58:30+07:00",
    handoff: days[0] + "T23:59:00+07:00",
    handoffEnd: days[0] + "T23:59:59+07:00",
  });
  await mealAction(days[0], "LUNCH", "OPEN");
  const customerPage = await guest.newPage();
  await customerPage.goto("/plan/" + plan.id);
  await expect(
    customerPage.getByRole("button", { name: "Đặt các bữa đã chọn" }),
  ).toBeEnabled();
  expect(
    await customerPage.getByRole("checkbox", { checked: true }).count(),
  ).toBe(1);
  await customerPage
    .getByRole("button", { name: "Đặt các bữa đã chọn" })
    .click();
  await customerPage.waitForURL("**/checkout/**");
  const draftId = customerPage.url().split("/").pop()!;
  const order = await post(guest.request, "drafts/" + draftId + "/confirm", {
    name: "Khách kiểm thử",
    phone: "0900000000",
    address: "Dữ liệu QA, không phải giao hàng thật",
    district: "Quận 1",
    note: "Giao nhận mô phỏng",
  });
  current = await state();
  const purchased = current.orders.find(
    (o: { id: string }) => o.id === order.id,
  );
  expect(purchased.snapshot.meals).toHaveLength(1);
  expect(purchased.snapshot.meals[0].servings).toBe(2);
  const leg = purchased.deliveries[0];
  const now = Date.now(),
    stamp = (delta: number) => new Date(now + delta).toISOString();
  const cfg = current.shifts.find(
    (s: { day: string; shift: string }) =>
      s.day === days[0] && s.shift === "LUNCH",
  );
  await post(request, "kitchen/service-configure", {
    day: days[0],
    shift: "LUNCH",
    version: cfg.configuration_version,
    capacity: 10000,
    capacityServings: 10000,
    opens: addDays(days[0], -1) + "T00:00:00+07:00",
    cutoff: stamp(-120000),
    prep: stamp(-60000),
    handoff: stamp(60000),
    handoffEnd: stamp(120000),
  });
  const late = await guest.request.post("/api/drafts/standard", {
    data: {
      kitId: "menu-" + days[0] + "-LUNCH",
      servings: 1,
      startDay: days[0],
    },
  });
  expect(late.status()).toBe(409);
  await post(request, "kitchen/delivery-status", {
    deliveryId: leg.id,
    version: leg.version,
    status: "PREPARING",
    requestId: crypto.randomUUID(),
    confirmed: true,
  });
  const consumed = Number(
    (
      await db.query(
        "SELECT consumed FROM inventory_stock WHERE day=$1 AND ingredient_id=$2",
        [days[0], fresh],
      )
    ).rows[0].consumed,
  );
  expect(consumed).toBe(200);
  await page.goto("/auth?next=%2Fkitchen%2Fprep");
  await page.getByLabel("Email").fill("bep@mealprep.vn");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("Mealprep123!");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await page.waitForURL("**/kitchen/prep");
  const ticket = page
    .locator(".prep-ticket")
    .filter({ has: page.getByRole("heading", { name: new RegExp(order.id) }) });
  await expect(
    ticket.getByRole("button", { name: "Xác nhận đóng gói" }),
  ).toBeDisabled();
  const checks = ticket.locator('.prep-checks input[type="checkbox"]');
  expect(await checks.count()).toBe(9);
  for (let i = 0; i < 9; i++) {
    await checks.nth(i).check();
    await expect(page.getByText("Đã lưu thao tác trên server.")).toBeVisible();
    await expect(checks.nth(i)).toBeEnabled();
  }
  await page.reload();
  await expect(ticket.locator(".prep-checks input:checked")).toHaveCount(9);
  await ticket.getByRole("button", { name: "Xác nhận đóng gói" }).click();
  await expect(
    ticket.getByRole("button", { name: "Bàn giao lượt này" }),
  ).toBeVisible();
  expect(
    Number(
      (
        await db.query(
          "SELECT consumed FROM inventory_stock WHERE day=$1 AND ingredient_id=$2",
          [days[0], fresh],
        )
      ).rows[0].consumed,
    ),
  ).toBe(consumed);
  await mkdir("qa/operations", { recursive: true });
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({
      path: `qa/operations/prep-${width}.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await ticket.getByRole("button", { name: "Bàn giao lượt này" }).click();
  await expect(
    ticket.getByRole("button", { name: "Đã giao · mô phỏng" }),
  ).toBeVisible();
  for (const route of ["ingredients", "recipes", "orders"]) {
    await page.goto("/kitchen/" + route);
    await page.screenshot({
      path: `qa/operations/${route}-390.png`,
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await customerPage.close();
  await guest.close();
});
