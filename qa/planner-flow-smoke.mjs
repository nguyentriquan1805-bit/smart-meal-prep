import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { Client } from 'pg';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
const directory = '.local/planner-audit-20261205';
const fixture = JSON.parse(await readFile(directory + '/flow-fixture.json', 'utf8'));
const url = new URL(process.env.DATABASE_URL || '');
if (url.hostname !== '127.0.0.1' || url.port !== '54339') throw new Error('Isolated database :54339 required');
const browser = await chromium.launch({ headless: true });
const db = new Client({ connectionString: url.href });
await db.connect();
const results = [];
async function check(name, fn) {
  try { await fn(); results.push({ name, result: 'PASS' }); console.log('PASS', name); }
  catch (e) { results.push({ name, result: 'FAIL', error: e.message }); console.log('FAIL', name, e.message); throw e; }
}
async function customer() {
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:3002' });
  const response = await context.request.post('/api/auth/register', { data: { name: 'Planner QA', email: `planner-${randomUUID()}@example.test`, password: 'Mealprep123!' } });
  assert.equal(response.status(), 200, await response.text());
  return context;
}
const post = (context, path, data = {}) => context.request.post('/api/' + path, { data });
const p = { weeklyPackId: fixture.packId, age: 30, sex: 'male', height: 170, weight: 70, activity: 1.375, goal: 'healthy',
  servings: 1, likes: [], dislikes: [], avoid: [], minutes: 30, budget: 200000, save: false, diet: 'TRADITIONAL', slots: [{ day: fixture.day, meal: 'DINNER' }] };
