import { expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { dateLabel } from "../../src/lib/domain";
export type QuizTestOptions = {
  age?: number;
  height?: number;
  weight?: number;
  targetWeight?: number;
  diet?: string;
  budget?: number;
  stopBefore?: string;
  slots?: { day: string; meal: string }[];
  capture?: boolean;
};
const choices: Record<string, string[]> = {
  sex: ["Nam"],
  goals: ["Ăn uống lành mạnh hơn"],
  currentShape: ["Trung bình"],
  targetShape: ["Cân đối"],
  weightTrend: ["Tôi dễ tăng và giảm cân"],
  lifeEvents: ["Không có điều nào ở trên"],
  bestShape: ["Dưới 1 năm trước"],
  mealsPerDay: ["3 bữa"],
  lunchHabits: ["Tùy hôm"],
  cookingSkill: ["Khá"],
  cookingTime: ["Dưới 30 phút"],
  eatingQuality: ["Tôi đã có vài thói quen tốt"],
  cravings: ["Đồ ngọt, món tráng miệng"],
  calorieTracking: ["Tôi không theo dõi"],
  eatingPlace: ["Ở văn phòng hoặc trường học"],
  difficultHabits: ["Bỏ bữa"],
  dietCycle: ["4"],
  hunger: ["4"],
  activity: ["Tập nhẹ 1–3 ngày/tuần"],
  stairs: ["Tôi đi được vài tầng"],
  workSchedule: ["Giờ làm linh hoạt"],
  typicalDay: ["Chủ yếu ngồi"],
  energy: ["Cao và ổn định"],
  sleep: ["7–8 giờ"],
  water: ["2–6 ly"],
  diet: ["Truyền thống / đa dạng"],
  avoid: ["Không có"],
  dislikes: ["Không có"],
  cuisines: ["Việt Nam", "Châu Á"],
  dishTypes: ["Món cơm", "Bún / phở"],
};
const manual = new Set([
  "ageRange",
  "height",
  "weight",
  "targetWeight",
  "goals",
  "lifeEvents",
  "lunchHabits",
  "cookingSkill",
  "quickRecipe",
  "cravings",
  "difficultHabits",
  "dietCycle",
  "hunger",
  "diet",
  "avoid",
  "dislikes",
  "cuisines",
  "dishTypes",
  "setup",
  "schedule",
]);
export async function walkQuiz(page: Page, options: QuizTestOptions = {}) {
  if (options.capture) await mkdir("qa/eatr", { recursive: true });
  const seen: string[] = [];
  for (let attempt = 0; attempt < 45; attempt++) {
    const form = page.locator("form[data-question]");
    const id = (await form.getAttribute("data-question"))!;
    if (id === options.stopBefore) return seen;
    seen.push(id);
    if (options.capture) {
      for (const width of [1440, 360]) {
        await page.setViewportSize({
          width,
          height: width === 360 ? 800 : 900,
        });
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: "qa/eatr/" + id + "-" + width + ".png",
          fullPage: true,
        });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    if (id === "review") return seen;
    if (id === "ageRange") {
      const age = options.age || 28;
      await page
        .getByRole("button", {
          name:
            age < 30
              ? "18–29"
              : age < 40
                ? "30–39"
                : age < 50
                  ? "40–49"
                  : "50+",
          exact: true,
        })
        .click();
      await page
        .getByLabel("Tuổi chính xác của bạn", { exact: true })
        .fill(String(age));
    } else if (id === "height")
      await page
        .getByLabel("Chiều cao (cm)", { exact: true })
        .fill(String(options.height || 170));
    else if (id === "weight")
      await page
        .getByLabel("Cân nặng hiện tại (kg)", { exact: true })
        .fill(String(options.weight || 70));
    else if (id === "targetWeight" && options.targetWeight)
      await page
        .getByLabel("Cân nặng mong muốn (kg)", { exact: true })
        .fill(String(options.targetWeight));
    else if (id === "setup")
      await page
        .getByLabel("Ngân sách tiền kit (VND)", { exact: true })
        .fill(String(options.budget || 1400000));
    else if (id === "schedule" && options.slots) {
      for (const checkbox of await page.locator(".quiz-calendar input").all())
        await checkbox.uncheck();
      for (const s of options.slots)
        await page
          .getByLabel(
            dateLabel(s.day) + " " + (s.meal === "LUNCH" ? "trưa" : "tối"),
            { exact: true },
          )
          .check();
    } else {
      const list =
        id === "diet" && options.diet ? [options.diet] : choices[id] || [];
      for (const label of list) {
        const button = page.getByRole("button", { name: label, exact: true });
        if ((await button.getAttribute("aria-pressed")) !== "true")
          await button.click();
        else if (!manual.has(id))
          await page
            .getByRole("button", { name: "Tiếp tục", exact: true })
            .click();
      }
    }
    if (manual.has(id))
      await page
        .getByRole("button", {
          name: id === "dishTypes" ? "Lưu sở thích" : "Tiếp tục",
          exact: true,
        })
        .click();
    await expect(form).not.toHaveAttribute("data-question", id);
  }
  throw new Error("Khảo sát không đến bước xác nhận trong số câu dự kiến.");
}
