import { test, expect } from '@playwright/test';

test.use({
  launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  permissions: ['camera'],
});

test('missing model shows the model error screen', async ({ page }) => {
  await page.route('**/models/hand_landmarker.task', (r) => r.fulfill({ status: 404 }));
  await page.goto('/trackin/');
  await page.click('#btn-start');
  await expect(page.locator('#err-text')).toHaveText('Không tải được mô hình.');
});

test('run screen shows live stats with fake camera', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/trackin/');
  await page.click('#btn-start');
  await expect(page.locator('#stats')).toContainText('Camera', { timeout: 30000 });
  // SwiftShader inference is slow (hundreds of ms), so wait for the first result instead of an fps number.
  await expect(page.locator('#stats')).toContainText(/Suy luận [1-9]/, { timeout: 30000 });
  console.log(await page.locator('#stats').textContent());
});

test('worker mode runs (or falls back with a reason); VideoFrames stay <= 3', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/trackin/');
  await page.click('#btn-start');
  await expect(page.locator('#stats')).toContainText('Chế độ', { timeout: 60000 });
  await page.waitForTimeout(4000);
  const txt = (await page.locator('#stats').textContent()) ?? '';
  console.log(txt);
  const m = /Chế độ (\w+)(?: \(([^)]*)\))?.*Khung giữ (\d+)\/(\d+)/.exec(txt);
  expect(m).not.toBeNull();
  expect(['worker', 'main']).toContain(m![1]);
  expect(Number(m![4])).toBeLessThanOrEqual(3);
  await expect(page.locator('#stats')).toContainText(/Suy luận [1-9]/, { timeout: 30000 });
  // debug panel opens and shows the hand placeholder, then a recording can be requested
  await page.click('#btn-settings');
  await page.click('#dbg-toggle');
  await expect(page.locator('#debug')).toBeVisible();
  await expect(page.locator('#measures')).toContainText('Chưa thấy tay');
  await page.screenshot({ path: 'test-results/debug-panel.png' });
});

test('auto mode benchmarks main vs worker and the panel shows latency numbers', async ({ page }) => {
  test.setTimeout(180000);
  const logs: string[] = [];
  page.on('console', (m) => { if (m.text().startsWith('{"t"')) logs.push(m.text()); });
  await page.goto('/trackin/?bench');
  await page.click('#btn-start');
  await page.click('#btn-settings');
  await page.click('#dbg-toggle');
  await expect(page.locator('#stats')).toContainText(/Đo chế độ (main|worker) \(main/, { timeout: 150000 });
  await expect(page.locator('#stats')).toContainText(/age +[0-9]/, { timeout: 30000 });
  const txt = (await page.locator('#stats').textContent()) ?? '';
  console.log(txt);
  expect(txt).toMatch(/upload .* infer .* pipe .* render .* age .* trail/s);
  await page.screenshot({ path: 'test-results/bench-panel.png' });
  // ?bench prints one JSON line per second
  expect(logs.length).toBeGreaterThan(0);
  const j = JSON.parse(logs[logs.length - 1]);
  expect(j.ms.displayAge.p50).toBeGreaterThan(0);
  expect(['capture', 'receive', 'callback']).toContain(j.displayAgeFrom);
  // copy numbers button
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.click('text=Sao chép số đo');
  const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
  expect(copied.fps).toBeTruthy();
  expect(copied.camera.width).toBeGreaterThan(0);
});

test('start screen is minimal: trackin + button only, no demo fire, no gesture strip', async ({ page }) => {
  await page.goto('/trackin/');
  await expect(page.locator('#s-start .brand')).toHaveText('trackin');
  await expect(page.locator('#btn-start')).toHaveText('Bật camera');
  const visibleText = await page.evaluate(() => (document.getElementById('s-start') as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
  expect(visibleText).toBe('trackin Bật camera');
  expect(await page.locator('.gestures, #privacy, #title, #readouts, #snap').count()).toBe(0);
  expect(await page.title()).toBe('trackin');
});

test('effect switcher: hidden with one effect, one segment per registered effect with two, persisted', async ({ page }) => {
  await page.goto('/trackin/');
  await expect(page.locator('#switcher')).toBeHidden();
  const out = await page.evaluate(async () => {
    const url = '/trackin/src/app/switcher.ts'; // variable: TypeScript must not resolve the dev-server URL
    const { createSwitcher } = await import(/* @vite-ignore */ url);
    const host = document.createElement('div'); host.id = 'sw-test'; document.body.append(host);
    const picked: string[] = [];
    const sw = createSwitcher(host, { ids: ['fire', 'bubble'], onPick: (id: string) => picked.push(id) });
    const labels = [...host.querySelectorAll('button')].map((b) => b.textContent);
    (host.querySelector('[data-effect="bubble"]') as HTMLButtonElement).click();
    return { visible: sw.visible, labels, picked, current: sw.current, pressed: [...host.querySelectorAll('button')].map((b) => b.getAttribute('aria-pressed')), stored: localStorage.getItem('trackin.settings') };
  });
  expect(out.visible).toBe(true);
  expect(out.labels).toEqual(['Lửa', 'Bong bóng']);
  expect(out.picked).toEqual(['bubble']);
  expect(out.pressed).toEqual(['false', 'true']);
  expect(out.stored ?? '').toContain('"effect":"bubble"');
});

test('demo: switching to Bong bóng gates the pointer to the ring (hold = film, swing = bubbles), back to Lửa', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/trackin/?demo');
  const app = <T>(e: string) => page.evaluate('window.__app.' + e) as Promise<T>;
  await expect(page.locator('#switcher')).toBeVisible();
  await page.locator('#switcher [data-effect="bubble"]').click();
  expect(await app('effect()')).toBe('bubble');
  const box = (await page.locator('canvas').first().boundingBox())!;
  const x0 = box.x + box.width * 0.3, y0 = box.y + box.height * 0.6;
  await page.mouse.move(x0, y0); await page.mouse.down();
  await expect.poll(() => app('awake()'), { timeout: 10000 }).toBe(true);
  await page.waitForTimeout(400);
  for (let i = 1; i <= 10; i++) { await page.mouse.move(x0 + i * 30, y0 - i * 10); await page.waitForTimeout(16); }
  await expect.poll(() => app<number>('bubbles()'), { timeout: 10000 }).toBeGreaterThan(0);
  await page.mouse.up();
  await page.locator('#switcher [data-effect="fire"]').click();
  expect(await app('effect()')).toBe('fire');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('trackin.settings') || '{}').effect)).toBe('fire');
  expect(errors).toEqual([]);
});
