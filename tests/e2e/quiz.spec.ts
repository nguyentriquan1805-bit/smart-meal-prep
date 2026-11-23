import { test, expect } from "@playwright/test";
import { walkQuiz } from "./quiz-helpers";

test("Khảo sát từng câu: đổi đơn vị, reload giữ bước, đáp án Không có loại trừ nhau và chỉnh một câu từ tổng kết", async ({
  page,
}) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/planner");
  await page.getByRole("button", { name: "Nữ", exact: true }).click();
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "ageRange",
  );
  await page.getByRole("button", { name: "30–39", exact: true }).click();
  await page.getByLabel("Tuổi chính xác của bạn", { exact: true }).fill("31");
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await page
    .getByRole("button", { name: "Ăn uống lành mạnh hơn", exact: true })
    .click();
  await page.getByRole("button", { name: "Giảm cân", exact: true }).click();
  await page
    .getByRole("button", { name: "Tăng cân / tăng cơ", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Giảm cân", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Ăn uống lành mạnh hơn", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await page
    .getByRole("button", { name: "Bỏ qua câu này", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Bỏ qua câu này", exact: true })
    .click();
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "height",
  );
  await page.getByRole("button", { name: "ft / lb", exact: true }).click();
  await page.getByLabel("Feet (ft)", { exact: true }).fill("5");
  await page.getByLabel("Inch (in)", { exact: true }).fill("10");
  await page.getByRole("button", { name: "cm / kg", exact: true }).click();
  await expect(page.getByLabel("Chiều cao (cm)", { exact: true })).toHaveValue(
    "177.8",
  );
  await page.reload();
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "height",
  );
  await expect(page.getByLabel("Chiều cao (cm)", { exact: true })).toHaveValue(
    "177.8",
  );
  await walkQuiz(page, { height: 177.8, stopBefore: "avoid" });
  await page.getByRole("button", { name: "Trứng", exact: true }).click();
  await page.getByRole("button", { name: "Đậu nành", exact: true }).click();
  await page.getByRole("button", { name: "Không có", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Trứng", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Đậu nành", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Trứng", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Không có", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await walkQuiz(page, { height: 177.8 });
  await expect(page.locator(".quiz-summary").first()).toContainText("Trứng");
  await page.getByText("Xem và chỉnh các câu trả lời", { exact: true }).click();
  await page
    .getByRole("button", { name: "Chỉnh câu Bạn cao bao nhiêu?", exact: true })
    .click();
  await expect(page.getByLabel("Chiều cao (cm)", { exact: true })).toHaveValue(
    "177.8",
  );
  await page.getByLabel("Chiều cao (cm)", { exact: true }).fill("180");
  await page.getByRole("button", { name: "Tiếp tục", exact: true }).click();
  await expect(page.locator("form[data-question]")).toHaveAttribute(
    "data-question",
    "review",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    ),
  ).toBe(false);
});
