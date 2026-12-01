import { expect, type Page } from "@playwright/test";
import { plannerSteps } from "../../src/lib/planner-questionnaire";

type QuizTestOptions = {
  age?: number;
  height?: number;
  weight?: number;
  diet?: string;
  otherDiet?: string;
  budget?: number;
  stopBefore?: (typeof plannerSteps)[number]["id"];
};

export async function walkQuiz(page: Page, options: QuizTestOptions = {}) {
  const form = page.locator("form[data-question]");
  const seen: string[] = [];
  const choose = async (name: string, exact = true) => {
    const button = form.getByRole("button", { name, exact });
    if ((await button.getAttribute("aria-pressed")) !== "true")
      await button.click();
  };
  for (const { id } of plannerSteps) {
    if ((await form.getAttribute("data-question")) !== id) continue;
    if (id === options.stopBefore) break;
    seen.push(id);
    switch (id) {
      case "personal":
        await choose("Nam");
        await form
          .getByLabel("Tuổi", { exact: true })
          .fill(String(options.age ?? 28));
        await form
          .getByLabel("Chiều cao", { exact: true })
          .fill(String(options.height ?? 170));
        await form
          .getByLabel("Cân nặng", { exact: true })
          .fill(String(options.weight ?? 70));
        break;
      case "goal":
        await choose("Ăn uống cân bằng");
        break;
      case "activity":
        await choose("Vận động nhẹ", false);
        break;
      case "diet":
        await choose(options.diet ?? "Không hạn chế");
        if (options.diet === "Khác")
          await form
            .getByLabel("Chế độ ăn của bạn")
            .fill(options.otherDiet ?? "Ăn cá, không thịt");
        break;
      case "allergies":
        await choose("Không có");
        break;
      case "meals":
        await choose("2 bữa");
        break;
      case "time":
        await choose("15–30 phút");
        break;
      case "budget":
        await form
          .getByLabel("Số tiền ngân sách")
          .fill(String(options.budget ?? 1400000));
        break;
      case "skill":
        await choose("Có thể nấu các món cơ bản");
        await expect(
          form.getByRole("button", { name: "Tạo thực đơn gợi ý" }),
        ).toBeEnabled();
        return seen;
    }
    await form.getByRole("button", { name: "Tiếp tục", exact: true }).click();
    await expect(form).not.toHaveAttribute("data-question", id);
  }
  return seen;
}