const state = async (c) => (await post(c, 'credits/state')).json();
let c;
try {
  c = await customer();
  await check('Under-15 fails without spending the first free plan', async () => {
    const response = await post(c, 'ai/plans', { ...p, minutes: 14, requestId: randomUUID() });
    assert.equal(response.status(), 422, await response.text());
    assert.equal((await state(c)).balance.free_plan_used, false);
  });
  await check('An impossible two-meal budget does not create discounted meals or spend a credit', async () => {
    const response = await post(c, 'ai/plans', { ...p, budget: 50000, slots: [{ day: fixture.day, meal: 'LUNCH' }, ...p.slots], requestId: randomUUID() });
    assert.equal(response.status(), 422, await response.text());
    assert.equal((await state(c)).balance.free_plan_used, false);
  });
  let plan;
  const requestId = randomUUID();
  await check('Create a real-price plan, retry idempotently and use the free plan exactly once', async () => {
    const response = await post(c, 'ai/plans', { ...p, requestId });
    assert.equal(response.status(), 200, await response.text());
    plan = await response.json();
    assert.equal(plan.data.meals.length, 1);
    assert.ok(plan.data.meals[0].minutes <= p.minutes);
    assert.ok(plan.data.subtotal <= p.budget);
    assert.equal(plan.data.meals[0].budgetPriceCap, undefined);
    const retry = await (await post(c, 'ai/plans', { ...p, requestId })).json();
    assert.equal(retry.id, plan.id);
    assert.equal(retry.reused, true);
    const balance = await state(c);
    assert.equal(balance.balance.free_plan_used, true);
    assert.equal(balance.history.filter((h) => h.kind === 'FREE_PLAN').length, 1);
    const second = await post(c, 'ai/plans', { ...p, requestId: randomUUID() });
    assert.equal(second.status(), 402);
  });
  await check('Purchase/redeem a simulated code and filter all replacement suggestions', async () => {
    const boughtResponse = await post(c, 'credits/purchase', { productId: 'tuan-moi', requestId: randomUUID() });
    assert.equal(boughtResponse.status(), 200, await boughtResponse.text());
    const bought = await boughtResponse.json();
    assert.equal((await post(c, 'credits/redeem', { code: bought.code.code_value })).status(), 200);
    const response = await post(c, `plans/${plan.id}/replacement-options`, { slotId: plan.data.meals[0].id });
    assert.equal(response.status(), 200, await response.text());
    const { options } = await response.json();
    assert.ok(options.length > 0 && options.length <= 2);
    for (const option of options) {
      assert.ok(option.meal.minutes <= p.minutes);
      assert.ok(option.subtotal <= p.budget);
      assert.equal(option.meal.budgetPriceCap, undefined);
    }
    const before = (await state(c)).balance.swap_credits;
    const replace = await post(c, `plans/${plan.id}/replace`, { slotId: plan.data.meals[0].id, recipeId: options[0].meal.recipeId, revision: plan.revision, requestId: randomUUID() });
    assert.equal(replace.status(), 200, await replace.text());
    const changed = await replace.json();
    plan = { id: plan.id, data: changed.data, revision: changed.revision };
    assert.equal((await state(c)).balance.swap_credits, before - 1);
    const stale = await post(c, `plans/${plan.id}/replace`, { slotId: plan.data.meals[0].id, recipeId: options[1]?.meal.recipeId || options[0].meal.recipeId, revision: plan.revision - 1, requestId: randomUUID() });
    assert.equal(stale.status(), 409);
    assert.equal((await state(c)).balance.swap_credits, before - 1);
  });
  const selected = plan.data.meals[0];
  await check('Short actual stock blocks checkout even after a successful forecast plan', async () => {
    const part = selected.parts.find((part) => part.inventory_mode !== 'PANTRY');
    assert.ok(part);
    await db.query('UPDATE inventory_stock SET received=0 WHERE day=$1 AND ingredient_id=$2', [selected.day, part.id]);
    try {
      const response = await post(c, `plans/${plan.id}/checkout`, { mealIds: [selected.id], revision: plan.revision });
      assert.equal(response.status(), 409, await response.text());
    } finally { await db.query('UPDATE inventory_stock SET received=1000000 WHERE day=$1 AND ingredient_id=$2', [selected.day, part.id]); }
  });
  let draft;
  await check('Restored actual stock allows a checked checkout quote', async () => {
    const response = await post(c, `plans/${plan.id}/checkout`, { mealIds: [selected.id], revision: plan.revision });
    assert.equal(response.status(), 200, await response.text());
    draft = await response.json();
    assert.ok(draft.data.subtotal <= p.budget);
  });
  await check('A price change after quoting blocks order confirmation', async () => {
    const recipe = (await db.query('SELECT data FROM recipes WHERE id=$1', [selected.recipeId])).rows[0];
    const code = recipe.data.dishCode;
    const original = (await db.query('SELECT fixed_cost_1 FROM planner_recipe_costing WHERE dish_code=$1', [code])).rows[0].fixed_cost_1;
    await db.query('UPDATE planner_recipe_costing SET fixed_cost_1=fixed_cost_1+1000000 WHERE dish_code=$1', [code]);
    try {
      const response = await post(c, `drafts/${draft.id}/confirm`, { name: 'Khách QA', phone: '0900000001', street: '12 Đường Thử Nghiệm', district: 'Quận 1' });
      assert.equal(response.status(), 409, await response.text());
    } finally { await db.query('UPDATE planner_recipe_costing SET fixed_cost_1=$2 WHERE dish_code=$1', [code, original]); }
  });
  await check('Confirm a mock order once and retain real stock holds', async () => {
    const address = { name: 'Khách QA', phone: '0900000001', street: '12 Đường Thử Nghiệm', district: 'Quận 1' };
    const response = await post(c, `drafts/${draft.id}/confirm`, address);
    assert.equal(response.status(), 200, await response.text());
    const order = await response.json();
    const retry = await (await post(c, `drafts/${draft.id}/confirm`, address)).json();
    assert.equal(order.id, retry.id);
    const allocated = await db.query('SELECT count(*) FROM inventory_allocations WHERE order_id=$1', [order.id]);
    assert.ok(Number(allocated.rows[0].count) > 0);
  });
  await check('The 10-question UI preserves answers and reports the under-15 failure', async () => {
    const ui = await customer();
    const page = await ui.newPage();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/planner');
    const form = page.locator('form[data-question]');
    await form.waitFor();
    const pick = async (name) => form.getByRole('button', { name, exact: true }).click();
    const next = async () => pick('Tiếp tục');
    await pick('Nam');
    await form.getByLabel('Tuổi', { exact: true }).fill('30');
    await form.getByLabel('Chiều cao', { exact: true }).fill('170');
    await form.getByLabel('Cân nặng', { exact: true }).fill('70');
    await next(); await pick('Ăn uống cân bằng'); await next();
    await form.getByRole('button', { name: /Vận động nhẹ/ }).click(); await next();
    await form.locator('.quiz-pack-option').first().click(); await next();
    await pick('Không có'); await next(); await next();
    await form.getByRole('checkbox', { name: 'Bữa tối' }).last().check(); await next();
    await pick('Dưới 15 phút'); await next();
    await form.getByLabel('Số tiền ngân sách').fill('200000'); await next();
    await pick('1 phần');
    await pick('Tạo thực đơn gợi ý');
    await form.getByRole('alert').filter({ hasText: /thời gian/ }).waitFor({ timeout: 30000 });
    assert.equal((await state(ui)).balance.free_plan_used, false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: directory + '/under15-390.png', fullPage: true });
    await pick('Quay lại'); await pick('Quay lại');
    assert.equal(await form.getAttribute('data-question'), 'time');
    await pick('15–30 phút'); await next(); await next();
    const reply = page.waitForResponse((response) => response.url().endsWith('/api/ai/plans') && response.request().method() === 'POST');
    await pick('Tạo thực đơn gợi ý');
    assert.equal((await reply).status(), 200);
    await page.waitForURL(/\/plan\//, { timeout: 30000 });
    await page.screenshot({ path: directory + '/plan-390.png', fullPage: true });
    await ui.close();
  });
} catch (error) { process.exitCode = 1; console.error(error.message); }
finally {
  await writeFile(directory + '/flow-report.json', JSON.stringify({ results, passed: results.filter((r) => r.result === 'PASS').length, failed: results.filter((r) => r.result === 'FAIL').length }, null, 2));
  await db.end(); await browser.close();
}
