import { test, expect, type Page } from '@playwright/test';

test.use({
  launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  viewport: { width: 360, height: 740 },
  permissions: ['clipboard-read', 'clipboard-write'],
});

/** Evaluates `window.__lab.<expr>` in the page. */
const lab = <T>(p: Page, expr: string) => p.evaluate('window.__lab.' + expr) as Promise<T>;

test('fire lab: ignite, grow, release, sleep, survive context loss', async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/trackin/lab.html');
  await expect(page.locator('#fps')).toHaveText('Đang nghỉ');
  const run = <T>(e: string) => lab<T>(page, e);
  const [w, h] = await run<[number, number]>('size()');
  await run(`press(${w / 2}, ${h * 0.7})`);
  await run('open(0.8)');
  await expect(page.locator('#fps')).toContainText('khung/giây', { timeout: 10000 });
  expect(await run('awake()')).toBe(true);
  await page.waitForTimeout(2500);
  console.log('lab fps (SwiftShader):', await run('fps()'), 'tier', await run('tier()'));

  await run('loseContext()');
  await expect.poll(() => run('lost()'), { timeout: 700, intervals: [50] }).toBe(true);
  await expect.poll(() => run('lost()'), { timeout: 5000 }).toBe(false);
  await page.waitForTimeout(500);
  expect(await run('awake()')).toBe(true);

  await run('release(0, -800)');
  // Sleep is measured in sim time (dt is clamped), so slow software GL needs a long wait.
  await expect.poll(() => run('awake()'), { timeout: 90000, intervals: [1000] }).toBe(false);
  await expect(page.locator('#fps')).toHaveText('Đang nghỉ');
  expect(errors).toEqual([]);
});

test('fire lab sheet fits 360 px and copies JSON', async ({ page }) => {
  await page.goto('/trackin/lab.html');
  await page.click('#sheet-toggle');
  await expect(page.locator('#sheet')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.click('#sheet .seg >> text=Đuốc');
  await page.click('#btn-copy');
  await expect(page.locator('#copy-note')).toHaveText('Đã sao chép');
  const txt = await page.evaluate(() => navigator.clipboard.readText());
  const j = JSON.parse(txt);
  expect(j.params.vorticity).toBe(32);
  expect(Object.keys(j.params).length).toBeGreaterThan(40);
});

test('bubble lab: switch effect, 32 bubbles at medium tier, pointer ring blows, sleeps when empty, copy JSON', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 800, height: 600 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/trackin/lab.html');
  const run = <T>(e: string) => lab<T>(page, e);
  await page.locator('#sheet-toggle').click(); // sheet starts closed below 900 px
  await page.locator('#lab-effect button', { hasText: 'Bong bóng' }).click();
  await expect(page.locator('[data-fx="fire"]').first()).toBeHidden();
  await expect(page.locator('[data-fx="bubble"]').first()).toBeVisible();
  await page.locator('#sheet-toggle').click();
  await run(`setTier('medium')`);
  await run('spawn(32)');
  expect(await run('count()')).toBe(32);
  await page.waitForTimeout(4000);
  const fps = await run<number>('fps()');
  console.log('bubble lab fps, 32 bubbles, medium (SwiftShader):', fps, 'alive', await run('count()'));
  expect(fps).toBeGreaterThan(20);
  await run('pop()');
  await expect.poll(() => run('awake()'), { timeout: 10000 }).toBe(false);
  await expect(page.locator('#fps')).toHaveText('Đang nghỉ');

  // Pointer: hold = film (awake), fast drag = blow (bubbles appear).
  await page.mouse.move(200, 350); await page.mouse.down();
  await expect.poll(() => run('awake()'), { timeout: 5000 }).toBe(true);
  await page.waitForTimeout(400);
  for (let i = 1; i <= 10; i++) { await page.mouse.move(200 + i * 35, 350 - i * 8); await page.waitForTimeout(16); }
  await expect.poll(() => run<number>('count()'), { timeout: 5000 }).toBeGreaterThan(0);
  await page.mouse.up();

  await page.locator('#sheet-toggle').click();
  await page.locator('#btn-copy').click();
  const json = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(json.effect).toBe('bubble');
  expect(json.params.gain).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
