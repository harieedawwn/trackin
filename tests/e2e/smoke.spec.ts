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
