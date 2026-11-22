import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
const metrics = JSON.parse(await readFile("qa/ui-metrics.json", "utf8"));
const route = metrics.find((m) => m.route.startsWith("/plan/")).route;
const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    baseURL: "http://127.0.0.1:3000",
    viewport: { width: 390, height: 844 },
  });
  const login = await context.request.post("/api/auth/login", {
    data: { email: "khach@mealprep.vn", password: "Mealprep123!" },
  });
  if (!login.ok()) throw new Error("Demo login failed");
  const page = await context.newPage();
  await page.goto(route);
  await page
    .getByRole("button", { name: /Đổi món/ })
    .first()
    .click();
  await page.getByRole("dialog").waitFor();
  await page.screenshot({ path: "qa/replacement-390.png", fullPage: false });
  await page.locator(".replacement").first().waitFor();
  await page.locator(".replacement img").evaluateAll((imgs) =>
    Promise.all(
      imgs.map((i) =>
        i.complete
          ? Promise.resolve()
          : new Promise((r) => {
              i.onload = r;
              i.onerror = r;
            }),
      ),
    ),
  );
  await page.screenshot({
    path: "qa/replacement-options-390.png",
    fullPage: false,
  });
  await page.getByRole("dialog").evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.screenshot({
    path: "qa/replacement-options-bottom-390.png",
    fullPage: false,
  });
  console.log(
    "Captured viewport-only drawer top and bottom, options:",
    await page.locator(".replacement").count(),
  );
} finally {
  await browser.close();
}
