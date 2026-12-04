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
  expect(j.params.vorticity).toBe(36);
  expect(Object.keys(j.params).length).toBeGreaterThan(40);
});

