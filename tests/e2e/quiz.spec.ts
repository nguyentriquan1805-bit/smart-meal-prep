import { test, expect } from "@playwright/test";
import { walkQuiz } from "./quiz-helpers";

test("Khảo sát Stitch giữ câu trả lời, kiểm tra dữ liệu và cho chỉnh từ phần xem lại", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/planner");
  const form = page.locator("form[data-question]");
  const next = form.getByRole("button", { name: "Tiếp tục", exact: true });
  const choose = (name: string) =>
    form.getByRole("button", { name, exact: true });
  await expect(next).toBeDisabled();
  await choose("Khác").click();
  await form.getByLabel("Tuổi", { exact: true }).fill("17");
  await expect(form.getByRole("alert")).toContainText("18 đến 80");
  await form.getByLabel("Tuổi", { exact: true }).fill("31");
  await form.getByLabel("Chiều cao", { exact: true }).fill("177.8");
  await form.getByLabel("Cân nặng", { exact: true }).fill("70");
  await page.reload();
  await expect(choose("Khác")).toHaveAttribute("aria-pressed", "true");
  await expect(form.getByLabel("Chiều cao", { exact: true })).toHaveValue(
    "177.8",
  );
  await next.click();
  await walkQuiz(page, { stopBefore: "diet" });
  await choose("Khác").click();
  await expect(next).toBeDisabled();
  await form.getByLabel("Chế độ ăn của bạn").fill("Không sữa");
  await next.click();
  await choose("Trứng").click();
  await choose("Đậu nành").click();
  await choose("Không có").click();
  await expect(choose("Trứng")).toHaveAttribute("aria-pressed", "false");
  await expect(choose("Đậu nành")).toHaveAttribute("aria-pressed", "false");
  await choose("Khác").click();
  await expect(choose("Không có")).toHaveAttribute("aria-pressed", "false");
  await expect(next).toBeDisabled();
  await form.getByLabel("Thực phẩm gây dị ứng khác").fill("Mè, mù tạt");
  await next.click();
  await expect(next).toBeEnabled();
  const ingredient = form.getByLabel("Thêm nguyên liệu");
  await ingredient.fill("Rau mùi");
  await ingredient.press("Enter");
  await expect(form.getByRole("button", { name: "Bỏ Rau mùi" })).toBeVisible();
  await next.click();
  await choose("5 bữa").click();
  await expect(choose("Bữa phụ")).toHaveAttribute("aria-pressed", "true");
  await choose("Bữa tối").click();
  await expect(choose("Bữa tối")).toHaveAttribute("aria-pressed", "false");
  await next.click();
  await choose("Dưới 15 phút").click();
  await next.click();
  await choose("VNĐ/ngày").click();
  await form.getByRole("button", { name: /^150\.000/ }).click();
  await expect(form.getByLabel("Số tiền ngân sách")).toHaveValue("150.000");
  await form.getByLabel("Số tiền ngân sách").fill("160000");
  await expect(form.getByLabel("Số tiền ngân sách")).toHaveValue("160.000");
  await next.click();
  await choose("Thành thạo").click();
  await choose("Xem lại câu trả lời").click();
  await expect(form.getByText("Mè, mù tạt", { exact: true })).toBeVisible();
  await form.getByRole("button", { name: "Chỉnh Thông tin cá nhân" }).click();
  await form.getByLabel("Chiều cao", { exact: true }).fill("180");
  await choose("Lưu câu trả lời").click();
  await expect(form).toHaveAttribute("data-question", "review");
  await expect(form.getByText(/180 cm/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});
