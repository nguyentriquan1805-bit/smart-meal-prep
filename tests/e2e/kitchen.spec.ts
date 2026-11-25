import { test, expect, type APIRequestContext } from "@playwright/test";
import ExcelJS from "exceljs";
import { pool } from "../../src/lib/db";
import { today, addDays, weekStart, demands } from "../../src/lib/domain";
import type { Meal } from "../../src/lib/types";
import { menuDraftLibrary } from "../../src/lib/kitchen-menu";
import { mkdir, writeFile } from "node:fs/promises";
async function login(request: APIRequestContext) {
  const res = await request.post("/api/auth/login", {
    data: { email: "bep@mealprep.vn", password: "Mealprep123!" },
  });
  expect(res.status()).toBe(200);
}
async function fixture(rows: ExcelJS.CellValue[][]) {
  const wb = new ExcelJS.Workbook(),
    templatePath = "public/templates/nhap-kho.xlsx";
  await wb.xlsx.readFile(templatePath);
  const sheet = wb.getWorksheet("Nhap kho")!;
  rows.forEach((row, index) => {
    sheet.getRow(index + 2).values = row;
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const cycleIds: string[] = [];
const sourceFixtureIds: string[] = [];
const menuTestWeek = weekStart(addDays(today(), 14));
let originalWeekly: {
  week_start: string;
  ingredient_id: string;
  expected: string;
  actual: string | null;
  reserved: string;
}[] = [];
test.beforeAll(async () => {
  // Synthetic approved fixtures exercise scheduling only; never a production
  // recipe source. The menu service no longer calls the demo library.
  const ingredients = (await pool.query("SELECT * FROM ingredients")).rows;
  for (const recipe of menuDraftLibrary(ingredients, menuTestWeek).slice(
    0,
    1,
  )) {
    const id = "qa-source-" + crypto.randomUUID();
    sourceFixtureIds.push(id);
    await pool.query(
      "INSERT INTO recipes(id,name,status,data,reviewed_by,reviewed_at) VALUES($1,$2,'APPROVED',$3,'demo-kitchen',now())",
      [
        id,
        "Món bếp QA - " + recipe.name,
        {
          ...recipe.data,
        },
      ],
    );
  }
  originalWeekly = (
    await pool.query(
      "SELECT * FROM weekly_ingredient_stock WHERE week_start=$1",
      [menuTestWeek],
    )
  ).rows;
  await pool.query(
    "INSERT INTO weekly_ingredient_stock(week_start,ingredient_id,expected,actual) SELECT $1,id,50000,50000 FROM ingredients WHERE data_status='KNOWN' ON CONFLICT(week_start,ingredient_id) DO UPDATE SET expected=50000,actual=50000,reserved=0",
    [menuTestWeek],
  );
});
test.afterAll(async () => {
  for (const id of cycleIds) {
    await pool.query("DELETE FROM meal_kits WHERE id LIKE $1", [id + "-week"]);
    await pool.query("DELETE FROM kitchen_menu_cycles WHERE id=$1", [id]);
    await pool.query("DELETE FROM recipes WHERE id LIKE $1", [id + "-slot-%"]);
  }
  await pool.query("DELETE FROM weekly_ingredient_stock WHERE week_start=$1", [
    menuTestWeek,
  ]);
  for (const r of originalWeekly)
    await pool.query(
      "INSERT INTO weekly_ingredient_stock VALUES($1,$2,$3,$4,$5)",
      [r.week_start, r.ingredient_id, r.expected, r.actual, r.reserved],
    );
  await pool.query("DELETE FROM recipes WHERE id=ANY($1::text[])", [
    sourceFixtureIds,
  ]);
  await pool.end();
});
test("Excel: quyền bếp, đổi đơn vị, xem trước không ghi, nhập nguyên khối và chống lặp", async ({
  request,
  browser,
}) => {
  const guest = await browser.newContext();
  const day = weekStart(addDays(today(), 35)),
    original = (
      await pool.query(
        "SELECT * FROM weekly_ingredient_stock WHERE week_start=$1 AND ingredient_id='rice'",
        [day],
      )
    ).rows[0];
  const buffer = await fixture([
    ["rice", day, "kg", 1.25],
    ["Gạo tẻ", day, "g", 500],
  ]);
  const send = (r: APIRequestContext, mode: string, bytes = buffer) =>
    r.post("/api/kitchen/import", {
      multipart: {
        mode,
        weekStart: day,
        file: {
          name: "test-import.xlsx",
          mimeType:
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          buffer: bytes,
        },
      },
    });
  expect((await send(guest.request, "preview")).status()).toBe(401);
  await guest.close();
  await login(request);
  let hash = "";
  try {
    const preview = await send(request, "preview");
    expect(preview.status()).toBe(200);
    const data = await preview.json();
    hash = data.fileHash;
    expect(data.errors).toEqual([]);
    expect(data.rows.map((r: { quantity: number }) => r.quantity)).toEqual([
      1250, 500,
    ]);
    const unchanged = (
      await pool.query(
        "SELECT actual FROM weekly_ingredient_stock WHERE week_start=$1 AND ingredient_id='rice'",
        [day],
      )
    ).rows[0];
    expect(unchanged?.actual).toBe(original?.actual);
    const invalid = await fixture([
      ["rice", day, "kg", 2],
      ["không tồn tại", day, "g", 20],
    ]);
    const errors = await (await send(request, "preview", invalid)).json();
    expect(errors.errors).toHaveLength(1);
    expect((await send(request, "commit", invalid)).status()).toBe(422);
    expect((await send(request, "commit")).status()).toBe(200);
    const once = (
      await pool.query(
        "SELECT actual,reserved FROM weekly_ingredient_stock WHERE week_start=$1 AND ingredient_id='rice'",
        [day],
      )
    ).rows[0];
    expect(Number(once.actual)).toBe(Number(original?.actual ?? 0) + 1750);
    expect(Number(once.reserved)).toBe(Number(original?.reserved ?? 0));
    expect((await (await send(request, "commit")).json()).alreadyImported).toBe(
      true,
    );
    const twice = (
      await pool.query(
        "SELECT actual FROM weekly_ingredient_stock WHERE week_start=$1 AND ingredient_id='rice'",
        [day],
      )
    ).rows[0];
    expect(twice.actual).toBe(once.actual);
    const formula = await fixture([
      ["rice", day, "g", { formula: "1+1", result: 2 }],
    ]);
    expect(
      (await (await send(request, "preview", formula)).json()).errors[0]
        .message,
    ).toContain("không dùng công thức");
  } finally {
    if (hash)
      await pool.query("DELETE FROM stock_imports WHERE file_hash=$1", [hash]);
    if (original)
      await pool.query(
        "UPDATE weekly_ingredient_stock SET actual=$2,expected=$3 WHERE week_start=$1 AND ingredient_id='rice'",
        [day, original.actual, original.expected],
      );
    else
      await pool.query(
        "DELETE FROM weekly_ingredient_stock WHERE week_start=$1 AND ingredient_id='rice'",
        [day],
      );
  }
});
test("Menu: một tuần, 14 bữa x 3 món, duyệt đủ công thức và mở một gói tuần", async ({
  page,
  browser,
}) => {
  await login(page.request);
  const id = crypto.randomUUID();
  cycleIds.push(id);
  const startDay = menuTestWeek;
  for (const constraints of [
    { maxPrice: 10000 },
    { avoid: ["Gạo", "Bún", "Thịt", "Đậu", "Tôm", "Cá"] },
  ]) {
    const rejected = await page.request.post("/api/kitchen/menu-generate", {
      data: {
        requestId: crypto.randomUUID(),
        startDay,
        portions: 20,
        constraints,
      },
    });
    expect(rejected.status()).toBe(200);
    expect((await rejected.json()).needsReview).toBe(true);
  }
  const insufficient=await page.request.post('/api/kitchen/menu-generate',{data:{requestId:crypto.randomUUID(),startDay,portions:500}});
  expect(insufficient.status()).toBe(200);
  const insufficientBody=await insufficient.json();
  expect(insufficientBody.needsReview).toBe(true);
  expect(insufficientBody.cycle).toBeUndefined();
  const generated = await page.request.post("/api/kitchen/menu-generate", {
    data: {
      requestId: id,
      startDay,
      portions: 20,
      chefSelections: [
        { day: startDay, meal: "LUNCH", recipeId: sourceFixtureIds[0] },
      ],
    },
  });
  expect(generated.status()).toBe(200);
  const cycle = (await generated.json()).cycle;
  expect(cycle.data.entries).toHaveLength(42);
  expect(
    new Set(cycle.data.entries.map((e: { day: string }) => e.day)).size,
  ).toBe(7);
  for (let slot = 0; slot < 14; slot++)
    expect(
      cycle.data.entries
        .slice(slot * 3, slot * 3 + 3)
        .map((e: { option: number }) => e.option),
    ).toEqual([1, 2, 3]);
  const repeated = await (
    await page.request.post("/api/kitchen/menu-generate", {
      data: { requestId: id, startDay, portions: 20 },
    })
  ).json();
  expect(repeated.cycle.id).toBe(id);
  const recipes = (
    await pool.query("SELECT * FROM recipes WHERE id LIKE $1 ORDER BY id", [
      id + "-slot-%",
    ])
  ).rows;
  expect(recipes).toHaveLength(42);
  const chefDefault = recipes.find(
    (r) => r.id === cycle.data.entries[0].recipeId,
  );
  expect(chefDefault.data.menuOrigin).toBe("CHEF");
  expect(chefDefault.data.source).toBeUndefined();
  expect(chefDefault.name).toContain("Món bếp QA");
  for (let slot = 0; slot < 14; slot++) {
    const ids = cycle.data.entries
      .slice(slot * 3, slot * 3 + 3)
      .map((e: { recipeId: string }) => e.recipeId);
    expect(
      new Set(recipes.filter((r) => ids.includes(r.id)).map((r) => r.name))
        .size,
    ).toBe(3);
  }
  expect(
    recipes.every((r) => r.status === "DRAFT" && r.data.steps.length >= 3),
  ).toBe(true);
  expect(
    (
      await page.request.post("/api/kitchen/menu-publish", { data: { id } })
    ).status(),
  ).toBe(422);
  expect(
    (
      await page.request.post("/api/kitchen/menu-publish", {
        data: { id, reviewConfirmed: true },
      })
    ).status(),
  ).toBe(409);
  const first = recipes[0];
  expect(
    (
      await page.request.post("/api/kitchen/recipes", {
        data: {
          ...first,
          status: "SELLING",
          review: { quantities: true, instructions: true },
        },
      })
    ).status(),
  ).toBe(422);
  // Even an inconsistent early SELLING row cannot escape the whole-menu gate.
  await pool.query(
    "UPDATE recipes SET status='SELLING',reviewed_by='demo-kitchen',reviewed_at=now() WHERE id=$1",
    [first.id],
  );
  expect(await (await page.request.get("/planner")).text()).not.toContain(
    first.id,
  );
  await pool.query(
    "UPDATE recipes SET status='DRAFT',reviewed_by=NULL,reviewed_at=NULL WHERE id=$1",
    [first.id],
  );
  expect(
    (
      await page.request.post("/api/kitchen/recipes", {
        data: {
          ...first,
          status: "APPROVED",
          review: { quantities: true, instructions: true },
          data: { ...first.data, price: 101000 },
        },
      })
    ).status(),
  ).toBe(422);
  expect(
    (
      await page.request.post("/api/kitchen/recipes", {
        data: { ...first, status: "APPROVED" },
      })
    ).status(),
  ).toBe(422);
  await page.goto("/kitchen/recipes");
  await expect(
    page.getByText("0/42 công thức đã duyệt", { exact: false }),
  ).toBeVisible();
  await mkdir("qa/kitchen-flow", { recursive: true });
  const metrics = [];
  for (const width of [1440, 768, 390, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({
      path: "qa/kitchen-flow/calendar-" + width + ".png",
      fullPage: true,
    });
    metrics.push({
      width,
      view: "calendar",
      overflow: await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    });
  }
  await page.getByRole("button", { name: "Theo ô", exact: true }).click();
  await page.screenshot({
    path: "qa/kitchen-flow/cards-360.png",
    fullPage: true,
  });
  await expect(
    page.getByRole("button", { name: "Tuần 2", exact: false }),
  ).toHaveCount(0);
  await expect(page.locator(".weekly-slot")).toHaveCount(14);
  await expect(page.locator(".weekly-menu-option")).toHaveCount(42);
  await page
    .getByRole("button", { name: "Thư viện công thức", exact: true })
    .click();
  await expect(page.getByRole("searchbox")).toBeVisible();
  await page.getByLabel("Tìm công thức").fill(first.name);
  const selectedRecipe = page.locator('[data-recipe-id="' + first.id + '"]');
  await expect(selectedRecipe).toBeVisible();
  await selectedRecipe
    .getByRole("button", { name: "Kiểm tra & duyệt", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Duyệt công thức", exact: true }),
  ).toBeDisabled();
  await page.screenshot({
    path: "qa/kitchen-flow/review-360.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Duyệt món", exact: true }).click();
  await page.screenshot({
    path: "qa/kitchen-flow/review-actions-360.png",
    fullPage: true,
  });
  await page
    .getByLabel("Tôi đã kiểm tra định lượng, nguyên liệu và dị ứng.")
    .check();
  await page
    .getByLabel(
      "Tôi đã kiểm tra hướng dẫn, dụng cụ và tổng thời gian khách chuẩn bị + nấu tại nhà.",
    )
    .check();
  await page
    .getByRole("button", { name: "Duyệt công thức", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  for (const recipe of recipes.slice(1))
    expect(
      (
        await page.request.post("/api/kitchen/recipes", {
          data: {
            ...recipe,
            status: "APPROVED",
            review: { quantities: true, instructions: true },
          },
        })
      ).status(),
    ).toBe(200);
  expect(
    (
      await page.request.post("/api/kitchen/menu-portions", {
        data: { id, day: startDay, meal: "LUNCH", portions: 25 },
      })
    ).status(),
  ).toBe(200);
  expect(
    (
      await page.request.post("/api/kitchen/menu-publish", { data: { id } })
    ).status(),
  ).toBe(422);
  await page.setViewportSize({width:1440,height:900});
  await page.reload();
  const approval = page.getByLabel(
    "Tôi đã kiểm tra toàn bộ menu và đồng ý công bố cho khách.",
  );
  await expect(
    page.getByRole("button", {
      name: "Duyệt & công bố menu tuần",
      exact: true,
    }),
  ).toBeDisabled();
  await approval.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "qa/kitchen-flow/menu-approval-1440.png",
    fullPage: false,
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await approval.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: "qa/kitchen-flow/menu-approval-360.png",
    fullPage: false,
  });
  await approval.check();
  await page
    .getByRole("button", { name: "Duyệt & công bố menu tuần", exact: true })
    .click();
  await expect(
    page.getByText(
      "Đã mở bán một tuần. Khách chỉ thấy món đề xuất; bấm đổi mới hiện hai món còn lại.",
      { exact: true },
    ),
  ).toBeVisible();
  const audit = (
    await pool.query(
      "SELECT published_by,published_at FROM kitchen_menu_cycles WHERE id=$1",
      [id],
    )
  ).rows[0];
  expect(audit.published_by).toBe("demo-kitchen");
  expect(audit.published_at).toBeTruthy();
  await page.screenshot({path:'qa/kitchen-flow/menu-published-360.png',fullPage:false});
  expect(await (await page.request.get("/planner")).text()).toContain(first.id);
  const kits = (
    await pool.query("SELECT * FROM meal_kits WHERE id LIKE $1 ORDER BY id", [
      id + "-week",
    ])
  ).rows;
  expect(kits).toHaveLength(1);
  expect(
    kits[0].data.recipeOptions.every(
      (ids: string[]) => ids.length === 3 && new Set(ids).size === 3,
    ),
  ).toBe(true);
  expect(
    kits.every(
      (k) => k.data.recipes.length === 14 && k.data.schedule.length === 14,
    ),
  ).toBe(true);
  const quoted = await page.request.post("/api/drafts/standard", {
    data: { kitId: kits[0].id, servings: 1, startDay },
  });
  expect(quoted.status()).toBe(200);
  const draft = await quoted.json();
  const meals = draft.data.meals;
  expect(meals).toHaveLength(14);
  expect(new Set(meals.map((m: { day: string }) => m.day)).size).toBe(7);
  expect(
    meals.filter((m: { meal: string }) => m.meal === "LUNCH"),
  ).toHaveLength(7);
  await page.goto("/meal-kits/" + kits[0].id);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".kit-meal-grid .meal-row")).toHaveCount(14);
  await expect(page.locator(".kit-meal-grid")).not.toContainText(
    "trước khi duyệt",
  );
  await page.screenshot({
    path: "qa/kitchen-flow/customer-week-1440.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await page.screenshot({
    path: "qa/kitchen-flow/customer-week-360.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  // Customers see just the proposed meal until they explicitly ask to change it.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const before = await page.locator(".kit-meal-grid h3").allTextContents();
  await page
    .getByRole("button", { name: "Đổi món bữa 1", exact: true })
    .click();
  await expect(
    page.getByRole("dialog").locator(".replacement-option"),
  ).toHaveCount(2);
  await page.screenshot({
    path: "qa/kitchen-flow/alternatives-1440.png",
    fullPage: false,
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await page.screenshot({
    path: "qa/kitchen-flow/alternatives-360.png",
    fullPage: false,
  });
  const chosen = await page
    .getByRole("dialog")
    .locator(".replacement-option h3")
    .first()
    .textContent();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Chọn món này" })
    .first()
    .click();
  const after = await page.locator(".kit-meal-grid h3").allTextContents();
  expect(after[0]).toBe(chosen);
  expect(after.slice(1)).toEqual(before.slice(1));
  const customer = await browser.newContext();
  try {
    expect(
      (
        await customer.request.post("/api/auth/login", {
          data: { email: "khach@mealprep.vn", password: "Mealprep123!" },
        })
      ).status(),
    ).toBe(200);
    const state = await (
      await customer.request.post("/api/credits/state", { data: {} })
    ).json();
    if (state.balance.free_plan_used && state.balance.plan_credits < 1) {
      const bought = await (
        await customer.request.post("/api/credits/purchase", {
          data: { productId: "linh-hoat", requestId: crypto.randomUUID() },
        })
      ).json();
      await customer.request.post("/api/credits/redeem", {
        data: { code: bought.code.code_value },
      });
    }
    const kit = kits[0],
      choices = [
        kit.data.recipeOptions[0].find(
          (rid: string) => rid !== kit.data.recipes[0],
        ),
        ...kit.data.recipes.slice(1),
      ];
    const changed = await customer.request.post("/api/drafts/standard", {
      data: { kitId: kit.id, startDay, servings: 1, selections: choices },
    });
    expect(changed.status()).toBe(200);
    expect((await changed.json()).data.meals[0].recipeId).toBe(choices[0]);
    expect(
      (
        await customer.request.post("/api/drafts/standard", {
          data: {
            kitId: kit.id,
            startDay,
            servings: 1,
            selections: [
              kit.data.recipeOptions[1][0],
              ...kit.data.recipes.slice(1),
            ],
          },
        })
      ).status(),
    ).toBe(422);
    const profile = {
      age: 28,
      sex: "male",
      height: 175,
      weight: 70,
      activity: 1.55,
      goal: "healthy",
      servings: 1,
      likes: [],
      dislikes: [],
      avoid: [],
      minutes: 120,
      budget: 1000000,
      save: false,
      slots: [
        { day: startDay, meal: "LUNCH" },
        { day: startDay, meal: "DINNER" },
      ],
    };
    const created = await customer.request.post("/api/ai/plans", {
      data: { ...profile, requestId: crypto.randomUUID() },
    });
    expect(created.status()).toBe(200);
    const plan = await created.json();
    expect(plan.data.meals).toHaveLength(2);
    const replacements = await (
      await customer.request.post(
        "/api/plans/" + plan.id + "/replacement-options",
        { data: { slotId: plan.data.meals[0].id } },
      )
    ).json();
    expect(replacements.options).toHaveLength(2);
    expect(
      replacements.options.every(
        (o: { meal: { recipeId: string } }) =>
          kit.data.recipeOptions[0].includes(o.meal.recipeId) &&
          o.meal.recipeId !== plan.data.meals[0].recipeId,
      ),
    ).toBe(true);
    // Reserving one order's total beef across all seven days leaves no beef for a competing order.
    const beef = demands(meals as Meal[])
      .filter((d) => d.ingredientId === "beef")
      .reduce((n, d) => n + d.quantity, 0);
    expect(beef).toBeGreaterThan(0);
    await pool.query(
      "UPDATE weekly_ingredient_stock SET actual=$2 WHERE week_start=$1 AND ingredient_id='beef'",
      [startDay, beef],
    );
    const a = await (
        await customer.request.post("/api/drafts/standard", {
          data: { kitId: kit.id, startDay, servings: 1 },
        })
      ).json(),
      b = await (
        await customer.request.post("/api/drafts/standard", {
          data: { kitId: kit.id, startDay, servings: 1 },
        })
      ).json();
    const address = {
      name: "Khách kiểm thử tuần",
      phone: "0901234567",
      address: "12 Nguyễn Thị Minh Khai",
      district: "Quận 1",
      note: "Kiểm thử kho tuần",
    };
    const responses = await Promise.all([
      customer.request.post("/api/drafts/" + a.id + "/confirm", {
        data: address,
      }),
      customer.request.post("/api/drafts/" + b.id + "/confirm", {
        data: address,
      }),
    ]);
    expect(responses.map((r) => r.status()).sort()).toEqual([200, 409]);
    expect(
      Number(
        (
          await pool.query(
            "SELECT reserved FROM weekly_ingredient_stock WHERE week_start=$1 AND ingredient_id='beef'",
            [startDay],
          )
        ).rows[0].reserved,
      ),
    ).toBe(beef);
  } finally {
    await page.request.post("/api/kitchen/archive-demo-orders", { data: {} });
    await customer.close();
  }
  await writeFile(
    "qa/kitchen-flow/metrics.json",
    JSON.stringify(metrics, null, 2),
  );
  expect(metrics.every((m) => !m.overflow)).toBe(true);
});
test("Bếp: mẫu tải được, nhập kho và gói hiển thị đúng trên desktop/mobile", async ({
  page,
}) => {
  await login(page.request);
  await page.goto("/kitchen/ingredients");
  expect((await page.request.get("/templates/nhap-kho.xlsx")).status()).toBe(
    200,
  );
  await page.getByLabel("File nhập kho (.xlsx)").setInputFiles({
    name: "row-error.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: await fixture([["rice", addDays(today(), 1), "g", -1]]),
  });
  await page.getByRole("button", { name: "Xem trước dữ liệu" }).click();
  await expect(
    page.getByText("Cần sửa 1 dòng trong Excel rồi tải lại."),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Xác nhận nhập 0 dòng" }),
  ).toBeDisabled();
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({
      path: "qa/kitchen-flow/import-" + width + ".png",
      fullPage: true,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
    ).toBe(false);
  }
  await page.goto("/kitchen/recipes");
  await page
    .getByRole("button", { name: "Gói cho khách", exact: true })
    .click();
  await page.screenshot({
    path: "qa/kitchen-flow/kits-360.png",
    fullPage: true,
  });
});
