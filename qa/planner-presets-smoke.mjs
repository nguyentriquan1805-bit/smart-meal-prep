import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { Client } from 'pg';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const url = new URL(process.env.DATABASE_URL || '');
if (url.hostname !== '127.0.0.1' || url.port !== '54339') throw new Error('Isolated QA database required');
const fixture = JSON.parse(await readFile('.local/planner-audit-20261205/flow-fixture.json', 'utf8'));
const db = new Client({ connectionString: url.href });
await db.connect();
const browser = await chromium.launch({ headless: true });
const results = [];
async function customer() {
  const c = await browser.newContext({ baseURL: 'http://127.0.0.1:3002' });
  const email = `presets-${randomUUID()}@example.test`;
  const r = await c.request.post('/api/auth/register', { data: { email, name: 'Preset QA', password: 'Mealprep123!' } });
  assert.equal(r.status(), 200, await r.text());
  await db.query('INSERT INTO personalization_wallets(user_id,plan_credits) SELECT id,20 FROM users WHERE email=$1 ON CONFLICT(user_id) DO UPDATE SET plan_credits=20', [email]);
  return c;
}
try {
  const ui = await customer();
  const page = await ui.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/planner');
  const form = page.locator('form[data-question]');
  const pick = (name) => form.getByRole('button', { name, exact: true }).click();
  const next = () => pick('Tiếp tục');
  await pick('Nam');
  for (const [label, value] of [['Tuổi', '30'], ['Chiều cao', '170'], ['Cân nặng', '70']]) await form.getByLabel(label, { exact: true }).fill(value);
  await next(); await pick('Ăn uống cân bằng'); await next();
  await form.getByRole('button', { name: /Vận động nhẹ/ }).click(); await next();
  await form.locator('.quiz-pack-option').first().click(); await next();
  await pick('Không có'); await next(); await next();
  await form.getByRole('checkbox', { name: 'Bữa tối' }).last().check(); await next();
  for (const minutes of [30, 45, 60]) {
    await pick(`Dưới ${minutes} phút`);
    assert.equal(await form.getByRole('button', { name: `Dưới ${minutes} phút`, exact: true }).getAttribute('aria-pressed'), 'true');
  }
  assert.equal(await form.getByRole('button', { name: 'Dưới 15 phút', exact: true }).count(), 0);
  await pick('Dưới 30 phút'); await next();
  assert.equal(await form.getAttribute('data-question'), 'skill');
  await pick('2 phần'); await next();
  assert.equal(await form.getAttribute('data-question'), 'budget');
  assert.equal(await form.locator('input[type=text],input[type=number]').count(), 0);
  assert.equal(await form.getByRole('button', { name: 'VNĐ/ngày', exact: true }).count(), 0);
  for (const cap of [55, 65, 75, 85, 90]) {
    const button = form.getByRole('button', { name: new RegExp(`^${cap}\\.000`) });
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.match(await form.locator('.quiz-summary-line').innerText(), new RegExp(`${cap}\\.000`));
  }
  assert.match(await form.innerText(), /Mỗi bữa gồm 2 phần/);
  await page.screenshot({ path: '.local/planner-presets-390.png', fullPage: true });
  await pick('Quay lại'); await pick('1 phần'); await next();
  await pick('Xem lại câu trả lời');
  assert.match(await form.innerText(), /90\.000.*bữa cho 1 phần/);
  await pick('Quay lại bước 10');
  let submittedPlan;
  await page.route('**/api/ai/plans', async (route) => {
    const live = await route.fetch();
    submittedPlan = await live.json();
    await route.fulfill({ response: live });
  });
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/ai/plans') && r.request().method() === 'POST');
  await pick('Tạo thực đơn gợi ý');
  const response = await reply;
  const request = response.request().postDataJSON();
  assert.equal(request.mealBudget, 90000);
  assert.equal(request.minutes, 29);
  assert.equal(request.budget, request.slots.length * 90000);
  assert.equal(response.status(), 200, JSON.stringify(submittedPlan));
  const plan = submittedPlan;
  assert.equal(plan.data.preferences.mealBudget, 90000);
  assert.ok(plan.data.meals.every((m) => m.price <= 90000 && m.minutes < 30));
  await page.waitForURL(/\/plan\//);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  results.push({ name: 'All preset controls, serving order, computed total, review and real API submit on mobile', result: 'PASS' });
  for (const ceiling of [30, 45, 60]) {
    const c = await customer();
    for (const cap of [55000, 65000, 75000, 85000, 90000]) {
      const profile = { weeklyPackId: fixture.packId, age: 30, sex: 'male', height: 170, weight: 70, activity: 1.375, goal: 'healthy',
        servings: 1, likes: [], dislikes: [], avoid: [], minutes: ceiling - 1, budget: cap * 2, mealBudget: cap, save: false,
        slots: [{ day: fixture.day, meal: 'LUNCH' }, { day: fixture.day, meal: 'DINNER' }] };
      const r = await c.request.post('/api/ai/plans', { data: { ...profile, requestId: randomUUID() } });
      assert.ok([200, 422].includes(r.status()), await r.text());
      if (r.status() === 200) {
        const p = await r.json();
        assert.equal(p.data.meals.length, 2);
        assert.equal(p.data.preferences.mealBudget, cap);
        assert.ok(p.data.meals.every((m) => m.price <= cap && m.minutes < ceiling));
      }
      results.push({ name: `Under ${ceiling} minutes / ${cap} per meal`, result: 'PASS', outcome: r.status() === 200 ? 'FEASIBLE' : 'NO_FEASIBLE_PLAN' });
    }
    await c.close();
  }
  console.log(JSON.stringify({ passed: results.length, failed: 0, results }, null, 2));
} catch (error) { results.push({ result: 'FAIL', error: error.message }); process.exitCode = 1; console.error(error); }
finally {
  await writeFile('qa/planner-presets-results.json', JSON.stringify({ passed: results.filter((r) => r.result === 'PASS').length, failed: results.filter((r) => r.result === 'FAIL').length, results }, null, 2));
  await browser.close(); await db.end();
}
