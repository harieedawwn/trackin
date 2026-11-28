import { test, expect } from '@playwright/test';

test.use({
  launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
});

test('second load works offline (shell, wasm and model come from the service worker cache)', async ({ page, context }) => {
  test.setTimeout(90000);
  await page.goto('/trackin/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Wait until the precache is complete (install resolved) and the worker controls the page.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const c = await caches.open(keys[0]);
    return (await c.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(cached.some((p) => p.endsWith('/models/hand_landmarker.task'))).toBe(true);
  expect(cached.some((p) => p.includes('/mediapipe/wasm/vision_wasm_internal.wasm'))).toBe(true);

  await context.setOffline(true);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/trackin/?v=offline');
  await expect(page.locator('#btn-start')).toBeVisible();
  // Model + wasm served offline (cache-busting query is ignored by the worker).
  const sizes = await page.evaluate(async () => {
    const b = '/trackin/';
    const m = await fetch(b + 'models/hand_landmarker.task?v=x');
    const w = await fetch(b + 'mediapipe/wasm/vision_wasm_internal.wasm');
    return [m.ok ? (await m.arrayBuffer()).byteLength : 0, w.ok ? (await w.arrayBuffer()).byteLength : 0];
  }).catch(() => [0, 0]);
  expect(sizes[0]).toBeGreaterThan(1_000_000);
  expect(sizes[1]).toBeGreaterThan(100_000);
  expect(errors).toEqual([]);
});
